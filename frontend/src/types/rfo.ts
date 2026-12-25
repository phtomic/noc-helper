export type RfoStatus = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'PUBLISHED';
export type RfoSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type RfoRootCauseCategory =
  | 'FIBER_CUT'
  | 'POWER_FAILURE'
  | 'HARDWARE_FAILURE'
  | 'ROUTING_BGP'
  | 'DDOS'
  | 'SOFTWARE_BUG'
  | 'HUMAN_ERROR'
  | 'UPSTREAM_PROVIDER'
  | 'WEATHER'
  | 'OTHER';
export type RfoTimelineEventType =
  | 'DETECTION'
  | 'NOTIFICATION'
  | 'DIAGNOSIS'
  | 'FIELD_ACTION'
  | 'MITIGATION'
  | 'RECOVERY'
  | 'NOTE';
export type RfoActionType = 'CORRECTIVE' | 'PREVENTIVE';
export type RfoActionStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

export interface RfoSummaryStats {
  open: number;
  draft: number;
  inReview: number;
  published: number;
  avgMttrMinutes: number | null;
}

export interface RfoListItem {
  id: string;
  protocolNumber: string;
  externalTicket: string | null;
  title: string;
  status: RfoStatus;
  severity: RfoSeverity;
  rootCauseCategory: RfoRootCauseCategory | null;
  durationMinutes: number | null;
  mttrMinutes: number | null;
  createdAt: string;
  createdBy: { id: string; name: string };
  resources: Array<{ id: string; label: string }>;
  _count: { timeline: number; actions: number; attachments: number };
}

export interface RfoTimelineItem {
  id: string;
  occurredAt: string;
  eventType: RfoTimelineEventType;
  description: string;
  author: { id: string; name: string } | null;
}

export interface RfoActionItemDto {
  id: string;
  actionType: RfoActionType;
  description: string;
  ownerName: string;
  dueDate: string | null;
  status: RfoActionStatus;
}

export interface RfoAttachmentDto {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: { id: string; name: string };
}

export interface RfoDetail {
  id: string;
  protocolNumber: string;
  externalTicket: string | null;
  title: string;
  status: RfoStatus;
  severity: RfoSeverity;
  rootCauseCategory: RfoRootCauseCategory | null;
  rootCauseDetail: string | null;
  impactSummary: string | null;
  affectedCustomersEstimate: number | null;
  technicalReport: string | null;
  executiveReport: string | null;
  incidentStartedAt: string | null;
  detectedAt: string | null;
  resolvedAt: string | null;
  durationMinutes: number | null;
  mttrMinutes: number | null;
  approvedAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  createdBy: { id: string; name: string; email: string };
  approvedBy: { id: string; name: string; email: string } | null;
  resources: Array<{
    id: string;
    resourceId: string | null;
    popId: string | null;
    label: string;
  }>;
  timeline: RfoTimelineItem[];
  actions: RfoActionItemDto[];
  attachments: RfoAttachmentDto[];
}

export const RFO_STATUS_META: Record<
  RfoStatus,
  { label: string; badge: 'slate' | 'amber' | 'sky' | 'emerald' }
> = {
  DRAFT: { label: 'Rascunho', badge: 'slate' },
  IN_REVIEW: { label: 'Em Revisão', badge: 'amber' },
  APPROVED: { label: 'Aprovado', badge: 'sky' },
  PUBLISHED: { label: 'Publicado', badge: 'emerald' },
};

export const RFO_SEVERITY_META: Record<
  RfoSeverity,
  { label: string; badge: 'rose' | 'amber' | 'sky' }
> = {
  CRITICAL: { label: 'Crítico', badge: 'rose' },
  HIGH: { label: 'Alto', badge: 'rose' },
  MEDIUM: { label: 'Médio', badge: 'amber' },
  LOW: { label: 'Baixo', badge: 'sky' },
};

export const RFO_ROOT_CAUSE_LABELS: Record<RfoRootCauseCategory, string> = {
  FIBER_CUT: 'Rompimento Óptico',
  POWER_FAILURE: 'Falha de Energia',
  HARDWARE_FAILURE: 'Falha de Equipamento',
  ROUTING_BGP: 'Roteamento / BGP / OSPF',
  DDOS: 'Ataque DDoS',
  SOFTWARE_BUG: 'Bug de Firmware / Software',
  HUMAN_ERROR: 'Erro Operacional',
  UPSTREAM_PROVIDER: 'Terceiros / Upstream / PTT',
  WEATHER: 'Intempéries / Clima',
  OTHER: 'Outro',
};

export const RFO_TIMELINE_LABELS: Record<RfoTimelineEventType, string> = {
  DETECTION: 'Detecção',
  NOTIFICATION: 'Acionamento',
  DIAGNOSIS: 'Diagnóstico',
  FIELD_ACTION: 'Ação em Campo',
  MITIGATION: 'Mitigação',
  RECOVERY: 'Recuperação',
  NOTE: 'Observação',
};

export const RFO_ACTION_STATUS_LABELS: Record<RfoActionStatus, string> = {
  PENDING: 'Pendente',
  IN_PROGRESS: 'Em Andamento',
  DONE: 'Concluída',
  CANCELLED: 'Cancelada',
};

export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}
