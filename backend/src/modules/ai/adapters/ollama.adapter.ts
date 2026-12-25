import type {
  LlmChatMessage,
  LlmProviderAdapter,
  LlmStreamChunk,
  LlmUsage,
  ResolvedAiConfig,
  TestConnectionResult,
} from '../ai.types';
import { parseNdjsonLines, readSafeErrorBody } from './sseParser';

const DEFAULT_OLLAMA_BASE = 'http://localhost:11434';

function resolveBaseUrl(config: ResolvedAiConfig): string {
  return (config.baseUrl ?? DEFAULT_OLLAMA_BASE).replace(/\/+$/, '');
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

export class OllamaAdapter implements LlmProviderAdapter {
  async testConnection(config: ResolvedAiConfig, signal?: AbortSignal): Promise<TestConnectionResult> {
    const start = Date.now();
    const baseUrl = resolveBaseUrl(config);

    try {
      const res = await fetch(`${baseUrl}/api/tags`, {
        method: 'GET',
        headers: buildHeaders(config),
        signal: signal ?? AbortSignal.timeout(10_000),
      });

      if (res.ok) {
        const json = (await res.json()) as { models?: Array<{ name?: string }> };
        const models = (json.models ?? [])
          .map((m) => m.name)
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
        error: err instanceof Error ? err.message : 'Falha de conexão com o Ollama.',
      };
    }
  }

  async *streamChat(
    config: ResolvedAiConfig,
    messages: LlmChatMessage[],
    signal: AbortSignal,
  ): AsyncGenerator<LlmStreamChunk> {
    const baseUrl = resolveBaseUrl(config);
    const options: Record<string, unknown> = {};

    if (config.temperature !== undefined) {
      options.temperature = config.temperature;
    }
    if (config.maxTokens !== undefined) {
      options.num_predict = config.maxTokens;
    }

    const body: Record<string, unknown> = {
      model: config.model,
      messages,
      stream: true,
      ...(Object.keys(options).length > 0 ? { options } : {}),
    };

    const res = await fetch(`${baseUrl}/api/chat`, {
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

    for await (const line of parseNdjsonLines(res.body)) {
      try {
        const parsed = JSON.parse(line) as {
          message?: { content?: string };
          done?: boolean;
          prompt_eval_count?: number;
          eval_count?: number;
          error?: string;
        };

        if (parsed.error) {
          yield { type: 'error', errorMessage: parsed.error };
          return;
        }

        if (parsed.message?.content) {
          yield { type: 'delta', content: parsed.message.content };
        }

        if (parsed.done) {
          usage = {
            inputTokens: parsed.prompt_eval_count,
            outputTokens: parsed.eval_count,
          };
          break;
        }
      } catch {
        // Ignora linhas malformadas
      }
    }

    yield { type: 'done', usage };
  }
}
