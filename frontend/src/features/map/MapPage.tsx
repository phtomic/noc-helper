import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Crosshair,
  FileWarning,
  Layers,
  MapPin,
  Play,
  Plus,
  Router,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { usePermissions } from '@/hooks/usePermissions';
import { apiData, ApiError } from '@/lib/api';
import {
  RESOURCE_STATUS_META,
  RESOURCE_TYPE_LABELS,
  type LocalCheckType,
  type MapDataResponse,
  type MetricSampleItem,
  type NetworkResourceItem,
  type NetworkResourceType,
  type PopItem,
  type ResourceStatus,
} from '@/types/network';
import { formatDateTime } from '@/lib/utils';
import { AlertBox, Badge, Button, Input, Modal, Select, Spinner } from '@/components/ui';
import { NocLeafletMap, type MapLayerType } from './NocLeafletMap';

function LatencySparkline({ samples }: { samples: MetricSampleItem[] }) {
  const valid = samples.filter((s) => s.latencyMs !== null);
  if (valid.length < 2) {
    return <p className="text-xs text-noc-muted">Amostras insuficientes para gráfico ainda.</p>;
  }
  const values = valid.map((s) => s.latencyMs as number);
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);

  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 100;
      const y = 38 - ((v - min) / span) * 34;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[10px] text-noc-muted">
        <span>Latência ({valid.length} amostras)</span>
        <span>
          mín {min.toFixed(0)}ms / máx {max.toFixed(0)}ms
        </span>
      </div>
      <svg viewBox="0 0 100 42" className="h-14 w-full rounded-lg border border-noc-border bg-noc-bg p-1">
        <polyline
          fill="none"
          stroke="#0ea5e9"
          strokeWidth="1.8"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points}
        />
      </svg>
    </div>
  );
}

export function MapPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { activeOrganization } = useAuth();
  const { can } = usePermissions();
  const queryClient = useQueryClient();

  const canWrite = can('network:write');
  const canManageLocal = can('monitoring:local_manage');
  const canRunDiag = can('diagnostics:run');
  const canUseAi = can('ai:use');

  const [layer, setLayer] = useState<MapLayerType>('dark');
  const [statusFilter, setStatusFilter] = useState<ResourceStatus | 'ALL'>('ALL');
  const [selectedPop, setSelectedPop] = useState<PopItem | null>(null);
  const [selectedResource, setSelectedResource] = useState<NetworkResourceItem | null>(() => null);
  const [pickMode, setPickMode] = useState<'none' | 'pop' | 'resource'>('none');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Modais
  const [popModalOpen, setPopModalOpen] = useState(false);
  const [resModalOpen, setResModalOpen] = useState(false);
  const [ruleModalOpen, setRuleModalOpen] = useState(false);

  // Form POP
  const [popName, setPopName] = useState('');
  const [popCode, setPopCode] = useState('');
  const [popCity, setPopCity] = useState('');
  const [popState, setPopState] = useState('');
  const [popLat, setPopLat] = useState('-23.55052');
  const [popLng, setPopLng] = useState('-46.633308');

  // Form Recurso
  const [resName, setResName] = useState('');
  const [resPopId, setResPopId] = useState('');
  const [resIp, setResIp] = useState('');
  const [resType, setResType] = useState<NetworkResourceType>('ROUTER');
  const [resVendor, setResVendor] = useState('');
  const [resModel, setResModel] = useState('');
  const [resLat, setResLat] = useState('');
  const [resLng, setResLng] = useState('');

  // Form Regra Local
  const [ruleType, setRuleType] = useState<LocalCheckType>('ICMP');
  const [ruleTarget, setRuleTarget] = useState('');
  const [rulePort, setRulePort] = useState('8728');
  const [ruleInterval, setRuleInterval] = useState('60');

  const { data: mapData, isLoading } = useQuery({
    queryKey: ['network', 'map', activeOrganization?.id],
    queryFn: () => apiData<MapDataResponse>('/api/v1/network/map'),
  });

  const focusedResId = searchParams.get('resourceId');
  const activeResource =
    selectedResource ??
    (focusedResId ? mapData?.resources.find((r) => r.id === focusedResId) ?? null : null);

  const { data: metrics } = useQuery({
    queryKey: ['network', 'metrics', activeResource?.id],
    queryFn: () => apiData<MetricSampleItem[]>(`/api/v1/network/resources/${activeResource!.id}/metrics?hours=24`),
    enabled: Boolean(activeResource),
  });

  const createPopMutation = useMutation({
    mutationFn: () =>
      apiData<PopItem>('/api/v1/network/pops', {
        method: 'POST',
        body: JSON.stringify({
          name: popName,
          code: popCode || null,
          city: popCity || null,
          state: popState || null,
          latitude: Number(popLat),
          longitude: Number(popLng),
        }),
      }),
    onSuccess: async () => {
      setPopModalOpen(false);
      setPopName('');
      setPopCode('');
      setFeedback({ type: 'success', msg: 'POP cadastrado no mapa.' });
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
    },
    onError: (err) => setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao criar POP.' }),
  });

  const createResourceMutation = useMutation({
    mutationFn: () =>
      apiData<NetworkResourceItem>('/api/v1/network/resources', {
        method: 'POST',
        body: JSON.stringify({
          name: resName,
          popId: resPopId || null,
          ipAddress: resIp || null,
          resourceType: resType,
          vendor: resVendor || null,
          model: resModel || null,
          latitude: resLat ? Number(resLat) : null,
          longitude: resLng ? Number(resLng) : null,
        }),
      }),
    onSuccess: async () => {
      setResModalOpen(false);
      setResName('');
      setResIp('');
      setResLat('');
      setResLng('');
      setFeedback({ type: 'success', msg: 'Recurso cadastrado com sucesso.' });
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
    },
    onError: (err) =>
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao criar recurso.' }),
  });

  const createRuleMutation = useMutation({
    mutationFn: () =>
      apiData('/api/v1/network/local-rules', {
        method: 'POST',
        body: JSON.stringify({
          resourceId: activeResource!.id,
          checkType: ruleType,
          target: ruleTarget,
          port: ruleType === 'TCP' ? Number(rulePort) : null,
          intervalSec: Number(ruleInterval),
        }),
      }),
    onSuccess: async () => {
      setRuleModalOpen(false);
      setFeedback({ type: 'success', msg: 'Regra de monitoramento local adicionada.' });
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
      setSelectedResource(null);
    },
    onError: (err) =>
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao criar regra.' }),
  });

  const maintenanceMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      apiData(`/api/v1/network/resources/${id}/maintenance`, {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
      setSelectedResource(null);
    },
  });

  const runRuleNowMutation = useMutation({
    mutationFn: (ruleId: string) =>
      apiData<{ status: ResourceStatus; latencyMs: number | null; error?: string }>(
        `/api/v1/network/local-rules/${ruleId}/run`,
        { method: 'POST' },
      ),
    onSuccess: async (res) => {
      setFeedback({
        type: res.error ? 'error' : 'success',
        msg: res.error
          ? `Check executado: ${res.status} — ${res.error}`
          : `Check executado: ${res.status}${res.latencyMs !== null ? ` (${res.latencyMs}ms)` : ''}`,
      });
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
      await queryClient.invalidateQueries({ queryKey: ['network', 'metrics'] });
    },
  });

  const deleteRuleMutation = useMutation({
    mutationFn: (ruleId: string) => apiData(`/api/v1/network/local-rules/${ruleId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
      setSelectedResource(null);
    },
  });

  const askAiMutation = useMutation({
    mutationFn: (resourceId: string) =>
      apiData<{ id: string }>(`/api/v1/network/resources/${resourceId}/ask-ai`, { method: 'POST' }),
    onSuccess: (conv) => {
      navigate(`/ia?conv=${conv.id}`);
    },
  });

  const openRfoMutation = useMutation({
    mutationFn: (resourceId: string) =>
      apiData<{ id: string }>('/api/v1/rfos', {
        method: 'POST',
        body: JSON.stringify({ resourceId, severity: 'HIGH' }),
      }),
    onSuccess: (rfo) => {
      navigate(`/rfos/${rfo.id}`);
    },
  });

  function handlePickCoords(lat: number, lng: number) {
    if (pickMode === 'pop') {
      setPopLat(String(lat));
      setPopLng(String(lng));
      setPopModalOpen(true);
    } else if (pickMode === 'resource') {
      setResLat(String(lat));
      setResLng(String(lng));
      setResModalOpen(true);
    }
    setPickMode('none');
  }

  const allPops = mapData?.pops ?? [];
  const allResources = mapData?.resources ?? [];
  const filteredResources =
    statusFilter === 'ALL' ? allResources : allResources.filter((r) => r.status === statusFilter);
  const popResources = selectedPop
    ? allResources.filter((r) => r.popId === selectedPop.id)
    : [];

  const summary = mapData?.summary;

  return (
    <div className="flex h-[calc(100vh-9.5rem)] min-h-[500px] flex-col gap-3 lg:h-[calc(100vh-7rem)]">
      {/* Barra superior compacta */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="emerald">Online: {summary?.up ?? 0}</Badge>
          <Badge variant="amber">Degrad.: {summary?.degraded ?? 0}</Badge>
          <Badge variant="rose">Offline: {summary?.down ?? 0}</Badge>
          <Badge variant="sky">Manut.: {summary?.maintenance ?? 0}</Badge>
          <select
            aria-label="Filtrar status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ResourceStatus | 'ALL')}
            className="h-8 rounded-lg border border-noc-border bg-noc-surface px-2 text-xs text-noc-text"
          >
            <option value="ALL">Todos ({allResources.length})</option>
            <option value="UP">Online</option>
            <option value="DEGRADED">Degradado</option>
            <option value="DOWN">Offline</option>
            <option value="MAINTENANCE">Manutenção</option>
            <option value="UNKNOWN">Desconhecido</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLayer((prev) => (prev === 'dark' ? 'osm' : prev === 'osm' ? 'satellite' : 'dark'))}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-noc-border bg-noc-surface px-3 text-xs font-medium text-noc-text hover:bg-noc-surfaceHover"
          >
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            {layer === 'dark' ? 'Escuro' : layer === 'osm' ? 'OSM' : 'Satélite'}
          </button>

          {canWrite && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setPopModalOpen(true)}>
                <MapPin className="h-3.5 w-3.5" />
                POP
              </Button>
              <Button size="sm" onClick={() => setResModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Recurso
              </Button>
            </>
          )}
        </div>
      </div>

      {pickMode !== 'none' && (
        <AlertBox variant="info">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Crosshair className="h-4 w-4" />
              Clique no mapa para capturar as coordenadas do {pickMode === 'pop' ? 'POP' : 'recurso'}.
            </span>
            <Button size="sm" variant="ghost" onClick={() => setPickMode('none')}>
              Cancelar
            </Button>
          </div>
        </AlertBox>
      )}

      {feedback && <AlertBox variant={feedback.type}>{feedback.msg}</AlertBox>}

      {/* Container do Mapa */}
      <div className="relative flex-1 overflow-hidden rounded-xl border border-noc-border bg-noc-surface">
        {isLoading ? (
          <div className="flex h-full items-center justify-center">
            <Spinner className="h-7 w-7" />
          </div>
        ) : (
          <NocLeafletMap
            pops={allPops}
            resources={filteredResources}
            layer={layer}
            pickMode={pickMode !== 'none'}
            selectedResourceId={activeResource?.id ?? null}
            onSelectPop={(pop) => {
              setSelectedResource(null);
              setSelectedPop(pop);
            }}
            onSelectResource={(res) => {
              setSelectedPop(null);
              setSelectedResource(res);
            }}
            onPickCoords={handlePickCoords}
          />
        )}

        {/* Bottom Sheet / Painel Lateral: POP selecionado */}
        {selectedPop && !activeResource && (
          <div className="absolute inset-x-0 bottom-0 z-[500] max-h-[60%] overflow-y-auto rounded-t-2xl border-t border-noc-border bg-noc-surface/95 p-4 shadow-2xl backdrop-blur lg:inset-y-3 lg:left-auto lg:right-3 lg:w-80 lg:max-h-none lg:rounded-xl lg:border">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-noc-text">{selectedPop.name}</h3>
                <p className="text-xs text-noc-muted">
                  {[selectedPop.code, selectedPop.city, selectedPop.state].filter(Boolean).join(' • ') ||
                    `${selectedPop.latitude.toFixed(4)}, ${selectedPop.longitude.toFixed(4)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPop(null)}
                className="rounded-lg p-1.5 text-noc-muted hover:bg-noc-surfaceHover"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {popResources.length === 0 ? (
              <p className="text-xs text-noc-muted">Nenhum recurso vinculado a este POP ainda.</p>
            ) : (
              <div className="space-y-2">
                {popResources.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => setSelectedResource(res)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-noc-border bg-noc-bg p-2.5 text-left hover:border-sky-500/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-noc-text">{res.name}</p>
                      <p className="text-xs text-noc-muted font-mono">
                        {res.ipAddress ?? RESOURCE_TYPE_LABELS[res.resourceType]}
                      </p>
                    </div>
                    <Badge variant={RESOURCE_STATUS_META[res.status].badge}>
                      {RESOURCE_STATUS_META[res.status].label}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Bottom Sheet / Painel Lateral: Recurso selecionado */}
        {activeResource && (
          <div className="absolute inset-x-0 bottom-0 z-[500] max-h-[70%] overflow-y-auto rounded-t-2xl border-t border-noc-border bg-noc-surface/95 p-4 shadow-2xl backdrop-blur lg:inset-y-3 lg:left-auto lg:right-3 lg:w-96 lg:max-h-none lg:rounded-xl lg:border space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Router className="h-4 w-4 shrink-0 text-sky-400" />
                  <h3 className="truncate font-semibold text-noc-text">{activeResource.name}</h3>
                </div>
                <p className="mt-0.5 text-xs text-noc-muted">
                  {RESOURCE_TYPE_LABELS[activeResource.resourceType]}
                  {activeResource.pop ? ` • ${activeResource.pop.name}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedResource(null)}
                className="rounded-lg p-1.5 text-noc-muted hover:bg-noc-surfaceHover"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={RESOURCE_STATUS_META[activeResource.status].badge}>
                {RESOURCE_STATUS_META[activeResource.status].label}
              </Badge>
              {activeResource.ipAddress && (
                <span className="rounded bg-noc-bg px-2 py-0.5 font-mono text-xs text-noc-text border border-noc-border">
                  {activeResource.ipAddress}
                </span>
              )}
              {activeResource.lastLatencyMs !== null && (
                <span className="text-xs text-noc-muted">{activeResource.lastLatencyMs.toFixed(1)} ms</span>
              )}
            </div>

            {activeResource.lastCheckedAt && (
              <p className="text-[11px] text-noc-muted">
                Último check: {formatDateTime(activeResource.lastCheckedAt)}
              </p>
            )}

            <LatencySparkline samples={metrics ?? []} />

            {/* Ações rápidas */}
            <div className="flex flex-wrap gap-2">
              {canUseAi && (
                <Button
                  size="sm"
                  loading={askAiMutation.isPending}
                  onClick={() => askAiMutation.mutate(activeResource.id)}
                >
                  <Bot className="h-3.5 w-3.5" />
                  Perguntar à IA
                </Button>
              )}
              {can('rfo:write_draft') && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={openRfoMutation.isPending}
                  onClick={() => openRfoMutation.mutate(activeResource.id)}
                >
                  <FileWarning className="h-3.5 w-3.5" />
                  Abrir RFO
                </Button>
              )}
              {canWrite && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    maintenanceMutation.mutate({
                      id: activeResource.id,
                      enabled: activeResource.status !== 'MAINTENANCE',
                    })
                  }
                >
                  <Wrench className="h-3.5 w-3.5" />
                  {activeResource.status === 'MAINTENANCE' ? 'Sair manut.' : 'Manutenção'}
                </Button>
              )}
            </div>

            {/* Regras de Monitoramento Local */}
            <div className="space-y-2 border-t border-noc-border pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-noc-muted">
                  Monitoramento local
                </span>
                {canManageLocal && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setRuleTarget(activeResource.ipAddress ?? '');
                      setRuleModalOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Regra
                  </Button>
                )}
              </div>

              {activeResource.localRules.length === 0 ? (
                <p className="text-xs text-noc-muted">Nenhuma regra local configurada.</p>
              ) : (
                <div className="space-y-2">
                  {activeResource.localRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-lg border border-noc-border bg-noc-bg p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium text-noc-text">
                          {rule.checkType} • {rule.target}
                          {rule.port ? `:${rule.port}` : ''}
                        </span>
                        <div className="flex items-center gap-1">
                          {canRunDiag && (
                            <button
                              type="button"
                              onClick={() => runRuleNowMutation.mutate(rule.id)}
                              className="rounded p-1 text-sky-400 hover:bg-noc-surfaceHover"
                              title="Executar agora"
                            >
                              <Play className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canManageLocal && (
                            <button
                              type="button"
                              onClick={() => deleteRuleMutation.mutate(rule.id)}
                              className="rounded p-1 text-rose-400 hover:bg-noc-surfaceHover"
                              title="Excluir regra"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-noc-muted">A cada {rule.intervalSec}s</p>
                      {rule.lastError && <p className="text-[11px] text-rose-300">{rule.lastError}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal POP */}
      <Modal open={popModalOpen} title="Novo POP" onClose={() => setPopModalOpen(false)}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            createPopMutation.mutate();
          }}
          className="space-y-3"
        >
          <Input label="Nome do POP" value={popName} onChange={(e) => setPopName(e.target.value)} required />
          <div className="grid grid-cols-3 gap-2">
            <Input label="Código" value={popCode} onChange={(e) => setPopCode(e.target.value)} placeholder="POP-01" />
            <Input label="Cidade" value={popCity} onChange={(e) => setPopCity(e.target.value)} />
            <Input label="UF" value={popState} onChange={(e) => setPopState(e.target.value)} placeholder="SP" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Latitude" type="number" step="any" value={popLat} onChange={(e) => setPopLat(e.target.value)} required />
            <Input label="Longitude" type="number" step="any" value={popLng} onChange={(e) => setPopLng(e.target.value)} required />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={() => {
              setPopModalOpen(false);
              setPickMode('pop');
            }}
          >
            <Crosshair className="h-4 w-4" />
            Escolher coordenada clicando no mapa
          </Button>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPopModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={createPopMutation.isPending}>
              Salvar POP
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Recurso */}
      <Modal open={resModalOpen} title="Novo Recurso" onClose={() => setResModalOpen(false)}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            createResourceMutation.mutate();
          }}
          className="space-y-3"
        >
          <Input label="Nome do recurso" value={resName} onChange={(e) => setResName(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2">
            <Select label="Tipo" value={resType} onChange={(e) => setResType(e.target.value as NetworkResourceType)}>
              {(Object.keys(RESOURCE_TYPE_LABELS) as NetworkResourceType[]).map((t) => (
                <option key={t} value={t}>
                  {RESOURCE_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
            <Select label="POP (opcional)" value={resPopId} onChange={(e) => setResPopId(e.target.value)}>
              <option value="">Sem POP (coord. própria)</option>
              {allPops.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <Input label="IP de gerência" value={resIp} onChange={(e) => setResIp(e.target.value)} placeholder="10.0.0.1" />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Fabricante" value={resVendor} onChange={(e) => setResVendor(e.target.value)} placeholder="MikroTik / Huawei" />
            <Input label="Modelo" value={resModel} onChange={(e) => setResModel(e.target.value)} placeholder="CCR2004" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Latitude própria (opcional)" type="number" step="any" value={resLat} onChange={(e) => setResLat(e.target.value)} />
            <Input label="Longitude própria (opcional)" type="number" step="any" value={resLng} onChange={(e) => setResLng(e.target.value)} />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={() => {
              setResModalOpen(false);
              setPickMode('resource');
            }}
          >
            <Crosshair className="h-4 w-4" />
            Escolher coordenada clicando no mapa
          </Button>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setResModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={createResourceMutation.isPending}>
              Salvar Recurso
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Regra Local */}
      <Modal open={ruleModalOpen} title="Nova Regra de Monitoramento Local" onClose={() => setRuleModalOpen(false)}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            createRuleMutation.mutate();
          }}
          className="space-y-3"
        >
          <Select label="Tipo de check" value={ruleType} onChange={(e) => setRuleType(e.target.value as LocalCheckType)}>
            <option value="ICMP">ICMP (Ping)</option>
            <option value="TCP">TCP (Porta)</option>
            <option value="HTTP">HTTP / HTTPS</option>
          </Select>
          <Input
            label={ruleType === 'HTTP' ? 'URL' : 'IP ou Hostname'}
            value={ruleTarget}
            onChange={(e) => setRuleTarget(e.target.value)}
            placeholder={ruleType === 'HTTP' ? 'https://exemplo.com.br' : '1.1.1.1'}
            required
          />
          <div className="grid grid-cols-2 gap-2">
            {ruleType === 'TCP' && (
              <Input label="Porta TCP" type="number" value={rulePort} onChange={(e) => setRulePort(e.target.value)} required />
            )}
            <Input
              label="Intervalo (segundos)"
              type="number"
              min="30"
              value={ruleInterval}
              onChange={(e) => setRuleInterval(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRuleModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={createRuleMutation.isPending}>
              Criar regra
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
