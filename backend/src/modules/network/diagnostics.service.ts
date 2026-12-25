import { execFile } from 'node:child_process';
import dns from 'node:dns/promises';
import net from 'node:net';
import { promisify } from 'node:util';
import { env } from '../../config/env';
import { BadRequestError } from '../../shared/errors';
import { assertSafeOutboundUrl } from '../../shared/ssrf';
import { assertValidTargetHost } from './network.validation';

const execFileAsync = promisify(execFile);

export interface PingResult {
  target: string;
  alive: boolean;
  sent: number;
  received: number;
  packetLossPct: number;
  minMs: number | null;
  avgMs: number | null;
  maxMs: number | null;
  rawOutput: string;
}

export interface TracerouteResult {
  target: string;
  rawOutput: string;
  durationMs: number;
}

export interface TcpCheckResult {
  target: string;
  port: number;
  open: boolean;
  latencyMs: number | null;
  error?: string;
}

export interface HttpCheckResult {
  url: string;
  ok: boolean;
  statusCode: number | null;
  expectedStatus: number;
  latencyMs: number;
  error?: string;
}

export type DnsRecordType = 'A' | 'AAAA' | 'CNAME' | 'MX' | 'TXT' | 'NS' | 'PTR';

export interface DnsLookupResult {
  host: string;
  recordType: DnsRecordType;
  records: unknown[];
}

const rdapCache = new Map<string, { expiresAt: number; data: unknown }>();

/**
 * Faz parse de saída de ping (Windows PT-BR/EN e Linux iputils-ping).
 */
export function parsePingOutput(stdout: string, isWindows: boolean): Omit<PingResult, 'target' | 'rawOutput'> {
  let sent = 0;
  let received = 0;
  let packetLossPct = 100;
  let minMs: number | null = null;
  let avgMs: number | null = null;
  let maxMs: number | null = null;

  if (isWindows) {
    // EN: Packets: Sent = 4, Received = 4, Lost = 0 (0% loss)
    // PT: Pacotes: Enviados = 4, Recebidos = 4, Perdidos = 0 (0% de perda)
    const pktMatch =
      /(?:Sent|Enviados)\s*=\s*(\d+).*?(?:Received|Recebidos)\s*=\s*(\d+).*?\((\d+)%/i.exec(stdout);
    if (pktMatch) {
      sent = Number(pktMatch[1]);
      received = Number(pktMatch[2]);
      packetLossPct = Number(pktMatch[3]);
    }

    // EN: Minimum = 1ms, Maximum = 3ms, Average = 2ms
    // PT: Mínimo = 1ms, Máximo = 3ms, Média = 2ms
    const rttMatch =
      /(?:Minimum|M[ií]nimo)\s*=\s*(\d+)\s*ms.*?(?:Maximum|M[aá]ximo)\s*=\s*(\d+)\s*ms.*?(?:Average|M[eé]dia)\s*=\s*(\d+)\s*ms/i.exec(
        stdout,
      );
    if (rttMatch) {
      minMs = Number(rttMatch[1]);
      maxMs = Number(rttMatch[2]);
      avgMs = Number(rttMatch[3]);
    }
  } else {
    // Linux: 4 packets transmitted, 4 received, 0% packet loss, time 3004ms
    const pktMatch = /(\d+)\s+packets transmitted,\s+(\d+)\s+(?:packets\s+)?received.*?(\d+(?:\.\d+)?)%\s+packet loss/i.exec(
      stdout,
    );
    if (pktMatch) {
      sent = Number(pktMatch[1]);
      received = Number(pktMatch[2]);
      packetLossPct = Number(pktMatch[3]);
    }

    // Linux: rtt min/avg/max/mdev = 1.234/2.345/3.456/0.567 ms
    const rttMatch = /=\s*([\d.]+)\/([\d.]+)\/([\d.]+)/.exec(stdout);
    if (rttMatch) {
      minMs = Number(rttMatch[1]);
      avgMs = Number(rttMatch[2]);
      maxMs = Number(rttMatch[3]);
    }
  }

  const alive = received > 0 && packetLossPct < 100;
  return {
    alive,
    sent,
    received,
    packetLossPct,
    minMs,
    avgMs,
    maxMs,
  };
}

export async function runPing(rawTarget: string, count = 4, timeoutMs = 3000): Promise<PingResult> {
  const target = assertValidTargetHost(rawTarget);
  const safeCount = Math.min(Math.max(Math.round(count), 1), 10);
  const safeTimeout = Math.min(Math.max(Math.round(timeoutMs), 500), 10_000);
  const isWindows = process.platform === 'win32';

  const args = isWindows
    ? ['-n', String(safeCount), '-w', String(safeTimeout), target]
    : ['-c', String(safeCount), '-W', String(Math.max(1, Math.ceil(safeTimeout / 1000))), target];

  let rawOutput = '';
  try {
    const { stdout, stderr } = await execFileAsync('ping', args, {
      timeout: safeCount * safeTimeout + 5000,
      windowsHide: true,
    });
    rawOutput = `${stdout}${stderr}`.trim();
  } catch (err) {
    const execErr = err as { stdout?: string; stderr?: string; message?: string };
    rawOutput = `${execErr.stdout ?? ''}${execErr.stderr ?? ''}`.trim() || execErr.message || 'Falha ao executar ping.';
  }

  const parsed = parsePingOutput(rawOutput, isWindows);
  return {
    target,
    ...parsed,
    rawOutput,
  };
}

export async function runTraceroute(rawTarget: string, maxHops = 20): Promise<TracerouteResult> {
  const target = assertValidTargetHost(rawTarget);
  const safeHops = Math.min(Math.max(Math.round(maxHops), 1), 30);
  const isWindows = process.platform === 'win32';
  const start = Date.now();

  const cmd = isWindows ? 'tracert' : 'traceroute';
  const args = isWindows
    ? ['-d', '-h', String(safeHops), '-w', '1500', target]
    : ['-n', '-m', String(safeHops), '-w', '2', target];

  let rawOutput = '';
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      timeout: 18_000,
      windowsHide: true,
    });
    rawOutput = `${stdout}${stderr}`.trim();
  } catch (err) {
    const execErr = err as { stdout?: string; stderr?: string; message?: string };
    rawOutput =
      `${execErr.stdout ?? ''}${execErr.stderr ?? ''}`.trim() ||
      execErr.message ||
      `Falha ao executar ${cmd}.`;
  }

  return {
    target,
    rawOutput,
    durationMs: Date.now() - start,
  };
}

export async function runTcpCheck(rawTarget: string, port: number, timeoutMs = 3000): Promise<TcpCheckResult> {
  const target = assertValidTargetHost(rawTarget);
  const safePort = Math.round(port);
  if (safePort < 1 || safePort > 65535) {
    throw new BadRequestError('Porta TCP inválida (use 1 a 65535).', 'INVALID_PORT');
  }
  const safeTimeout = Math.min(Math.max(Math.round(timeoutMs), 500), 10_000);

  const start = Date.now();
  return new Promise<TcpCheckResult>((resolve) => {
    const socket = net.createConnection({ host: target, port: safePort });
    let finished = false;

    const done = (result: TcpCheckResult) => {
      if (finished) return;
      finished = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(safeTimeout);

    socket.on('connect', () => {
      done({
        target,
        port: safePort,
        open: true,
        latencyMs: Date.now() - start,
      });
    });

    socket.on('timeout', () => {
      done({
        target,
        port: safePort,
        open: false,
        latencyMs: null,
        error: `Timeout após ${safeTimeout}ms`,
      });
    });

    socket.on('error', (err) => {
      done({
        target,
        port: safePort,
        open: false,
        latencyMs: null,
        error: err.message,
      });
    });
  });
}

export async function runHttpCheck(
  rawUrl: string,
  expectedStatus = 200,
  timeoutMs = 5000,
): Promise<HttpCheckResult> {
  const safeUrl = await assertSafeOutboundUrl(rawUrl, {
    allowPrivate: env.ALLOW_PRIVATE_NETWORK_TARGETS,
  });

  const safeTimeout = Math.min(Math.max(Math.round(timeoutMs), 1000), 15_000);
  const start = Date.now();

  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(safeTimeout),
    });
    const latencyMs = Date.now() - start;
    const ok = res.status === expectedStatus;
    return {
      url: safeUrl.toString(),
      ok,
      statusCode: res.status,
      expectedStatus,
      latencyMs,
      ...(ok ? {} : { error: `Status recebido ${res.status}, esperado ${expectedStatus}.` }),
    };
  } catch (err) {
    return {
      url: safeUrl.toString(),
      ok: false,
      statusCode: null,
      expectedStatus,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Falha na requisição HTTP.',
    };
  }
}

export async function runDnsLookup(rawHost: string, recordType: DnsRecordType): Promise<DnsLookupResult> {
  const host = assertValidTargetHost(rawHost);

  let records: unknown[] = [];
  try {
    switch (recordType) {
      case 'A':
        records = await dns.resolve4(host);
        break;
      case 'AAAA':
        records = await dns.resolve6(host);
        break;
      case 'CNAME':
        records = await dns.resolveCname(host);
        break;
      case 'MX':
        records = await dns.resolveMx(host);
        break;
      case 'TXT':
        records = (await dns.resolveTxt(host)).map((parts) => parts.join(''));
        break;
      case 'NS':
        records = await dns.resolveNs(host);
        break;
      case 'PTR':
        records = await dns.reverse(host);
        break;
    }
  } catch (err) {
    const dnsErr = err as { code?: string; message?: string };
    if (dnsErr.code === 'ENODATA' || dnsErr.code === 'ENOTFOUND' || dnsErr.code === 'NXDOMAIN') {
      records = [];
    } else {
      throw new BadRequestError(`Falha no lookup DNS: ${dnsErr.code ?? dnsErr.message}`, 'DNS_LOOKUP_FAILED');
    }
  }

  return { host, recordType, records };
}

export async function runRdapLookup(rawQuery: string) {
  const query = assertValidTargetHost(rawQuery);
  const cacheKey = query.toLowerCase();
  const cached = rdapCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const isAsn = /^AS\d+$/i.test(query);
  let data: unknown;

  try {
    if (isAsn) {
      const res = await fetch(
        `https://stat.ripe.net/data/as-overview/data.json?resource=${encodeURIComponent(query.toUpperCase())}`,
        { signal: AbortSignal.timeout(8000) },
      );
      if (!res.ok) {
        throw new Error(`RIPEstat retornou HTTP ${res.status}`);
      }
      const json = (await res.json()) as { data?: unknown };
      data = { query: query.toUpperCase(), type: 'ASN', overview: json.data ?? json };
    } else {
      const res = await fetch(
        `https://stat.ripe.net/data/network-info/data.json?resource=${encodeURIComponent(query)}`,
        { signal: AbortSignal.timeout(8000) },
      );
      if (!res.ok) {
        throw new Error(`RIPEstat retornou HTTP ${res.status}`);
      }
      const json = (await res.json()) as { data?: { asns?: string[]; prefix?: string } };
      let asOverview: unknown = null;
      const firstAsn = json.data?.asns?.[0];
      if (firstAsn) {
        try {
          const asnRes = await fetch(
            `https://stat.ripe.net/data/as-overview/data.json?resource=AS${encodeURIComponent(firstAsn)}`,
            { signal: AbortSignal.timeout(5000) },
          );
          if (asnRes.ok) {
            const asnJson = (await asnRes.json()) as { data?: unknown };
            asOverview = asnJson.data ?? null;
          }
        } catch {
          // opcional
        }
      }
      data = {
        query,
        type: 'IP_OR_PREFIX',
        prefix: json.data?.prefix ?? null,
        asns: json.data?.asns ?? [],
        asOverview,
      };
    }
  } catch (err) {
    throw new BadRequestError(
      err instanceof Error ? `Erro ao consultar RIPEstat: ${err.message}` : 'Erro na consulta RDAP/RIPEstat.',
      'RDAP_LOOKUP_FAILED',
    );
  }

  rdapCache.set(cacheKey, { expiresAt: Date.now() + 60_000, data });
  return data;
}
