import http from 'node:http';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { logger } from './config/logger';

/**
 * Cria um servidor Express dedicado para a SPA/PWA que faz proxy transparente
 * de /api/* para a API interna (127.0.0.1:<apiPort>), sem buffering (suporta SSE,
 * downloads de PDF, uploads multipart e cookies HttpOnly same-origin).
 */
export function createSpaApp(frontendDir: string, apiPort: number) {
  const spaApp = express();
  const resolvedDir = path.resolve(frontendDir);
  const indexHtmlPath = path.join(resolvedDir, 'index.html');

  spaApp.set('trust proxy', 1);

  spaApp.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'upgrade-insecure-requests': null,
          'img-src': ["'self'", 'data:', 'blob:', 'https:', 'http:'],
          'style-src': ["'self'", "'unsafe-inline'"],
          'connect-src': ["'self'", 'https:', 'http:'],
        },
      },
    }),
  );

  // Proxy reverso nativo sem buffering para /api/* -> API interna
  spaApp.use('/api', (req, res) => {
    const forwardHeaders: http.OutgoingHttpHeaders = {
      ...req.headers,
      host: req.headers.host ?? `127.0.0.1:${apiPort}`,
      'x-forwarded-host': req.headers.host ?? '',
      'x-forwarded-proto': req.protocol,
      'x-forwarded-for': req.headers['x-forwarded-for']
        ? `${req.headers['x-forwarded-for']}, ${req.socket.remoteAddress ?? ''}`
        : (req.socket.remoteAddress ?? ''),
    };

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: apiPort,
        path: req.originalUrl,
        method: req.method,
        headers: forwardHeaders,
      },
      (proxyRes) => {
        res.status(proxyRes.statusCode ?? 502);
        for (const [header, value] of Object.entries(proxyRes.headers)) {
          if (value !== undefined) {
            res.setHeader(header, value);
          }
        }
        proxyRes.pipe(res, { end: true });
      },
    );

    proxyReq.on('error', (err) => {
      logger.warn({ err: err.message, path: req.originalUrl }, 'Falha no proxy interno SPA -> API');
      if (!res.headersSent) {
        res.status(502).json({
          error: {
            code: 'API_PROXY_ERROR',
            message: 'Falha ao comunicar com a API interna.',
          },
        });
      } else {
        res.end();
      }
    });

    req.on('aborted', () => {
      proxyReq.destroy();
    });

    res.on('close', () => {
      if (!res.writableEnded) {
        proxyReq.destroy();
      }
    });

    req.pipe(proxyReq, { end: true });
  });

  // Service Worker sem cache HTTP agressivo
  spaApp.get('/sw.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(resolvedDir, 'sw.js'));
  });

  spaApp.use(express.static(resolvedDir, { index: false, maxAge: '7d' }));

  // Fallback SPA para rotas client-side
  spaApp.use((req, res) => {
    if (req.method === 'GET') {
      res.sendFile(indexHtmlPath);
      return;
    }
    res.status(404).end();
  });

  return spaApp;
}
