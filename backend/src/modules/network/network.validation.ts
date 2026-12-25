import net from 'node:net';
import { BadRequestError } from '../../shared/errors';

const HOSTNAME_REGEX =
  /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/**
 * Valida estritamente IPv4, IPv6 ou hostname RFC para impedir command/flag injection.
 */
export function isValidTargetHost(rawTarget: string): boolean {
  const target = rawTarget.trim();
  if (!target || target.length > 253 || target.startsWith('-')) {
    return false;
  }
  if (net.isIP(target) !== 0) {
    return true;
  }
  return HOSTNAME_REGEX.test(target);
}

export function assertValidTargetHost(rawTarget: string): string {
  const target = rawTarget.trim();
  if (!isValidTargetHost(target)) {
    throw new BadRequestError(
      'Alvo inválido. Informe um IPv4, IPv6 ou hostname válido (sem espaços ou caracteres especiais).',
      'INVALID_NETWORK_TARGET',
    );
  }
  return target;
}
