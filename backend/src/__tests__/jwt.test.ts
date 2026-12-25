import { beforeAll, describe, expect, it } from 'vitest';

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test?schema=public';
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-32-characters-123456';
  process.env.ENCRYPTION_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
});

describe('jwt helpers', () => {
  it('assina e valida access token com claims corretos', async () => {
    const { signAccessToken, verifyAccessToken } = await import('../shared/jwt');
    const token = signAccessToken({
      sub: 'user-123',
      orgId: 'org-456',
      role: 'ANALYST_N2',
      isSuperAdmin: false,
    });

    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe('user-123');
    expect(payload.orgId).toBe('org-456');
    expect(payload.role).toBe('ANALYST_N2');
    expect(payload.isSuperAdmin).toBe(false);
    expect(payload.jti).toBeTruthy();
  });

  it('rejeita token inválido', async () => {
    const { verifyAccessToken } = await import('../shared/jwt');
    expect(() => verifyAccessToken('invalid.jwt.token')).toThrow();
  });
});
