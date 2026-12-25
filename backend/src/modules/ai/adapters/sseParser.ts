/**
 * Lê um ReadableStream de bytes e emite o payload após "data:" de eventos SSE.
 */
export async function* parseSseDataLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data) {
          yield data;
        }
      }
    }

    buffer += decoder.decode();
    if (buffer.trim().startsWith('data:')) {
      const data = buffer.trim().slice(5).trim();
      if (data) {
        yield data;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Lê um ReadableStream de bytes e emite cada linha não vazia (formato NDJSON usado pelo Ollama).
 */
export async function* parseNdjsonLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) {
          yield trimmed;
        }
      }
    }

    buffer += decoder.decode();
    const rest = buffer.trim();
    if (rest) {
      yield rest;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function readSafeErrorBody(res: Response): Promise<string> {
  try {
    const text = await res.text();
    return text.slice(0, 400).trim() || `HTTP ${res.status} ${res.statusText}`;
  } catch {
    return `HTTP ${res.status} ${res.statusText}`;
  }
}
