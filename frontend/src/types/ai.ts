export type AiProviderScope = 'ORGANIZATION' | 'USER';

export type AiProviderType = 'OPENAI' | 'ANTHROPIC' | 'GEMINI' | 'OPENAI_COMPATIBLE' | 'OLLAMA';

export type AiProviderTestStatus = 'UNTESTED' | 'OK' | 'ERROR';

export type AiContextType = 'GENERAL' | 'RESOURCE' | 'EVENT' | 'RFO';

export interface AiProviderItem {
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
  lastTestStatus: AiProviderTestStatus;
  lastTestedAt: string | null;
  lastTestError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiProvidersResponse {
  organizationProviders: AiProviderItem[];
  personalProviders: AiProviderItem[];
}

export interface AiTestConnectionResult {
  ok: boolean;
  latencyMs: number;
  models?: string[];
  error?: string;
}

export interface AiPromptPreset {
  id: string;
  label: string;
  description: string;
  prompt: string;
}

export interface AiMessageItem {
  id: string;
  conversationId: string;
  role: 'SYSTEM' | 'USER' | 'ASSISTANT';
  content: string;
  providerUsed: string | null;
  modelUsed: string | null;
  tokensInput: number | null;
  tokensOutput: number | null;
  latencyMs: number | null;
  createdAt: string;
}

export interface AiConversationSummary {
  id: string;
  title: string;
  aiProviderId: string | null;
  modelOverride: string | null;
  contextType: AiContextType;
  contextId: string | null;
  createdAt: string;
  updatedAt: string;
  _count: { messages: number };
}

export interface AiConversationDetail {
  id: string;
  title: string;
  aiProviderId: string | null;
  modelOverride: string | null;
  contextType: AiContextType;
  contextId: string | null;
  contextSummary: string | null;
  createdAt: string;
  updatedAt: string;
  messages: AiMessageItem[];
}

export const AI_PROVIDER_TYPE_LABELS: Record<AiProviderType, string> = {
  OPENAI: 'OpenAI',
  ANTHROPIC: 'Anthropic (Claude)',
  GEMINI: 'Google Gemini',
  OPENAI_COMPATIBLE: 'OpenAI-Compatible (OpenRouter, Groq, DeepSeek...)',
  OLLAMA: 'Ollama (Local / Self-hosted)',
};

export const AI_PROVIDER_DEFAULTS: Record<
  AiProviderType,
  { baseUrl: string; modelPlaceholder: string; requiresKey: boolean; requiresBaseUrl: boolean }
> = {
  OPENAI: {
    baseUrl: '',
    modelPlaceholder: 'gpt-4o-mini',
    requiresKey: true,
    requiresBaseUrl: false,
  },
  ANTHROPIC: {
    baseUrl: '',
    modelPlaceholder: 'claude-sonnet-4-20250514',
    requiresKey: true,
    requiresBaseUrl: false,
  },
  GEMINI: {
    baseUrl: '',
    modelPlaceholder: 'gemini-2.5-flash',
    requiresKey: true,
    requiresBaseUrl: false,
  },
  OPENAI_COMPATIBLE: {
    baseUrl: 'https://openrouter.ai/api/v1',
    modelPlaceholder: 'deepseek/deepseek-chat',
    requiresKey: false,
    requiresBaseUrl: true,
  },
  OLLAMA: {
    baseUrl: 'http://localhost:11434',
    modelPlaceholder: 'llama3.1:8b',
    requiresKey: false,
    requiresBaseUrl: true,
  },
};
