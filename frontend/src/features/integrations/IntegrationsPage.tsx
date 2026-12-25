import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Code2,
  Copy,
  Link2,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { usePermissions } from '@/hooks/usePermissions';
import { apiData, ApiError } from '@/lib/api';
import {
  INTEGRATION_TYPE_LABELS,
  type ExternalHostDiscoveryItem,
  type IntegrationItem,
  type IntegrationSnippetResponse,
  type IntegrationSyncResult,
  type IntegrationTestResult,
  type MonitoringIntegrationType,
} from '@/types/integrations';
import {
  RESOURCE_STATUS_META,
  RESOURCE_TYPE_LABELS,
  type MapDataResponse,
  type NetworkResourceType,
} from '@/types/network';
import { formatDateTime } from '@/lib/utils';
import { AlertBox, Badge, Button, Card, Input, Modal, Select, Spinner } from '@/components/ui';

export function IntegrationsPage() {
  const { activeOrganization } = useAuth();
  const { can } = usePermissions();
  const queryClient = useQueryClient();

  const canManage = can('integrations:manage');
  const [tab, setTab] = useState<'integrations' | 'discoveries'>(
    canManage ? 'integrations' : 'discoveries',
  );
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Modais
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<IntegrationItem | null>(null);
  const [snippetModal, setSnippetModal] = useState<{
    integration: IntegrationItem;
    data: IntegrationSnippetResponse;
  } | null>(null);
  const [csvModal, setCsvModal] = useState<IntegrationItem | null>(null);
  const [csvText, setCsvText] = useState('name,ip\nRB-Torre-01,10.0.0.1');
  const [linkModal, setLinkModal] = useState<ExternalHostDiscoveryItem | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Form integração
  const [name, setName] = useState('');
  const [type, setType] = useState<MonitoringIntegrationType>('ZABBIX');
  const [baseUrl, setBaseUrl] = useState('');
  const [authMode, setAuthMode] = useState<'token' | 'userpass'>('token');
  const [apiToken, setApiToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [syncIntervalSec, setSyncIntervalSec] = useState('60');
  const [monstaHostsPath, setMonstaHostsPath] = useState('/api/devices');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Form vincular discovery
  const [linkMode, setLinkMode] = useState<'create_resource' | 'link_existing'>('create_resource');
  const [linkPopId, setLinkPopId] = useState('');
  const [linkResourceId, setLinkResourceId] = useState('');
  const [linkName, setLinkName] = useState('');
  const [linkType, setLinkType] = useState<NetworkResourceType>('ROUTER');
  const [linkIp, setLinkIp] = useState('');

  // Estados de loading por card
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const { data: integrations, isLoading: loadingInt } = useQuery({
    queryKey: ['integrations', 'list', activeOrganization?.id],
    queryFn: () => apiData<IntegrationItem[]>('/api/v1/integrations'),
    enabled: canManage,
  });

  const { data: discoveries, isLoading: loadingDisc } = useQuery({
    queryKey: ['integrations', 'discoveries', activeOrganization?.id],
    queryFn: () => apiData<ExternalHostDiscoveryItem[]>('/api/v1/integrations/discoveries'),
  });

  const { data: mapData } = useQuery({
    queryKey: ['network', 'map', activeOrganization?.id],
    queryFn: () => apiData<MapDataResponse>('/api/v1/network/map'),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const credentials =
        type === 'THE_DUDE'
          ? undefined
          : authMode === 'token'
            ? apiToken.trim()
              ? { apiToken: apiToken.trim() }
              : undefined
            : username.trim() || password
              ? { username: username.trim(), password }
              : undefined;

      const configJson = type === 'MONSTA' ? { hostsPath: monstaHostsPath.trim() || '/api/devices' } : undefined;

      if (editing) {
        return apiData<IntegrationItem>(`/api/v1/integrations/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name,
            baseUrl: baseUrl.trim() || null,
            ...(credentials ? { credentials } : {}),
            syncIntervalSec: Number(syncIntervalSec),
            ...(configJson ? { configJson } : {}),
            isActive,
          }),
        });
      }

      return apiData<IntegrationItem>('/api/v1/integrations', {
        method: 'POST',
        body: JSON.stringify({
          name,
          type,
          baseUrl: baseUrl.trim() || null,
          credentials,
          syncIntervalSec: Number(syncIntervalSec),
          configJson,
          isActive,
        }),
      });
    },
    onSuccess: async () => {
      setFormOpen(false);
      setEditing(null);
      setFeedback({
        type: 'success',
        msg: editing ? 'Integração atualizada.' : 'Integração criada com sucesso.',
      });
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'Erro ao salvar integração.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiData(`/api/v1/integrations/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'Integração removida.' });
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
    },
  });

  const importCsvMutation = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      apiData<{ parsed: number; imported: number }>(`/api/v1/integrations/${id}/import-csv`, {
        method: 'POST',
        body: JSON.stringify({ csvText: text }),
      }),
    onSuccess: async (res) => {
      setCsvModal(null);
      setFeedback({
        type: 'success',
        msg: `${res.imported} dispositivo(s) importado(s) de ${res.parsed} linha(s) CSV.`,
      });
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
      setTab('discoveries');
    },
    onError: (err) => {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao importar CSV.' });
    },
  });

  const linkMutation = useMutation({
    mutationFn: () =>
      apiData(`/api/v1/integrations/discoveries/${linkModal!.id}/link`, {
        method: 'POST',
        body: JSON.stringify({
          mode: linkMode,
          ...(linkMode === 'link_existing'
            ? { resourceId: linkResourceId }
            : {
                popId: linkPopId || null,
                name: linkName,
                resourceType: linkType,
                ipAddress: linkIp || null,
              }),
        }),
      }),
    onSuccess: async () => {
      setLinkModal(null);
      setFeedback({ type: 'success', msg: 'Dispositivo vinculado ao mapa com sucesso!' });
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
    },
    onError: (err) => {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao vincular dispositivo.' });
    },
  });

  const deleteDiscoveryMutation = useMutation({
    mutationFn: (id: string) =>
      apiData(`/api/v1/integrations/discoveries/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
    },
  });

  function openCreate() {
    setEditing(null);
    setFormError(null);
    setName('');
    setType('ZABBIX');
    setBaseUrl('');
    setAuthMode('token');
    setApiToken('');
    setUsername('');
    setPassword('');
    setSyncIntervalSec('60');
    setMonstaHostsPath('/api/devices');
    setIsActive(true);
    setFormOpen(true);
  }

  function openEdit(item: IntegrationItem) {
    setEditing(item);
    setFormError(null);
    setName(item.name);
    setType(item.type);
    setBaseUrl(item.baseUrl ?? '');
    setAuthMode('token');
    setApiToken('');
    setUsername('');
    setPassword('');
    setSyncIntervalSec(String(item.syncIntervalSec));
    setMonstaHostsPath(String(item.configJson.hostsPath ?? '/api/devices'));
    setIsActive(item.isActive);
    setFormOpen(true);
  }

  async function handleTest(item: IntegrationItem) {
    setTestingId(item.id);
    setFeedback(null);
    try {
      const res = await apiData<IntegrationTestResult>(`/api/v1/integrations/${item.id}/test`, {
        method: 'POST',
      });
      setFeedback({
        type: res.ok ? 'success' : 'error',
        msg: res.ok
          ? res.message ?? `Conexão OK (${res.latencyMs}ms)`
          : res.error ?? 'Falha ao testar integração.',
      });
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao testar.' });
    } finally {
      setTestingId(null);
    }
  }

  async function handleSync(item: IntegrationItem) {
    setSyncingId(item.id);
    setFeedback(null);
    try {
      const res = await apiData<IntegrationSyncResult>(`/api/v1/integrations/${item.id}/sync`, {
        method: 'POST',
      });
      setFeedback({
        type: 'success',
        msg: `Sincronizado: ${res.hostsSynced} hosts (${res.updatedResources} atualizados, ${res.discoveredHosts} descobertos, ${res.eventsProcessed} eventos).`,
      });
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao sincronizar.' });
    } finally {
      setSyncingId(null);
    }
  }

  async function handleOpenSnippets(item: IntegrationItem) {
    try {
      const data = await apiData<IntegrationSnippetResponse>(`/api/v1/integrations/${item.id}/snippets`);
      setSnippetModal({ integration: item, data });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao carregar snippets.' });
    }
  }

  async function handleRotateWebhook(item: IntegrationItem) {
    try {
      await apiData(`/api/v1/integrations/${item.id}/rotate-webhook`, { method: 'POST' });
      const data = await apiData<IntegrationSnippetResponse>(`/api/v1/integrations/${item.id}/snippets`);
      setSnippetModal({ integration: item, data });
      setFeedback({ type: 'success', msg: 'Token de webhook rotacionado! Atualize o destino externo.' });
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao rotacionar token.' });
    }
  }

  async function copyText(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  function openLinkModal(d: ExternalHostDiscoveryItem) {
    setLinkModal(d);
    setLinkMode('create_resource');
    setLinkName(d.name);
    setLinkIp(d.ipAddress ?? '');
    setLinkPopId(mapData?.pops[0]?.id ?? '');
    setLinkResourceId(mapData?.resources[0]?.id ?? '');
    setLinkType('ROUTER');
  }

  const pendingCount = discoveries?.length ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-noc-text">Integrações de Monitoramento</h1>
          <p className="text-sm text-noc-muted">
            Conecte Zabbix, Monsta e MikroTik The Dude diretamente à monitoria no mapa.
          </p>
        </div>
        {canManage && tab === 'integrations' && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Nova integração
          </Button>
        )}
      </div>

      {/* Abas */}
      <div className="flex gap-2 overflow-x-auto border-b border-noc-border pb-2">
        {canManage && (
          <button
            type="button"
            onClick={() => setTab('integrations')}
            className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-medium ${
              tab === 'integrations'
                ? 'bg-sky-500/15 text-sky-400'
                : 'text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text'
            }`}
          >
            <PlugZap className="h-4 w-4" />
            Integrações ({integrations?.length ?? 0})
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('discoveries')}
          className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-medium ${
            tab === 'discoveries'
              ? 'bg-sky-500/15 text-sky-400'
              : 'text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text'
          }`}
        >
          <Link2 className="h-4 w-4" />
          Não vinculados ({pendingCount})
        </button>
      </div>

      {feedback && <AlertBox variant={feedback.type}>{feedback.msg}</AlertBox>}

      {tab === 'integrations' && canManage && (
        loadingInt ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : (integrations ?? []).length === 0 ? (
          <Card className="py-12 text-center space-y-3">
            <PlugZap className="mx-auto h-8 w-8 text-noc-muted" />
            <p className="text-sm font-medium text-noc-text">Nenhuma integração cadastrada.</p>
            <p className="text-xs text-noc-muted">
              Adicione Zabbix, Monsta ou MikroTik The Dude para sincronizar hosts e alertas no mapa.
            </p>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Cadastrar integração
            </Button>
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {(integrations ?? []).map((item) => (
              <Card key={item.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold text-noc-text">{item.name}</h2>
                      <Badge variant="sky">{INTEGRATION_TYPE_LABELS[item.type]}</Badge>
                      {!item.isActive && <Badge variant="slate">Inativa</Badge>}
                    </div>
                    {item.baseUrl && (
                      <p className="mt-1 truncate font-mono text-xs text-noc-muted">{item.baseUrl}</p>
                    )}
                  </div>
                  <Badge
                    variant={
                      item.lastSyncStatus === 'OK'
                        ? 'emerald'
                        : item.lastSyncStatus === 'ERROR'
                          ? 'rose'
                          : 'slate'
                    }
                  >
                    {item.lastSyncStatus === 'OK' ? (
                      <CheckCircle2 className="mr-1 h-3 w-3" />
                    ) : item.lastSyncStatus === 'ERROR' ? (
                      <XCircle className="mr-1 h-3 w-3" />
                    ) : null}
                    {item.lastSyncStatus}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-noc-border bg-noc-bg p-2.5 text-xs">
                  <div>
                    <span className="text-noc-muted">Recursos vinculados</span>
                    <p className="font-semibold text-noc-text">{item.linkedResourcesCount}</p>
                  </div>
                  <div>
                    <span className="text-noc-muted">Na fila</span>
                    <p className="font-semibold text-noc-text">{item.pendingDiscoveriesCount}</p>
                  </div>
                  <div>
                    <span className="text-noc-muted">Credenciais</span>
                    <p className="truncate font-mono text-noc-text">
                      {item.credentialsHint ?? (item.type === 'THE_DUDE' ? 'Webhook' : 'Não definidas')}
                    </p>
                  </div>
                  <div>
                    <span className="text-noc-muted">Último sync</span>
                    <p className="text-noc-text">{formatDateTime(item.lastSyncAt)}</p>
                  </div>
                </div>

                {item.lastSyncError && (
                  <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-300 break-words">
                    {item.lastSyncError}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 border-t border-noc-border pt-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={testingId === item.id}
                    onClick={() => void handleTest(item)}
                  >
                    <PlugZap className="h-3.5 w-3.5" />
                    Testar
                  </Button>
                  {item.type !== 'THE_DUDE' && item.baseUrl && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={syncingId === item.id}
                      onClick={() => void handleSync(item)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sincronizar
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => void handleOpenSnippets(item)}>
                    <Code2 className="h-3.5 w-3.5" />
                    Webhook & Script
                  </Button>
                  {item.type === 'THE_DUDE' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setCsvModal(item);
                      }}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      CSV
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => openEdit(item)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    onClick={() => deleteMutation.mutate(item.id)}
                  >
                    <Trash2 className="h-4 w-4 text-rose-400" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      )}

      {tab === 'discoveries' && (
        loadingDisc ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : (discoveries ?? []).length === 0 ? (
          <Card className="py-12 text-center text-sm text-noc-muted">
            Nenhum dispositivo não vinculado no momento. Sincronize uma integração ou receba um webhook para listar novos ativos aqui.
          </Card>
        ) : (
          <div className="space-y-2.5">
            {(discoveries ?? []).map((d) => (
              <Card key={d.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-noc-text">{d.name}</span>
                    <Badge variant={RESOURCE_STATUS_META[d.lastStatus].badge}>
                      {RESOURCE_STATUS_META[d.lastStatus].label}
                    </Badge>
                    <Badge variant="slate">{d.integration.name}</Badge>
                  </div>
                  <p className="text-xs text-noc-muted font-mono">
                    ID externo: {d.externalHostId} {d.ipAddress ? `• IP: ${d.ipAddress}` : ''} • Visto em{' '}
                    {formatDateTime(d.lastSeenAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => openLinkModal(d)}>
                    <Link2 className="h-3.5 w-3.5" />
                    Vincular ao Mapa
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => deleteDiscoveryMutation.mutate(d.id)}>
                    <Trash2 className="h-4 w-4 text-rose-400" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      )}

      {/* Modal Criar/Editar Integração */}
      <Modal
        open={formOpen}
        title={editing ? 'Editar Integração' : 'Nova Integração'}
        onClose={() => setFormOpen(false)}
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            setFormError(null);
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          {formError && <AlertBox variant="error">{formError}</AlertBox>}

          <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Ex: Zabbix Principal" />

          <Select
            label="Ferramenta"
            value={type}
            disabled={Boolean(editing)}
            onChange={(e) => setType(e.target.value as MonitoringIntegrationType)}
          >
            <option value="ZABBIX">Zabbix (JSON-RPC 2.0 + Webhook)</option>
            <option value="MONSTA">Monsta (Webhook + REST opcional)</option>
            <option value="THE_DUDE">MikroTik The Dude (Webhook Push)</option>
          </Select>

          {type === 'THE_DUDE' && (
            <AlertBox variant="info">
              No RouterOS v7 o pacote <strong>The Dude</strong> não expõe API REST. Após criar esta integração, clique em <strong>Webhook & Script</strong> para copiar o comando <code>/tool fetch</code> pronto.
            </AlertBox>
          )}

          {type !== 'THE_DUDE' && (
            <>
              <Input
                label={type === 'ZABBIX' ? 'Base URL do Zabbix' : 'Base URL da API Monsta (opcional)'}
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={type === 'ZABBIX' ? 'https://zabbix.suaempresa.com.br' : 'Deixe vazio para modo somente Webhook'}
                required={type === 'ZABBIX'}
              />

              {type === 'MONSTA' && (
                <Input
                  label="Path de listagem de dispositivos (REST)"
                  value={monstaHostsPath}
                  onChange={(e) => setMonstaHostsPath(e.target.value)}
                  placeholder="/api/devices"
                />
              )}

              {type === 'ZABBIX' && (
                <div className="flex gap-3 text-xs">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      checked={authMode === 'token'}
                      onChange={() => setAuthMode('token')}
                    />
                    API Token (recomendado)
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      checked={authMode === 'userpass'}
                      onChange={() => setAuthMode('userpass')}
                    />
                    Usuário e senha
                  </label>
                </div>
              )}

              {authMode === 'token' ? (
                <Input
                  label={editing ? 'Novo API Token (deixe vazio para manter)' : 'API Token'}
                  type="password"
                  value={apiToken}
                  onChange={(e) => setApiToken(e.target.value)}
                  placeholder={editing?.credentialsHint ?? 'Token de acesso'}
                />
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Usuário" value={username} onChange={(e) => setUsername(e.target.value)} />
                  <Input label="Senha" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
              )}

              <Input
                label="Intervalo de sincronização (segundos)"
                type="number"
                min="30"
                max="3600"
                value={syncIntervalSec}
                onChange={(e) => setSyncIntervalSec(e.target.value)}
              />
            </>
          )}

          <label className="flex cursor-pointer items-center gap-2 text-sm text-noc-text">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-noc-border bg-noc-bg text-sky-600"
            />
            Integração ativa
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              {editing ? 'Salvar' : 'Criar integração'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Webhook & Script */}
      <Modal
        open={Boolean(snippetModal)}
        title={snippetModal?.data.title ?? 'Webhook & Script'}
        onClose={() => setSnippetModal(null)}
      >
        {snippetModal && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-noc-muted">URL do Webhook (POST)</p>
              <div className="rounded-lg border border-noc-border bg-noc-bg p-2.5 font-mono text-xs break-all text-noc-text">
                {snippetModal.data.webhookUrl}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void copyText('url', snippetModal.data.webhookUrl)}
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedKey === 'url' ? 'URL copiada!' : 'Copiar URL'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleRotateWebhook(snippetModal.integration)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Rotacionar token
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-noc-muted">Snippet pronto ({snippetModal.data.language})</p>
              <pre className="max-h-72 overflow-auto rounded-lg border border-noc-border bg-[#070b14] p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                {snippetModal.data.snippet}
              </pre>
              <Button
                size="sm"
                className="w-full"
                onClick={() => void copyText('snippet', snippetModal.data.snippet)}
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedKey === 'snippet' ? 'Script copiado!' : 'Copiar script'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Importar CSV The Dude */}
      <Modal
        open={Boolean(csvModal)}
        title={`Importar dispositivos CSV (${csvModal?.name ?? ''})`}
        onClose={() => setCsvModal(null)}
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (csvModal) importCsvMutation.mutate({ id: csvModal.id, text: csvText });
          }}
          className="space-y-3"
        >
          <p className="text-xs text-noc-muted">
            Cole uma lista com <code>nome,ip</code> (separada por vírgula ou ponto-e-vírgula). Os dispositivos irão para a aba <strong>Não vinculados</strong> para associação ao mapa.
          </p>
          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-lg border border-noc-border bg-noc-bg p-3 font-mono text-xs text-noc-text"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCsvModal(null)}>
              Cancelar
            </Button>
            <Button type="submit" loading={importCsvMutation.isPending}>
              Importar CSV
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Vincular Discovery */}
      <Modal
        open={Boolean(linkModal)}
        title={`Vincular "${linkModal?.name ?? ''}"`}
        onClose={() => setLinkModal(null)}
      >
        {linkModal && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              linkMutation.mutate();
            }}
            className="space-y-3"
          >
            <div className="flex gap-4 text-xs">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  checked={linkMode === 'create_resource'}
                  onChange={() => setLinkMode('create_resource')}
                />
                Criar novo recurso no mapa
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  checked={linkMode === 'link_existing'}
                  onChange={() => setLinkMode('link_existing')}
                />
                Vincular a existente
              </label>
            </div>

            {linkMode === 'create_resource' ? (
              <>
                <Input label="Nome no mapa" value={linkName} onChange={(e) => setLinkName(e.target.value)} required />
                <div className="grid grid-cols-2 gap-2">
                  <Select label="POP" value={linkPopId} onChange={(e) => setLinkPopId(e.target.value)}>
                    <option value="">Sem POP</option>
                    {(mapData?.pops ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    label="Tipo"
                    value={linkType}
                    onChange={(e) => setLinkType(e.target.value as NetworkResourceType)}
                  >
                    {(Object.keys(RESOURCE_TYPE_LABELS) as NetworkResourceType[]).map((t) => (
                      <option key={t} value={t}>
                        {RESOURCE_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                </div>
                <Input label="IP" value={linkIp} onChange={(e) => setLinkIp(e.target.value)} />
              </>
            ) : (
              <Select
                label="Recurso existente"
                value={linkResourceId}
                onChange={(e) => setLinkResourceId(e.target.value)}
                required
              >
                {(mapData?.resources ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} {r.ipAddress ? `(${r.ipAddress})` : ''}
                  </option>
                ))}
              </Select>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setLinkModal(null)}>
                Cancelar
              </Button>
              <Button type="submit" loading={linkMutation.isPending}>
                Confirmar vínculo
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
