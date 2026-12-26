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
    }),
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.corsOriginsList.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origem não permitida pela política CORS.'));
      },
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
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

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
