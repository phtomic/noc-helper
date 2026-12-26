import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import {
  startIntegrationSyncScheduler,
  stopIntegrationSyncScheduler,
} from './modules/integrations/integrations.scheduler';
import {
  startLocalMonitorScheduler,
  stopLocalMonitorScheduler,
} from './modules/network/localMonitor.scheduler';
import { createSpaApp } from './spaServer';

const app = createApp();

const apiServer: Server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'API NOC iniciada');
  startLocalMonitorScheduler();
  startIntegrationSyncScheduler();
});

let spaServer: Server | null = null;

if (env.SERVE_FRONTEND_DIR && env.SPA_PORT && env.SPA_PORT !== env.PORT) {
  const indexHtml = path.join(path.resolve(env.SERVE_FRONTEND_DIR), 'index.html');
  if (fs.existsSync(indexHtml)) {
    const spaApp = createSpaApp(env.SERVE_FRONTEND_DIR, env.PORT);
    spaServer = spaApp.listen(env.SPA_PORT, () => {
      logger.info(
        { spaPort: env.SPA_PORT, proxyApiPort: env.PORT },
        'Frontend SPA/PWA iniciado em porta dedicada',
      );
    });
  } else {
    logger.warn(
      { dir: env.SERVE_FRONTEND_DIR },
      'SERVE_FRONTEND_DIR configurado, mas index.html não foi encontrado',
    );
  }
}

async function shutdown(signal: string) {
  logger.info({ signal }, 'Encerrando servidor...');
  stopLocalMonitorScheduler();
  stopIntegrationSyncScheduler();

  const closeServer = (srv: Server | null) =>
    new Promise<void>((resolve) => {
      if (!srv) return resolve();
      srv.close(() => resolve());
    });

  Promise.all([closeServer(apiServer), closeServer(spaServer)])
    .then(async () => {
      await prisma.$disconnect();
      process.exit(0);
    })
    .catch(() => process.exit(1));

  setTimeout(() => {
    logger.error('Timeout no shutdown gracioso, encerrando à força.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
