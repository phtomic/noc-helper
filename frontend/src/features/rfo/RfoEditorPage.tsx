import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { usePermissions } from '@/hooks/usePermissions';
import { apiData, ApiError, getAccessToken } from '@/lib/api';
import type { AiProvidersResponse } from '@/types/ai';
import type { MapDataResponse } from '@/types/network';
import {
  formatMinutes,
  RFO_ACTION_STATUS_LABELS,
  RFO_ROOT_CAUSE_LABELS,
  RFO_SEVERITY_META,
  RFO_STATUS_META,
  RFO_TIMELINE_LABELS,
  type RfoActionStatus,
  type RfoActionType,
  type RfoDetail,
  type RfoRootCauseCategory,
  type RfoSeverity,
  type RfoStatus,
  type RfoTimelineEventType,
} from '@/types/rfo';
import { formatDateTime } from '@/lib/utils';
import { AlertBox, Badge, Button, Card, Input, Select, Spinner } from '@/components/ui';

type EditorTab = 'general' | 'timeline' | 'reports' | 'actions' | 'attachments';

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalDatetimeInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatDateFilePart(iso: string, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export function RfoEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { activeOrganization } = useAuth();
  const { can, role } = usePermissions();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<EditorTab>('general');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Form Geral
  const [title, setTitle] = useState('');
  const [externalTicket, setExternalTicket] = useState('');
  const [severity, setSeverity] = useState<RfoSeverity>('HIGH');
  const [rootCauseCategory, setRootCauseCategory] = useState<string>('');
  const [rootCauseDetail, setRootCauseDetail] = useState('');
  const [impactSummary, setImpactSummary] = useState('');
  const [affectedCustomers, setAffectedCustomers] = useState('');
  const [incidentStartedAt, setIncidentStartedAt] = useState('');
  const [detectedAt, setDetectedAt] = useState('');
  const [resolvedAt, setResolvedAt] = useState('');
  const [technicalReport, setTechnicalReport] = useState('');
  const [executiveReport, setExecutiveReport] = useState('');
  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>([]);

  // Timeline form
  const [tlType, setTlType] = useState<RfoTimelineEventType>('DIAGNOSIS');
  const [tlTime, setTlTime] = useState(() => toLocalDatetimeInput(new Date().toISOString()));
  const [tlDesc, setTlDesc] = useState('');

  // Action form
  const [actType, setActType] = useState<RfoActionType>('PREVENTIVE');
  const [actDesc, setActDesc] = useState('');
  const [actOwner, setActOwner] = useState('');
  const [actDue, setActDue] = useState('');

  // IA State
  const [aiProviderId, setAiProviderId] = useState('');
  const [aiNotes, setAiNotes] = useState('');
  const [aiLoading, setAiLoading] = useState<string | null>(null);
  const [aiDraftPreview, setAiDraftPreview] = useState<{
    impactSummary: string;
    rootCauseDetail: string;
    technicalReport: string;
  } | null>(null);
  const [aiExecPreview, setAiExecPreview] = useState<string | null>(null);
  const [aiReview, setAiReview] = useState<{
    score: number;
    summary: string;
    issues: string[];
    suggestions: string[];
  } | null>(null);

  const { data: rfo, isLoading } = useQuery({
    queryKey: ['rfos', 'detail', id],
    queryFn: () => apiData<RfoDetail>(`/api/v1/rfos/${id}`),
    enabled: Boolean(id),
  });

  const { data: mapData } = useQuery({
    queryKey: ['network', 'map', activeOrganization?.id],
    queryFn: () => apiData<MapDataResponse>('/api/v1/network/map'),
  });

  const { data: aiProviders } = useQuery({
    queryKey: ['ai', 'providers', activeOrganization?.id],
    queryFn: () => apiData<AiProvidersResponse>('/api/v1/ai/providers'),
    enabled: can('ai:use'),
  });

  useEffect(() => {
    if (!rfo) return;
    setTitle(rfo.title);
    setExternalTicket(rfo.externalTicket ?? '');
    setSeverity(rfo.severity);
    setRootCauseCategory(rfo.rootCauseCategory ?? '');
    setRootCauseDetail(rfo.rootCauseDetail ?? '');
    setImpactSummary(rfo.impactSummary ?? '');
    setAffectedCustomers(rfo.affectedCustomersEstimate !== null ? String(rfo.affectedCustomersEstimate) : '');
    setIncidentStartedAt(toLocalDatetimeInput(rfo.incidentStartedAt));
    setDetectedAt(toLocalDatetimeInput(rfo.detectedAt));
    setResolvedAt(toLocalDatetimeInput(rfo.resolvedAt));
    setTechnicalReport(rfo.technicalReport ?? '');
    setExecutiveReport(rfo.executiveReport ?? '');
    setSelectedResourceIds(rfo.resources.map((r) => r.resourceId).filter((x): x is string => Boolean(x)));
  }, [rfo]);

  const isLocked = rfo?.status === 'PUBLISHED' || !can('rfo:write_draft');

  const saveMutation = useMutation({
    mutationFn: () =>
      apiData<RfoDetail>(`/api/v1/rfos/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          externalTicket: externalTicket || null,
          severity,
          rootCauseCategory: (rootCauseCategory || null) as RfoRootCauseCategory | null,
          rootCauseDetail: rootCauseDetail || null,
          impactSummary: impactSummary || null,
          affectedCustomersEstimate: affectedCustomers !== '' ? Number(affectedCustomers) : null,
          technicalReport: technicalReport || null,
          executiveReport: executiveReport || null,
          incidentStartedAt: fromLocalDatetimeInput(incidentStartedAt),
          detectedAt: fromLocalDatetimeInput(detectedAt),
          resolvedAt: fromLocalDatetimeInput(resolvedAt),
          resourceIds: selectedResourceIds,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'RFO salvo com sucesso.' });
      await queryClient.invalidateQueries({ queryKey: ['rfos'] });
    },
    onError: (err) => setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao salvar.' }),
  });

  const transitionMutation = useMutation({
    mutationFn: (nextStatus: RfoStatus) =>
      apiData<RfoDetail>(`/api/v1/rfos/${id}/transition`, {
        method: 'POST',
        body: JSON.stringify({ nextStatus }),
      }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'Status atualizado!' });
      await queryClient.invalidateQueries({ queryKey: ['rfos'] });
    },
    onError: (err) =>
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Transição negada.' }),
  });

  const deleteRfoMutation = useMutation({
    mutationFn: () => apiData(`/api/v1/rfos/${id}`, { method: 'DELETE' }),
    onSuccess: () => navigate('/rfos', { replace: true }),
    onError: (err) => setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao excluir.' }),
  });

  const addTimelineMutation = useMutation({
    mutationFn: () =>
      apiData(`/api/v1/rfos/${id}/timeline`, {
        method: 'POST',
        body: JSON.stringify({
          occurredAt: fromLocalDatetimeInput(tlTime) ?? new Date().toISOString(),
          eventType: tlType,
          description: tlDesc,
        }),
      }),
    onSuccess: async () => {
      setTlDesc('');
      await queryClient.invalidateQueries({ queryKey: ['rfos', 'detail', id] });
    },
  });

  const deleteTimelineMutation = useMutation({
    mutationFn: (itemId: string) => apiData(`/api/v1/rfos/${id}/timeline/${itemId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['rfos', 'detail', id] });
    },
  });

  const addActionMutation = useMutation({
    mutationFn: () =>
      apiData(`/api/v1/rfos/${id}/actions`, {
        method: 'POST',
        body: JSON.stringify({
          actionType: actType,
          description: actDesc,
          ownerName: actOwner,
          dueDate: actDue || null,
        }),
      }),
    onSuccess: async () => {
      setActDesc('');
      setActOwner('');
      setActDue('');
      await queryClient.invalidateQueries({ queryKey: ['rfos', 'detail', id] });
    },
  });

  const updateActionStatusMutation = useMutation({
    mutationFn: ({ itemId, status }: { itemId: string; status: RfoActionStatus }) =>
      apiData(`/api/v1/rfos/${id}/actions/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['rfos', 'detail', id] });
    },
  });

  const deleteActionMutation = useMutation({
    mutationFn: (itemId: string) => apiData(`/api/v1/rfos/${id}/actions/${itemId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['rfos', 'detail', id] });
    },
  });

  async function handleFileUpload(file: File) {
    const formData = new FormData();
    formData.append('file', file);
    try {
      await apiData(`/api/v1/rfos/${id}/attachments`, {
        method: 'POST',
        body: formData,
      });
      await queryClient.invalidateQueries({ queryKey: ['rfos', 'detail', id] });
      setFeedback({ type: 'success', msg: 'Anexo enviado!' });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro no upload.' });
    }
  }

  async function handleDownloadAuthenticated(url: string, fallbackFilename: string) {
    const token = getAccessToken();
    const res = await fetch(`${API_BASE}${url}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) {
      setFeedback({ type: 'error', msg: 'Falha ao baixar arquivo.' });
      return;
    }
    const disposition = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"]+)"/i.exec(disposition);
    const filename = match?.[1] ?? fallbackFilename;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objUrl);
  }

  async function handleCopyText(format: 'whatsapp' | 'markdown') {
    try {
      const res = await apiData<{ text: string }>(
        `/api/v1/rfos/${id}/export/text?format=${format}&variant=executive`,
      );
      await navigator.clipboard.writeText(res.text);
      setFeedback({
        type: 'success',
        msg: format === 'whatsapp' ? 'Resumo WhatsApp copiado!' : 'Markdown copiado!',
      });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao copiar.' });
    }
  }

  async function runAiAction(kind: 'draft' | 'executive' | 'review') {
    setAiLoading(kind);
    setFeedback(null);
    try {
      if (kind === 'draft') {
        const res = await apiData<{
          impactSummary: string;
          rootCauseDetail: string;
          technicalReport: string;
        }>(`/api/v1/rfos/${id}/ai/draft`, {
          method: 'POST',
          body: JSON.stringify({ notes: aiNotes, aiProviderId: aiProviderId || null }),
        });
        setAiDraftPreview(res);
      } else if (kind === 'executive') {
        const res = await apiData<{ executiveReport: string }>(`/api/v1/rfos/${id}/ai/executive`, {
          method: 'POST',
          body: JSON.stringify({ aiProviderId: aiProviderId || null }),
        });
        setAiExecPreview(res.executiveReport);
      } else {
        const res = await apiData<{
          score: number;
          summary: string;
          issues: string[];
          suggestions: string[];
        }>(`/api/v1/rfos/${id}/ai/review`, {
          method: 'POST',
          body: JSON.stringify({ aiProviderId: aiProviderId || null }),
        });
        setAiReview(res);
      }
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao executar IA.' });
    } finally {
      setAiLoading(null);
    }
  }

  if (isLoading || !rfo) {
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  }

  const canApprove = can('rfo:approve_publish');
  const canReopenPublished = role === 'OWNER' || role === 'ADMIN';

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Cabeçalho */}
      <div className="space-y-3">
        <Link to="/rfos" className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para RFOs
        </Link>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-sky-400">{rfo.protocolNumber}</span>
              <Badge variant={RFO_STATUS_META[rfo.status].badge}>{RFO_STATUS_META[rfo.status].label}</Badge>
              <Badge variant={RFO_SEVERITY_META[rfo.severity].badge}>{RFO_SEVERITY_META[rfo.severity].label}</Badge>
            </div>
            <h1 className="mt-1 text-xl font-bold text-noc-text">{rfo.title}</h1>
            <p className="mt-0.5 text-xs text-noc-muted">
              Duração: <strong>{formatMinutes(rfo.durationMinutes)}</strong> • MTTR:{' '}
              <strong>{formatMinutes(rfo.mttrMinutes)}</strong>
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void handleCopyText('whatsapp')}>
              <Copy className="h-3.5 w-3.5" />
              WhatsApp
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void handleDownloadAuthenticated(
                  `/api/v1/rfos/${rfo.id}/export/pdf?variant=executive`,
                  `${rfo.protocolNumber}-${formatDateFilePart(rfo.createdAt, activeOrganization?.timezone)}-executive.pdf`,
                )
              }
            >
              <Download className="h-3.5 w-3.5" />
              PDF Executivo
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void handleDownloadAuthenticated(
                  `/api/v1/rfos/${rfo.id}/export/pdf?variant=technical`,
                  `${rfo.protocolNumber}-${formatDateFilePart(rfo.createdAt, activeOrganization?.timezone)}-technical.pdf`,
                )
              }
            >
              <FileText className="h-3.5 w-3.5" />
              PDF Técnico
            </Button>
          </div>
        </div>

        {/* Barra de Transição */}
        <div className="flex flex-wrap items-center gap-2">
          {rfo.status === 'DRAFT' && can('rfo:submit_review') && (
            <Button size="sm" onClick={() => transitionMutation.mutate('IN_REVIEW')}>
              <Send className="h-3.5 w-3.5" />
              Enviar para revisão
            </Button>
          )}
          {rfo.status === 'IN_REVIEW' && canApprove && (
            <>
              <Button size="sm" onClick={() => transitionMutation.mutate('APPROVED')}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Aprovar RFO
              </Button>
              <Button size="sm" variant="secondary" onClick={() => transitionMutation.mutate('DRAFT')}>
                Devolver p/ rascunho
              </Button>
            </>
          )}
          {rfo.status === 'APPROVED' && canApprove && (
            <>
              <Button size="sm" onClick={() => transitionMutation.mutate('PUBLISHED')}>
                Publicar RFO
              </Button>
              <Button size="sm" variant="secondary" onClick={() => transitionMutation.mutate('DRAFT')}>
                Voltar p/ rascunho
              </Button>
            </>
          )}
          {rfo.status === 'PUBLISHED' && canReopenPublished && (
            <Button size="sm" variant="secondary" onClick={() => transitionMutation.mutate('DRAFT')}>
              Reabrir (Admin)
            </Button>
          )}
          {rfo.status === 'DRAFT' && can('rfo:write_draft') && (
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-rose-400"
              onClick={() => deleteRfoMutation.mutate()}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir rascunho
            </Button>
          )}
        </div>
      </div>

      {feedback && <AlertBox variant={feedback.type}>{feedback.msg}</AlertBox>}

      {/* Abas */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-noc-border pb-2">
        {(
          [
            ['general', 'Geral & Causa'],
            ['timeline', `Timeline (${rfo.timeline.length})`],
            ['reports', 'Relatórios & IA'],
            ['actions', `Ações (${rfo.actions.length})`],
            ['attachments', `Anexos (${rfo.attachments.length})`],
          ] as Array<[EditorTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`h-10 shrink-0 rounded-lg px-3.5 text-xs font-medium ${
              tab === key
                ? 'bg-sky-500/15 text-sky-400'
                : 'text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Aba Geral */}
      {tab === 'general' && (
        <Card className="space-y-4">
          <Input label="Título" value={title} onChange={(e) => setTitle(e.target.value)} disabled={isLocked} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Ticket Externo"
              value={externalTicket}
              onChange={(e) => setExternalTicket(e.target.value)}
              disabled={isLocked}
            />
            <Select
              label="Severidade"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as RfoSeverity)}
              disabled={isLocked}
            >
              <option value="CRITICAL">Crítico</option>
              <option value="HIGH">Alto</option>
              <option value="MEDIUM">Médio</option>
              <option value="LOW">Baixo</option>
            </Select>
            <Input
              label="Clientes impactados (est.)"
              type="number"
              min="0"
              value={affectedCustomers}
              onChange={(e) => setAffectedCustomers(e.target.value)}
              disabled={isLocked}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Início da falha"
              type="datetime-local"
              value={incidentStartedAt}
              onChange={(e) => setIncidentStartedAt(e.target.value)}
              disabled={isLocked}
            />
            <Input
              label="Detecção NOC"
              type="datetime-local"
              value={detectedAt}
              onChange={(e) => setDetectedAt(e.target.value)}
              disabled={isLocked}
            />
            <Input
              label="Normalização"
              type="datetime-local"
              value={resolvedAt}
              onChange={(e) => setResolvedAt(e.target.value)}
              disabled={isLocked}
            />
          </div>

          <Select
            label="Categoria da Causa Raiz"
            value={rootCauseCategory}
            onChange={(e) => setRootCauseCategory(e.target.value)}
            disabled={isLocked}
          >
            <option value="">Não classificada</option>
            {(Object.keys(RFO_ROOT_CAUSE_LABELS) as RfoRootCauseCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {RFO_ROOT_CAUSE_LABELS[cat]}
              </option>
            ))}
          </Select>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-noc-text">Detalhe da Causa Raiz</label>
            <textarea
              rows={3}
              value={rootCauseDetail}
              onChange={(e) => setRootCauseDetail(e.target.value)}
              disabled={isLocked}
              className="w-full rounded-lg border border-noc-border bg-noc-bg p-3 text-sm text-noc-text"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-noc-text">Resumo de Impacto</label>
            <textarea
              rows={2}
              value={impactSummary}
              onChange={(e) => setImpactSummary(e.target.value)}
              disabled={isLocked}
              className="w-full rounded-lg border border-noc-border bg-noc-bg p-3 text-sm text-noc-text"
            />
          </div>

          {(mapData?.resources ?? []).length > 0 && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-noc-text">Ativos afetados</label>
              <div className="flex flex-wrap gap-2">
                {(mapData?.resources ?? []).map((res) => {
                  const active = selectedResourceIds.includes(res.id);
                  return (
                    <button
                      key={res.id}
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        setSelectedResourceIds((prev) =>
                          prev.includes(res.id) ? prev.filter((x) => x !== res.id) : [...prev, res.id],
                        )
                      }
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${
                        active
                          ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                          : 'border-noc-border bg-noc-bg text-noc-muted'
                      }`}
                    >
                      {res.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!isLocked && (
            <div className="flex justify-end">
              <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                Salvar alterações
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* Aba Timeline */}
      {tab === 'timeline' && (
        <div className="space-y-4">
          {!isLocked && (
            <Card>
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  addTimelineMutation.mutate();
                }}
                className="space-y-3"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Data / Hora"
                    type="datetime-local"
                    value={tlTime}
                    onChange={(e) => setTlTime(e.target.value)}
                    required
                  />
                  <Select
                    label="Tipo"
                    value={tlType}
                    onChange={(e) => setTlType(e.target.value as RfoTimelineEventType)}
                  >
                    {(Object.keys(RFO_TIMELINE_LABELS) as RfoTimelineEventType[]).map((t) => (
                      <option key={t} value={t}>
                        {RFO_TIMELINE_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                </div>
                <Input
                  label="Descrição do evento"
                  value={tlDesc}
                  onChange={(e) => setTlDesc(e.target.value)}
                  placeholder="Ex: Equipe de fusão acionada para o trecho afetado."
                  required
                />
                <Button type="submit" size="sm" loading={addTimelineMutation.isPending}>
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar marco
                </Button>
              </form>
            </Card>
          )}

          <div className="space-y-2.5">
            {rfo.timeline.map((ev) => (
              <Card key={ev.id} className="flex items-start justify-between gap-3 p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="sky">{RFO_TIMELINE_LABELS[ev.eventType]}</Badge>
                    <span className="text-xs text-noc-muted">
                      {formatDateTime(ev.occurredAt, activeOrganization?.timezone)}
                    </span>
                  </div>
                  <p className="text-sm text-noc-text">{ev.description}</p>
                </div>
                {!isLocked && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteTimelineMutation.mutate(ev.id)}
                  >
                    <Trash2 className="h-4 w-4 text-rose-400" />
                  </Button>
                )}
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Aba Relatórios & IA */}
      {tab === 'reports' && (
        <div className="space-y-4">
          {can('ai:use') && !isLocked && (
            <Card className="space-y-3 border-sky-500/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-sky-400" />
                  <h2 className="text-sm font-semibold text-noc-text">Assistente de IA do RFO</h2>
                </div>
                <select
                  value={aiProviderId}
                  onChange={(e) => setAiProviderId(e.target.value)}
                  className="h-8 rounded-lg border border-noc-border bg-noc-bg px-2 text-xs text-noc-text"
                >
                  <option value="">Usar provedor padrão</option>
                  {(aiProviders?.organizationProviders ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      [Empresa] {p.name}
                    </option>
                  ))}
                  {(aiProviders?.personalProviders ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      [Pessoal] {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={2}
                value={aiNotes}
                onChange={(e) => setAiNotes(e.target.value)}
                placeholder="Cole anotações rápidas do plantão para a IA montar o rascunho técnico..."
                className="w-full rounded-lg border border-noc-border bg-noc-bg p-2.5 text-xs text-noc-text"
              />

              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" loading={aiLoading === 'draft'} onClick={() => void runAiAction('draft')}>
                  <Sparkles className="h-3.5 w-3.5" />
                  Gerar rascunho técnico
                </Button>
                <Button size="sm" variant="secondary" loading={aiLoading === 'executive'} onClick={() => void runAiAction('executive')}>
                  <Sparkles className="h-3.5 w-3.5" />
                  Gerar versão executiva
                </Button>
                <Button size="sm" variant="secondary" loading={aiLoading === 'review'} onClick={() => void runAiAction('review')}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Revisar qualidade
                </Button>
              </div>

              {aiDraftPreview && (
                <div className="space-y-2 rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs">
                  <p className="font-semibold text-sky-300">Prévia do rascunho IA (confirme para aplicar)</p>
                  <p className="text-noc-text whitespace-pre-wrap">{aiDraftPreview.technicalReport}</p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setImpactSummary(aiDraftPreview.impactSummary);
                        setRootCauseDetail(aiDraftPreview.rootCauseDetail);
                        setTechnicalReport(aiDraftPreview.technicalReport);
                        setAiDraftPreview(null);
                      }}
                    >
                      Aplicar ao RFO
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAiDraftPreview(null)}>
                      Descartar
                    </Button>
                  </div>
                </div>
              )}

              {aiExecPreview && (
                <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
                  <p className="font-semibold text-emerald-300">Prévia da Versão Executiva (Cliente)</p>
                  <p className="text-noc-text whitespace-pre-wrap">{aiExecPreview}</p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setExecutiveReport(aiExecPreview);
                        setAiExecPreview(null);
                      }}
                    >
                      Aplicar versão executiva
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAiExecPreview(null)}>
                      Descartar
                    </Button>
                  </div>
                </div>
              )}

              {aiReview && (
                <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-300">Revisão Inteligente — Nota: {aiReview.score}/100</span>
                    <button type="button" onClick={() => setAiReview(null)} className="text-noc-muted underline">
                      Fechar
                    </button>
                  </div>
                  <p className="text-noc-text">{aiReview.summary}</p>
                  {aiReview.issues.length > 0 && (
                    <ul className="list-disc pl-4 text-rose-300">
                      {aiReview.issues.map((i) => <li key={i}>{i}</li>)}
                    </ul>
                  )}
                  {aiReview.suggestions.length > 0 && (
                    <ul className="list-disc pl-4 text-emerald-300">
                      {aiReview.suggestions.map((s) => <li key={s}>{s}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </Card>
          )}

          <Card className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-noc-text">Versão Técnica (Interna)</label>
              <textarea
                rows={7}
                value={technicalReport}
                onChange={(e) => setTechnicalReport(e.target.value)}
                disabled={isLocked}
                className="w-full rounded-lg border border-noc-border bg-noc-bg p-3 text-sm text-noc-text font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-noc-text">Versão Executiva (Cliente Final)</label>
              <textarea
                rows={6}
                value={executiveReport}
                onChange={(e) => setExecutiveReport(e.target.value)}
                disabled={isLocked}
                placeholder="Linguagem formal, clara e sem expor IPs internos..."
                className="w-full rounded-lg border border-noc-border bg-noc-bg p-3 text-sm text-noc-text"
              />
            </div>

            <div className="flex flex-wrap justify-between gap-2">
              <Button variant="secondary" size="sm" onClick={() => void handleCopyText('markdown')}>
                <Copy className="h-3.5 w-3.5" />
                Copiar Markdown
              </Button>
              {!isLocked && (
                <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                  Salvar relatórios
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Aba Plano de Ação */}
      {tab === 'actions' && (
        <div className="space-y-4">
          {!isLocked && (
            <Card>
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  addActionMutation.mutate();
                }}
                className="space-y-3"
              >
                <div className="grid gap-3 sm:grid-cols-3">
                  <Select
                    label="Tipo"
                    value={actType}
                    onChange={(e) => setActType(e.target.value as RfoActionType)}
                  >
                    <option value="CORRECTIVE">Corretiva</option>
                    <option value="PREVENTIVE">Preventiva</option>
                  </Select>
                  <Input
                    label="Responsável"
                    value={actOwner}
                    onChange={(e) => setActOwner(e.target.value)}
                    required
                  />
                  <Input
                    label="Prazo (opcional)"
                    type="date"
                    value={actDue}
                    onChange={(e) => setActDue(e.target.value)}
                  />
                </div>
                <Input
                  label="Descrição da ação"
                  value={actDesc}
                  onChange={(e) => setActDesc(e.target.value)}
                  required
                />
                <Button type="submit" size="sm" loading={addActionMutation.isPending}>
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar ação
                </Button>
              </form>
            </Card>
          )}

          <div className="space-y-2.5">
            {rfo.actions.map((a) => (
              <Card key={a.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={a.actionType === 'PREVENTIVE' ? 'sky' : 'emerald'}>
                      {a.actionType === 'PREVENTIVE' ? 'Preventiva' : 'Corretiva'}
                    </Badge>
                    <span className="text-xs text-noc-muted">Resp.: {a.ownerName}</span>
                    {a.dueDate && <span className="text-xs text-noc-muted">Prazo: {a.dueDate.slice(0, 10)}</span>}
                  </div>
                  <p className="text-sm text-noc-text">{a.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={a.status}
                    disabled={isLocked}
                    onChange={(e) =>
                      updateActionStatusMutation.mutate({
                        itemId: a.id,
                        status: e.target.value as RfoActionStatus,
                      })
                    }
                    className="h-9 rounded-lg border border-noc-border bg-noc-bg px-2 text-xs text-noc-text"
                  >
                    {(Object.keys(RFO_ACTION_STATUS_LABELS) as RfoActionStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {RFO_ACTION_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                  {!isLocked && (
                    <Button variant="ghost" size="sm" onClick={() => deleteActionMutation.mutate(a.id)}>
                      <Trash2 className="h-4 w-4 text-rose-400" />
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Aba Anexos */}
      {tab === 'attachments' && (
        <div className="space-y-4">
          {!isLocked && (
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-noc-muted">
                Envie prints, fotos (PNG/JPG) ou PDFs — imagens PNG/JPG e PDFs são incorporados automaticamente ao PDF emitido do RFO (máx. 10 MB).
              </div>
              <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-sky-600 px-4 text-xs font-medium text-white hover:bg-sky-500">
                <Upload className="h-4 w-4" />
                Anexar arquivo
                <input
                  type="file"
                  className="hidden"
                  accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileUpload(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </Card>
          )}

          {rfo.attachments.length === 0 ? (
            <Card className="py-10 text-center text-sm text-noc-muted">Nenhum anexo ainda.</Card>
          ) : (
            <div className="space-y-2">
              {rfo.attachments.map((att) => (
                <Card key={att.id} className="flex items-center justify-between gap-3 p-3.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Paperclip className="h-4 w-4 shrink-0 text-sky-400" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-noc-text">{att.fileName}</p>
                      <p className="text-xs text-noc-muted">
                        {(att.sizeBytes / 1024).toFixed(1)} KB • {att.uploadedBy.name}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void handleDownloadAuthenticated(
                          `/api/v1/rfos/${rfo.id}/attachments/${att.id}/download`,
                          att.fileName,
                        )
                      }
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                    {!isLocked && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await apiData(`/api/v1/rfos/${rfo.id}/attachments/${att.id}`, {
                            method: 'DELETE',
                          });
                          await queryClient.invalidateQueries({ queryKey: ['rfos', 'detail', id] });
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-rose-400" />
                      </Button>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
