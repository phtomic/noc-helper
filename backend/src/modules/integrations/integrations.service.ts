import {
  Prisma,
  type MonitoringIntegration,
  type MonitoringIntegrationType,
  type NetworkResourceType,
  type ResourceStatus,
} from '@prisma/client';
import {
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  maskSecret,
  sha256Hex,
} from '../../config/crypto';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { BadRequestError, NotFoundError } from '../../shared/errors';
import { sseHub } from '../../shared/sseHub';
import { assertSafeOutboundUrl } from '../../shared/ssrf';
import { recordAudit } from '../audit/audit.service';
import { getMonitoringConnector } from './connectors';
import {
  generateDudeRouterOsScript,
  parseDudeCsvImport,
} from './connectors/dude.connector';
import { generateMonstaWebhookExample } from './connectors/monsta.connector';
import { generateZabbixMediaTypeScript } from './connectors/zabbix.connector';
import type {
  IntegrationCredentials,
  IntegrationRuntimeConfig,
  NormalizedExternalEvent,
} from './integrations.types';

function webhookProviderSlug(type: MonitoringIntegrationType): 'zabbix' | 'monsta' | 'dude' {
  switch (type) {
    case 'ZABBIX':
      return 'zabbix';
    case 'MONSTA':
      return 'monsta';
    case 'THE_DUDE':
      return 'dude';
  }
}

function webhookSlugToType(slug: 'zabbix' | 'monsta' | 'dude'): MonitoringIntegrationType {
  switch (slug) {
    case 'zabbix':
      return 'ZABBIX';
    case 'monsta':
      return 'MONSTA';
    case 'dude':
      return 'THE_DUDE';
  }
}

function buildWebhookUrl(type: MonitoringIntegrationType, rawToken: string): string {
  const base = env.PUBLIC_API_BASE_URL.replace(/\/+$/, '');
  return `${base}/api/v1/webhooks/${webhookProviderSlug(type)}/${rawToken}`;
}

function buildCredentialsHint(creds?: IntegrationCredentials | null): string | null {
  if (!creds) return null;
  if (creds.apiToken) return `Token ${maskSecret(creds.apiToken)}`;
  if (creds.username) return `User ${creds.username}`;
  return null;
}

function parseCredentials(encrypted: string | null): IntegrationCredentials {
  if (!encrypted) return {};
  try {
    return JSON.parse(decryptSecret(encrypted)) as IntegrationCredentials;
  } catch {
    return {};
  }
}

function toRuntimeConfig(integration: MonitoringIntegration): IntegrationRuntimeConfig {
  return {
    id: integration.id,
    type: integration.type,
    baseUrl: integration.baseUrl,
    credentials: parseCredentials(integration.encryptedCredentials),
    config: (integration.configJson as Record<string, unknown> | null) ?? {},
  };
}

function toSafeIntegration(
  integration: MonitoringIntegration & {
    _count?: { resources: number; discoveries: number; events: number };
  },
) {
  let webhookUrl: string | null = null;
  if (integration.encryptedWebhookToken) {
    try {
      const rawToken = decryptSecret(integration.encryptedWebhookToken);
      webhookUrl = buildWebhookUrl(integration.type, rawToken);
    } catch {
      webhookUrl = null;
    }
  }

  return {
    id: integration.id,
    name: integration.name,
    type: integration.type,
    baseUrl: integration.baseUrl,
    hasCredentials: Boolean(integration.encryptedCredentials),
    credentialsHint: integration.credentialsHint,
    webhookUrl,
    syncIntervalSec: integration.syncIntervalSec,
    configJson: (integration.configJson as Record<string, unknown> | null) ?? {},
    isActive: integration.isActive,
    lastSyncAt: integration.lastSyncAt,
    lastSyncStatus: integration.lastSyncStatus,
    lastSyncError: integration.lastSyncError,
    linkedResourcesCount: integration._count?.resources ?? 0,
    pendingDiscoveriesCount: integration._count?.discoveries ?? 0,
    createdAt: integration.createdAt,
    updatedAt: integration.updatedAt,
  };
}

async function applyNormalizedEvent(
  integration: MonitoringIntegration,
  event: NormalizedExternalEvent,
) {
  const resource = await prisma.networkResource.findFirst({
    where: {
      organizationId: integration.organizationId,
      integrationId: integration.id,
      externalHostId: event.externalHostId,
      deletedAt: null,
    },
  });

  const now = new Date();

  if (resource) {
    // Atualiza status do recurso (respeita MAINTENANCE manual)
    if (resource.status !== 'MAINTENANCE') {
      const nextStatus: ResourceStatus =
        event.eventKind === 'RECOVERY'
          ? 'UP'
          : event.severity === 'MEDIUM' || event.severity === 'LOW'
            ? 'DEGRADED'
            : 'DOWN';

      if (nextStatus !== resource.status) {
        await prisma.networkResource.update({
          where: { id: resource.id },
          data: {
            status: nextStatus,
            lastStatusChangeAt: now,
            lastCheckedAt: now,
          },
        });

        sseHub.publishToOrg(integration.organizationId, 'resource.status_changed', {
          resourceId: resource.id,
          status: nextStatus,
          previousStatus: resource.status,
          timestamp: now.toISOString(),
        });
      } else {
        await prisma.networkResource.update({
          where: { id: resource.id },
          data: { lastCheckedAt: now },
        });
      }
    }
  } else {
    // Registra na fila de dispositivos não vinculados
    await prisma.externalHostDiscovery.upsert({
      where: {
        integrationId_externalHostId: {
          integrationId: integration.id,
          externalHostId: event.externalHostId,
        },
      },
      update: {
        name: event.hostName,
        ...(event.ipAddress ? { ipAddress: event.ipAddress } : {}),
        lastStatus: event.eventKind === 'RECOVERY' ? 'UP' : 'DOWN',
        lastSeenAt: now,
        rawMetaJson: event.rawPayload as Prisma.InputJsonValue,
      },
      create: {
        organizationId: integration.organizationId,
        integrationId: integration.id,
        externalHostId: event.externalHostId,
        name: event.hostName,
        ipAddress: event.ipAddress ?? null,
        lastStatus: event.eventKind === 'RECOVERY' ? 'UP' : 'DOWN',
        lastSeenAt: now,
        rawMetaJson: event.rawPayload as Prisma.InputJsonValue,
      },
    });
  }

  // Abre ou resolve MonitoringEvent
  if (event.eventKind === 'RECOVERY') {
    const openEvents = await prisma.monitoringEvent.findMany({
      where: {
        organizationId: integration.organizationId,
        integrationId: integration.id,
        status: { in: ['ACTIVE', 'ACKNOWLEDGED'] },
        ...(event.externalEventId
          ? { externalEventId: event.externalEventId }
          : resource
            ? { resourceId: resource.id }
            : { title: { contains: event.hostName } }),
      },
      select: { id: true, resourceId: true },
    });

    if (openEvents.length > 0) {
      await prisma.monitoringEvent.updateMany({
        where: { id: { in: openEvents.map((e) => e.id) } },
        data: { status: 'RESOLVED', resolvedAt: now },
      });
      for (const ev of openEvents) {
        sseHub.publishToOrg(integration.organizationId, 'monitoring.event_resolved', {
          eventId: ev.id,
          resourceId: ev.resourceId,
        });
      }
    }
    return { matchedResource: Boolean(resource), eventAction: 'resolved' as const };
  }

  // Problema: evita duplicar evento aberto com mesmo externalEventId
  if (event.externalEventId) {
    const existingOpen = await prisma.monitoringEvent.findFirst({
      where: {
        organizationId: integration.organizationId,
        integrationId: integration.id,
        externalEventId: event.externalEventId,
        status: { in: ['ACTIVE', 'ACKNOWLEDGED'] },
      },
      select: { id: true },
    });
    if (existingOpen) {
      return { matchedResource: Boolean(resource), eventAction: 'deduplicated' as const };
    }
  }

  const created = await prisma.monitoringEvent.create({
    data: {
      organizationId: integration.organizationId,
      resourceId: resource?.id ?? null,
      integrationId: integration.id,
      externalEventId: event.externalEventId ?? null,
      severity: event.severity,
      status: 'ACTIVE',
      title: event.title.slice(0, 255),
      description: event.description ?? null,
      rawPayloadJson: event.rawPayload as Prisma.InputJsonValue,
      startedAt: event.occurredAt,
    },
  });

  sseHub.publishToOrg(integration.organizationId, 'monitoring.event_created', {
    eventId: created.id,
    resourceId: created.resourceId,
    severity: created.severity,
    title: created.title,
  });

  return { matchedResource: Boolean(resource), eventAction: 'created' as const };
}

// ==================== CRUD e Summary ====================

export async function getIntegrationsSummary(organizationId: string) {
  const [total, active, errors, pendingDiscoveries] = await Promise.all([
    prisma.monitoringIntegration.count({ where: { organizationId } }),
    prisma.monitoringIntegration.count({ where: { organizationId, isActive: true } }),
    prisma.monitoringIntegration.count({ where: { organizationId, isActive: true, lastSyncStatus: 'ERROR' } }),
    prisma.externalHostDiscovery.count({ where: { organizationId } }),
  ]);

  return { total, active, errors, pendingDiscoveries };
}

export async function listIntegrations(organizationId: string) {
  const rows = await prisma.monitoringIntegration.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
    include: {
      _count: {
        select: {
          resources: { where: { deletedAt: null } },
          discoveries: true,
          events: true,
        },
      },
    },
  });

  return rows.map(toSafeIntegration);
}

export async function createIntegration(
  organizationId: string,
  userId: string,
  input: {
    name: string;
    type: MonitoringIntegrationType;
    baseUrl?: string | null;
    credentials?: IntegrationCredentials;
    syncIntervalSec: number;
    configJson?: Record<string, unknown>;
    isActive: boolean;
  },
  ipAddress: string | null,
) {
  if (input.baseUrl) {
    await assertSafeOutboundUrl(input.baseUrl, { allowPrivate: env.ALLOW_PRIVATE_NETWORK_TARGETS });
  }

  const rawWebhookToken = generateOpaqueToken(24);
  const hasCreds =
    input.credentials &&
    Boolean(input.credentials.apiToken || input.credentials.username || input.credentials.password);

  const created = await prisma.monitoringIntegration.create({
    data: {
      organizationId,
      name: input.name,
      type: input.type,
      baseUrl: input.baseUrl ?? null,
      encryptedCredentials: hasCreds ? encryptSecret(JSON.stringify(input.credentials)) : null,
      credentialsHint: hasCreds ? buildCredentialsHint(input.credentials) : null,
      webhookTokenHash: sha256Hex(rawWebhookToken),
      encryptedWebhookToken: encryptSecret(rawWebhookToken),
      syncIntervalSec: input.syncIntervalSec,
      configJson: input.configJson ? (input.configJson as Prisma.InputJsonValue) : Prisma.JsonNull,
      isActive: input.isActive,
    },
    include: {
      _count: { select: { resources: true, discoveries: true, events: true } },
    },
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'INTEGRATION_CREATED',
    entityType: 'MonitoringIntegration',
    entityId: created.id,
    metadata: { name: created.name, type: created.type },
    ipAddress,
  });

  return toSafeIntegration(created);
}

export async function updateIntegration(
  organizationId: string,
  integrationId: string,
  userId: string,
  input: {
    name?: string;
    baseUrl?: string | null;
    credentials?: IntegrationCredentials;
    syncIntervalSec?: number;
    configJson?: Record<string, unknown>;
    isActive?: boolean;
  },
  ipAddress: string | null,
) {
  const existing = await prisma.monitoringIntegration.findFirst({
    where: { id: integrationId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Integração não encontrada.');
  }

  if (input.baseUrl) {
    await assertSafeOutboundUrl(input.baseUrl, { allowPrivate: env.ALLOW_PRIVATE_NETWORK_TARGETS });
  }

  let credsUpdate: { encryptedCredentials?: string; credentialsHint?: string | null } = {};
  if (
    input.credentials &&
    (input.credentials.apiToken || input.credentials.username || input.credentials.password)
  ) {
    const merged: IntegrationCredentials = {
      ...parseCredentials(existing.encryptedCredentials),
      ...input.credentials,
    };
    credsUpdate = {
      encryptedCredentials: encryptSecret(JSON.stringify(merged)),
      credentialsHint: buildCredentialsHint(merged),
    };
  }

  const updated = await prisma.monitoringIntegration.update({
    where: { id: existing.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.baseUrl !== undefined ? { baseUrl: input.baseUrl } : {}),
      ...(input.syncIntervalSec !== undefined ? { syncIntervalSec: input.syncIntervalSec } : {}),
      ...(input.configJson !== undefined ? { configJson: input.configJson as Prisma.InputJsonValue } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...credsUpdate,
    },
    include: {
      _count: {
        select: {
          resources: { where: { deletedAt: null } },
          discoveries: true,
          events: true,
        },
      },
    },
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'INTEGRATION_UPDATED',
    entityType: 'MonitoringIntegration',
    entityId: updated.id,
    metadata: { name: updated.name, type: updated.type },
    ipAddress,
  });

  return toSafeIntegration(updated);
}

export async function deleteIntegration(
  organizationId: string,
  integrationId: string,
  userId: string,
  ipAddress: string | null,
) {
  const existing = await prisma.monitoringIntegration.findFirst({
    where: { id: integrationId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Integração não encontrada.');
  }

  await prisma.monitoringIntegration.delete({ where: { id: existing.id } });

  await recordAudit({
    organizationId,
    userId,
    action: 'INTEGRATION_DELETED',
    entityType: 'MonitoringIntegration',
    entityId: existing.id,
    metadata: { name: existing.name, type: existing.type },
    ipAddress,
  });
}

export async function rotateWebhookToken(
  organizationId: string,
  integrationId: string,
  userId: string,
  ipAddress: string | null,
) {
  const existing = await prisma.monitoringIntegration.findFirst({
    where: { id: integrationId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Integração não encontrada.');
  }

  const rawToken = generateOpaqueToken(24);
  const updated = await prisma.monitoringIntegration.update({
    where: { id: existing.id },
    data: {
      webhookTokenHash: sha256Hex(rawToken),
      encryptedWebhookToken: encryptSecret(rawToken),
    },
    include: {
      _count: { select: { resources: { where: { deletedAt: null } }, discoveries: true, events: true } },
    },
  });

  await recordAudit({
    organizationId,
    userId,
    action: 'INTEGRATION_WEBHOOK_ROTATED',
    entityType: 'MonitoringIntegration',
    entityId: existing.id,
    ipAddress,
  });

  return toSafeIntegration(updated);
}

export async function getIntegrationSnippets(organizationId: string, integrationId: string) {
  const existing = await prisma.monitoringIntegration.findFirst({
    where: { id: integrationId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Integração não encontrada.');
  }

  let webhookUrl = '';
  if (existing.encryptedWebhookToken) {
    webhookUrl = buildWebhookUrl(existing.type, decryptSecret(existing.encryptedWebhookToken));
  }

  if (existing.type === 'THE_DUDE') {
    return {
      type: existing.type,
      webhookUrl,
      title: 'Script RouterOS (/tool fetch) para The Dude',
      language: 'routeros',
      snippet: generateDudeRouterOsScript(webhookUrl),
    };
  }

  if (existing.type === 'ZABBIX') {
    return {
      type: existing.type,
      webhookUrl,
      title: 'Media Type JavaScript para Zabbix (opcional)',
      language: 'javascript',
      snippet: generateZabbixMediaTypeScript(webhookUrl),
    };
  }

  return {
    type: existing.type,
    webhookUrl,
    title: 'Exemplo de Webhook JSON para Monsta',
    language: 'bash',
    snippet: generateMonstaWebhookExample(webhookUrl),
  };
}

export async function testIntegration(organizationId: string, integrationId: string) {
  const existing = await prisma.monitoringIntegration.findFirst({
    where: { id: integrationId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Integração não encontrada.');
  }

  if (existing.baseUrl) {
    await assertSafeOutboundUrl(existing.baseUrl, { allowPrivate: env.ALLOW_PRIVATE_NETWORK_TARGETS });
  }

  const connector = getMonitoringConnector(existing.type);
  const result = await connector.testConnection(toRuntimeConfig(existing));

  await prisma.monitoringIntegration.update({
    where: { id: existing.id },
    data: {
      lastSyncStatus: result.ok ? 'OK' : 'ERROR',
      lastSyncError: result.ok ? null : (result.error ?? 'Falha ao testar conexão').slice(0, 500),
      lastSyncAt: new Date(),
    },
  });

  return result;
}

export async function syncIntegration(organizationId: string, integrationId: string) {
  const existing = await prisma.monitoringIntegration.findFirst({
    where: { id: integrationId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Integração não encontrada.');
  }

  if (existing.baseUrl) {
    await assertSafeOutboundUrl(existing.baseUrl, { allowPrivate: env.ALLOW_PRIVATE_NETWORK_TARGETS });
  }

  const connector = getMonitoringConnector(existing.type);
  try {
    const syncResult = await connector.syncHostsAndProblems(toRuntimeConfig(existing));
    const now = new Date();
    let updatedResources = 0;
    let discoveredHosts = 0;

    for (const host of syncResult.hosts) {
      const resource = await prisma.networkResource.findFirst({
        where: {
          organizationId,
          integrationId: existing.id,
          externalHostId: host.externalHostId,
          deletedAt: null,
        },
      });

      if (resource) {
        updatedResources++;
        if (resource.status !== 'MAINTENANCE' && resource.status !== host.status) {
          await prisma.networkResource.update({
            where: { id: resource.id },
            data: {
              status: host.status,
              lastStatusChangeAt: now,
              lastCheckedAt: now,
              ...(host.ipAddress && !resource.ipAddress ? { ipAddress: host.ipAddress } : {}),
            },
          });
          sseHub.publishToOrg(organizationId, 'resource.status_changed', {
            resourceId: resource.id,
            status: host.status,
            previousStatus: resource.status,
            timestamp: now.toISOString(),
          });
        } else {
          await prisma.networkResource.update({
            where: { id: resource.id },
            data: { lastCheckedAt: now },
          });
        }
      } else {
        discoveredHosts++;
        await prisma.externalHostDiscovery.upsert({
          where: {
            integrationId_externalHostId: {
              integrationId: existing.id,
              externalHostId: host.externalHostId,
            },
          },
          update: {
            name: host.name,
            ipAddress: host.ipAddress ?? null,
            lastStatus: host.status,
            lastSeenAt: now,
            rawMetaJson: host.rawMeta ? (host.rawMeta as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
          create: {
            organizationId,
            integrationId: existing.id,
            externalHostId: host.externalHostId,
            name: host.name,
            ipAddress: host.ipAddress ?? null,
            lastStatus: host.status,
            lastSeenAt: now,
            rawMetaJson: host.rawMeta ? (host.rawMeta as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
        });
      }
    }

    let eventsProcessed = 0;
    for (const ev of syncResult.events) {
      await applyNormalizedEvent(existing, ev);
      eventsProcessed++;
    }

    await prisma.monitoringIntegration.update({
      where: { id: existing.id },
      data: {
        lastSyncAt: now,
        lastSyncStatus: 'OK',
        lastSyncError: null,
      },
    });

    return {
      ok: true,
      hostsSynced: syncResult.hosts.length,
      updatedResources,
      discoveredHosts,
      eventsProcessed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro desconhecido durante sincronização.';
    await prisma.monitoringIntegration.update({
      where: { id: existing.id },
      data: {
        lastSyncAt: new Date(),
        lastSyncStatus: 'ERROR',
        lastSyncError: message.slice(0, 500),
      },
    });
    throw new BadRequestError(message, 'INTEGRATION_SYNC_FAILED');
  }
}

export async function ingestWebhook(
  providerSlug: 'zabbix' | 'monsta' | 'dude',
  rawToken: string,
  payload: unknown,
) {
  const tokenHash = sha256Hex(rawToken);
  const expectedType = webhookSlugToType(providerSlug);

  const integration = await prisma.monitoringIntegration.findFirst({
    where: {
      webhookTokenHash: tokenHash,
      type: expectedType,
      isActive: true,
      organization: { isActive: true, deletedAt: null },
    },
  });

  if (!integration) {
    throw new NotFoundError('Webhook inválido ou integração inativa.', 'WEBHOOK_NOT_FOUND');
  }

  const connector = getMonitoringConnector(integration.type);
  const config = (integration.configJson as Record<string, unknown> | null) ?? {};
  const normalized = connector.parseWebhookPayload(payload, config);

  if (!normalized) {
    throw new BadRequestError('Payload de webhook não pôde ser interpretado.', 'INVALID_WEBHOOK_PAYLOAD');
  }

  const outcome = await applyNormalizedEvent(integration, normalized);

  await prisma.monitoringIntegration.update({
    where: { id: integration.id },
    data: { lastSyncAt: new Date(), lastSyncStatus: 'OK', lastSyncError: null },
  });

  return { ok: true, ...outcome };
}

// ==================== Fila de Descobertas & CSV ====================

export async function listUnmappedDiscoveries(organizationId: string, integrationId?: string) {
  return prisma.externalHostDiscovery.findMany({
    where: {
      organizationId,
      ...(integrationId ? { integrationId } : {}),
    },
    orderBy: { lastSeenAt: 'desc' },
    include: {
      integration: {
        select: { id: true, name: true, type: true },
      },
    },
  });
}

export async function linkDiscovery(
  organizationId: string,
  discoveryId: string,
  userId: string,
  input: {
    mode: 'create_resource' | 'link_existing';
    resourceId?: string;
    popId?: string | null;
    name?: string;
    resourceType: NetworkResourceType;
    ipAddress?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  },
  ipAddress: string | null,
) {
  const discovery = await prisma.externalHostDiscovery.findFirst({
    where: { id: discoveryId, organizationId },
  });
  if (!discovery) {
    throw new NotFoundError('Dispositivo não encontrado na fila.');
  }

  let resource;
  if (input.mode === 'link_existing') {
    const existing = await prisma.networkResource.findFirst({
      where: { id: input.resourceId, organizationId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundError('Recurso destino não encontrado.');
    }
    resource = await prisma.networkResource.update({
      where: { id: existing.id },
      data: {
        integrationId: discovery.integrationId,
        externalHostId: discovery.externalHostId,
        status: existing.status === 'MAINTENANCE' ? 'MAINTENANCE' : discovery.lastStatus,
      },
    });
  } else {
    resource = await prisma.networkResource.create({
      data: {
        organizationId,
        popId: input.popId ?? null,
        name: input.name || discovery.name,
        ipAddress: input.ipAddress ?? discovery.ipAddress ?? null,
        resourceType: input.resourceType,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        integrationId: discovery.integrationId,
        externalHostId: discovery.externalHostId,
        status: discovery.lastStatus,
        lastStatusChangeAt: new Date(),
      },
    });
  }

  await prisma.$transaction([
    prisma.monitoringEvent.updateMany({
      where: {
        organizationId,
        integrationId: discovery.integrationId,
        resourceId: null,
        title: { contains: discovery.name },
      },
      data: { resourceId: resource.id },
    }),
    prisma.externalHostDiscovery.delete({ where: { id: discovery.id } }),
  ]);

  await recordAudit({
    organizationId,
    userId,
    action: 'EXTERNAL_HOST_LINKED',
    entityType: 'NetworkResource',
    entityId: resource.id,
    metadata: { externalHostId: discovery.externalHostId, mode: input.mode },
    ipAddress,
  });

  sseHub.publishToOrg(organizationId, 'resource.status_changed', {
    resourceId: resource.id,
    status: resource.status,
    timestamp: new Date().toISOString(),
  });

  return resource;
}

export async function deleteDiscovery(organizationId: string, discoveryId: string) {
  const existing = await prisma.externalHostDiscovery.findFirst({
    where: { id: discoveryId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError('Dispositivo não encontrado.');
  }
  await prisma.externalHostDiscovery.delete({ where: { id: existing.id } });
}

export async function importDudeCsv(organizationId: string, integrationId: string, csvText: string) {
  const integration = await prisma.monitoringIntegration.findFirst({
    where: { id: integrationId, organizationId },
  });
  if (!integration) {
    throw new NotFoundError('Integração não encontrada.');
  }

  const parsed = parseDudeCsvImport(csvText);
  if (parsed.length === 0) {
    throw new BadRequestError('Nenhum dispositivo válido encontrado no CSV.', 'EMPTY_CSV');
  }

  const now = new Date();
  let imported = 0;

  for (const row of parsed) {
    const alreadyLinked = await prisma.networkResource.findFirst({
      where: {
        organizationId,
        integrationId: integration.id,
        externalHostId: row.externalHostId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (alreadyLinked) continue;

    await prisma.externalHostDiscovery.upsert({
      where: {
        integrationId_externalHostId: {
          integrationId: integration.id,
          externalHostId: row.externalHostId,
        },
      },
      update: {
        name: row.name,
        ipAddress: row.ipAddress,
        lastSeenAt: now,
      },
      create: {
        organizationId,
        integrationId: integration.id,
        externalHostId: row.externalHostId,
        name: row.name,
        ipAddress: row.ipAddress,
        lastStatus: 'UNKNOWN',
        lastSeenAt: now,
      },
    });
    imported++;
  }

  return { parsed: parsed.length, imported };
}
