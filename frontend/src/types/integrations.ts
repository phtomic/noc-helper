import type { NetworkResourceType, ResourceStatus } from './network';

export type MonitoringIntegrationType = 'ZABBIX' | 'MONSTA' | 'THE_DUDE';

export type IntegrationSyncStatus = 'IDLE' | 'OK' | 'ERROR';

export interface IntegrationItem {
  id: string;
  name: string;
  type: MonitoringIntegrationType;
  baseUrl: string | null;
  hasCredentials: boolean;
  credentialsHint: string | null;
  webhookUrl: string | null;
  syncIntervalSec: number;
  configJson: Record<string, unknown>;
  isActive: boolean;
  lastSyncAt: string | null;
  lastSyncStatus: IntegrationSyncStatus;
  lastSyncError: string | null;
  linkedResourcesCount: number;
  pendingDiscoveriesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationsSummary {
  total: number;
  active: number;
  errors: number;
  pendingDiscoveries: number;
}

export interface IntegrationTestResult {
  ok: boolean;
  latencyMs: number;
  version?: string;
  hostCount?: number;
  message?: string;
  error?: string;
}

export interface IntegrationSyncResult {
  ok: boolean;
  hostsSynced: number;
  updatedResources: number;
  discoveredHosts: number;
  eventsProcessed: number;
}

export interface IntegrationSnippetResponse {
  type: MonitoringIntegrationType;
  webhookUrl: string;
  title: string;
  language: string;
  snippet: string;
}

export interface ExternalHostDiscoveryItem {
  id: string;
  integrationId: string;
  externalHostId: string;
  name: string;
  ipAddress: string | null;
  lastStatus: ResourceStatus;
  lastSeenAt: string;
  integration: {
    id: string;
    name: string;
    type: MonitoringIntegrationType;
  };
}

export const INTEGRATION_TYPE_LABELS: Record<MonitoringIntegrationType, string> = {
  ZABBIX: 'Zabbix',
  MONSTA: 'Monsta',
  THE_DUDE: 'MikroTik The Dude',
};

export interface LinkDiscoveryPayload {
  mode: 'create_resource' | 'link_existing';
  resourceId?: string;
  popId?: string | null;
  name?: string;
  resourceType?: NetworkResourceType;
  ipAddress?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}
