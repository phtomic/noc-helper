import {
  Prisma,
  type AiContextType,
  type AiProvider,
  type AiProviderScope,
  type AiProviderType,
  type OrganizationRole,
} from '@prisma/client';
import { decryptSecret, encryptSecret, maskSecret } from '../../config/crypto';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../shared/errors';
import { hasPermission } from '../../shared/permissions';
import { assertSafeOutboundUrl } from '../../shared/ssrf';
import { recordAudit } from '../audit/audit.service';
import { getLlmAdapter } from './adapters';
import { NOC_BASE_SYSTEM_PROMPT } from './ai.presets';
import type { LlmChatMessage, ResolvedAiConfig } from './ai.types';

const HISTORY_MESSAGE_LIMIT = 30;

export interface SafeAiProviderDto {
  id: string;
  scope: AiProviderScope;
  organizationId: string | null;
  name: string;
  providerType: AiProviderType;
  baseUrl: string | null;
  hasApiKey: boolean;
  keyHint: string | null;
  defaultModel: string;
  extraConfig: { temperature?: number; maxTokens?: number } | null;
  isDefault: boolean;
  isActive: boolean;
  lastTestStatus: string;
  lastTestedAt: Date | null;
  lastTestError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function toSafeProvider(p: AiProvider): SafeAiProviderDto {
  const extra = p.extraConfigJson as { temperature?: number; maxTokens?: number } | null;
  return {
    id: p.id,
    scope: p.scope,
    organizationId: p.organizationId,
    name: p.name,
    providerType: p.providerType,
    baseUrl: p.baseUrl,
    hasApiKey: Boolean(p.encryptedApiKey),
    keyHint: p.keyHint,
    defaultModel: p.defaultModel,
    extraConfig: extra ?? null,
    isDefault: p.isDefault,
    isActive: p.isActive,
    lastTestStatus: p.lastTestStatus,
    lastTestedAt: p.lastTestedAt,
    lastTestError: p.lastTestError,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

function toResolvedConfig(p: AiProvider, modelOverride?: string | null): ResolvedAiConfig {
  const extra = p.extraConfigJson as { temperature?: number; maxTokens?: number } | null;
  return {
    id: p.id,
    name: p.name,
    providerType: p.providerType,
    baseUrl: p.baseUrl,
    apiKey: p.encryptedApiKey ? decryptSecret(p.encryptedApiKey) : null,
    model: modelOverride?.trim() || p.defaultModel,
    temperature: extra?.temperature,
    maxTokens: extra?.maxTokens,
  };
}

async function assertProviderEditable(
  provider: AiProvider,
  organizationId: string,
  userId: string,
  role: OrganizationRole,
) {
  if (provider.scope === 'ORGANIZATION') {
    if (provider.organizationId !== organizationId) {
      throw new NotFoundError('Provedor de IA não encontrado.');
    }
    if (!hasPermission(role, 'ai:provider_org_manage')) {
      throw new ForbiddenError('Apenas OWNER/ADMIN pode alterar chaves da empresa.', 'PERMISSION_DENIED');
    }
    return;
  }

  // Escopo USER: somente o próprio dono pode ver/editar/excluir
  if (provider.userId !== userId) {
    throw new NotFoundError('Provedor de IA não encontrado.');
  }
}

export async function listProviders(organizationId: string, userId: string) {
  const [orgProviders, userProviders] = await Promise.all([
    prisma.aiProvider.findMany({
      where: {
        scope: 'ORGANIZATION',
        organizationId,
      },
      orderBy: [{ isDefault: 'desc' }, { isActive: 'desc' }, { name: 'asc' }],
    }),
    prisma.aiProvider.findMany({
      where: {
        scope: 'USER',
        userId,
      },
      orderBy: [{ isDefault: 'desc' }, { isActive: 'desc' }, { name: 'asc' }],
    }),
  ]);

  return {
    organizationProviders: orgProviders.map(toSafeProvider),
    personalProviders: userProviders.map(toSafeProvider),
  };
}

export async function createProvider(
  organizationId: string,
  userId: string,
  role: OrganizationRole,
  input: {
    scope: AiProviderScope;
    name: string;
    providerType: AiProviderType;
    baseUrl?: string | null;
    apiKey?: string | null;
    defaultModel: string;
    extraConfig?: { temperature?: number; maxTokens?: number };
    isDefault: boolean;
    isActive: boolean;
  },
  ipAddress: string | null,
) {
  if (input.scope === 'ORGANIZATION' && !hasPermission(role, 'ai:provider_org_manage')) {
    throw new ForbiddenError('Apenas OWNER/ADMIN pode cadastrar chaves de IA da empresa.', 'PERMISSION_DENIED');
  }

  if (input.baseUrl) {
    await assertSafeOutboundUrl(input.baseUrl, { allowPrivate: env.ALLOW_LOCAL_LLM_URLS });
  }

  const encryptedApiKey = input.apiKey ? encryptSecret(input.apiKey) : null;
  const keyHint = input.apiKey ? maskSecret(input.apiKey) : null;

  const created = await prisma.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.aiProvider.updateMany({
        where:
          input.scope === 'ORGANIZATION'
            ? { scope: 'ORGANIZATION', organizationId, isDefault: true }
            : { scope: 'USER', userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    return tx.aiProvider.create({
      data: {
        scope: input.scope,
        organizationId: input.scope === 'ORGANIZATION' ? organizationId : null,
        userId,
        name: input.name,
        providerType: input.providerType,
        baseUrl: input.baseUrl ?? null,
        encryptedApiKey,
        keyHint,
        defaultModel: input.defaultModel,
        extraConfigJson: input.extraConfig ? (input.extraConfig as Prisma.InputJsonValue) : Prisma.JsonNull,
        isDefault: input.isDefault,
        isActive: input.isActive,
      },
    });
  });

  await recordAudit({
    organizationId: input.scope === 'ORGANIZATION' ? organizationId : null,
    userId,
    action: 'AI_PROVIDER_CREATED',
    entityType: 'AiProvider',
    entityId: created.id,
    metadata: { scope: created.scope, providerType: created.providerType, name: created.name },
    ipAddress,
  });

  return toSafeProvider(created);
}

export async function updateProvider(
  providerId: string,
  organizationId: string,
  userId: string,
  role: OrganizationRole,
  input: {
    name?: string;
    baseUrl?: string | null;
    apiKey?: string | null;
    clearApiKey?: boolean;
    defaultModel?: string;
    extraConfig?: { temperature?: number; maxTokens?: number };
    isDefault?: boolean;
    isActive?: boolean;
  },
  ipAddress: string | null,
) {
  const existing = await prisma.aiProvider.findUnique({ where: { id: providerId } });
  if (!existing) {
    throw new NotFoundError('Provedor de IA não encontrado.');
  }

  await assertProviderEditable(existing, organizationId, userId, role);

  if (input.baseUrl) {
    await assertSafeOutboundUrl(input.baseUrl, { allowPrivate: env.ALLOW_LOCAL_LLM_URLS });
  }

  const keyUpdate: { encryptedApiKey?: string | null; keyHint?: string | null } = {};
  if (input.clearApiKey) {
    keyUpdate.encryptedApiKey = null;
    keyUpdate.keyHint = null;
  } else if (input.apiKey && input.apiKey.trim().length > 0) {
    keyUpdate.encryptedApiKey = encryptSecret(input.apiKey);
    keyUpdate.keyHint = maskSecret(input.apiKey);
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.aiProvider.updateMany({
        where:
          existing.scope === 'ORGANIZATION'
            ? { scope: 'ORGANIZATION', organizationId, id: { not: existing.id }, isDefault: true }
            : { scope: 'USER', userId, id: { not: existing.id }, isDefault: true },
        data: { isDefault: false },
      });
    }

    return tx.aiProvider.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.baseUrl !== undefined ? { baseUrl: input.baseUrl } : {}),
        ...(input.defaultModel !== undefined ? { defaultModel: input.defaultModel } : {}),
        ...(input.extraConfig !== undefined
          ? { extraConfigJson: input.extraConfig as Prisma.InputJsonValue }
          : {}),
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...keyUpdate,
      },
    });
  });

  await recordAudit({
    organizationId: existing.scope === 'ORGANIZATION' ? organizationId : null,
    userId,
    action: 'AI_PROVIDER_UPDATED',
    entityType: 'AiProvider',
    entityId: updated.id,
    metadata: { scope: updated.scope, name: updated.name, keyChanged: Boolean(keyUpdate.encryptedApiKey !== undefined) },
    ipAddress,
  });

  return toSafeProvider(updated);
}

export async function deleteProvider(
  providerId: string,
  organizationId: string,
  userId: string,
  role: OrganizationRole,
  ipAddress: string | null,
) {
  const existing = await prisma.aiProvider.findUnique({ where: { id: providerId } });
  if (!existing) {
    throw new NotFoundError('Provedor de IA não encontrado.');
  }

  await assertProviderEditable(existing, organizationId, userId, role);

  await prisma.aiProvider.delete({ where: { id: existing.id } });

  await recordAudit({
    organizationId: existing.scope === 'ORGANIZATION' ? organizationId : null,
    userId,
    action: 'AI_PROVIDER_DELETED',
    entityType: 'AiProvider',
    entityId: existing.id,
    metadata: { scope: existing.scope, name: existing.name },
    ipAddress,
  });
}

export async function testProviderConnection(
  providerId: string,
  organizationId: string,
  userId: string,
  role: OrganizationRole,
) {
  const existing = await prisma.aiProvider.findUnique({ where: { id: providerId } });
  if (!existing) {
    throw new NotFoundError('Provedor de IA não encontrado.');
  }

  await assertProviderEditable(existing, organizationId, userId, role);

  if (existing.baseUrl) {
    await assertSafeOutboundUrl(existing.baseUrl, { allowPrivate: env.ALLOW_LOCAL_LLM_URLS });
  }

  const adapter = getLlmAdapter(existing.providerType);
  const resolved = toResolvedConfig(existing);
  const result = await adapter.testConnection(resolved);

  await prisma.aiProvider.update({
    where: { id: existing.id },
    data: {
      lastTestStatus: result.ok ? 'OK' : 'ERROR',
      lastTestedAt: new Date(),
      lastTestError: result.ok ? null : (result.error ?? 'Falha ao conectar.').slice(0, 500),
    },
  });

  return result;
}

export async function resolveProviderForUser(
  organizationId: string,
  userId: string,
  requestedProviderId?: string | null,
): Promise<AiProvider> {
  if (requestedProviderId) {
    const provider = await prisma.aiProvider.findFirst({
      where: {
        id: requestedProviderId,
        isActive: true,
        OR: [
          { scope: 'ORGANIZATION', organizationId },
          { scope: 'USER', userId },
        ],
      },
    });
    if (!provider) {
      throw new NotFoundError('Provedor de IA selecionado não encontrado ou inativo.', 'AI_PROVIDER_NOT_FOUND');
    }
    return provider;
  }

  // Prioridade: padrão pessoal -> padrão da empresa -> qualquer ativo da empresa -> qualquer ativo pessoal
  const candidates = await prisma.aiProvider.findMany({
    where: {
      isActive: true,
      OR: [
        { scope: 'USER', userId },
        { scope: 'ORGANIZATION', organizationId },
      ],
    },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
  });

  const chosen =
    candidates.find((c) => c.scope === 'USER' && c.isDefault) ??
    candidates.find((c) => c.scope === 'ORGANIZATION' && c.isDefault) ??
    candidates.find((c) => c.scope === 'ORGANIZATION') ??
    candidates[0];

  if (!chosen) {
    throw new BadRequestError(
      'Nenhum provedor de IA configurado. Configure uma chave da empresa ou pessoal antes de conversar.',
      'NO_AI_PROVIDER_CONFIGURED',
    );
  }

  return chosen;
}

export async function listConversations(organizationId: string, userId: string) {
  return prisma.aiConversation.findMany({
    where: { organizationId, userId },
    orderBy: { updatedAt: 'desc' },
    take: 100,
    select: {
      id: true,
      title: true,
      aiProviderId: true,
      modelOverride: true,
      contextType: true,
      contextId: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { messages: true } },
    },
  });
}

export async function createConversation(
  organizationId: string,
  userId: string,
  input: {
    title?: string;
    aiProviderId?: string | null;
    modelOverride?: string | null;
    contextType: AiContextType;
    contextId?: string | null;
    contextSummary?: string | null;
  },
) {
  if (input.aiProviderId) {
    await resolveProviderForUser(organizationId, userId, input.aiProviderId);
  }

  return prisma.aiConversation.create({
    data: {
      organizationId,
      userId,
      title: input.title ?? 'Nova conversa',
      aiProviderId: input.aiProviderId ?? null,
      modelOverride: input.modelOverride ?? null,
      contextType: input.contextType,
      contextId: input.contextId ?? null,
      contextSummary: input.contextSummary ?? null,
    },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });
}

export async function getConversation(conversationId: string, organizationId: string, userId: string) {
  const conv = await prisma.aiConversation.findFirst({
    where: { id: conversationId, organizationId, userId },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!conv) {
    throw new NotFoundError('Conversa não encontrada.');
  }

  return conv;
}

export async function updateConversation(
  conversationId: string,
  organizationId: string,
  userId: string,
  input: { title?: string; aiProviderId?: string | null; modelOverride?: string | null },
) {
  const existing = await prisma.aiConversation.findFirst({
    where: { id: conversationId, organizationId, userId },
  });
  if (!existing) {
    throw new NotFoundError('Conversa não encontrada.');
  }

  if (input.aiProviderId) {
    await resolveProviderForUser(organizationId, userId, input.aiProviderId);
  }

  return prisma.aiConversation.update({
    where: { id: existing.id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.aiProviderId !== undefined ? { aiProviderId: input.aiProviderId } : {}),
      ...(input.modelOverride !== undefined ? { modelOverride: input.modelOverride } : {}),
    },
  });
}

export async function deleteConversation(conversationId: string, organizationId: string, userId: string) {
  const existing = await prisma.aiConversation.findFirst({
    where: { id: conversationId, organizationId, userId },
  });
  if (!existing) {
    throw new NotFoundError('Conversa não encontrada.');
  }

  await prisma.aiConversation.delete({ where: { id: existing.id } });
}

export async function prepareChatExecution(
  conversationId: string,
  organizationId: string,
  userId: string,
  input: { content: string; aiProviderId?: string | null; modelOverride?: string | null },
) {
  const conversation = await prisma.aiConversation.findFirst({
    where: { id: conversationId, organizationId, userId },
  });

  if (!conversation) {
    throw new NotFoundError('Conversa não encontrada.');
  }

  const providerIdToUse = input.aiProviderId !== undefined ? input.aiProviderId : conversation.aiProviderId;
  const provider = await resolveProviderForUser(organizationId, userId, providerIdToUse);

  if (provider.baseUrl) {
    await assertSafeOutboundUrl(provider.baseUrl, { allowPrivate: env.ALLOW_LOCAL_LLM_URLS });
  }

  const modelOverride =
    input.modelOverride !== undefined ? input.modelOverride : conversation.modelOverride;
  const resolvedConfig = toResolvedConfig(provider, modelOverride);

  const userMessage = await prisma.aiMessage.create({
    data: {
      conversationId: conversation.id,
      role: 'USER',
      content: input.content,
    },
  });

  const shouldUpdateTitle = conversation.title === 'Nova conversa';
  const generatedTitle = shouldUpdateTitle
    ? input.content.replace(/\s+/g, ' ').slice(0, 60) + (input.content.length > 60 ? '...' : '')
    : conversation.title;

  await prisma.aiConversation.update({
    where: { id: conversation.id },
    data: {
      title: generatedTitle,
      aiProviderId: provider.id,
      modelOverride: modelOverride ?? null,
      updatedAt: new Date(),
    },
  });

  const recentMessages = await prisma.aiMessage.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_MESSAGE_LIMIT,
  });

  recentMessages.reverse();

  const systemParts = [NOC_BASE_SYSTEM_PROMPT];
  if (conversation.contextSummary) {
    systemParts.push(`Contexto operacional anexado (${conversation.contextType}):\n${conversation.contextSummary}`);
  }

  const llmMessages: LlmChatMessage[] = [
    { role: 'system', content: systemParts.join('\n\n') },
    ...recentMessages.map((m) => ({
      role: m.role.toLowerCase() as 'system' | 'user' | 'assistant',
      content: m.content,
    })),
  ];

  return {
    conversation,
    userMessage,
    generatedTitle,
    provider,
    resolvedConfig,
    llmMessages,
  };
}

export async function saveAssistantMessage(input: {
  conversationId: string;
  content: string;
  providerUsed: string;
  modelUsed: string;
  tokensInput?: number;
  tokensOutput?: number;
  latencyMs: number;
}) {
  return prisma.aiMessage.create({
    data: {
      conversationId: input.conversationId,
      role: 'ASSISTANT',
      content: input.content,
      providerUsed: input.providerUsed,
      modelUsed: input.modelUsed,
      tokensInput: input.tokensInput ?? null,
      tokensOutput: input.tokensOutput ?? null,
      latencyMs: input.latencyMs,
    },
  });
}
