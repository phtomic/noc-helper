import { describe, expect, it } from 'vitest';
import { parseNdjsonLines, parseSseDataLines } from '../modules/ai/adapters/sseParser';

function streamFromChunks(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
}

describe('sseParser', () => {
  it('reconstroi eventos SSE fragmentados em múltiplos chunks', async () => {
    const stream = streamFromChunks([
      'data: {"text":"ol',
      'a"}\n\n: comentario\n',
      'data: {"text":" mundo"}\r\n\r\ndata: [DONE]',
    ]);

    const items: string[] = [];
    for await (const line of parseSseDataLines(stream)) {
      items.push(line);
    }

    expect(items).toEqual(['{"text":"ola"}', '{"text":" mundo"}', '[DONE]']);
  });

  it('reconstroi linhas NDJSON fragmentadas', async () => {
    const stream = streamFromChunks([
      '{"a":1}\n{"b":',
      '2}\n\n{"done":true}',
    ]);

    const items: string[] = [];
    for await (const line of parseNdjsonLines(stream)) {
      items.push(line);
    }

    expect(items).toEqual(['{"a":1}', '{"b":2}', '{"done":true}']);
  });
});
