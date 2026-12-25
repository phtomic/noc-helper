import type {
  LlmChatMessage,
  LlmProviderAdapter,
  LlmStreamChunk,
  LlmUsage,
  ResolvedAiConfig,
  TestConnectionResult,
} from '../ai.types';
import { parseSseDataLines, readSafeErrorBody } from './sseParser';

const DEFAULT_GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function resolveBaseUrl(config: ResolvedAiConfig): string {
  return (config.baseUrl ?? DEFAULT_GEMINI_BASE).replace(/\/+$/, '');
}

function buildHeaders(config: ResolvedAiConfig): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(config.apiKey ? { 'x-goog-api-key': config.apiKey } : {}),
    ...config.extraHeaders,
  };
}

export class GeminiAdapter implements LlmProviderAdapter {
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
        const json = (await res.json()) as {
          models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
        };
        const models = (json.models ?? [])
          .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
          .map((m) => m.name?.replace(/^models\//, ''))
          .filter((id): id is string => Boolean(id))
          .slice(0, 100);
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
        error: err instanceof Error ? err.message : 'Falha de conexão com o Google Gemini.',
      };
    }
  }

  async *streamChat(
    config: ResolvedAiConfig,
    messages: LlmChatMessage[],
    signal: AbortSignal,
  ): AsyncGenerator<LlmStreamChunk> {
    const baseUrl = resolveBaseUrl(config);
    const modelName = config.model.replace(/^models\//, '');

    const systemText = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');

    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const body: Record<string, unknown> = { contents };

    if (systemText) {
      body.systemInstruction = {
        parts: [{ text: systemText }],
      };
    }

    const generationConfig: Record<string, unknown> = {};
    if (config.temperature !== undefined) {
      generationConfig.temperature = config.temperature;
    }
    if (config.maxTokens !== undefined) {
      generationConfig.maxOutputTokens = config.maxTokens;
    }
    if (Object.keys(generationConfig).length > 0) {
      body.generationConfig = generationConfig;
    }

    const res = await fetch(`${baseUrl}/models/${encodeURIComponent(modelName)}:streamGenerateContent?alt=sse`, {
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
      try {
        const parsed = JSON.parse(data) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
          error?: { message?: string };
        };

        if (parsed.error?.message) {
          yield { type: 'error', errorMessage: parsed.error.message };
          return;
        }

        const parts = parsed.candidates?.[0]?.content?.parts ?? [];
        for (const part of parts) {
          if (part.text) {
            yield { type: 'delta', content: part.text };
          }
        }

        if (parsed.usageMetadata) {
          usage = {
            inputTokens: parsed.usageMetadata.promptTokenCount,
            outputTokens: parsed.usageMetadata.candidatesTokenCount,
          };
        }
      } catch {
        // Ignora event chunks não-JSON
      }
    }

    yield { type: 'done', usage };
  }
}
