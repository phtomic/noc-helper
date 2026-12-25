import dns from 'node:dns/promises';
import net from 'node:net';
import { BadRequestError } from './errors';

const BLOCKED_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inIpv4Cidr(ip: string, cidrBase: string, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(cidrBase) & mask);
}

function extractMappedIpv4(ip: string): string | null {
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    const tail = lower.slice(7);
    if (net.isIPv4(tail)) {
      return tail;
    }
  }
  return null;
}

export function isBlockedIp(rawIp: string, allowPrivate: boolean): boolean {
  const ip = rawIp.trim().toLowerCase();
  const mappedV4 = extractMappedIpv4(ip);
  const checkIp = mappedV4 ?? ip;

  if (net.isIPv4(checkIp)) {
    // Link-local / cloud metadata SEMPRE bloqueado
    if (inIpv4Cidr(checkIp, '169.254.0.0', 16)) {
      return true;
    }
    if (allowPrivate) {
      return false;
    }
    return (
      inIpv4Cidr(checkIp, '0.0.0.0', 8) ||
      inIpv4Cidr(checkIp, '10.0.0.0', 8) ||
      inIpv4Cidr(checkIp, '100.64.0.0', 10) ||
      inIpv4Cidr(checkIp, '127.0.0.0', 8) ||
      inIpv4Cidr(checkIp, '172.16.0.0', 12) ||
      inIpv4Cidr(checkIp, '192.168.0.0', 16)
    );
  }

  if (net.isIPv6(checkIp)) {
    // Link-local IPv6 e AWS IPv6 metadata SEMPRE bloqueados
    if (checkIp.startsWith('fe80:') || checkIp === 'fd00:ec2::254') {
      return true;
    }
    if (allowPrivate) {
      return false;
    }
    return (
      checkIp === '::' ||
      checkIp === '::1' ||
      checkIp.startsWith('fc') ||
      checkIp.startsWith('fd')
    );
  }

  return true;
}

export async function assertSafeOutboundUrl(
  rawUrl: string,
  options: { allowPrivate: boolean },
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BadRequestError('URL inválida.', 'INVALID_URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestError('Apenas protocolos HTTP e HTTPS são permitidos.', 'INVALID_URL_SCHEME');
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw new BadRequestError('Destino não permitido por política de segurança (SSRF).', 'SSRF_BLOCKED');
  }

  if (net.isIP(hostname) !== 0) {
    if (isBlockedIp(hostname, options.allowPrivate)) {
      throw new BadRequestError('Endereço IP não permitido por política de segurança (SSRF).', 'SSRF_BLOCKED');
    }
    return parsed;
  }

  if (!options.allowPrivate) {
    if (hostname === 'localhost' || hostname.endsWith('.local')) {
      throw new BadRequestError(
        'Hosts locais não são permitidos neste ambiente (ALLOW_LOCAL_LLM_URLS=false).',
        'SSRF_BLOCKED',
      );
    }

    try {
      const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
      if (addresses.length === 0) {
        throw new BadRequestError('Não foi possível resolver o host informado.', 'DNS_RESOLUTION_FAILED');
      }
      for (const addr of addresses) {
        if (isBlockedIp(addr.address, false)) {
          throw new BadRequestError('O host resolve para um endereço IP interno não permitido.', 'SSRF_BLOCKED');
        }
      }
    } catch (err) {
      if (err instanceof BadRequestError) throw err;
      throw new BadRequestError('Não foi possível resolver o host informado.', 'DNS_RESOLUTION_FAILED');
    }
  }

  return parsed;
}
