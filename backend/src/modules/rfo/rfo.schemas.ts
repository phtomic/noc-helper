import {
  RfoActionStatus,
  RfoActionType,
  RfoRootCauseCategory,
  RfoSeverity,
  RfoStatus,
  RfoTimelineEventType,
} from '@prisma/client';
import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination';

export const uuidParamSchema = z.object({
  id: z.string().uuid('ID inválido.'),
});

export const childUuidParamSchema = z.object({
  id: z.string().uuid('ID de RFO inválido.'),
  itemId: z.string().uuid('ID do item inválido.'),
});

export const listRfosQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(RfoStatus).optional(),
  severity: z.nativeEnum(RfoSeverity).optional(),
  rootCauseCategory: z.nativeEnum(RfoRootCauseCategory).optional(),
  search: z.string().trim().max(100).optional(),
});

export const createRfoSchema = z.object({
  title: z.string().trim().min(3, 'Informe o título do incidente.').max(200).optional(),
  externalTicket: z.string().trim().max(80).nullable().optional(),
  severity: z.nativeEnum(RfoSeverity).optional().default('HIGH'),
  sourceEventId: z.string().uuid().nullable().optional(),
  resourceId: z.string().uuid().nullable().optional(),
  incidentStartedAt: z.string().datetime().nullable().optional(),
  detectedAt: z.string().datetime().nullable().optional(),
  resolvedAt: z.string().datetime().nullable().optional(),
});

export const updateRfoSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  externalTicket: z.string().trim().max(80).nullable().optional(),
  severity: z.nativeEnum(RfoSeverity).optional(),
  rootCauseCategory: z.nativeEnum(RfoRootCauseCategory).nullable().optional(),
  rootCauseDetail: z.string().max(10000).nullable().optional(),
  impactSummary: z.string().max(5000).nullable().optional(),
  affectedCustomersEstimate: z.number().int().min(0).max(10_000_000).nullable().optional(),
  technicalReport: z.string().max(30000).nullable().optional(),
  executiveReport: z.string().max(30000).nullable().optional(),
  incidentStartedAt: z.string().datetime().nullable().optional(),
  detectedAt: z.string().datetime().nullable().optional(),
  resolvedAt: z.string().datetime().nullable().optional(),
  resourceIds: z.array(z.string().uuid()).optional(),
  popIds: z.array(z.string().uuid()).optional(),
});

export const transitionRfoSchema = z.object({
  nextStatus: z.nativeEnum(RfoStatus),
  comment: z.string().trim().max(500).optional(),
});

export const createTimelineEventSchema = z.object({
  occurredAt: z.string().datetime(),
  eventType: z.nativeEnum(RfoTimelineEventType).default('NOTE'),
  description: z.string().trim().min(2).max(2000),
});

export const createActionItemSchema = z.object({
  actionType: z.nativeEnum(RfoActionType),
  description: z.string().trim().min(2).max(2000),
  ownerName: z.string().trim().min(2).max(120),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  status: z.nativeEnum(RfoActionStatus).optional().default('PENDING'),
});

export const updateActionItemSchema = createActionItemSchema.partial();

export const aiDraftSchema = z.object({
  notes: z.string().trim().max(10000).optional().default(''),
  aiProviderId: z.string().uuid().nullable().optional(),
});

export const aiProviderOptSchema = z.object({
  aiProviderId: z.string().uuid().nullable().optional(),
});

export const exportPdfQuerySchema = z.object({
  variant: z.enum(['technical', 'executive']).optional().default('executive'),
});

export const exportTextQuerySchema = z.object({
  format: z.enum(['whatsapp', 'markdown']).optional().default('whatsapp'),
  variant: z.enum(['technical', 'executive']).optional().default('executive'),
});
