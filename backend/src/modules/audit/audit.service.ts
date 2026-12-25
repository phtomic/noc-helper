import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { logger } from '../../config/logger';
import { buildPaginationMeta } from '../../shared/pagination';

export interface RecordAuditInput {
  organizationId?: string | null;
  userId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

export async function recordAudit(input: RecordAuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: input.organizationId ?? null,
        userId: input.userId ?? null,
        action: input.action,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        metadataJson: input.metadata ? (input.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    logger.warn({ err, action: input.action }, 'Falha ao gravar AuditLog');
  }
}

export interface ListAuditLogsFilter {
  organizationId: string;
  page: number;
  limit: number;
  action?: string;
}

export async function listAuditLogs(filter: ListAuditLogsFilter) {
  const where: Prisma.AuditLogWhereInput = {
    organizationId: filter.organizationId,
    ...(filter.action ? { action: { contains: filter.action, mode: 'insensitive' } } : {}),
  };

  const skip = (filter.page - 1) * filter.limit;

  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      skip,
      take: filter.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    }),
  ]);

  return {
    data: items,
    meta: buildPaginationMeta(filter.page, filter.limit, total),
  };
}
