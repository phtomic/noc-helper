import type { MonitoringSeverity, ResourceStatus } from '@prisma/client';
import type {
  ConnectorTestResult,
  IntegrationRuntimeConfig,
  MonitoringConnector,
  NormalizedExternalEvent,
  NormalizedExternalHost,
  SyncResult,
} from '../integrations.types';

function getByDotPath(obj: Record<string, unknown>, path: string | undefined): unknown {
  if (!path) return undefined;
  const parts = path.split('.').map((p) => p.trim()).filter(Boolean);
  let current: unknown = obj;
  for (const part of parts) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function firstNonEmpty(values: unknown[]): string | null {
  for (const v of values) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      return String(v).trim();
    }
  }
  return null;
}

function normalizeMonstaStatus(raw: string | null): { kind: 'PROBLEM' | 'RECOVERY'; status: ResourceStatus } {
  const s = (raw ?? '').toLowerCase();
  if (/(up|ok|online|normal|resolv|recover|restaurad)/.test(s)) {
    return { kind: 'RECOVERY', status: 'UP' };
  }
  if (/(warn|degrad|alerta|high latency|lat[eê]ncia)/.test(s)) {
    return { kind: 'PROBLEM', status: 'DEGRADED' };
  }
  return { kind: 'PROBLEM', status: 'DOWN' };
}

function normalizeMonstaSeverity(raw: string | null, fallback: ResourceStatus): MonitoringSeverity {
  const s = (raw ?? '').toLowerCase();
  if (/(crit|fatal|desastre|emergency|down)/.test(s)) return 'CRITICAL';
  if (/(high|alto|alta|error|erro)/.test(s)) return 'HIGH';
  if (/(med|warn|aviso|degrad)/.test(s)) return 'MEDIUM';
  if (/(low|baixo|baixa|info)/.test(s)) return 'LOW';
  return fallback === 'DOWN' ? 'CRITICAL' : fallback === 'DEGRADED' ? 'MEDIUM' : 'INFO';
}

function buildRestHeaders(cfg: IntegrationRuntimeConfig): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = cfg.credentials.apiToken;
  if (token) {
    const headerName = cfg.credentials.authHeaderName?.trim() || 'Authorization';
    headers[headerName] =
      headerName.toLowerCase() === 'authorization' && !token.toLowerCase().startsWith('bearer ')
        ? `Bearer ${token}`
        : token;
  }
  return headers;
}

export class MonstaConnector implements MonitoringConnector {
  async testConnection(cfg: IntegrationRuntimeConfig): Promise<ConnectorTestResult> {
    const start = Date.now();
    // Modo somente Webhook (sem Base URL REST)
    if (!cfg.baseUrl) {
      return {
        ok: true,
        latencyMs: 0,
        message: 'Modo Webhook ativo. Configure o envio de alertas no Monsta usando a URL de webhook.',
      };
    }

    try {
      const hostsPath = String(cfg.config.hostsPath ?? '/api/devices');
      const url = `${cfg.baseUrl.replace(/\/+$/, '')}${hostsPath.startsWith('/') ? hostsPath : `/${hostsPath}`}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: buildRestHeaders(cfg),
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - start,
          error: `Endpoint Monsta retornou HTTP ${res.status} ${res.statusText} (${url})`,
        };
      }

      const json = (await res.json()) as unknown;
      const list = Array.isArray(json)
        ? json
        : Array.isArray((json as { data?: unknown }).data)
          ? (json as { data: unknown[] }).data
          : [];

      return {
        ok: true,
        latencyMs: Date.now() - start,
        hostCount: list.length,
        message: `Endpoint Monsta respondeu OK (${list.length} item(ns)).`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : 'Falha ao conectar no Monsta.',
      };
    }
  }

  async syncHostsAndProblems(cfg: IntegrationRuntimeConfig): Promise<SyncResult> {
    if (!cfg.baseUrl) {
      return { hosts: [], events: [] };
    }

    const hostsPath = String(cfg.config.hostsPath ?? '/api/devices');
    const url = `${cfg.baseUrl.replace(/\/+$/, '')}${hostsPath.startsWith('/') ? hostsPath : `/${hostsPath}`}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: buildRestHeaders(cfg),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      throw new Error(`Monsta API HTTP ${res.status} ${res.statusText}`);
    }

    const json = (await res.json()) as unknown;
    const rawItems = Array.isArray(json)
      ? json
      : Array.isArray((json as { data?: unknown }).data)
        ? (json as { data: unknown[] }).data
        : [];

    const hosts: NormalizedExternalHost[] = [];
    for (const item of rawItems) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = firstNonEmpty([obj.id, obj.device_id, obj.host_id, obj.host, obj.name]);
      const name = firstNonEmpty([obj.name, obj.host, obj.device, obj.hostname, id]);
      if (!id || !name) continue;
      const { status } = normalizeMonstaStatus(firstNonEmpty([obj.status, obj.state]));
      hosts.push({
        externalHostId: id,
        name,
        ipAddress: firstNonEmpty([obj.ip, obj.ip_address, obj.address, obj.host_ip]),
        status,
        rawMeta: obj,
      });
    }

    return { hosts, events: [] };
  }

  parseWebhookPayload(payload: unknown, config: Record<string, unknown>): NormalizedExternalEvent | null {
    if (!payload || typeof payload !== 'object') return null;
    const obj = payload as Record<string, unknown>;
    const mapping = (config.fieldMapping ?? {}) as Record<string, string | undefined>;

    const hostId = firstNonEmpty([
      getByDotPath(obj, mapping.externalHostId),
      obj.device_id,
      obj.host_id,
      obj.device,
      obj.host,
      obj.hostname,
      obj.name,
    ]);
    const hostName = firstNonEmpty([
      getByDotPath(obj, mapping.hostName),
      obj.device_name,
      obj.device,
      obj.host_name,
      obj.host,
      obj.hostname,
      obj.name,
      hostId,
    ]);

    if (!hostId && !hostName) return null;

    const rawStatus = firstNonEmpty([
      getByDotPath(obj, mapping.status),
      obj.status,
      obj.state,
      obj.event_type,
      obj.type,
    ]);
    const { kind, status } = normalizeMonstaStatus(rawStatus);

    const rawSeverity = firstNonEmpty([
      getByDotPath(obj, mapping.severity),
      obj.severity,
      obj.priority,
      obj.level,
    ]);

    const title =
      firstNonEmpty([
        getByDotPath(obj, mapping.title),
        obj.title,
        obj.alert,
        obj.subject,
        obj.message,
      ]) ?? `${hostName ?? hostId}: evento Monsta (${rawStatus ?? kind})`;

    return {
      externalHostId: hostId ?? hostName!,
      hostName: hostName ?? hostId!,
      ipAddress: firstNonEmpty([
        getByDotPath(obj, mapping.ipAddress),
        obj.ip,
        obj.ip_address,
        obj.address,
      ]),
      externalEventId: firstNonEmpty([
        getByDotPath(obj, mapping.externalEventId),
        obj.event_id,
        obj.alert_id,
        obj.id,
      ]),
      eventKind: kind,
      severity: normalizeMonstaSeverity(rawSeverity, status),
      title,
      description: firstNonEmpty([obj.description, obj.details, obj.message]),
      occurredAt: new Date(),
      rawPayload: obj,
    };
  }
}

export function generateMonstaWebhookExample(webhookUrl: string): string {
  return `# Configure este webhook nas notificações do Monsta
# Método: POST
# URL: ${webhookUrl}
# Header: Content-Type: application/json

curl -X POST "${webhookUrl}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "event_id": "mst-1001",
    "device_id": "router-borda-01",
    "device": "Borda BGP Principal",
    "ip": "10.0.0.1",
    "status": "down",
    "severity": "critical",
    "title": "Perda total de comunicação ICMP",
    "description": "Dispositivo sem resposta há 3 minutos."
  }'`;
}
