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

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'API NOC iniciada');
  startLocalMonitorScheduler();
  startIntegrationSyncScheduler();
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Encerrando servidor...');
  stopLocalMonitorScheduler();
  stopIntegrationSyncScheduler();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });

  setTimeout(() => {
    logger.error('Timeout no shutdown gracioso, encerrando à força.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
