import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSpaApp } from '../spaServer';

let tmpDir: string;
let mockApiServer: http.Server;
let mockApiPort: number;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test?schema=public';
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-32-characters-123456';
  process.env.ENCRYPTION_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'noc-spa-'));
  await fs.writeFile(path.join(tmpDir, 'index.html'), '<html><body>NOC_SPA_OK</body></html>', 'utf8');
  await fs.writeFile(path.join(tmpDir, 'sw.js'), '// service-worker', 'utf8');

  mockApiServer = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="teste-rfo.pdf"');
    res.setHeader('Set-Cookie', 'noc_refresh_token=abc; HttpOnly; Path=/api/v1/auth');
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ok: true,
        url: req.url,
        method: req.method,
      }),
    );
  });

  await new Promise<void>((resolve) => mockApiServer.listen(0, '127.0.0.1', () => resolve()));
  mockApiPort = (mockApiServer.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise<void>((resolve) => mockApiServer.close(() => resolve()));
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('spaServer (porta dedicada + proxy interno)', () => {
  it('serve index.html para / e rotas client-side (/mapa)', async () => {
    const app = createSpaApp(tmpDir, mockApiPort);

    const rootRes = await request(app).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.text).toContain('NOC_SPA_OK');

    const routeRes = await request(app).get('/mapa');
    expect(routeRes.status).toBe(200);
    expect(routeRes.text).toContain('NOC_SPA_OK');
  });

  it('serve /sw.js com Cache-Control: no-cache', async () => {
    const app = createSpaApp(tmpDir, mockApiPort);
    const swRes = await request(app).get('/sw.js');
    expect(swRes.status).toBe(200);
    expect(swRes.headers['cache-control']).toBe('no-cache');
  });

  it('faz proxy transparente de /api/* preservando headers, cookies e body JSON', async () => {
    const app = createSpaApp(tmpDir, mockApiPort);
    const apiRes = await request(app).get('/api/v1/ping-test?foo=bar');

    expect(apiRes.status).toBe(200);
    expect(apiRes.body).toEqual({
      ok: true,
      url: '/api/v1/ping-test?foo=bar',
      method: 'GET',
    });
    expect(apiRes.headers['content-disposition']).toBe('attachment; filename="teste-rfo.pdf"');
    expect(apiRes.headers['set-cookie']?.[0]).toContain('noc_refresh_token=abc');
  });
});
