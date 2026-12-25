import type { LocalMonitorRule, ResourceStatus } from '@prisma/client';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { sseHub } from '../../shared/sseHub';
import { runHttpCheck, runPing, runTcpCheck } from './diagnostics.service';

const TICK_INTERVAL_MS = 15_000;
const RETENTION_INTERVAL_MS = 6 * 60 * 60 * 1000;
const MAX_CONCURRENCY = 5;

let tickTimer: NodeJS.Timeout | null = null;
let retentionTimer: NodeJS.Timeout | null = null;
let tickRunning = false;

interface ProbeOutcome {
  ok: boolean;
  latencyMs: number | null;
  packetLossPct: number | null;
  error?: string;
}

async function runProbe(rule: LocalMonitorRule): Promise<ProbeOutcome> {
  if (rule.checkType === 'ICMP') {
    const result = await runPing(rule.target, 2, rule.timeoutMs);
    return {
      ok: result.alive,
      latencyMs: result.avgMs,
      packetLossPct: result.packetLossPct,
      ...(result.alive ? {} : { error: `100% perda de pacotes para ${rule.target}` }),
    };
  }

  if (rule.checkType === 'TCP') {
    const port = rule.port ?? 80;
    const result = await runTcpCheck(rule.target, port, rule.timeoutMs);
    return {
      ok: result.open,
      latencyMs: result.latencyMs,
      packetLossPct: result.open ? 0 : 100,
      ...(result.error ? { error: result.error } : {}),
    };
  }

  // HTTP
  const result = await runHttpCheck(rule.target, rule.expectedHttpStatus ?? 200, rule.timeoutMs);
  return {
    ok: result.ok,
    latencyMs: result.latencyMs,
    packetLossPct: result.ok ? 0 : 100,
    ...(result.error ? { error: result.error } : {}),
  };
}

export async function executeLocalRule(ruleId: string): Promise<{
  status: ResourceStatus;
  latencyMs: number | null;
  packetLossPct: number | null;
  error?: string;
} | null> {
  const rule = await prisma.localMonitorRule.findUnique({
    where: { id: ruleId },
    include: { resource: true },
  });

  if (!rule || rule.resource.deletedAt) {
    return null;
  }

  const outcome = await runProbe(rule);
  const now = new Date();
  const nextRunAt = new Date(now.getTime() + rule.intervalSec * 1000);

  let consecutiveFailures = outcome.ok ? 0 : rule.consecutiveFailures + 1;
  let sampleStatus: ResourceStatus = 'UP';

  if (!outcome.ok) {
    sampleStatus = consecutiveFailures >= rule.failureThreshold ? 'DOWN' : 'DEGRADED';
  } else {
    const latencyDegraded =
      rule.latencyWarnMs !== null &&
      outcome.latencyMs !== null &&
      outcome.latencyMs > rule.latencyWarnMs;
    const lossDegraded =
      rule.lossWarnPct !== null &&
      outcome.packetLossPct !== null &&
      outcome.packetLossPct > rule.lossWarnPct;
    if (latencyDegraded || lossDegraded) {
      sampleStatus = 'DEGRADED';
    }
  }

  await prisma.localMonitorRule.update({
    where: { id: rule.id },
    data: {
      consecutiveFailures,
      lastRunAt: now,
      nextRunAt,
      lastError: outcome.error ?? null,
    },
  });

  await prisma.resourceMetricSample.create({
    data: {
      organizationId: rule.organizationId,
      resourceId: rule.resourceId,
      ruleId: rule.id,
      status: sampleStatus,
      latencyMs: outcome.latencyMs,
      packetLossPct: outcome.packetLossPct,
      recordedAt: now,
    },
  });

  const previousStatus = rule.resource.status;
  // Não sobrescreve status se o recurso estiver explicitamente em manutenção
  const nextResourceStatus: ResourceStatus =
    previousStatus === 'MAINTENANCE' ? 'MAINTENANCE' : sampleStatus;

  const statusChanged = nextResourceStatus !== previousStatus;

  await prisma.networkResource.update({
    where: { id: rule.resourceId },
    data: {
      status: nextResourceStatus,
      lastCheckedAt: now,
      lastLatencyMs: outcome.latencyMs,
      lastPacketLossPct: outcome.packetLossPct,
      ...(statusChanged ? { lastStatusChangeAt: now } : {}),
    },
  });

  if (statusChanged) {
    sseHub.publishToOrg(rule.organizationId, 'resource.status_changed', {
      resourceId: rule.resourceId,
      status: nextResourceStatus,
      previousStatus,
      latencyMs: outcome.latencyMs,
      packetLossPct: outcome.packetLossPct,
      timestamp: now.toISOString(),
    });
  }

  // Abre ou resolve MonitoringEvent automaticamente (ignora se em manutenção)
  if (previousStatus !== 'MAINTENANCE') {
    if (nextResourceStatus === 'DOWN' && previousStatus !== 'DOWN') {
      const createdEvent = await prisma.monitoringEvent.create({
        data: {
          organizationId: rule.organizationId,
          resourceId: rule.resourceId,
          severity: 'CRITICAL',
          status: 'ACTIVE',
          title: `${rule.resource.name} indisponível (${rule.checkType})`,
          description: outcome.error ?? `Alvo ${rule.target} falhou ${consecutiveFailures}x consecutivas.`,
          startedAt: now,
        },
      });
      sseHub.publishToOrg(rule.organizationId, 'monitoring.event_created', {
        eventId: createdEvent.id,
        resourceId: rule.resourceId,
        severity: createdEvent.severity,
        title: createdEvent.title,
      });
    } else if (nextResourceStatus === 'UP' && previousStatus !== 'UP') {
      const openEvents = await prisma.monitoringEvent.findMany({
        where: {
          organizationId: rule.organizationId,
          resourceId: rule.resourceId,
          integrationId: null,
          status: { in: ['ACTIVE', 'ACKNOWLEDGED'] },
        },
        select: { id: true },
      });

      if (openEvents.length > 0) {
        await prisma.monitoringEvent.updateMany({
          where: { id: { in: openEvents.map((e) => e.id) } },
          data: { status: 'RESOLVED', resolvedAt: now },
        });
        for (const ev of openEvents) {
          sseHub.publishToOrg(rule.organizationId, 'monitoring.event_resolved', {
            eventId: ev.id,
            resourceId: rule.resourceId,
          });
        }
      }
    }
  }

  return {
    status: nextResourceStatus,
    latencyMs: outcome.latencyMs,
    packetLossPct: outcome.packetLossPct,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

async function runSchedulerTick(): Promise<void> {
  if (tickRunning) return;
  tickRunning = true;

  try {
    const dueRules = await prisma.localMonitorRule.findMany({
      where: {
        isActive: true,
        nextRunAt: { lte: new Date() },
        resource: { deletedAt: null },
      },
      select: { id: true },
      take: 25,
      orderBy: { nextRunAt: 'asc' },
    });

    for (let i = 0; i < dueRules.length; i += MAX_CONCURRENCY) {
      const batch = dueRules.slice(i, i + MAX_CONCURRENCY);
      await Promise.allSettled(batch.map((r) => executeLocalRule(r.id)));
    }
  } catch (err) {
    // Enquanto o Postgres da VM não estiver conectado, evita spam de stack trace
    logger.debug({ err: err instanceof Error ? err.message : 'db_error' }, 'Scheduler local aguardando banco');
  } finally {
    tickRunning = false;
  }
}

async function cleanupOldMetricSamples(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - env.METRIC_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const deleted = await prisma.resourceMetricSample.deleteMany({
      where: { recordedAt: { lt: cutoff } },
    });
    if (deleted.count > 0) {
      logger.info({ deletedCount: deleted.count }, 'Limpeza de amostras antigas concluída');
    }
  } catch (err) {
    logger.debug({ err: err instanceof Error ? err.message : 'db_error' }, 'Limpeza de métricas adiada');
  }
}

export function startLocalMonitorScheduler(): void {
  if (env.NODE_ENV === 'test' || !env.ENABLE_LOCAL_MONITOR_SCHEDULER) {
    return;
  }
  if (tickTimer) return;

  tickTimer = setInterval(() => void runSchedulerTick(), TICK_INTERVAL_MS);
  tickTimer.unref?.();

  retentionTimer = setInterval(() => void cleanupOldMetricSamples(), RETENTION_INTERVAL_MS);
  retentionTimer.unref?.();

  logger.info(
    { intervalMs: TICK_INTERVAL_MS, retentionDays: env.METRIC_RETENTION_DAYS },
    'Scheduler de monitoramento local iniciado',
  );
}

export function stopLocalMonitorScheduler(): void {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  if (retentionTimer) {
    clearInterval(retentionTimer);
    retentionTimer = null;
  }
}
