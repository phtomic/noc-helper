import type { AuthSessionPayload } from '@/types/auth';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

let accessToken: string | null = null;
let refreshPromise: Promise<AuthSessionPayload | null> | null = null;
let onSessionLost: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setOnSessionLost(handler: (() => void) | null) {
  onSessionLost = handler;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function buildUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export async function refreshAccessToken(): Promise<AuthSessionPayload | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(buildUrl('/api/v1/auth/refresh'), {
          method: 'POST',
          credentials: 'include',
        });

        if (!res.ok) {
          accessToken = null;
          return null;
        }

        const json = (await res.json()) as { data: AuthSessionPayload };
        accessToken = json.data.accessToken;
        return json.data;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  skipRefreshRetry?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { skipAuth = false, skipRefreshRetry = false, headers, body, ...rest } = options;

  const finalHeaders = new Headers(headers);
  if (body && !(body instanceof FormData) && !finalHeaders.has('Content-Type')) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  if (!skipAuth && accessToken) {
    finalHeaders.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(buildUrl(path), {
    ...rest,
    body,
    headers: finalHeaders,
    credentials: 'include',
  });

  if (response.status === 401 && !skipAuth && !skipRefreshRetry) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return apiRequest<T>(path, { ...options, skipRefreshRetry: true });
    }
    onSessionLost?.();
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }

  if (!response.ok) {
    const errObj = (json as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    throw new ApiError(
      response.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? `Erro na requisição (${response.status}).`,
      errObj?.details,
    );
  }

  return json as T;
}

export async function apiData<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await apiRequest<{ data: T }>(path, options);
  return res.data;
}
