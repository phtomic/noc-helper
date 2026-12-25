import { beforeAll, describe, expect, it } from 'vitest';

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test?schema=public';
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-32-characters-123456';
  process.env.ENCRYPTION_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
});

describe('crypto utils', () => {
  it('gera e valida hash Argon2id nativo corretamente', async () => {
    const { hashPassword, verifyPassword } = await import('../config/crypto');
    const hash = await hashPassword('SenhaForte@2026');

    expect(hash.startsWith('$argon2id$v=19$')).toBe(true);
    await expect(verifyPassword('SenhaForte@2026', hash)).resolves.toBe(true);
    await expect(verifyPassword('SenhaErrada@2026', hash)).resolves.toBe(false);
  });

  it('rejeita hash PHC malformado', async () => {
    const { verifyPassword } = await import('../config/crypto');
    await expect(verifyPassword('qualquer', 'hash-invalido')).resolves.toBe(false);
  });

  it('criptografa e descriptografa segredos com AES-256-GCM e detecta adulteração', async () => {
    const { encryptSecret, decryptSecret } = await import('../config/crypto');
    const secret = 'sk-proj-super-secret-api-key-9999';
    const encrypted = encryptSecret(secret);

    expect(encrypted).not.toContain(secret);
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(decryptSecret(encrypted)).toBe(secret);

    const parts = encrypted.split(':');
    parts[3] = Buffer.from('tampered-data').toString('base64');
    expect(() => decryptSecret(parts.join(':'))).toThrow();
  });

  it('mascara segredos sem expor o valor completo', async () => {
    const { maskSecret } = await import('../config/crypto');
    expect(maskSecret('sk-proj-abc1239f2A')).toBe('...9f2A');
    expect(maskSecret('abc')).toBe('****');
  });
});
