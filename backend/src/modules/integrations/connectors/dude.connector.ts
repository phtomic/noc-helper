import type {
  ConnectorTestResult,
  IntegrationRuntimeConfig,
  MonitoringConnector,
  NormalizedExternalEvent,
  SyncResult,
} from '../integrations.types';

export class DudeConnector implements MonitoringConnector {
  async testConnection(_cfg: IntegrationRuntimeConfig): Promise<ConnectorTestResult> {
    return {
      ok: true,
      latencyMs: 0,
      message:
        'MikroTik The Dude opera em modo Webhook Push (RouterOS v7 não expõe API REST /rest/dude). Use o script /tool fetch gerado na interface.',
    };
  }

  async syncHostsAndProblems(_cfg: IntegrationRuntimeConfig): Promise<SyncResult> {
    return { hosts: [], events: [] };
  }

  parseWebhookPayload(payload: unknown): NormalizedExternalEvent | null {
    if (!payload || typeof payload !== 'object') return null;
    const obj = payload as Record<string, unknown>;

    const device = String(obj.device ?? obj.name ?? '').trim();
    if (!device) return null;

    const ip = obj.ip ? String(obj.ip).trim() : null;
    const service = obj.service ? String(obj.service).trim() : 'ping';
    const rawStatus = String(obj.status ?? 'down').trim().toLowerCase();
    const problem = obj.problem ? String(obj.problem).trim() : null;

    const isRecovery = rawStatus === 'up' || rawStatus === 'ok' || rawStatus === 'recovered';
    const isDegraded = rawStatus === 'partial' || rawStatus === 'unstable' || rawStatus === 'acked';

    return {
      externalHostId: device,
      hostName: device,
      ipAddress: ip,
      externalEventId: `${device}:${service}`,
      eventKind: isRecovery ? 'RECOVERY' : 'PROBLEM',
      severity: isRecovery ? 'INFO' : isDegraded ? 'MEDIUM' : 'CRITICAL',
      title: isRecovery
        ? `[The Dude] ${device} (${service}) recuperado`
        : `[The Dude] ${device} (${service}) ${rawStatus}`,
      description: problem || `Notificação recebida do The Dude para serviço ${service}.`,
      occurredAt: new Date(),
      rawPayload: obj,
    };
  }
}

export function generateDudeRouterOsScript(webhookUrl: string): string {
  return `# MikroTik The Dude -> Notifications -> Execute on Server
# Cole o comando abaixo na notificação (funciona em RouterOS v6/v7):

/tool fetch http-method=post http-header-field="Content-Type:application/json" \\
  url="${webhookUrl}" \\
  http-data="{\\"device\\":\\"[Device.Name]\\",\\"ip\\":\\"[Device.FirstAddress]\\",\\"service\\":\\"[Service.Name]\\",\\"status\\":\\"[Service.Status]\\",\\"problem\\":\\"[Service.ProblemDescription]\\",\\"time\\":\\"[TimeAndDate]\\"}" \\
  keep-result=no`;
}

export interface ParsedCsvHost {
  externalHostId: string;
  name: string;
  ipAddress: string | null;
}

/**
 * Faz parse simples de CSV com dispositivos do The Dude (ex: "name,ip" ou sem cabeçalho).
 */
export function parseDudeCsvImport(csvText: string): ParsedCsvHost[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const results: ParsedCsvHost[] = [];
  for (let i = 0; i < lines.length; i++) {
    const separator = lines[i].includes(';') ? ';' : ',';
    const cols = lines[i].split(separator).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length === 0 || !cols[0]) continue;

    // Ignora cabeçalho comum
    if (i === 0 && /^(name|nome|device|host)$/i.test(cols[0])) {
      continue;
    }

    const name = cols[0].slice(0, 180);
    const ipAddress = cols[1] ? cols[1].slice(0, 45) : null;
    results.push({
      externalHostId: name,
      name,
      ipAddress,
    });
  }
  return results;
}
