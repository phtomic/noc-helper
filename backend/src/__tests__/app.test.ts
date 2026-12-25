import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test?schema=public';
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-32-characters-123456';
  process.env.ENCRYPTION_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
});

describe('express app routes', () => {
  it('retorna 401 padronizado em /api/v1/auth/me sem token', { timeout: 15_000 }, async () => {
    const { createApp } = await import('../app');
    const app = createApp();

    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_MISSING');
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('retorna 404 padronizado em rota inexistente', async () => {
    const { createApp } = await import('../app');
    const app = createApp();

    const res = await request(app).get('/api/v1/nao-existe');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
    expect(res.body.error.requestId).toBeTruthy();
  });
});
