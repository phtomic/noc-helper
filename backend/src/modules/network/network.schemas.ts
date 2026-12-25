import {
  LocalCheckType,
  MonitoringEventStatus,
  MonitoringSeverity,
  NetworkResourceType,
  ResourceStatus,
} from '@prisma/client';
import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination';

export const uuidParamSchema = z.object({
  id: z.string().uuid('ID inválido.'),
});

export const createPopSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do POP.').max(120),
  code: z.string().trim().max(30).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(),
  city: z.string().trim().max(80).nullable().optional(),
  state: z.string().trim().max(40).nullable().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const updatePopSchema = createPopSchema.partial();

export const createResourceSchema = z.object({
  popId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2, 'Informe o nome do recurso.').max(150),
  hostname: z.string().trim().max(255).nullable().optional(),
  ipAddress: z.string().trim().max(45).nullable().optional(),
  resourceType: z.nativeEnum(NetworkResourceType).optional().default('ROUTER'),
  vendor: z.string().trim().max(80).nullable().optional(),
  model: z.string().trim().max(80).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  status: z.nativeEnum(ResourceStatus).optional().default('UNKNOWN'),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const updateResourceSchema = createResourceSchema.partial();

export const maintenanceSchema = z.object({
  enabled: z.boolean(),
});

export const createLocalRuleSchema = z
  .object({
    resourceId: z.string().uuid('Recurso inválido.'),
    checkType: z.nativeEnum(LocalCheckType),
    target: z.string().trim().min(1, 'Informe o alvo.').max(255),
    port: z.number().int().min(1).max(65535).nullable().optional(),
    intervalSec: z.number().int().min(30).max(3600).optional().default(60),
    timeoutMs: z.number().int().min(500).max(15000).optional().default(3000),
    expectedHttpStatus: z.number().int().min(100).max(599).nullable().optional().default(200),
    latencyWarnMs: z.number().int().min(1).max(10000).nullable().optional(),
    lossWarnPct: z.number().int().min(1).max(100).nullable().optional(),
    failureThreshold: z.number().int().min(1).max(10).optional().default(2),
    isActive: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.checkType === 'TCP' && !data.port) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['port'],
        message: 'A porta é obrigatória para checks TCP.',
      });
    }
  });

export const updateLocalRuleSchema = z.object({
  target: z.string().trim().min(1).max(255).optional(),
  port: z.number().int().min(1).max(65535).nullable().optional(),
  intervalSec: z.number().int().min(30).max(3600).optional(),
  timeoutMs: z.number().int().min(500).max(15000).optional(),
  expectedHttpStatus: z.number().int().min(100).max(599).nullable().optional(),
  latencyWarnMs: z.number().int().min(1).max(10000).nullable().optional(),
  lossWarnPct: z.number().int().min(1).max(100).nullable().optional(),
  failureThreshold: z.number().int().min(1).max(10).optional(),
  isActive: z.boolean().optional(),
});

export const metricsQuerySchema = z.object({
  hours: z.coerce.number().int().min(1).max(168).optional().default(24),
});

export const eventsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(MonitoringEventStatus).optional(),
  severity: z.nativeEnum(MonitoringSeverity).optional(),
  resourceId: z.string().uuid().optional(),
});

export const diagnosticPingSchema = z.object({
  target: z.string().trim().min(1).max(253),
  count: z.number().int().min(1).max(10).optional().default(4),
  timeoutMs: z.number().int().min(500).max(10000).optional().default(3000),
});

export const diagnosticTracerouteSchema = z.object({
  target: z.string().trim().min(1).max(253),
  maxHops: z.number().int().min(1).max(30).optional().default(20),
});

export const diagnosticTcpSchema = z.object({
  target: z.string().trim().min(1).max(253),
  port: z.number().int().min(1).max(65535),
  timeoutMs: z.number().int().min(500).max(10000).optional().default(3000),
});

export const diagnosticDnsSchema = z.object({
  host: z.string().trim().min(1).max(253),
  recordType: z.enum(['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'PTR']).optional().default('A'),
});

export const diagnosticRdapSchema = z.object({
  query: z.string().trim().min(1).max(100),
});
