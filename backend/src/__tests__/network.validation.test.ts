import { describe, expect, it } from 'vitest';
import { assertValidTargetHost, isValidTargetHost } from '../modules/network/network.validation';

describe('network target validation (anti command injection)', () => {
  it('aceita IPv4, IPv6 e hostnames RFC válidos', () => {
    expect(isValidTargetHost('1.1.1.1')).toBe(true);
    expect(isValidTargetHost('192.168.10.254')).toBe(true);
    expect(isValidTargetHost('2001:4860:4860::8888')).toBe(true);
    expect(isValidTargetHost('borda-sp01.exemplo.net.br')).toBe(true);
    expect(assertValidTargetHost('  8.8.8.8  ')).toBe('8.8.8.8');
  });

  it('rejeita tentativas de command injection e flag injection', () => {
    expect(isValidTargetHost('8.8.8.8; whoami')).toBe(false);
    expect(isValidTargetHost('8.8.8.8 && calc')).toBe(false);
    expect(isValidTargetHost('8.8.8.8 | id')).toBe(false);
    expect(isValidTargetHost('$(cat /etc/passwd)')).toBe(false);
    expect(isValidTargetHost('`uname -a`')).toBe(false);
    expect(isValidTargetHost('-t')).toBe(false);
    expect(isValidTargetHost('--count=100')).toBe(false);
    expect(isValidTargetHost('')).toBe(false);
    expect(() => assertValidTargetHost('1.1.1.1; rm -rf /')).toThrow();
  });
});
