import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { syncIntegration } from './integrations.service';

const TICK_INTERVAL_MS = 30_000;

let syncTimer: NodeJS.Timeout | null = null;
let running = false;

async function runIntegrationSyncTick(): Promise<void> {
  if (running) return;
  running = true;

  try {
    const integrations = await prisma.monitoringIntegration.findMany({
      where: {
        isActive: true,
        type: { in: ['ZABBIX', 'MONSTA'] },
        baseUrl: { not: null },
        organization: { isActive: true, deletedAt: null },
      },
      select: {
        id: true,
        organizationId: true,
        syncIntervalSec: true,
        lastSyncAt: true,
      },
    });

    const now = Date.now();
    const due = integrations.filter((i) => {
      if (!i.lastSyncAt) return true;
      return now - i.lastSyncAt.getTime() >= i.syncIntervalSec * 1000;
    });

    for (const item of due) {
      await syncIntegration(item.organizationId, item.id).catch((err) => {
        logger.debug(
          { integrationId: item.id, err: err instanceof Error ? err.message : 'sync_error' },
          'Falha no ciclo de sincronização de integração',
        );
      });
    }
  } catch (err) {
    logger.debug(
      { err: err instanceof Error ? err.message : 'db_error' },
      'Scheduler de integrações aguardando banco',
    );
  } finally {
    running = false;
  }
}

export function startIntegrationSyncScheduler(): void {
  if (env.NODE_ENV === 'test' || !env.ENABLE_INTEGRATION_SYNC_SCHEDULER) {
    return;
  }
  if (syncTimer) return;

  syncTimer = setInterval(() => void runIntegrationSyncTick(), TICK_INTERVAL_MS);
  syncTimer.unref?.();

  logger.info({ intervalMs: TICK_INTERVAL_MS }, 'Scheduler de integrações externas iniciado');
}

export function stopIntegrationSyncScheduler(): void {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
}
