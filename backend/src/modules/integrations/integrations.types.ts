import type { MonitoringIntegrationType, MonitoringSeverity, ResourceStatus } from '@prisma/client';

export interface IntegrationCredentials {
  apiToken?: string;
  username?: string;
  password?: string;
  authHeaderName?: string;
}

export interface IntegrationRuntimeConfig {
  id: string;
  type: MonitoringIntegrationType;
  baseUrl: string | null;
  credentials: IntegrationCredentials;
  config: Record<string, unknown>;
}

export interface NormalizedExternalHost {
  externalHostId: string;
  name: string;
  ipAddress?: string | null;
  status: ResourceStatus;
  rawMeta?: Record<string, unknown>;
}

export interface NormalizedExternalEvent {
  externalHostId: string;
  hostName: string;
  ipAddress?: string | null;
  externalEventId?: string | null;
  eventKind: 'PROBLEM' | 'RECOVERY';
  severity: MonitoringSeverity;
  title: string;
  description?: string | null;
  occurredAt: Date;
  rawPayload: Record<string, unknown>;
}

export interface ConnectorTestResult {
  ok: boolean;
  latencyMs: number;
  version?: string;
  hostCount?: number;
  message?: string;
  error?: string;
}

export interface SyncResult {
  hosts: NormalizedExternalHost[];
  events: NormalizedExternalEvent[];
}

export interface MonitoringConnector {
  testConnection(cfg: IntegrationRuntimeConfig): Promise<ConnectorTestResult>;
  syncHostsAndProblems(cfg: IntegrationRuntimeConfig): Promise<SyncResult>;
  parseWebhookPayload(payload: unknown, config: Record<string, unknown>): NormalizedExternalEvent | null;
}
