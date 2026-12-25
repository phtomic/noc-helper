import crypto from 'node:crypto';
import type { Response } from 'express';

interface SseClient {
  id: string;
  organizationId: string;
  res: Response;
  heartbeatTimer: NodeJS.Timeout;
}

class SseHub {
  private readonly clients = new Map<string, SseClient>();

  addClient(organizationId: string, res: Response): string {
    const id = crypto.randomUUID();

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ clientId: id, timestamp: new Date().toISOString() })}\n\n`);

    const heartbeatTimer = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': ping\n\n');
      }
    }, 25_000);
    heartbeatTimer.unref?.();

    this.clients.set(id, { id, organizationId, res, heartbeatTimer });
    return id;
  }

  removeClient(id: string): void {
    const client = this.clients.get(id);
    if (!client) return;
    clearInterval(client.heartbeatTimer);
    this.clients.delete(id);
  }

  publishToOrg(organizationId: string, event: string, data: Record<string, unknown>): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.clients.values()) {
      if (client.organizationId !== organizationId) continue;
      if (client.res.writableEnded) {
        this.removeClient(client.id);
        continue;
      }
      try {
        client.res.write(payload);
      } catch {
        this.removeClient(client.id);
      }
    }
  }

  getClientCount(organizationId?: string): number {
    if (!organizationId) return this.clients.size;
    let count = 0;
    for (const client of this.clients.values()) {
      if (client.organizationId === organizationId) count++;
    }
    return count;
  }
}

export const sseHub = new SseHub();
