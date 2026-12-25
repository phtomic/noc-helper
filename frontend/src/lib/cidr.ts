export interface Ipv4CidrResult {
  version: 4;
  cidr: string;
  networkAddress: string;
  broadcastAddress: string;
  subnetMask: string;
  wildcardMask: string;
  firstUsable: string;
  lastUsable: string;
  totalAddresses: number;
  usableHosts: number;
  prefix: number;
}

export interface Ipv6CidrResult {
  version: 6;
  cidr: string;
  networkAddress: string;
  prefix: number;
  totalAddresses: string;
}

function intToIpv4(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let result = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    result = (result << 8) | n;
  }
  return result >>> 0;
}

function expandIpv6(raw: string): bigint | null {
  try {
    let ip = raw.trim().toLowerCase();
    if (!ip) return null;
    const parts = ip.split('::');
    if (parts.length > 2) return null;
    const left = parts[0] ? parts[0].split(':') : [];
    const right = parts[1] !== undefined && parts[1] !== '' ? parts[1].split(':') : [];
    const missing = parts.length === 2 ? 8 - (left.length + right.length) : 0;
    if (missing < 0 || (parts.length === 1 && left.length !== 8)) return null;
    const full = [...left, ...Array(missing).fill('0'), ...right];
    if (full.length !== 8) return null;
    let value = 0n;
    for (const seg of full) {
      if (!/^[0-9a-f]{1,4}$/.test(seg)) return null;
      value = (value << 16n) | BigInt(parseInt(seg, 16));
    }
    return value;
  } catch {
    return null;
  }
}

function formatIpv6(value: bigint): string {
  const groups: string[] = [];
  for (let i = 7; i >= 0; i--) {
    const seg = Number((value >> BigInt(i * 16)) & 0xffffn);
    groups.push(seg.toString(16));
  }
  return groups.join(':');
}

export function calculateCidr(input: string): Ipv4CidrResult | Ipv6CidrResult | { error: string } {
  const trimmed = input.trim();
  const [addr, prefixRaw] = trimmed.split('/');
  if (!addr || prefixRaw === undefined || !/^\d+$/.test(prefixRaw)) {
    return { error: 'Use o formato CIDR válido (ex: 192.168.10.0/24 ou 2804:1234::/32).' };
  }
  const prefix = Number(prefixRaw);

  if (addr.includes('.')) {
    if (prefix < 0 || prefix > 32) return { error: 'Prefixo IPv4 deve estar entre 0 e 32.' };
    const ipInt = ipv4ToInt(addr);
    if (ipInt === null) return { error: 'Endereço IPv4 inválido.' };
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const wildcard = (~mask) >>> 0;
    const network = (ipInt & mask) >>> 0;
    const broadcast = (network | wildcard) >>> 0;
    const total = Math.pow(2, 32 - prefix);
    const usable = prefix >= 31 ? total : Math.max(0, total - 2);
    const firstUsable = prefix >= 31 ? network : (network + 1) >>> 0;
    const lastUsable = prefix >= 31 ? broadcast : (broadcast - 1) >>> 0;

    return {
      version: 4,
      cidr: `${intToIpv4(network)}/${prefix}`,
      networkAddress: intToIpv4(network),
      broadcastAddress: intToIpv4(broadcast),
      subnetMask: intToIpv4(mask),
      wildcardMask: intToIpv4(wildcard),
      firstUsable: intToIpv4(firstUsable),
      lastUsable: intToIpv4(lastUsable),
      totalAddresses: total,
      usableHosts: usable,
      prefix,
    };
  }

  if (addr.includes(':')) {
    if (prefix < 0 || prefix > 128) return { error: 'Prefixo IPv6 deve estar entre 0 e 128.' };
    const ipBig = expandIpv6(addr);
    if (ipBig === null) return { error: 'Endereço IPv6 inválido.' };
    const hostBits = BigInt(128 - prefix);
    const network = (ipBig >> hostBits) << hostBits;
    const total = (1n << hostBits).toLocaleString('pt-BR');
    return {
      version: 6,
      cidr: `${formatIpv6(network)}/${prefix}`,
      networkAddress: formatIpv6(network),
      prefix,
      totalAddresses: total,
    };
  }

  return { error: 'Formato IP não reconhecido.' };
}
