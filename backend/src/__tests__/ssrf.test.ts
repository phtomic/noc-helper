import { describe, expect, it } from 'vitest';
import { assertSafeOutboundUrl, isBlockedIp } from '../shared/ssrf';

describe('ssrf guard', () => {
  it('bloqueia sempre link-local / cloud metadata mesmo com allowPrivate=true', async () => {
    expect(isBlockedIp('169.254.169.254', true)).toBe(true);
    expect(isBlockedIp('169.254.10.2', false)).toBe(true);
    expect(isBlockedIp('fe80::1', true)).toBe(true);
    await expect(
      assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data', { allowPrivate: true }),
    ).rejects.toThrow();
    await expect(
      assertSafeOutboundUrl('http://metadata.google.internal/computeMetadata/v1/', { allowPrivate: true }),
    ).rejects.toThrow();
  });

  it('bloqueia IPs privados e loopback quando allowPrivate=false', async () => {
    expect(isBlockedIp('127.0.0.1', false)).toBe(true);
    expect(isBlockedIp('10.0.0.1', false)).toBe(true);
    expect(isBlockedIp('172.16.5.4', false)).toBe(true);
    expect(isBlockedIp('192.168.1.50', false)).toBe(true);
    expect(isBlockedIp('100.64.0.1', false)).toBe(true);
    expect(isBlockedIp('::1', false)).toBe(true);
    expect(isBlockedIp('::ffff:127.0.0.1', false)).toBe(true);
    expect(isBlockedIp('8.8.8.8', false)).toBe(false);

    await expect(
      assertSafeOutboundUrl('http://192.168.1.10:11434', { allowPrivate: false }),
    ).rejects.toThrow();
    await expect(
      assertSafeOutboundUrl('http://localhost:11434', { allowPrivate: false }),
    ).rejects.toThrow();
  });

  it('permite localhost e LAN privada quando allowPrivate=true (Ollama local)', async () => {
    await expect(
      assertSafeOutboundUrl('http://localhost:11434', { allowPrivate: true }),
    ).resolves.toBeInstanceOf(URL);
    await expect(
      assertSafeOutboundUrl('http://10.10.20.5:11434/v1', { allowPrivate: true }),
    ).resolves.toBeInstanceOf(URL);
  });

  it('rejeita esquemas diferentes de http/https', async () => {
    await expect(assertSafeOutboundUrl('file:///etc/passwd', { allowPrivate: true })).rejects.toThrow();
    await expect(assertSafeOutboundUrl('ftp://example.com', { allowPrivate: false })).rejects.toThrow();
  });
});
