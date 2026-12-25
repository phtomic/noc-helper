export type NetworkResourceType =
  | 'ROUTER'
  | 'SWITCH'
  | 'OLT'
  | 'SERVER'
  | 'RADIO'
  | 'UPS'
  | 'FIREWALL'
  | 'LINK_ENDPOINT'
  | 'OTHER';

export type ResourceStatus = 'UP' | 'DEGRADED' | 'DOWN' | 'MAINTENANCE' | 'UNKNOWN';

export type LocalCheckType = 'ICMP' | 'TCP' | 'HTTP';

export type MonitoringSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

export type MonitoringEventStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface PopItem {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  latitude: number;
  longitude: number;
  _count?: { resources: number };
}

export interface LocalMonitorRuleItem {
  id: string;
  resourceId: string;
  checkType: LocalCheckType;
  target: string;
  port: number | null;
  intervalSec: number;
  timeoutMs: number;
  expectedHttpStatus: number | null;
  latencyWarnMs: number | null;
  lossWarnPct: number | null;
  failureThreshold: number;
  consecutiveFailures: number;
  isActive: boolean;
  lastRunAt: string | null;
  lastError: string | null;
}

export interface NetworkResourceItem {
  id: string;
  popId: string | null;
  name: string;
  hostname: string | null;
  ipAddress: string | null;
  resourceType: NetworkResourceType;
  vendor: string | null;
  model: string | null;
  latitude: number | null;
  longitude: number | null;
  effectiveLatitude: number | null;
  effectiveLongitude: number | null;
  status: ResourceStatus;
  lastStatusChangeAt: string | null;
  lastCheckedAt: string | null;
  lastLatencyMs: number | null;
  lastPacketLossPct: number | null;
  notes: string | null;
  pop: {
    id: string;
    name: string;
    code: string | null;
    latitude: number;
    longitude: number;
    city: string | null;
    state: string | null;
  } | null;
  localRules: LocalMonitorRuleItem[];
}

export interface MapDataResponse {
  pops: PopItem[];
  resources: NetworkResourceItem[];
  summary: {
    totalPops: number;
    totalResources: number;
    up: number;
    degraded: number;
    down: number;
    maintenance: number;
    unknown: number;
    activeAlerts: number;
  };
}

export interface MetricSampleItem {
  id: string;
  status: ResourceStatus;
  latencyMs: number | null;
  packetLossPct: number | null;
  recordedAt: string;
}

export interface MonitoringEventItem {
  id: string;
  resourceId: string | null;
  severity: MonitoringSeverity;
  status: MonitoringEventStatus;
  title: string;
  description: string | null;
  startedAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  resource: {
    id: string;
    name: string;
    ipAddress: string | null;
    resourceType: NetworkResourceType;
    pop: { id: string; name: string } | null;
  } | null;
  acknowledgedBy: { id: string; name: string } | null;
}

export const RESOURCE_STATUS_META: Record<
  ResourceStatus,
  { label: string; color: string; badge: 'emerald' | 'amber' | 'rose' | 'sky' | 'slate' }
> = {
  UP: { label: 'Online', color: '#10b981', badge: 'emerald' },
  DEGRADED: { label: 'Degradado', color: '#f59e0b', badge: 'amber' },
  DOWN: { label: 'Offline', color: '#ef4444', badge: 'rose' },
  MAINTENANCE: { label: 'Manutenção', color: '#3b82f6', badge: 'sky' },
  UNKNOWN: { label: 'Desconhecido', color: '#64748b', badge: 'slate' },
};

export const RESOURCE_TYPE_LABELS: Record<NetworkResourceType, string> = {
  ROUTER: 'Roteador',
  SWITCH: 'Switch',
  OLT: 'OLT',
  SERVER: 'Servidor',
  RADIO: 'Rádio',
  UPS: 'Nobreak / UPS',
  FIREWALL: 'Firewall',
  LINK_ENDPOINT: 'Ponta de Link',
  OTHER: 'Outro',
};

export const SEVERITY_META: Record<
  MonitoringSeverity,
  { label: string; badge: 'rose' | 'amber' | 'sky' | 'slate' }
> = {
  CRITICAL: { label: 'Crítico', badge: 'rose' },
  HIGH: { label: 'Alto', badge: 'rose' },
  MEDIUM: { label: 'Médio', badge: 'amber' },
  LOW: { label: 'Baixo', badge: 'sky' },
  INFO: { label: 'Info', badge: 'slate' },
};
