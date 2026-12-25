import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/app/AuthContext';
import { getAccessToken } from '@/lib/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export function useNocEvents(): { connected: boolean } {
  const { isAuthenticated, activeOrganization } = useAuth();
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !activeOrganization) {
      setConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let abortController: AbortController | null = null;

    const connect = async () => {
      const token = getAccessToken();
      if (!token || cancelled) return;

      abortController = new AbortController();
      try {
        const res = await fetch(`${API_BASE}/api/v1/events/stream`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
          credentials: 'include',
          signal: abortController.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error('SSE_CONNECT_FAILED');
        }

        setConnected(true);
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let currentEvent = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              if (
                currentEvent === 'resource.status_changed' ||
                currentEvent === 'monitoring.event_created' ||
                currentEvent === 'monitoring.event_updated' ||
                currentEvent === 'monitoring.event_resolved'
              ) {
                void queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
                void queryClient.invalidateQueries({ queryKey: ['monitoring', 'events'] });
              } else if (currentEvent === 'rfo.updated') {
                void queryClient.invalidateQueries({ queryKey: ['rfos'] });
              }
              currentEvent = '';
            }
          }
        }
      } catch {
        // Silencia e reconecta
      } finally {
        setConnected(false);
        if (!cancelled) {
          reconnectTimer = window.setTimeout(() => void connect(), 5000);
        }
      }
    };

    void connect();

    return () => {
      cancelled = true;
      setConnected(false);
      abortController?.abort();
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
    };
  }, [isAuthenticated, activeOrganization, queryClient]);

  return { connected };
}
