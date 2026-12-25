import type {
  LlmChatMessage,
  LlmProviderAdapter,
  LlmStreamChunk,
  LlmUsage,
  ResolvedAiConfig,
  TestConnectionResult,
} from '../ai.types';
import { parseSseDataLines, readSafeErrorBody } from './sseParser';

const DEFAULT_OPENAI_BASE = 'https://api.openai.com/v1';

function resolveBaseUrl(config: ResolvedAiConfig): string {
  return (config.baseUrl ?? DEFAULT_OPENAI_BASE).replace(/\/+$/, '');
}

function buildHeaders(config: ResolvedAiConfig): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...config.extraHeaders,
  };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }
  return headers;
}

export class OpenAiCompatibleAdapter implements LlmProviderAdapter {
  async testConnection(config: ResolvedAiConfig, signal?: AbortSignal): Promise<TestConnectionResult> {
    const start = Date.now();
    const baseUrl = resolveBaseUrl(config);
    const headers = buildHeaders(config);

    try {
      const modelsRes = await fetch(`${baseUrl}/models`, {
        method: 'GET',
        headers,
        signal: signal ?? AbortSignal.timeout(10_000),
      });

      if (modelsRes.ok) {
        const json = (await modelsRes.json()) as { data?: Array<{ id?: string }> };
        const models = (json.data ?? [])
          .map((m) => m.id)
          .filter((id): id is string => Boolean(id))
          .slice(0, 100);
        return { ok: true, latencyMs: Date.now() - start, models };
      }

      // Alguns endpoints compatíveis não implementam GET /models; tenta chamada mínima
      if (modelsRes.status === 404 || modelsRes.status === 405) {
        const probeRes = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: config.model,
            messages: [{ role: 'user', content: 'ping' }],
            max_tokens: 1,
          }),
          signal: signal ?? AbortSignal.timeout(15_000),
        });

        if (probeRes.ok) {
          return { ok: true, latencyMs: Date.now() - start };
        }
        return {
          ok: false,
          latencyMs: Date.now() - start,
          error: await readSafeErrorBody(probeRes),
        };
      }

      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: await readSafeErrorBody(modelsRes),
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : 'Falha de conexão com o provedor.',
      };
    }
  }

  async *streamChat(
    config: ResolvedAiConfig,
    messages: LlmChatMessage[],
    signal: AbortSignal,
  ): AsyncGenerator<LlmStreamChunk> {
    const baseUrl = resolveBaseUrl(config);
    const body: Record<string, unknown> = {
      model: config.model,
      messages,
      stream: true,
    };

    if (config.temperature !== undefined) {
      body.temperature = config.temperature;
    }
    if (config.maxTokens !== undefined) {
      body.max_tokens = config.maxTokens;
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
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

    let usage: LlmUsage | undefined;

    for await (const data of parseSseDataLines(res.body)) {
      if (data === '[DONE]') {
        break;
      }

      try {
        const parsed = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          error?: { message?: string };
        };

        if (parsed.error?.message) {
          yield { type: 'error', errorMessage: parsed.error.message };
          return;
        }

        const deltaText = parsed.choices?.[0]?.delta?.content;
        if (deltaText) {
          yield { type: 'delta', content: deltaText };
        }

        if (parsed.usage) {
          usage = {
            inputTokens: parsed.usage.prompt_tokens,
            outputTokens: parsed.usage.completion_tokens,
          };
        }
      } catch {
        // Ignora event chunks não-JSON ocasionais
      }
    }

    yield { type: 'done', usage };
  }
}
