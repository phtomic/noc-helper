import type {
  OrganizationRole,
  RfoActionStatus,
  RfoActionType,
  RfoRootCauseCategory,
  RfoSeverity,
  RfoStatus,
  RfoTimelineEventType,
} from '@prisma/client';
import { BadRequestError, ForbiddenError } from '../../shared/errors';
import { hasPermission } from '../../shared/permissions';

export const RFO_STATUS_LABELS: Record<RfoStatus, string> = {
  DRAFT: 'Rascunho',
  IN_REVIEW: 'Em Revisão',
  APPROVED: 'Aprovado',
  PUBLISHED: 'Publicado',
};

export const RFO_SEVERITY_LABELS: Record<RfoSeverity, string> = {
  CRITICAL: 'Crítico',
  HIGH: 'Alto',
  MEDIUM: 'Médio',
  LOW: 'Baixo',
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

export const RFO_ACTION_TYPE_LABELS: Record<RfoActionType, string> = {
  CORRECTIVE: 'Corretiva',
  PREVENTIVE: 'Preventiva',
};

export const RFO_ACTION_STATUS_LABELS: Record<RfoActionStatus, string> = {
  PENDING: 'Pendente',
  IN_PROGRESS: 'Em Andamento',
  DONE: 'Concluída',
  CANCELLED: 'Cancelada',
};

export function formatRfoProtocol(prefix: string, year: number, sequenceNumber: number): string {
  return `${prefix.toUpperCase()}-${year}-${String(sequenceNumber).padStart(4, '0')}`;
}

export function calculateRfoMetrics(
  incidentStartedAt: Date | null | undefined,
  detectedAt: Date | null | undefined,
  resolvedAt: Date | null | undefined,
): { durationMinutes: number | null; mttrMinutes: number | null } {
  const durationMinutes =
    incidentStartedAt && resolvedAt && resolvedAt.getTime() >= incidentStartedAt.getTime()
      ? Math.round((resolvedAt.getTime() - incidentStartedAt.getTime()) / 60_000)
      : null;

  const mttrMinutes =
    detectedAt && resolvedAt && resolvedAt.getTime() >= detectedAt.getTime()
      ? Math.round((resolvedAt.getTime() - detectedAt.getTime()) / 60_000)
      : null;

  return { durationMinutes, mttrMinutes };
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

export function formatDateInTz(date: Date | null | undefined, timeZone: string): string {
  if (!date) return '—';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function formatDateIsoInTz(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatRfoPdfFilename(
  protocolNumber: string,
  createdAt: Date,
  variant: 'technical' | 'executive',
  timeZone: string,
): string {
  const safeProtocol = protocolNumber.replace(/[^a-zA-Z0-9._-]+/g, '-');
  const dateStr = formatDateIsoInTz(createdAt, timeZone);
  return `${safeProtocol}-${dateStr}-${variant}.pdf`;
}

export function assertValidRfoTransition(
  currentStatus: RfoStatus,
  nextStatus: RfoStatus,
  actorRole: OrganizationRole,
): void {
  if (currentStatus === nextStatus) {
    throw new BadRequestError('O RFO já está nesse status.', 'INVALID_RFO_TRANSITION');
  }

  const allowedTransitions: Record<RfoStatus, RfoStatus[]> = {
    DRAFT: ['IN_REVIEW'],
    IN_REVIEW: ['DRAFT', 'APPROVED'],
    APPROVED: ['PUBLISHED', 'DRAFT'],
    PUBLISHED: ['DRAFT'],
  };

  if (!allowedTransitions[currentStatus].includes(nextStatus)) {
    throw new BadRequestError(
      `Transição inválida: ${RFO_STATUS_LABELS[currentStatus]} -> ${RFO_STATUS_LABELS[nextStatus]}.`,
      'INVALID_RFO_TRANSITION',
    );
  }

  if (nextStatus === 'IN_REVIEW' && !hasPermission(actorRole, 'rfo:submit_review')) {
    throw new ForbiddenError('Você não tem permissão para enviar RFO para revisão.');
  }

  if (
    (nextStatus === 'APPROVED' || nextStatus === 'PUBLISHED') &&
    !hasPermission(actorRole, 'rfo:approve_publish')
  ) {
    throw new ForbiddenError('Apenas Analista N2/N3, Admin ou Owner pode aprovar/publicar RFO.');
  }

  if (currentStatus === 'PUBLISHED' && nextStatus === 'DRAFT' && actorRole !== 'OWNER' && actorRole !== 'ADMIN') {
    throw new ForbiddenError('Apenas OWNER ou ADMIN pode reabrir um RFO publicado.');
  }

  if (currentStatus === 'IN_REVIEW' && nextStatus === 'DRAFT' && !hasPermission(actorRole, 'rfo:approve_publish')) {
    throw new ForbiddenError('Apenas Analista N2/N3, Admin ou Owner pode devolver RFO para rascunho.');
  }
}

export interface RfoExportData {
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
  incidentStartedAt: Date | null;
  detectedAt: Date | null;
  resolvedAt: Date | null;
  durationMinutes: number | null;
  mttrMinutes: number | null;
  approvedAt: Date | null;
  publishedAt: Date | null;
  createdAt: Date;
  createdBy: { name: string };
  approvedBy: { name: string } | null;
  resources: Array<{ label: string }>;
  timeline: Array<{ occurredAt: Date; eventType: RfoTimelineEventType; description: string }>;
  actions: Array<{
    actionType: RfoActionType;
    description: string;
    ownerName: string;
    dueDate: Date | null;
    status: RfoActionStatus;
  }>;
  attachments?: Array<{
    id?: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
  }>;
}

export interface RfoOrgBranding {
  name: string;
  cnpj: string | null;
  asn: string | null;
  primaryColor: string | null;
  timezone: string;
}

export function renderRfoMarkdown(
  rfo: RfoExportData,
  org: RfoOrgBranding,
  variant: 'technical' | 'executive',
): string {
  const reportText =
    variant === 'executive'
      ? rfo.executiveReport || rfo.impactSummary || 'Sem relato executivo preenchido.'
      : rfo.technicalReport || rfo.rootCauseDetail || 'Sem relato técnico preenchido.';

  const lines: string[] = [
    `# ${rfo.protocolNumber} — ${rfo.title}`,
    `**Operadora:** ${org.name}${org.asn ? ` (${org.asn})` : ''}`,
    `**Versão:** ${variant === 'executive' ? 'Executiva (Cliente)' : 'Técnica (Interna)'}`,
    `**Status:** ${RFO_STATUS_LABELS[rfo.status]} | **Severidade:** ${RFO_SEVERITY_LABELS[rfo.severity]}`,
    rfo.externalTicket ? `**Ticket Externo:** ${rfo.externalTicket}` : '',
    '',
    '## Resumo Temporal',
    `- **Início da falha:** ${formatDateInTz(rfo.incidentStartedAt, org.timezone)}`,
    `- **Detecção:** ${formatDateInTz(rfo.detectedAt, org.timezone)}`,
    `- **Normalização:** ${formatDateInTz(rfo.resolvedAt, org.timezone)}`,
    `- **Duração Total:** ${formatDuration(rfo.durationMinutes)} | **MTTR:** ${formatDuration(rfo.mttrMinutes)}`,
    '',
    '## Ativos / POPs Afetados',
    rfo.resources.length > 0 ? rfo.resources.map((r) => `- ${r.label}`).join('\n') : '- Não especificado',
    '',
    '## Causa Raiz',
    `**Categoria:** ${rfo.rootCauseCategory ? RFO_ROOT_CAUSE_LABELS[rfo.rootCauseCategory] : 'Não classificada'}`,
    rfo.rootCauseDetail ? `\n${rfo.rootCauseDetail}` : '',
    '',
    variant === 'executive' ? '## Comunicado / Relatório Executivo' : '## Relatório Técnico',
    reportText,
    '',
    '## Linha do Tempo',
    rfo.timeline.length > 0
      ? rfo.timeline
          .map(
            (ev) =>
              `- **${formatDateInTz(ev.occurredAt, org.timezone)}** [${RFO_TIMELINE_LABELS[ev.eventType]}]: ${ev.description}`,
          )
          .join('\n')
      : '- Sem eventos registrados.',
    '',
    '## Plano de Ação',
    rfo.actions.length > 0
      ? rfo.actions
          .map(
            (a) =>
              `- [${RFO_ACTION_TYPE_LABELS[a.actionType]} / ${RFO_ACTION_STATUS_LABELS[a.status]}] ${a.description} *(Resp.: ${a.ownerName})*`,
          )
          .join('\n')
      : '- Sem ações registradas.',
  ];

  return lines.filter((line) => line !== undefined).join('\n');
}

export function renderRfoWhatsappText(rfo: RfoExportData, org: RfoOrgBranding): string {
  const parts = [
    `*${org.name} — RFO ${rfo.protocolNumber}*`,
    `*Incidente:* ${rfo.title}`,
    `*Severidade:* ${RFO_SEVERITY_LABELS[rfo.severity]} | *Status:* ${RFO_STATUS_LABELS[rfo.status]}`,
    `*Início:* ${formatDateInTz(rfo.incidentStartedAt, org.timezone)}`,
    `*Normalização:* ${formatDateInTz(rfo.resolvedAt, org.timezone)}`,
    `*Duração:* ${formatDuration(rfo.durationMinutes)} | *MTTR:* ${formatDuration(rfo.mttrMinutes)}`,
    rfo.rootCauseCategory
      ? `*Causa Raiz:* ${RFO_ROOT_CAUSE_LABELS[rfo.rootCauseCategory]}`
      : null,
    rfo.resources.length > 0
      ? `*Afetados:* ${rfo.resources.map((r) => r.label).join(', ')}`
      : null,
    '',
    rfo.executiveReport
      ? rfo.executiveReport.slice(0, 600)
      : rfo.impactSummary || rfo.rootCauseDetail || '',
  ].filter((p) => p !== null);

  return parts.join('\n').trim();
}
