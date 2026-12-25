import express from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test?schema=public';
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-32-characters-123456';
  process.env.ENCRYPTION_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
});

describe('security route guards', () => {
  it('bloqueia todas as rotas protegidas sem Bearer token (401)', { timeout: 15_000 }, async () => {
    const { createApp } = await import('../app');
    const app = createApp();

    const protectedPaths = [
      '/api/v1/auth/me',
      '/api/v1/ai/providers',
      '/api/v1/network/map',
      '/api/v1/monitoring/events',
      '/api/v1/integrations',
      '/api/v1/rfos',
      '/api/v1/audit-logs',
      '/api/v1/admin/organizations',
    ];

    for (const p of protectedPaths) {
      const res = await request(app).get(p);
      expect(res.status, `esperado 401 em ${p}`).toBe(401);
      expect(res.body.error.code).toBe('TOKEN_MISSING');
    }
  });

  it('bloqueia usuário comum em /api/v1/admin/organizations (403 SUPER_ADMIN_REQUIRED)', async () => {
    const { createApp } = await import('../app');
    const { signAccessToken } = await import('../shared/jwt');
    const app = createApp();

    const token = signAccessToken({
      sub: 'user-common',
      orgId: 'org-1',
      role: 'OWNER',
      isSuperAdmin: false,
    });

    const res = await request(app)
      .get('/api/v1/admin/organizations')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('SUPER_ADMIN_REQUIRED');
  });

  it('requirePermission bloqueia VIEWER em ações de escrita e IA (403 PERMISSION_DENIED)', async () => {
    const { requirePermission } = await import('../middlewares/requirePermission');
    const { errorHandler } = await import('../middlewares/errorHandler');

    const mini = express();
    mini.use((req, _res, next) => {
      req.requestId = 'req_test';
      req.tenant = {
        organizationId: 'org-1',
        organizationName: 'Org Test',
        organizationSlug: 'org-test',
        role: 'VIEWER',
        isSuperAdminBypass: false,
      };
      next();
    });
    mini.post('/ai', requirePermission('ai:use'), (_req, res) => res.json({ ok: true }));
    mini.post('/rfo', requirePermission('rfo:write_draft'), (_req, res) => res.json({ ok: true }));
    mini.post('/int', requirePermission('integrations:manage'), (_req, res) => res.json({ ok: true }));
    mini.post('/net', requirePermission('network:write'), (_req, res) => res.json({ ok: true }));
    mini.use(errorHandler);

    for (const p of ['/ai', '/rfo', '/int', '/net']) {
      const res = await request(mini).post(p);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('PERMISSION_DENIED');
    }
  });

  it('rejeita webhooks inválidos e login malformado com 400 VALIDATION_ERROR', async () => {
    const { createApp } = await import('../app');
    const app = createApp();

    const badProvider = await request(app).post('/api/v1/webhooks/invalido/token-com-tamanho-ok-12345');
    expect(badProvider.status).toBe(400);
    expect(badProvider.body.error.code).toBe('VALIDATION_ERROR');

    const shortToken = await request(app).post('/api/v1/webhooks/dude/curto');
    expect(shortToken.status).toBe(400);
    expect(shortToken.body.error.code).toBe('VALIDATION_ERROR');

    const badLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nao-e-email', password: '' });
    expect(badLogin.status).toBe(400);
    expect(badLogin.body.error.code).toBe('VALIDATION_ERROR');
    expect(badLogin.body.error.requestId).toBeTruthy();
  });
});
