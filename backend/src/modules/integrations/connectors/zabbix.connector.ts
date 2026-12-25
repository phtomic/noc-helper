import type { MonitoringSeverity, ResourceStatus } from '@prisma/client';
import type {
  ConnectorTestResult,
  IntegrationRuntimeConfig,
  MonitoringConnector,
  NormalizedExternalEvent,
  NormalizedExternalHost,
  SyncResult,
} from '../integrations.types';

export function normalizeZabbixUrl(rawBaseUrl: string): string {
  const clean = rawBaseUrl.trim().replace(/\/+$/, '');
  if (clean.endsWith('/api_jsonrpc.php')) {
    return clean;
  }
  return `${clean}/api_jsonrpc.php`;
}

export function mapZabbixSeverity(rawSeverity: string | number | undefined): MonitoringSeverity {
  const num = Number(rawSeverity ?? 0);
  if (num >= 5) return 'CRITICAL'; // Disaster
  if (num === 4) return 'HIGH'; // High
  if (num === 3 || num === 2) return 'MEDIUM'; // Average / Warning
  if (num === 1) return 'LOW'; // Information
  return 'INFO';
}

interface JsonRpcResponse<T> {
  jsonrpc: string;
  result?: T;
  error?: { code?: number; message?: string; data?: string };
  id: number;
}

async function zabbixRpc<T>(
  endpoint: string,
  method: string,
  params: Record<string, unknown>,
  options: { authToken?: string; bearerToken?: string; timeoutMs?: number } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json-rpc',
  };
  if (options.bearerToken) {
    headers.Authorization = `Bearer ${options.bearerToken}`;
  }

  const body: Record<string, unknown> = {
    jsonrpc: '2.0',
    method,
    params,
    id: 1,
    ...(options.authToken ? { auth: options.authToken } : {}),
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(options.timeoutMs ?? 12_000),
  });

  if (!res.ok) {
    throw new Error(`Zabbix HTTP ${res.status} ${res.statusText}`);
  }

  const json = (await res.json()) as JsonRpcResponse<T>;
  if (json.error) {
    throw new Error(json.error.data || json.error.message || 'Erro JSON-RPC no Zabbix');
  }
  return json.result as T;
}

async function resolveZabbixAuth(
  endpoint: string,
  cfg: IntegrationRuntimeConfig,
): Promise<{ bearerToken?: string; authToken?: string }> {
  if (cfg.credentials.apiToken) {
    return { bearerToken: cfg.credentials.apiToken };
  }
  if (cfg.credentials.username && cfg.credentials.password) {
    // Tenta campo "username" (Zabbix 6.4+/7.x) e fallback para "user" (Zabbix 5.x/6.0)
    try {
      const token = await zabbixRpc<string>(endpoint, 'user.login', {
        username: cfg.credentials.username,
        password: cfg.credentials.password,
      });
      return { authToken: token };
    } catch {
      const token = await zabbixRpc<string>(endpoint, 'user.login', {
        user: cfg.credentials.username,
        password: cfg.credentials.password,
      });
      return { authToken: token };
    }
  }
  throw new Error('Informe um API Token ou usuário/senha para conectar ao Zabbix.');
}

interface ZabbixHostRaw {
  hostid: string;
  host: string;
  name: string;
  status: string;
  interfaces?: Array<{ ip?: string; main?: string; type?: string }>;
  groups?: Array<{ name?: string }>;
}

interface ZabbixProblemRaw {
  eventid: string;
  objectid: string;
  name: string;
  severity: string;
  clock: string;
}

interface ZabbixTriggerRaw {
  triggerid: string;
  hosts?: Array<{ hostid: string; name?: string }>;
}

export class ZabbixConnector implements MonitoringConnector {
  async testConnection(cfg: IntegrationRuntimeConfig): Promise<ConnectorTestResult> {
    const start = Date.now();
    if (!cfg.baseUrl) {
      return { ok: false, latencyMs: 0, error: 'Base URL do Zabbix é obrigatória.' };
    }

    try {
      const endpoint = normalizeZabbixUrl(cfg.baseUrl);
      const version = await zabbixRpc<string>(endpoint, 'apiinfo.version', {});
      const auth = await resolveZabbixAuth(endpoint, cfg);
      const countRaw = await zabbixRpc<string | number>(
        endpoint,
        'host.get',
        { countOutput: true },
        auth,
      );

      return {
        ok: true,
        latencyMs: Date.now() - start,
        version,
        hostCount: Number(countRaw ?? 0),
        message: `Zabbix v${version} conectado (${countRaw} hosts).`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : 'Falha ao conectar no Zabbix.',
      };
    }
  }

  async syncHostsAndProblems(cfg: IntegrationRuntimeConfig): Promise<SyncResult> {
    if (!cfg.baseUrl) {
      throw new Error('Base URL do Zabbix não configurada.');
    }
    const endpoint = normalizeZabbixUrl(cfg.baseUrl);
    const auth = await resolveZabbixAuth(endpoint, cfg);

    const rawHosts = await zabbixRpc<ZabbixHostRaw[]>(
      endpoint,
      'host.get',
      {
        output: ['hostid', 'host', 'name', 'status'],
        selectInterfaces: ['ip', 'main', 'type'],
        selectGroups: ['name'],
      },
      auth,
    );

    const rawProblems = await zabbixRpc<ZabbixProblemRaw[]>(
      endpoint,
      'problem.get',
      {
        output: ['eventid', 'objectid', 'name', 'severity', 'clock'],
        recent: false,
      },
      auth,
    );

    const triggerIds = Array.from(new Set(rawProblems.map((p) => p.objectid).filter(Boolean)));
    const triggerHostMap = new Map<string, string>();

    if (triggerIds.length > 0) {
      const triggers = await zabbixRpc<ZabbixTriggerRaw[]>(
        endpoint,
        'trigger.get',
        {
          triggerids: triggerIds,
          output: ['triggerid'],
          selectHosts: ['hostid', 'name'],
        },
        auth,
      );
      for (const tr of triggers) {
        const firstHost = tr.hosts?.[0];
        if (firstHost?.hostid) {
          triggerHostMap.set(tr.triggerid, firstHost.hostid);
        }
      }
    }

    const worstSeverityByHost = new Map<string, MonitoringSeverity>();
    const severityRank: Record<MonitoringSeverity, number> = {
      CRITICAL: 5,
      HIGH: 4,
      MEDIUM: 3,
      LOW: 2,
      INFO: 1,
    };

    const hostById = new Map<string, ZabbixHostRaw>();
    for (const h of rawHosts) {
      hostById.set(h.hostid, h);
    }

    const events: NormalizedExternalEvent[] = [];
    for (const p of rawProblems) {
      const hostId = triggerHostMap.get(p.objectid);
      if (!hostId) continue;
      const host = hostById.get(hostId);
      const sev = mapZabbixSeverity(p.severity);
      const prevSev = worstSeverityByHost.get(hostId);
      if (!prevSev || severityRank[sev] > severityRank[prevSev]) {
        worstSeverityByHost.set(hostId, sev);
      }
      events.push({
        externalHostId: hostId,
        hostName: host?.name ?? host?.host ?? hostId,
        ipAddress: host?.interfaces?.find((i) => i.main === '1')?.ip ?? host?.interfaces?.[0]?.ip ?? null,
        externalEventId: p.eventid,
        eventKind: 'PROBLEM',
        severity: sev,
        title: p.name,
        description: `Problema sincronizado do Zabbix (Event ID: ${p.eventid}).`,
        occurredAt: p.clock ? new Date(Number(p.clock) * 1000) : new Date(),
        rawPayload: p as unknown as Record<string, unknown>,
      });
    }

    const hosts: NormalizedExternalHost[] = rawHosts.map((h) => {
      const isDisabled = h.status === '1';
      const worst = worstSeverityByHost.get(h.hostid);
      let status: ResourceStatus = 'UP';
      if (isDisabled) {
        status = 'MAINTENANCE';
      } else if (worst === 'CRITICAL' || worst === 'HIGH') {
        status = 'DOWN';
      } else if (worst === 'MEDIUM') {
        status = 'DEGRADED';
      }

      const mainIp = h.interfaces?.find((i) => i.main === '1')?.ip ?? h.interfaces?.[0]?.ip ?? null;
      return {
        externalHostId: h.hostid,
        name: h.name || h.host,
        ipAddress: mainIp,
        status,
        rawMeta: {
          host: h.host,
          groups: (h.groups ?? []).map((g) => g.name).filter(Boolean),
        },
      };
    });

    return { hosts, events };
  }

  parseWebhookPayload(payload: unknown): NormalizedExternalEvent | null {
    if (!payload || typeof payload !== 'object') return null;
    const obj = payload as Record<string, unknown>;

    const hostId = String(obj.host_id ?? obj.hostid ?? obj.host ?? obj.host_name ?? '').trim();
    const hostName = String(obj.host_name ?? obj.host ?? hostId).trim();
    if (!hostId && !hostName) return null;

    const statusText = String(obj.status ?? obj.event_value ?? '').toUpperCase();
    const isRecovery =
      statusText === 'OK' ||
      statusText === 'RESOLVED' ||
      statusText === 'RECOVERY' ||
      statusText === '0';

    return {
      externalHostId: hostId || hostName,
      hostName: hostName || hostId,
      ipAddress: obj.host_ip ? String(obj.host_ip) : obj.ip ? String(obj.ip) : null,
      externalEventId: obj.event_id ? String(obj.event_id) : null,
      eventKind: isRecovery ? 'RECOVERY' : 'PROBLEM',
      severity: mapZabbixSeverity(obj.severity as string | number | undefined),
      title: String(obj.event_name ?? obj.title ?? obj.trigger_name ?? `${hostName}: alerta Zabbix`),
      description: obj.message ? String(obj.message) : null,
      occurredAt: new Date(),
      rawPayload: obj,
    };
  }
}

export function generateZabbixMediaTypeScript(webhookUrl: string): string {
  return `// Media Type JavaScript para Zabbix (Alertas -> Tipos de mídia -> Webhook)
var params = JSON.parse(value);
var req = new HttpRequest();
req.addHeader('Content-Type: application/json');

var payload = {
  event_id: params.event_id || '',
  event_name: params.event_name || '',
  host_id: params.host_id || '',
  host_name: params.host_name || '',
  host_ip: params.host_ip || '',
  severity: params.severity || '3',
  status: params.status || 'PROBLEM',
  message: params.message || ''
};

var resp = req.post('${webhookUrl}', JSON.stringify(payload));
if (req.getStatus() < 200 || req.getStatus() >= 300) {
  throw 'Falha ao enviar webhook para NOC Hub: HTTP ' + req.getStatus() + ' ' + resp;
}
return 'OK';`;
}
