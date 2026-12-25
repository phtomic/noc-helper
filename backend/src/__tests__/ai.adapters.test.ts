import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnthropicAdapter } from '../modules/ai/adapters/anthropic.adapter';
import { GeminiAdapter } from '../modules/ai/adapters/gemini.adapter';
import { OllamaAdapter } from '../modules/ai/adapters/ollama.adapter';
import { OpenAiCompatibleAdapter } from '../modules/ai/adapters/openai.adapter';
import type { LlmStreamChunk, ResolvedAiConfig } from '../modules/ai/ai.types';

function makeStreamResponse(content: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(content));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

async function collectChunks(gen: AsyncGenerator<LlmStreamChunk>): Promise<LlmStreamChunk[]> {
  const chunks: LlmStreamChunk[] = [];
  for await (const c of gen) {
    chunks.push(c);
  }
  return chunks;
}

const baseConfig: ResolvedAiConfig = {
  id: 'p1',
  name: 'Teste',
  providerType: 'OPENAI',
  baseUrl: null,
  apiKey: 'secret-key',
  model: 'test-model',
};

describe('LLM adapters', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('OpenAiCompatibleAdapter faz streaming SSE e extrai texto + usage', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      makeStreamResponse(
        [
          'data: {"choices":[{"delta":{"content":"Olá "}}]}',
          'data: {"choices":[{"delta":{"content":"NOC"}}]}',
          'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":4}}',
          'data: [DONE]',
        ].join('\n\n'),
      ),
    );

    const adapter = new OpenAiCompatibleAdapter();
    const chunks = await collectChunks(
      adapter.streamChat(baseConfig, [{ role: 'user', content: 'oi' }], new AbortController().signal),
    );

    expect(chunks).toEqual([
      { type: 'delta', content: 'Olá ' },
      { type: 'delta', content: 'NOC' },
      { type: 'done', usage: { inputTokens: 12, outputTokens: 4 } },
    ]);
  });

  it('AnthropicAdapter faz streaming SSE e extrai usage de message_start/message_delta', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      makeStreamResponse(
        [
          'data: {"type":"message_start","message":{"usage":{"input_tokens":20}}}',
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"BGP UP"}}',
          'data: {"type":"message_delta","usage":{"output_tokens":5}}',
        ].join('\n\n'),
      ),
    );

    const adapter = new AnthropicAdapter();
    const chunks = await collectChunks(
      adapter.streamChat(
        { ...baseConfig, providerType: 'ANTHROPIC' },
        [
          { role: 'system', content: 'sys' },
          { role: 'user', content: 'status' },
        ],
        new AbortController().signal,
      ),
    );

    expect(chunks).toEqual([
      { type: 'delta', content: 'BGP UP' },
      { type: 'done', usage: { inputTokens: 20, outputTokens: 5 } },
    ]);
  });

  it('GeminiAdapter faz streaming SSE e extrai candidatos + usageMetadata', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      makeStreamResponse(
        [
          'data: {"candidates":[{"content":{"parts":[{"text":"Ping OK"}]}}],"usageMetadata":{"promptTokenCount":8,"candidatesTokenCount":2}}',
        ].join('\n\n'),
      ),
    );

    const adapter = new GeminiAdapter();
    const chunks = await collectChunks(
      adapter.streamChat(
        { ...baseConfig, providerType: 'GEMINI' },
        [{ role: 'user', content: 'teste' }],
        new AbortController().signal,
      ),
    );

    expect(chunks).toEqual([
      { type: 'delta', content: 'Ping OK' },
      { type: 'done', usage: { inputTokens: 8, outputTokens: 2 } },
    ]);
  });

  it('OllamaAdapter testa conexão (/api/tags) e faz streaming NDJSON (/api/chat)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ models: [{ name: 'llama3.1:8b' }] }), { status: 200 }),
    );

    const adapter = new OllamaAdapter();
    const testResult = await adapter.testConnection({
      ...baseConfig,
      providerType: 'OLLAMA',
      baseUrl: 'http://localhost:11434',
      apiKey: null,
    });
    expect(testResult.ok).toBe(true);
    expect(testResult.models).toEqual(['llama3.1:8b']);

    fetchMock.mockResolvedValueOnce(
      makeStreamResponse(
        [
          '{"message":{"content":"OLT "},"done":false}',
          '{"message":{"content":"online"},"done":false}',
          '{"done":true,"prompt_eval_count":15,"eval_count":6}',
        ].join('\n'),
      ),
    );

    const chunks = await collectChunks(
      adapter.streamChat(
        { ...baseConfig, providerType: 'OLLAMA', baseUrl: 'http://localhost:11434', apiKey: null },
        [{ role: 'user', content: 'status' }],
        new AbortController().signal,
      ),
    );

    expect(chunks).toEqual([
      { type: 'delta', content: 'OLT ' },
      { type: 'delta', content: 'online' },
      { type: 'done', usage: { inputTokens: 15, outputTokens: 6 } },
    ]);
  });
});
