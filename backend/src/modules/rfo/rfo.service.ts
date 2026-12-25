import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  OrganizationRole,
  Prisma,
  RfoActionStatus,
  RfoActionType,
  RfoRootCauseCategory,
  RfoSeverity,
  RfoStatus,
  RfoTimelineEventType,
} from '@prisma/client';
import { prisma } from '../../config/prisma';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../shared/errors';
import { buildPaginationMeta } from '../../shared/pagination';
import { sseHub } from '../../shared/sseHub';
import { recordAudit } from '../audit/audit.service';
import {
  assertValidRfoTransition,
  calculateRfoMetrics,
  formatRfoProtocol,
  type RfoExportData,
  type RfoOrgBranding,
} from './rfo.helpers';

const rfoInclude = {
  createdBy: { select: { id: true, name: true, email: true } },
  approvedBy: { select: { id: true, name: true, email: true } },
  resources: {
    include: {
      resource: { select: { id: true, name: true, status: true, ipAddress: true } },
      pop: { select: { id: true, name: true, code: true } },
    },
  },
  timeline: {
    orderBy: { occurredAt: 'asc' as const },
    include: { author: { select: { id: true, name: true } } },
  },
  actions: {
    orderBy: { createdAt: 'asc' as const },
  },
  attachments: {
    orderBy: { createdAt: 'desc' as const },
    include: { uploadedBy: { select: { id: true, name: true } } },
  },
};

export const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads');

function mapSeverityFromMonitoring(sev: string): RfoSeverity {
  if (sev === 'CRITICAL') return 'CRITICAL';
  if (sev === 'HIGH') return 'HIGH';
  if (sev === 'MEDIUM') return 'MEDIUM';
  return 'LOW';
}

export async function getRfoSummary(organizationId: string, role: OrganizationRole) {
  const baseWhere: Prisma.RfoWhereInput = {
    organizationId,
    deletedAt: null,
    ...(role === 'VIEWER' ? { status: 'PUBLISHED' } : {}),
  };

  const [openCount, draftCount, inReviewCount, publishedCount, avgMttrAgg] = await Promise.all([
    prisma.rfo.count({
      where: { ...baseWhere, status: { in: ['DRAFT', 'IN_REVIEW', 'APPROVED'] } },
    }),
    prisma.rfo.count({ where: { ...baseWhere, status: 'DRAFT' } }),
    prisma.rfo.count({ where: { ...baseWhere, status: 'IN_REVIEW' } }),
    prisma.rfo.count({ where: { ...baseWhere, status: 'PUBLISHED' } }),
    prisma.rfo.aggregate({
      where: { ...baseWhere, mttrMinutes: { not: null } },
      _avg: { mttrMinutes: true },
    }),
  ]);

  return {
    open: openCount,
    draft: draftCount,
    inReview: inReviewCount,
    published: publishedCount,
    avgMttrMinutes: avgMttrAgg._avg.mttrMinutes ? Math.round(avgMttrAgg._avg.mttrMinutes) : null,
  };
}

export async function listRfos(
  organizationId: string,
  role: OrganizationRole,
  filter: {
    page: number;
    limit: number;
    status?: RfoStatus;
    severity?: RfoSeverity;
    rootCauseCategory?: RfoRootCauseCategory;
    search?: string;
  },
) {
  const where: Prisma.RfoWhereInput = {
    organizationId,
    deletedAt: null,
    ...(role === 'VIEWER' ? { status: 'PUBLISHED' } : filter.status ? { status: filter.status } : {}),
    ...(filter.severity ? { severity: filter.severity } : {}),
    ...(filter.rootCauseCategory ? { rootCauseCategory: filter.rootCauseCategory } : {}),
    ...(filter.search
      ? {
          OR: [
            { protocolNumber: { contains: filter.search, mode: 'insensitive' } },
            { title: { contains: filter.search, mode: 'insensitive' } },
            { externalTicket: { contains: filter.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const skip = (filter.page - 1) * filter.limit;
  const [total, items] = await Promise.all([
    prisma.rfo.count({ where }),
    prisma.rfo.findMany({
      where,
      skip,
      take: filter.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { id: true, name: true } },
        resources: { select: { id: true, label: true } },
        _count: { select: { timeline: true, actions: true, attachments: true } },
      },
    }),
  ]);

  return {
    data: items,
    meta: buildPaginationMeta(filter.page, filter.limit, total),
  };
}

export async function getRfoById(organizationId: string, rfoId: string, role: OrganizationRole) {
  const rfo = await prisma.rfo.findFirst({
    where: {
      id: rfoId,
      organizationId,
      deletedAt: null,
      ...(role === 'VIEWER' ? { status: 'PUBLISHED' } : {}),
    },
    include: rfoInclude,
  });

  if (!rfo) {
    throw new NotFoundError('RFO não encontrado.');
  }

  return rfo;
}

export async function getRfoForExport(
  organizationId: string,
  rfoId: string,
  role: OrganizationRole,
): Promise<{ rfo: RfoExportData; org: RfoOrgBranding }> {
  const [rfo, org] = await Promise.all([
    getRfoById(organizationId, rfoId, role),
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { name: true, cnpj: true, asn: true, primaryColor: true, timezone: true },
    }),
  ]);
  return { rfo: rfo as unknown as RfoExportData, org };
}

export async function createRfo(
  organizationId: string,
  userId: string,
  input: {
    title?: string;
    externalTicket?: string | null;
    severity: RfoSeverity;
    sourceEventId?: string | null;
    resourceId?: string | null;
    incidentStartedAt?: string | null;
    detectedAt?: string | null;
    resolvedAt?: string | null;
  },
  ipAddress: string | null,
) {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { rfoPrefix: true },
  });

  let title = input.title;
  let severity = input.severity;
  let detectedAt = input.detectedAt ? new Date(input.detectedAt) : null;
  let incidentStartedAt = input.incidentStartedAt ? new Date(input.incidentStartedAt) : null;
  let resolvedAt = input.resolvedAt ? new Date(input.resolvedAt) : null;
  let sourceEventDescription: string | null = null;
  const linkedResources: Array<{ resourceId?: string; popId?: string; label: string }> = [];

  if (input.sourceEventId) {
    const ev = await prisma.monitoringEvent.findFirst({
      where: { id: input.sourceEventId, organizationId },
      include: {
        resource: { include: { pop: { select: { id: true, name: true } } } },
      },
    });
    if (ev) {
      title = title || ev.title;
      severity = mapSeverityFromMonitoring(ev.severity);
      detectedAt = detectedAt ?? ev.startedAt;
      incidentStartedAt = incidentStartedAt ?? ev.startedAt;
      resolvedAt = resolvedAt ?? ev.resolvedAt;
      sourceEventDescription = ev.description ?? `Alerta recebido: ${ev.title}`;
      if (ev.resource) {
        linkedResources.push({
          resourceId: ev.resource.id,
          popId: ev.resource.pop?.id,
          label: ev.resource.name,
        });
      }
    }
  } else if (input.resourceId) {
    const res = await prisma.networkResource.findFirst({
      where: { id: input.resourceId, organizationId, deletedAt: null },
      include: { pop: { select: { id: true, name: true } } },
    });
    if (res) {
      title = title || `Indisponibilidade em ${res.name}`;
      detectedAt = detectedAt ?? res.lastStatusChangeAt ?? new Date();
      incidentStartedAt = incidentStartedAt ?? detectedAt;
      linkedResources.push({
        resourceId: res.id,
        popId: res.pop?.id,
        label: res.name,
      });
    }
  }

  const finalTitle = title?.trim() || 'Novo Incidente de Rede';
  const year = new Date().getUTCFullYear();
  const metrics = calculateRfoMetrics(incidentStartedAt, detectedAt, resolvedAt);

  const created = await prisma.$transaction(async (tx) => {
    const maxRow = await tx.rfo.aggregate({
      where: { organizationId, sequenceYear: year },
      _max: { sequenceNumber: true },
    });
    const nextSeq = (maxRow._max.sequenceNumber ?? 0) + 1;
    const protocolNumber = formatRfoProtocol(org.rfoPrefix, year, nextSeq);

    const rfo = await tx.rfo.create({
      data: {
        organizationId,
        protocolNumber,
        sequenceYear: year,
        sequenceNumber: nextSeq,
        title: finalTitle,
        externalTicket: input.externalTicket ?? null,
        severity,
        incidentStartedAt,
        detectedAt,
        resolvedAt,
        durationMinutes: metrics.durationMinutes,
        mttrMinutes: metrics.mttrMinutes,
        createdById: userId,
        sourceEventId: input.sourceEventId ?? null,
        ...(linkedResources.length > 0 ? { resources: { create: linkedResources } } : {}),
        ...(sourceEventDescription
          ? {
              timeline: {
                create: {
                  occurredAt: detectedAt ?? new Date(),
                  eventType: 'DETECTION',
                  description: sourceEventDescription,
                  authorId: userId,
                },
              },
            }
          : {}),
      },
      include: rfoInclude,
    });

    return rfo;
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'RFO_CREATED',
    entityType: 'Rfo',
    entityId: created.id,
    metadata: { protocolNumber: created.protocolNumber },
    ipAddress,
  });

  sseHub.publishToOrg(organizationId, 'rfo.updated', {
    rfoId: created.id,
    protocolNumber: created.protocolNumber,
    status: created.status,
  });

  return created;
}

export async function updateRfo(
  organizationId: string,
  rfoId: string,
  userId: string,
  input: {
    title?: string;
    externalTicket?: string | null;
    severity?: RfoSeverity;
    rootCauseCategory?: RfoRootCauseCategory | null;
    rootCauseDetail?: string | null;
    impactSummary?: string | null;
    affectedCustomersEstimate?: number | null;
    technicalReport?: string | null;
    executiveReport?: string | null;
    incidentStartedAt?: string | null;
    detectedAt?: string | null;
    resolvedAt?: string | null;
    resourceIds?: string[];
    popIds?: string[];
  },
  ipAddress: string | null,
) {
  const existing = await prisma.rfo.findFirst({
    where: { id: rfoId, organizationId, deletedAt: null },
  });
  if (!existing) {
    throw new NotFoundError('RFO não encontrado.');
  }
  if (existing.status === 'PUBLISHED') {
    throw new BadRequestError(
      'RFO publicado está bloqueado para edição direta. Reabra-o (Admin/Owner) para corrigir.',
      'RFO_LOCKED',
    );
  }

  const incidentStartedAt =
    input.incidentStartedAt !== undefined
      ? input.incidentStartedAt
        ? new Date(input.incidentStartedAt)
        : null
      : existing.incidentStartedAt;
  const detectedAt =
    input.detectedAt !== undefined
      ? input.detectedAt
        ? new Date(input.detectedAt)
        : null
      : existing.detectedAt;
  const resolvedAt =
    input.resolvedAt !== undefined
      ? input.resolvedAt
        ? new Date(input.resolvedAt)
        : null
      : existing.resolvedAt;

  const { durationMinutes, mttrMinutes } = calculateRfoMetrics(
    incidentStartedAt,
    detectedAt,
    resolvedAt,
  );

  const { resourceIds, popIds, ...rest } = input;

  const updated = await prisma.$transaction(async (tx) => {
    if (resourceIds !== undefined || popIds !== undefined) {
      await tx.rfoResource.deleteMany({ where: { rfoId: existing.id } });
      const entries: Array<{ rfoId: string; resourceId?: string; popId?: string; label: string }> = [];

      if (resourceIds && resourceIds.length > 0) {
        const resList = await tx.networkResource.findMany({
          where: { id: { in: resourceIds }, organizationId, deletedAt: null },
          select: { id: true, name: true },
        });
        for (const r of resList) {
          entries.push({ rfoId: existing.id, resourceId: r.id, label: r.name });
        }
      }

      if (popIds && popIds.length > 0) {
        const pops = await tx.pop.findMany({
          where: { id: { in: popIds }, organizationId, deletedAt: null },
          select: { id: true, name: true },
        });
        for (const p of pops) {
          entries.push({ rfoId: existing.id, popId: p.id, label: `POP: ${p.name}` });
        }
      }

      if (entries.length > 0) {
        await tx.rfoResource.createMany({ data: entries });
      }
    }

    return tx.rfo.update({
      where: { id: existing.id },
      data: {
        ...rest,
        incidentStartedAt,
        detectedAt,
        resolvedAt,
        durationMinutes,
        mttrMinutes,
      },
      include: rfoInclude,
    });
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'RFO_UPDATED',
    entityType: 'Rfo',
    entityId: updated.id,
    metadata: { protocolNumber: updated.protocolNumber },
    ipAddress,
  });

  return updated;
}

export async function deleteRfo(
  organizationId: string,
  rfoId: string,
  userId: string,
  role: OrganizationRole,
  ipAddress: string | null,
) {
  const existing = await prisma.rfo.findFirst({
    where: { id: rfoId, organizationId, deletedAt: null },
  });
  if (!existing) {
    throw new NotFoundError('RFO não encontrado.');
  }
  if (existing.status !== 'DRAFT') {
    throw new BadRequestError('Apenas RFOs em rascunho podem ser excluídos.', 'RFO_DELETE_FORBIDDEN');
  }
  if (role === 'OPERATOR_N1' && existing.createdById !== userId) {
    throw new ForbiddenError('Operador N1 só pode excluir seus próprios rascunhos.');
  }

  await prisma.rfo.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'RFO_DELETED',
    entityType: 'Rfo',
    entityId: existing.id,
    metadata: { protocolNumber: existing.protocolNumber },
    ipAddress,
  });
}

export async function transitionRfo(
  organizationId: string,
  rfoId: string,
  userId: string,
  role: OrganizationRole,
  nextStatus: RfoStatus,
  comment?: string,
  ipAddress?: string | null,
) {
  const existing = await prisma.rfo.findFirst({
    where: { id: rfoId, organizationId, deletedAt: null },
  });
  if (!existing) {
    throw new NotFoundError('RFO não encontrado.');
  }

  assertValidRfoTransition(existing.status, nextStatus, role);

  const now = new Date();
  const updated = await prisma.rfo.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      ...(nextStatus === 'APPROVED' ? { approvedById: userId, approvedAt: now } : {}),
      ...(nextStatus === 'PUBLISHED' ? { publishedAt: now } : {}),
    },
    include: rfoInclude,
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'RFO_STATUS_CHANGED',
    entityType: 'Rfo',
    entityId: updated.id,
    metadata: {
      protocolNumber: updated.protocolNumber,
      from: existing.status,
      to: nextStatus,
      comment: comment ?? null,
    },
    ipAddress: ipAddress ?? null,
  });

  sseHub.publishToOrg(organizationId, 'rfo.updated', {
    rfoId: updated.id,
    protocolNumber: updated.protocolNumber,
    status: updated.status,
  });

  return updated;
}

// ==================== Timeline ====================

export async function addTimelineEvent(
  organizationId: string,
  rfoId: string,
  userId: string,
  input: { occurredAt: string; eventType: RfoTimelineEventType; description: string },
) {
  const rfo = await prisma.rfo.findFirst({
    where: { id: rfoId, organizationId, deletedAt: null },
  });
  if (!rfo) throw new NotFoundError('RFO não encontrado.');
  if (rfo.status === 'PUBLISHED') throw new BadRequestError('RFO publicado está bloqueado para edição.');

  return prisma.rfoTimelineEvent.create({
    data: {
      rfoId: rfo.id,
      occurredAt: new Date(input.occurredAt),
      eventType: input.eventType,
      description: input.description,
      authorId: userId,
    },
    include: { author: { select: { id: true, name: true } } },
  });
}

export async function deleteTimelineEvent(organizationId: string, rfoId: string, itemId: string) {
  const rfo = await prisma.rfo.findFirst({
    where: { id: rfoId, organizationId, deletedAt: null },
  });
  if (!rfo) throw new NotFoundError('RFO não encontrado.');
  if (rfo.status === 'PUBLISHED') throw new BadRequestError('RFO publicado está bloqueado para edição.');

  await prisma.rfoTimelineEvent.deleteMany({ where: { id: itemId, rfoId: rfo.id } });
}

// ==================== Action Items ====================

export async function addActionItem(
  organizationId: string,
  rfoId: string,
  input: {
    actionType: RfoActionType;
    description: string;
    ownerName: string;
    dueDate?: string | null;
    status: RfoActionStatus;
  },
) {
  const rfo = await prisma.rfo.findFirst({
    where: { id: rfoId, organizationId, deletedAt: null },
  });
  if (!rfo) throw new NotFoundError('RFO não encontrado.');

  return prisma.rfoActionItem.create({
    data: {
      rfoId: rfo.id,
      actionType: input.actionType,
      description: input.description,
      ownerName: input.ownerName,
      dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00Z`) : null,
      status: input.status,
    },
  });
}

export async function updateActionItem(
  organizationId: string,
  rfoId: string,
  itemId: string,
  input: Partial<{
    actionType: RfoActionType;
    description: string;
    ownerName: string;
    dueDate: string | null;
    status: RfoActionStatus;
  }>,
) {
  const existing = await prisma.rfoActionItem.findFirst({
    where: { id: itemId, rfoId, rfo: { organizationId, deletedAt: null } },
  });
  if (!existing) throw new NotFoundError('Ação não encontrada.');

  return prisma.rfoActionItem.update({
    where: { id: existing.id },
    data: {
      ...(input.actionType !== undefined ? { actionType: input.actionType } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.ownerName !== undefined ? { ownerName: input.ownerName } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.dueDate !== undefined
        ? { dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00Z`) : null }
        : {}),
    },
  });
}

export async function deleteActionItem(organizationId: string, rfoId: string, itemId: string) {
  await prisma.rfoActionItem.deleteMany({
    where: { id: itemId, rfoId, rfo: { organizationId, deletedAt: null } },
  });
}

// ==================== Attachments ====================

export async function saveAttachmentRecord(
  organizationId: string,
  rfoId: string,
  userId: string,
  file: { originalname: string; mimetype: string; size: number; filename: string },
) {
  const rfo = await prisma.rfo.findFirst({
    where: { id: rfoId, organizationId, deletedAt: null },
  });
  if (!rfo) throw new NotFoundError('RFO não encontrado.');

  const storageKey = `${organizationId}/${file.filename}`;
  return prisma.rfoAttachment.create({
    data: {
      rfoId: rfo.id,
      fileName: file.originalname.slice(0, 255),
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storageKey,
      uploadedById: userId,
    },
    include: { uploadedBy: { select: { id: true, name: true } } },
  });
}

export async function getAttachmentForDownload(
  organizationId: string,
  rfoId: string,
  attachmentId: string,
  role: OrganizationRole,
) {
  const att = await prisma.rfoAttachment.findFirst({
    where: {
      id: attachmentId,
      rfoId,
      rfo: {
        organizationId,
        deletedAt: null,
        ...(role === 'VIEWER' ? { status: 'PUBLISHED' } : {}),
      },
    },
  });
  if (!att) throw new NotFoundError('Anexo não encontrado.');

  const resolvedPath = path.resolve(UPLOAD_ROOT, att.storageKey);
  if (!resolvedPath.startsWith(UPLOAD_ROOT)) {
    throw new BadRequestError('Caminho de anexo inválido.');
  }

  return { att, resolvedPath };
}

export async function deleteAttachment(organizationId: string, rfoId: string, attachmentId: string) {
  const att = await prisma.rfoAttachment.findFirst({
    where: { id: attachmentId, rfoId, rfo: { organizationId, deletedAt: null } },
  });
  if (!att) throw new NotFoundError('Anexo não encontrado.');

  await prisma.rfoAttachment.delete({ where: { id: att.id } });
  const resolvedPath = path.resolve(UPLOAD_ROOT, att.storageKey);
  if (resolvedPath.startsWith(UPLOAD_ROOT)) {
    await fs.unlink(resolvedPath).catch(() => {});
  }
}
