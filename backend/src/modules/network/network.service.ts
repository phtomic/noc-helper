import type {
  LocalCheckType,
  MonitoringEventStatus,
  MonitoringSeverity,
  NetworkResourceType,
  Prisma,
  ResourceStatus,
} from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { NotFoundError } from '../../shared/errors';
import { buildPaginationMeta } from '../../shared/pagination';
import { sseHub } from '../../shared/sseHub';
import { assertSafeOutboundUrl } from '../../shared/ssrf';
import { recordAudit } from '../audit/audit.service';
import { executeLocalRule } from './localMonitor.scheduler';
import { assertValidTargetHost } from './network.validation';

// ==================== POPs ====================

export async function listPops(organizationId: string) {
  return prisma.pop.findMany({
    where: { organizationId, deletedAt: null },
    orderBy: { name: 'asc' },
    include: {
      _count: {
        select: {
          resources: { where: { deletedAt: null } },
        },
      },
    },
  });
}

export async function createPop(
  organizationId: string,
  userId: string,
  input: {
    name: string;
    code?: string | null;
    description?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    latitude: number;
    longitude: number;
  },
  ipAddress: string | null,
) {
  const pop = await prisma.pop.create({
    data: {
      organizationId,
      ...input,
    },
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'POP_CREATED',
    entityType: 'Pop',
    entityId: pop.id,
    metadata: { name: pop.name },
    ipAddress,
  });

  return pop;
}

export async function updatePop(
  organizationId: string,
  popId: string,
  userId: string,
  input: Partial<{
    name: string;
    code: string | null;
    description: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    latitude: number;
    longitude: number;
  }>,
  ipAddress: string | null,
) {
  const existing = await prisma.pop.findFirst({
    where: { id: popId, organizationId, deletedAt: null },
  });
  if (!existing) {
    throw new NotFoundError('POP não encontrado.');
  }

  const updated = await prisma.pop.update({
    where: { id: existing.id },
    data: input,
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'POP_UPDATED',
    entityType: 'Pop',
    entityId: updated.id,
    metadata: { name: updated.name },
    ipAddress,
  });

  return updated;
}

export async function deletePop(organizationId: string, popId: string, userId: string, ipAddress: string | null) {
  const existing = await prisma.pop.findFirst({
    where: { id: popId, organizationId, deletedAt: null },
  });
  if (!existing) {
    throw new NotFoundError('POP não encontrado.');
  }

  await prisma.pop.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'POP_DELETED',
    entityType: 'Pop',
    entityId: existing.id,
    metadata: { name: existing.name },
    ipAddress,
  });
}

// ==================== Recursos ====================

export async function listResources(organizationId: string) {
  return prisma.networkResource.findMany({
    where: { organizationId, deletedAt: null },
    orderBy: [{ status: 'asc' }, { name: 'asc' }],
    include: {
      pop: {
        select: { id: true, name: true, code: true, latitude: true, longitude: true, city: true, state: true },
      },
      localRules: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });
}

export async function getMapData(organizationId: string) {
  const [pops, resources, activeEventsCount] = await Promise.all([
    listPops(organizationId),
    listResources(organizationId),
    prisma.monitoringEvent.count({
      where: {
        organizationId,
        status: { in: ['ACTIVE', 'ACKNOWLEDGED'] },
      },
    }),
  ]);

  const mappedResources = resources.map((res) => ({
    ...res,
    effectiveLatitude: res.latitude ?? res.pop?.latitude ?? null,
    effectiveLongitude: res.longitude ?? res.pop?.longitude ?? null,
  }));

  const summary = {
    totalPops: pops.length,
    totalResources: resources.length,
    up: resources.filter((r) => r.status === 'UP').length,
    degraded: resources.filter((r) => r.status === 'DEGRADED').length,
    down: resources.filter((r) => r.status === 'DOWN').length,
    maintenance: resources.filter((r) => r.status === 'MAINTENANCE').length,
    unknown: resources.filter((r) => r.status === 'UNKNOWN').length,
    activeAlerts: activeEventsCount,
  };

  return { pops, resources: mappedResources, summary };
}

export async function createResource(
  organizationId: string,
  userId: string,
  input: {
    popId?: string | null;
    name: string;
    hostname?: string | null;
    ipAddress?: string | null;
    resourceType: NetworkResourceType;
    vendor?: string | null;
    model?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    status: ResourceStatus;
    notes?: string | null;
  },
  ipAddress: string | null,
) {
  if (input.popId) {
    const pop = await prisma.pop.findFirst({
      where: { id: input.popId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!pop) {
      throw new NotFoundError('POP selecionado não encontrado nesta empresa.');
    }
  }

  const created = await prisma.networkResource.create({
    data: {
      organizationId,
      ...input,
      lastStatusChangeAt: new Date(),
    },
    include: {
      pop: {
        select: { id: true, name: true, code: true, latitude: true, longitude: true, city: true, state: true },
      },
      localRules: true,
    },
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'RESOURCE_CREATED',
    entityType: 'NetworkResource',
    entityId: created.id,
    metadata: { name: created.name, resourceType: created.resourceType },
    ipAddress,
  });

  return created;
}

export async function updateResource(
  organizationId: string,
  resourceId: string,
  userId: string,
  input: Partial<{
    popId: string | null;
    name: string;
    hostname: string | null;
    ipAddress: string | null;
    resourceType: NetworkResourceType;
    vendor: string | null;
    model: string | null;
    latitude: number | null;
    longitude: number | null;
    status: ResourceStatus;
    notes: string | null;
  }>,
  ipAddress: string | null,
) {
  const existing = await prisma.networkResource.findFirst({
    where: { id: resourceId, organizationId, deletedAt: null },
  });
  if (!existing) {
    throw new NotFoundError('Recurso não encontrado.');
  }

  if (input.popId) {
    const pop = await prisma.pop.findFirst({
      where: { id: input.popId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!pop) {
      throw new NotFoundError('POP selecionado não encontrado nesta empresa.');
    }
  }

  const updated = await prisma.networkResource.update({
    where: { id: existing.id },
    data: {
      ...input,
      ...(input.status && input.status !== existing.status ? { lastStatusChangeAt: new Date() } : {}),
    },
    include: {
      pop: {
        select: { id: true, name: true, code: true, latitude: true, longitude: true, city: true, state: true },
      },
      localRules: true,
    },
  });

  if (updated.status !== existing.status) {
    sseHub.publishToOrg(organizationId, 'resource.status_changed', {
      resourceId: updated.id,
      status: updated.status,
      previousStatus: existing.status,
      timestamp: new Date().toISOString(),
    });
  }

  await recordAudit({
    organizationId,
    userId,
    action: 'RESOURCE_UPDATED',
    entityType: 'NetworkResource',
    entityId: updated.id,
    metadata: { name: updated.name },
    ipAddress,
  });

  return updated;
}

export async function deleteResource(
  organizationId: string,
  resourceId: string,
  userId: string,
  ipAddress: string | null,
) {
  const existing = await prisma.networkResource.findFirst({
    where: { id: resourceId, organizationId, deletedAt: null },
  });
  if (!existing) {
    throw new NotFoundError('Recurso não encontrado.');
  }

  await prisma.networkResource.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'RESOURCE_DELETED',
    entityType: 'NetworkResource',
    entityId: existing.id,
    metadata: { name: existing.name },
    ipAddress,
  });
}

export async function toggleResourceMaintenance(
  organizationId: string,
  resourceId: string,
  enabled: boolean,
  userId: string,
  ipAddress: string | null,
) {
  const existing = await prisma.networkResource.findFirst({
    where: { id: resourceId, organizationId, deletedAt: null },
  });
  if (!existing) {
    throw new NotFoundError('Recurso não encontrado.');
  }

  const nextStatus: ResourceStatus = enabled ? 'MAINTENANCE' : 'UNKNOWN';
  const updated = await prisma.networkResource.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      lastStatusChangeAt: new Date(),
    },
  });

  sseHub.publishToOrg(organizationId, 'resource.status_changed', {
    resourceId: updated.id,
    status: updated.status,
    previousStatus: existing.status,
    timestamp: new Date().toISOString(),
  });

  await recordAudit({
    organizationId,
    userId,
    action: enabled ? 'RESOURCE_MAINTENANCE_ON' : 'RESOURCE_MAINTENANCE_OFF',
    entityType: 'NetworkResource',
    entityId: updated.id,
    metadata: { name: updated.name },
    ipAddress,
  });

  return updated;
}

// ==================== Regras de Monitoramento Local ====================

async function validateRuleTarget(checkType: LocalCheckType, target: string) {
  if (checkType === 'HTTP') {
    await assertSafeOutboundUrl(target, { allowPrivate: env.ALLOW_PRIVATE_NETWORK_TARGETS });
    return target;
  }
  return assertValidTargetHost(target);
}

export async function listLocalRules(organizationId: string) {
  return prisma.localMonitorRule.findMany({
    where: { organizationId, resource: { deletedAt: null } },
    include: {
      resource: { select: { id: true, name: true, status: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createLocalRule(
  organizationId: string,
  input: {
    resourceId: string;
    checkType: LocalCheckType;
    target: string;
    port?: number | null;
    intervalSec: number;
    timeoutMs: number;
    expectedHttpStatus?: number | null;
    latencyWarnMs?: number | null;
    lossWarnPct?: number | null;
    failureThreshold: number;
    isActive: boolean;
  },
) {
  const resource = await prisma.networkResource.findFirst({
    where: { id: input.resourceId, organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!resource) {
    throw new NotFoundError('Recurso não encontrado nesta empresa.');
  }

  const safeTarget = await validateRuleTarget(input.checkType, input.target);

  return prisma.localMonitorRule.create({
    data: {
      organizationId,
      resourceId: input.resourceId,
      checkType: input.checkType,
      target: safeTarget,
      port: input.port ?? null,
      intervalSec: input.intervalSec,
      timeoutMs: input.timeoutMs,
      expectedHttpStatus: input.expectedHttpStatus ?? 200,
      latencyWarnMs: input.latencyWarnMs ?? null,
      lossWarnPct: input.lossWarnPct ?? null,
      failureThreshold: input.failureThreshold,
      isActive: input.isActive,
      nextRunAt: new Date(),
    },
  });
}

export async function updateLocalRule(
  organizationId: string,
  ruleId: string,
  input: Partial<{
    target: string;
    port: number | null;
    intervalSec: number;
    timeoutMs: number;
    expectedHttpStatus: number | null;
    latencyWarnMs: number | null;
    lossWarnPct: number | null;
    failureThreshold: number;
    isActive: boolean;
  }>,
) {
  const existing = await prisma.localMonitorRule.findFirst({
    where: { id: ruleId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Regra de monitoramento não encontrada.');
  }

  const safeTarget = input.target ? await validateRuleTarget(existing.checkType, input.target) : undefined;

  return prisma.localMonitorRule.update({
    where: { id: existing.id },
    data: {
      ...input,
      ...(safeTarget ? { target: safeTarget } : {}),
    },
  });
}

export async function deleteLocalRule(organizationId: string, ruleId: string) {
  const existing = await prisma.localMonitorRule.findFirst({
    where: { id: ruleId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Regra de monitoramento não encontrada.');
  }
  await prisma.localMonitorRule.delete({ where: { id: existing.id } });
}

export async function runLocalRuleNow(organizationId: string, ruleId: string) {
  const existing = await prisma.localMonitorRule.findFirst({
    where: { id: ruleId, organizationId },
    select: { id: true },
  });
  if (!existing) {
    throw new NotFoundError('Regra de monitoramento não encontrada.');
  }
  return executeLocalRule(existing.id);
}

export async function getResourceMetrics(organizationId: string, resourceId: string, hours: number) {
  const resource = await prisma.networkResource.findFirst({
    where: { id: resourceId, organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!resource) {
    throw new NotFoundError('Recurso não encontrado.');
  }

  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  const samples = await prisma.resourceMetricSample.findMany({
    where: {
      organizationId,
      resourceId,
      recordedAt: { gte: since },
    },
    orderBy: { recordedAt: 'asc' },
    take: 500,
  });

  return samples.map((s) => ({
    id: s.id.toString(),
    status: s.status,
    latencyMs: s.latencyMs,
    packetLossPct: s.packetLossPct,
    recordedAt: s.recordedAt,
  }));
}

// ==================== Eventos / Alertas ====================

export async function listMonitoringEvents(filter: {
  organizationId: string;
  page: number;
  limit: number;
  status?: MonitoringEventStatus;
  severity?: MonitoringSeverity;
  resourceId?: string;
}) {
  const where: Prisma.MonitoringEventWhereInput = {
    organizationId: filter.organizationId,
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.severity ? { severity: filter.severity } : {}),
    ...(filter.resourceId ? { resourceId: filter.resourceId } : {}),
  };

  const skip = (filter.page - 1) * filter.limit;
  const [total, items] = await Promise.all([
    prisma.monitoringEvent.count({ where }),
    prisma.monitoringEvent.findMany({
      where,
      skip,
      take: filter.limit,
      orderBy: { startedAt: 'desc' },
      include: {
        resource: {
          select: {
            id: true,
            name: true,
            ipAddress: true,
            resourceType: true,
            pop: { select: { id: true, name: true } },
          },
        },
        acknowledgedBy: {
          select: { id: true, name: true },
        },
      },
    }),
  ]);

  return {
    data: items,
    meta: buildPaginationMeta(filter.page, filter.limit, total),
  };
}

export async function ackMonitoringEvent(organizationId: string, eventId: string, userId: string) {
  const existing = await prisma.monitoringEvent.findFirst({
    where: { id: eventId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Evento não encontrado.');
  }

  const updated = await prisma.monitoringEvent.update({
    where: { id: existing.id },
    data: {
      status: 'ACKNOWLEDGED',
      acknowledgedAt: new Date(),
      acknowledgedById: userId,
    },
  });

  sseHub.publishToOrg(organizationId, 'monitoring.event_updated', {
    eventId: updated.id,
    status: updated.status,
  });

  return updated;
}

export async function resolveMonitoringEvent(organizationId: string, eventId: string) {
  const existing = await prisma.monitoringEvent.findFirst({
    where: { id: eventId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Evento não encontrado.');
  }

  const updated = await prisma.monitoringEvent.update({
    where: { id: existing.id },
    data: {
      status: 'RESOLVED',
      resolvedAt: new Date(),
    },
  });

  sseHub.publishToOrg(organizationId, 'monitoring.event_resolved', {
    eventId: updated.id,
    resourceId: updated.resourceId,
  });

  return updated;
}

// ==================== Integração com Assistente IA ====================

export async function createAiConversationForResource(
  organizationId: string,
  userId: string,
  resourceId: string,
) {
  const resource = await prisma.networkResource.findFirst({
    where: { id: resourceId, organizationId, deletedAt: null },
    include: {
      pop: { select: { name: true, city: true, state: true } },
      localRules: { select: { checkType: true, target: true, port: true, lastError: true } },
      events: {
        orderBy: { startedAt: 'desc' },
        take: 5,
        select: { severity: true, status: true, title: true, startedAt: true },
      },
    },
  });

  if (!resource) {
    throw new NotFoundError('Recurso não encontrado.');
  }

  const summaryLines = [
    `Recurso: ${resource.name} (${resource.resourceType})`,
    `Status atual: ${resource.status}`,
    resource.pop ? `POP: ${resource.pop.name}${resource.pop.city ? ` — ${resource.pop.city}/${resource.pop.state ?? ''}` : ''}` : null,
    resource.ipAddress ? `IP de gerência: ${resource.ipAddress}` : null,
    resource.hostname ? `Hostname: ${resource.hostname}` : null,
    resource.vendor || resource.model ? `Fabricante/Modelo: ${resource.vendor ?? ''} ${resource.model ?? ''}`.trim() : null,
    resource.lastLatencyMs !== null ? `Última latência: ${resource.lastLatencyMs} ms` : null,
    resource.lastPacketLossPct !== null ? `Última perda: ${resource.lastPacketLossPct}%` : null,
    resource.localRules.length > 0
      ? `Regras locais:\n${resource.localRules.map((r) => `- ${r.checkType} ${r.target}${r.port ? `:${r.port}` : ''}${r.lastError ? ` (erro: ${r.lastError})` : ''}`).join('\n')}`
      : null,
    resource.events.length > 0
      ? `Eventos recentes:\n${resource.events.map((e) => `- [${e.severity}/${e.status}] ${e.title} (${e.startedAt.toISOString()})`).join('\n')}`
      : null,
  ].filter(Boolean);

  return prisma.aiConversation.create({
    data: {
      organizationId,
      userId,
      title: `Diagnóstico: ${resource.name}`,
      contextType: 'RESOURCE',
      contextId: resource.id,
      contextSummary: summaryLines.join('\n'),
    },
  });
}
