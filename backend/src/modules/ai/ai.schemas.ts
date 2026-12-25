import { AiContextType, AiProviderScope, AiProviderType } from '@prisma/client';
import { z } from 'zod';

const extraConfigSchema = z
  .object({
    temperature: z.number().min(0).max(2).optional(),
    maxTokens: z.number().int().min(64).max(32768).optional(),
  })
  .optional();

export const createAiProviderSchema = z
  .object({
    scope: z.nativeEnum(AiProviderScope),
    name: z.string().trim().min(2, 'Informe um nome para o provedor.').max(100),
    providerType: z.nativeEnum(AiProviderType),
    baseUrl: z.string().trim().url('URL base inválida.').nullable().optional(),
    apiKey: z.string().trim().max(500).nullable().optional(),
    defaultModel: z.string().trim().min(1, 'Informe o modelo padrão.').max(120),
    extraConfig: extraConfigSchema,
    isDefault: z.boolean().optional().default(false),
    isActive: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if ((data.providerType === 'OPENAI_COMPATIBLE' || data.providerType === 'OLLAMA') && !data.baseUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['baseUrl'],
        message: 'A URL base é obrigatória para provedores OpenAI-Compatible e Ollama.',
      });
    }
    if (
      (data.providerType === 'OPENAI' || data.providerType === 'ANTHROPIC' || data.providerType === 'GEMINI') &&
      (!data.apiKey || data.apiKey.length < 4)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['apiKey'],
        message: 'A API Key é obrigatória para este provedor.',
      });
    }
  });

export const updateAiProviderSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  baseUrl: z.string().trim().url('URL base inválida.').nullable().optional(),
  apiKey: z.string().trim().max(500).nullable().optional(),
  clearApiKey: z.boolean().optional(),
  defaultModel: z.string().trim().min(1).max(120).optional(),
  extraConfig: extraConfigSchema,
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  aiProviderId: z.string().uuid().nullable().optional(),
  modelOverride: z.string().trim().min(1).max(120).nullable().optional(),
  contextType: z.nativeEnum(AiContextType).optional().default('GENERAL'),
  contextId: z.string().uuid().nullable().optional(),
  contextSummary: z.string().trim().max(8000).nullable().optional(),
});

export const updateConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  aiProviderId: z.string().uuid().nullable().optional(),
  modelOverride: z.string().trim().min(1).max(120).nullable().optional(),
});

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Digite uma mensagem.').max(20000),
  aiProviderId: z.string().uuid().nullable().optional(),
  modelOverride: z.string().trim().min(1).max(120).nullable().optional(),
});

export const uuidIdParamSchema = z.object({
  id: z.string().uuid('ID inválido.'),
});
