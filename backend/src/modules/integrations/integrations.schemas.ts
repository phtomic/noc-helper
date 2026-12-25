import { MonitoringIntegrationType, NetworkResourceType } from '@prisma/client';
import { z } from 'zod';

const credentialsSchema = z
  .object({
    apiToken: z.string().trim().max(500).optional(),
    username: z.string().trim().max(150).optional(),
    password: z.string().max(300).optional(),
    authHeaderName: z.string().trim().max(80).optional(),
  })
  .optional();

export const createIntegrationSchema = z
  .object({
    name: z.string().trim().min(2, 'Informe o nome da integração.').max(120),
    type: z.nativeEnum(MonitoringIntegrationType),
    baseUrl: z.string().trim().url('Base URL inválida.').nullable().optional(),
    credentials: credentialsSchema,
    syncIntervalSec: z.number().int().min(30).max(3600).optional().default(60),
    configJson: z.record(z.unknown()).optional(),
    isActive: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'ZABBIX' && !data.baseUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['baseUrl'],
        message: 'A Base URL do Zabbix é obrigatória.',
      });
    }
  });

export const updateIntegrationSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  baseUrl: z.string().trim().url('Base URL inválida.').nullable().optional(),
  credentials: credentialsSchema,
  syncIntervalSec: z.number().int().min(30).max(3600).optional(),
  configJson: z.record(z.unknown()).optional(),
  isActive: z.boolean().optional(),
});

export const uuidParamSchema = z.object({
  id: z.string().uuid('ID inválido.'),
});

export const webhookParamSchema = z.object({
  provider: z.enum(['zabbix', 'monsta', 'dude']),
  token: z.string().trim().min(16, 'Token inválido.'),
});

export const importCsvSchema = z.object({
  csvText: z.string().trim().min(1, 'Cole o conteúdo CSV.').max(200_000),
});

export const linkDiscoverySchema = z
  .object({
    mode: z.enum(['create_resource', 'link_existing']),
    resourceId: z.string().uuid().optional(),
    popId: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(2).max(150).optional(),
    resourceType: z.nativeEnum(NetworkResourceType).optional().default('ROUTER'),
    ipAddress: z.string().trim().max(45).nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'link_existing' && !data.resourceId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resourceId'],
        message: 'Selecione o recurso existente.',
      });
    }
  });

export const discoveriesQuerySchema = z.object({
  integrationId: z.string().uuid().optional(),
});
