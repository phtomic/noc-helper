import type {
  LlmChatMessage,
  LlmProviderAdapter,
  LlmStreamChunk,
  LlmUsage,
  ResolvedAiConfig,
  TestConnectionResult,
} from '../ai.types';
import { parseSseDataLines, readSafeErrorBody } from './sseParser';

const DEFAULT_ANTHROPIC_BASE = 'https://api.anthropic.com/v1';
const ANTHROPIC_VERSION = '2023-06-01';

function resolveBaseUrl(config: ResolvedAiConfig): string {
  return (config.baseUrl ?? DEFAULT_ANTHROPIC_BASE).replace(/\/+$/, '');
}

function buildHeaders(config: ResolvedAiConfig): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'anthropic-version': ANTHROPIC_VERSION,
    ...(config.apiKey ? { 'x-api-key': config.apiKey } : {}),
    ...config.extraHeaders,
  };
}

export class AnthropicAdapter implements LlmProviderAdapter {
  async testConnection(config: ResolvedAiConfig, signal?: AbortSignal): Promise<TestConnectionResult> {
    const start = Date.now();
    const baseUrl = resolveBaseUrl(config);

    try {
      const res = await fetch(`${baseUrl}/models`, {
        method: 'GET',
        headers: buildHeaders(config),
        signal: signal ?? AbortSignal.timeout(10_000),
      });

      if (res.ok) {
        const json = (await res.json()) as { data?: Array<{ id?: string }> };
        const models = (json.data ?? [])
          .map((m) => m.id)
          .filter((id): id is string => Boolean(id));
        return { ok: true, latencyMs: Date.now() - start, models };
      }

      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: await readSafeErrorBody(res),
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : 'Falha de conexão com a Anthropic.',
      };
    }
  }

  async *streamChat(
    config: ResolvedAiConfig,
    messages: LlmChatMessage[],
    signal: AbortSignal,
  ): AsyncGenerator<LlmStreamChunk> {
    const baseUrl = resolveBaseUrl(config);
    const systemPrompt = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');

    const chatMessages = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    const body: Record<string, unknown> = {
      model: config.model,
      max_tokens: config.maxTokens ?? 4096,
      messages: chatMessages,
      stream: true,
    };

    if (systemPrompt) {
      body.system = systemPrompt;
    }
    if (config.temperature !== undefined) {
      body.temperature = config.temperature;
    }

    const res = await fetch(`${baseUrl}/messages`, {
      method: 'POST',
      headers: buildHeaders(config),
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok || !res.body) {
      yield {
        type: 'error',
        errorMessage: await readSafeErrorBody(res),
      };
      return;
    }

    const usage: LlmUsage = {};

    for await (const data of parseSseDataLines(res.body)) {
      try {
        const parsed = JSON.parse(data) as {
          type?: string;
          delta?: { type?: string; text?: string };
          message?: { usage?: { input_tokens?: number; output_tokens?: number } };
          usage?: { output_tokens?: number };
          error?: { message?: string };
        };

        if (parsed.type === 'error' || parsed.error?.message) {
          yield {
            type: 'error',
            errorMessage: parsed.error?.message ?? 'Erro reportado pela Anthropic.',
          };
          return;
        }

        if (parsed.type === 'message_start' && parsed.message?.usage?.input_tokens !== undefined) {
          usage.inputTokens = parsed.message.usage.input_tokens;
        }

        if (parsed.type === 'content_block_delta' && parsed.delta?.type === 'text_delta' && parsed.delta.text) {
          yield { type: 'delta', content: parsed.delta.text };
        }

        if (parsed.type === 'message_delta' && parsed.usage?.output_tokens !== undefined) {
          usage.outputTokens = parsed.usage.output_tokens;
        }
      } catch {
        // Ignora event chunks não-JSON
      }
    }

    yield {
      type: 'done',
      usage: usage.inputTokens !== undefined || usage.outputTokens !== undefined ? usage : undefined,
    };
  }
}
