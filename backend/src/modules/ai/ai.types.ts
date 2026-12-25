import type { AiProviderType } from '@prisma/client';

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface LlmStreamChunk {
  type: 'delta' | 'done' | 'error';
  content?: string;
  usage?: LlmUsage;
  errorMessage?: string;
}

export interface ResolvedAiConfig {
  id: string;
  name: string;
  providerType: AiProviderType;
  baseUrl: string | null;
  apiKey: string | null;
  model: string;
  temperature?: number;
  maxTokens?: number;
  extraHeaders?: Record<string, string>;
}

export interface TestConnectionResult {
  ok: boolean;
  latencyMs: number;
  models?: string[];
  error?: string;
}

export interface LlmProviderAdapter {
  testConnection(config: ResolvedAiConfig, signal?: AbortSignal): Promise<TestConnectionResult>;
  streamChat(
    config: ResolvedAiConfig,
    messages: LlmChatMessage[],
    signal: AbortSignal,
  ): AsyncGenerator<LlmStreamChunk>;
}
