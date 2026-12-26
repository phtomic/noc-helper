import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { apiRateLimiter } from './middlewares/rateLimit';
import { requestIdMiddleware } from './middlewares/requestId';
import { adminRoutes } from './modules/admin/admin.routes';
import { aiRoutes } from './modules/ai/ai.routes';
import { auditRoutes } from './modules/audit/audit.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { integrationsRoutes } from './modules/integrations/integrations.routes';
import { webhooksRoutes } from './modules/integrations/webhooks.routes';
import { eventsRoutes } from './modules/network/events.routes';
import { monitoringRoutes } from './modules/network/monitoring.routes';
import { networkRoutes } from './modules/network/network.routes';
import { organizationsRoutes } from './modules/organizations/organizations.routes';
import { rfoRoutes } from './modules/rfo/rfo.routes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      customProps: (req) => ({ requestId: req.requestId }),
      autoLogging: env.NODE_ENV !== 'test',
    }),
  );

  app.use(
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

  app.use(
    cors((req, callback) => {
      const origin = req.header('origin');
      const host = req.get('host');
      const sameOrigin = origin && host && (origin === `${req.protocol}://${host}` || origin === `https://${host}` || origin === `http://${host}`);

      if (!origin || sameOrigin || env.corsOriginsList.includes('*') || env.corsOriginsList.includes(origin)) {
        return callback(null, {
          origin: true,
          credentials: true,
          exposedHeaders: ['Content-Disposition'],
        });
      }

      return callback(new Error('Origem não permitida pela política CORS.'));
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/v1/health', async (_req, res) => {
    let dbStatus: 'connected' | 'disconnected' = 'disconnected';
    try {
      await Promise.race([
        prisma.$queryRaw`SELECT 1`,
        new Promise((_resolve, reject) => setTimeout(() => reject(new Error('DB_TIMEOUT')), 2000)),
      ]);
      dbStatus = 'connected';
    } catch {
      dbStatus = 'disconnected';
    }

    res.status(dbStatus === 'connected' ? 200 : 503).json({
      data: {
        status: dbStatus === 'connected' ? 'ok' : 'degraded',
        database: dbStatus,
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        phase: 6,
      },
    });
  });

  app.use('/api/v1/webhooks', webhooksRoutes);
  app.use('/api/v1', apiRateLimiter);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/organizations', organizationsRoutes);
  app.use('/api/v1/audit-logs', auditRoutes);
  app.use('/api/v1/admin', adminRoutes);
  app.use('/api/v1/ai', aiRoutes);
  app.use('/api/v1/network', networkRoutes);
  app.use('/api/v1/monitoring', monitoringRoutes);
  app.use('/api/v1/events', eventsRoutes);
  app.use('/api/v1/integrations', integrationsRoutes);
  app.use('/api/v1/rfos', rfoRoutes);

  // Serve o frontend React/PWA na mesma porta da API apenas quando não houver SPA_PORT dedicada
  if (env.SERVE_FRONTEND_DIR && (!env.SPA_PORT || env.SPA_PORT === env.PORT)) {
    const frontendDir = path.resolve(env.SERVE_FRONTEND_DIR);
    const indexHtmlPath = path.join(frontendDir, 'index.html');

    if (fs.existsSync(indexHtmlPath)) {
      app.get('/sw.js', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(frontendDir, 'sw.js'));
      });

      app.use(express.static(frontendDir, { index: false, maxAge: '7d' }));

      app.use((req, res, next) => {
        if (req.method === 'GET' && !req.path.startsWith('/api/')) {
          res.sendFile(indexHtmlPath);
          return;
        }
        next();
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
