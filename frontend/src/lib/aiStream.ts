import { ApiError, getAccessToken, refreshAccessToken } from './api';
import type { AiMessageItem } from '@/types/ai';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export type AiStreamEvent =
  | {
      type: 'meta';
      conversationTitle: string;
      userMessage: AiMessageItem;
      providerUsed: string;
      modelUsed: string;
    }
  | { type: 'delta'; content: string }
  | { type: 'done'; message?: AiMessageItem }
  | { type: 'error'; errorMessage: string };

export async function streamAiMessage(params: {
  conversationId: string;
  content: string;
  aiProviderId?: string | null;
  modelOverride?: string | null;
  signal: AbortSignal;
  onEvent: (event: AiStreamEvent) => void;
  retry?: boolean;
}): Promise<void> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}/api/v1/ai/conversations/${params.conversationId}/messages`, {
    method: 'POST',
    headers,
    credentials: 'include',
    signal: params.signal,
    body: JSON.stringify({
      content: params.content,
      aiProviderId: params.aiProviderId ?? null,
      modelOverride: params.modelOverride ?? null,
    }),
  });

  if (res.status === 401 && !params.retry) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return streamAiMessage({ ...params, retry: true });
    }
  }

  if (!res.ok) {
    let message = `Erro ao enviar mensagem (${res.status}).`;
    let code = 'AI_STREAM_FAILED';
    try {
      const json = (await res.json()) as { error?: { code?: string; message?: string } };
      message = json.error?.message ?? message;
      code = json.error?.code ?? code;
    } catch {
      // ignora
    }
    throw new ApiError(res.status, code, message);
  }

  if (!res.body) {
    throw new ApiError(500, 'EMPTY_STREAM', 'Resposta de streaming vazia.');
  }

  const reader = res.body.getReader();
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
        const payload = line.slice(5).trim();
        if (!payload) continue;
        try {
          const event = JSON.parse(payload) as AiStreamEvent;
          params.onEvent(event);
        } catch {
          // ignora payload inválido
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
