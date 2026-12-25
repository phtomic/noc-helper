import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  KeyRound,
  Pencil,
  PlugZap,
  Plus,
  Star,
  Trash2,
  User,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { usePermissions } from '@/hooks/usePermissions';
import { apiData, ApiError } from '@/lib/api';
import {
  AI_PROVIDER_DEFAULTS,
  AI_PROVIDER_TYPE_LABELS,
  type AiProviderItem,
  type AiProviderScope,
  type AiProvidersResponse,
  type AiProviderType,
  type AiTestConnectionResult,
} from '@/types/ai';
import { formatDateTime } from '@/lib/utils';
import { AlertBox, Badge, Button, Card, Input, Modal, Select, Spinner } from '@/components/ui';

export function AiProvidersPage() {
  const { activeOrganization } = useAuth();
  const { can } = usePermissions();
  const queryClient = useQueryClient();
  const canManageOrg = can('ai:provider_org_manage');

  const [tab, setTab] = useState<AiProviderScope>(canManageOrg ? 'ORGANIZATION' : 'USER');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AiProviderItem | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, AiTestConnectionResult>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [providerType, setProviderType] = useState<AiProviderType>('OPENAI');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [defaultModel, setDefaultModel] = useState('');
  const [temperature, setTemperature] = useState('');
  const [maxTokens, setMaxTokens] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['ai', 'providers', activeOrganization?.id],
    queryFn: () => apiData<AiProvidersResponse>('/api/v1/ai/providers'),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const extraConfig =
        temperature !== '' || maxTokens !== ''
          ? {
              ...(temperature !== '' ? { temperature: Number(temperature) } : {}),
              ...(maxTokens !== '' ? { maxTokens: Number(maxTokens) } : {}),
            }
          : undefined;

      if (editing) {
        return apiData<AiProviderItem>(`/api/v1/ai/providers/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name,
            baseUrl: baseUrl.trim() || null,
            ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
            defaultModel,
            extraConfig,
            isDefault,
            isActive,
          }),
        });
      }

      return apiData<AiProviderItem>('/api/v1/ai/providers', {
        method: 'POST',
        body: JSON.stringify({
          scope: tab,
          name,
          providerType,
          baseUrl: baseUrl.trim() || null,
          apiKey: apiKey.trim() || null,
          defaultModel,
          extraConfig,
          isDefault,
          isActive,
        }),
      });
    },
    onSuccess: async () => {
      setModalOpen(false);
      setEditing(null);
      setFeedback({ type: 'success', msg: editing ? 'Provedor atualizado.' : 'Provedor cadastrado com sucesso.' });
      await queryClient.invalidateQueries({ queryKey: ['ai', 'providers'] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'Erro ao salvar provedor.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiData(`/api/v1/ai/providers/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'Provedor removido.' });
      await queryClient.invalidateQueries({ queryKey: ['ai', 'providers'] });
    },
    onError: (err) => {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao remover provedor.' });
    },
  });

  async function handleTest(provider: AiProviderItem) {
    setTestingId(provider.id);
    setFeedback(null);
    try {
      const result = await apiData<AiTestConnectionResult>(`/api/v1/ai/providers/${provider.id}/test`, {
        method: 'POST',
      });
      setTestResults((prev) => ({ ...prev, [provider.id]: result }));
      await queryClient.invalidateQueries({ queryKey: ['ai', 'providers'] });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao testar conexão.' });
    } finally {
      setTestingId(null);
    }
  }

  function openCreate() {
    setEditing(null);
    setFormError(null);
    setName('');
    setProviderType('OPENAI');
    setBaseUrl('');
    setApiKey('');
    setDefaultModel(AI_PROVIDER_DEFAULTS.OPENAI.modelPlaceholder);
    setTemperature('');
    setMaxTokens('');
    setIsDefault(false);
    setIsActive(true);
    setModalOpen(true);
  }

  function openEdit(provider: AiProviderItem) {
    setEditing(provider);
    setFormError(null);
    setName(provider.name);
    setProviderType(provider.providerType);
    setBaseUrl(provider.baseUrl ?? '');
    setApiKey('');
    setDefaultModel(provider.defaultModel);
    setTemperature(provider.extraConfig?.temperature?.toString() ?? '');
    setMaxTokens(provider.extraConfig?.maxTokens?.toString() ?? '');
    setIsDefault(provider.isDefault);
    setIsActive(provider.isActive);
    setModalOpen(true);
  }

  function handleProviderTypeChange(nextType: AiProviderType) {
    setProviderType(nextType);
    if (!editing) {
      const def = AI_PROVIDER_DEFAULTS[nextType];
      setBaseUrl(def.baseUrl);
      setDefaultModel(def.modelPlaceholder);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    saveMutation.mutate();
  }

  const list = tab === 'ORGANIZATION' ? data?.organizationProviders ?? [] : data?.personalProviders ?? [];
  const canEditTab = tab === 'USER' || canManageOrg;
  const defaults = AI_PROVIDER_DEFAULTS[providerType];

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/ia" className="mb-1 inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para o Assistente IA
          </Link>
          <h1 className="text-xl font-bold text-noc-text">Provedores e Chaves de LLM</h1>
          <p className="text-sm text-noc-muted">
            Todas as chaves são cifradas em repouso (AES-256-GCM) e nunca expostas ao navegador.
          </p>
        </div>

        {canEditTab && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Adicionar provedor
          </Button>
        )}
      </div>

      {/* Abas Empresa vs Pessoal */}
      <div className="flex gap-2 border-b border-noc-border pb-2">
        <button
          type="button"
          onClick={() => setTab('ORGANIZATION')}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors ${
            tab === 'ORGANIZATION'
              ? 'bg-sky-500/15 text-sky-400'
              : 'text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text'
          }`}
        >
          <Building2 className="h-4 w-4" />
          Chaves da Empresa ({data?.organizationProviders.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('USER')}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors ${
            tab === 'USER'
              ? 'bg-sky-500/15 text-sky-400'
              : 'text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text'
          }`}
        >
          <User className="h-4 w-4" />
          Minhas Chaves ({data?.personalProviders.length ?? 0})
        </button>
      </div>

      {feedback && <AlertBox variant={feedback.type}>{feedback.msg}</AlertBox>}

      {tab === 'ORGANIZATION' && !canManageOrg && (
        <AlertBox variant="info">
          Apenas <strong>OWNER/ADMIN</strong> podem editar as chaves da empresa. Você pode utilizá-las normalmente no chat ou cadastrar suas chaves privadas na aba <strong>Minhas Chaves</strong>.
        </AlertBox>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : list.length === 0 ? (
        <Card className="py-12 text-center space-y-3">
          <KeyRound className="mx-auto h-8 w-8 text-noc-muted" />
          <p className="text-sm font-medium text-noc-text">
            {tab === 'ORGANIZATION'
              ? 'Nenhum provedor configurado para a empresa ainda.'
              : 'Você ainda não cadastrou chaves pessoais.'}
          </p>
          <p className="text-xs text-noc-muted">
            Conecte OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, DeepSeek ou Ollama local.
          </p>
          {canEditTab && (
            <div className="pt-2">
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Cadastrar primeiro provedor
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((p) => {
            const testResult = testResults[p.id];
            return (
              <Card key={p.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-semibold text-noc-text">{p.name}</h2>
                      {p.isDefault && (
                        <Badge variant="sky">
                          <Star className="mr-1 h-3 w-3" />
                          Padrão
                        </Badge>
                      )}
                      {!p.isActive && <Badge variant="slate">Inativo</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-noc-muted">
                      {AI_PROVIDER_TYPE_LABELS[p.providerType]}
                    </p>
                  </div>
                  <Badge
                    variant={
                      p.lastTestStatus === 'OK' ? 'emerald' : p.lastTestStatus === 'ERROR' ? 'rose' : 'slate'
                    }
                  >
                    {p.lastTestStatus === 'OK' ? 'OK' : p.lastTestStatus === 'ERROR' ? 'Erro' : 'Não testado'}
                  </Badge>
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-noc-muted">Modelo padrão</span>
                    <span className="truncate font-mono text-noc-text">{p.defaultModel}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-noc-muted">API Key</span>
                    <span className="font-mono text-noc-text">
                      {p.hasApiKey ? p.keyHint ?? 'Configurada' : 'Não informada'}
                    </span>
                  </div>
                  {p.baseUrl && (
                    <div className="flex justify-between gap-2">
                      <span className="text-noc-muted">Base URL</span>
                      <span className="truncate font-mono text-noc-text">{p.baseUrl}</span>
                    </div>
                  )}
                  {p.lastTestedAt && (
                    <div className="flex justify-between gap-2">
                      <span className="text-noc-muted">Último teste</span>
                      <span className="text-noc-muted">{formatDateTime(p.lastTestedAt)}</span>
                    </div>
                  )}
                </div>

                {p.lastTestStatus === 'ERROR' && p.lastTestError && (
                  <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-300 break-words">
                    {p.lastTestError}
                  </p>
                )}

                {testResult && (
                  <div
                    className={`rounded-lg border p-2.5 text-xs ${
                      testResult.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-medium">
                      {testResult.ok ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <XCircle className="h-4 w-4" />
                      )}
                      {testResult.ok
                        ? `Conexão OK (${testResult.latencyMs}ms)`
                        : `Falha (${testResult.latencyMs}ms): ${testResult.error}`}
                    </div>
                    {testResult.models && testResult.models.length > 0 && (
                      <p className="mt-1 text-[11px] opacity-90">
                        Modelos disponíveis: {testResult.models.slice(0, 6).join(', ')}
                        {testResult.models.length > 6 ? ` (+${testResult.models.length - 6})` : ''}
                      </p>
                    )}
                  </div>
                )}

                {canEditTab && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-noc-border pt-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={testingId === p.id}
                      onClick={() => void handleTest(p)}
                    >
                      <PlugZap className="h-3.5 w-3.5" />
                      Testar
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(p)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto"
                      onClick={() => deleteMutation.mutate(p.id)}
                      aria-label="Excluir provedor"
                    >
                      <Trash2 className="h-4 w-4 text-rose-400" />
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Criar/Editar */}
      <Modal
        open={modalOpen}
        title={
          editing
            ? `Editar provedor (${editing.scope === 'ORGANIZATION' ? 'Empresa' : 'Pessoal'})`
            : `Novo provedor (${tab === 'ORGANIZATION' ? 'Empresa' : 'Pessoal'})`
        }
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && <AlertBox variant="error">{formError}</AlertBox>}

          <Input
            label="Nome identificador"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tab === 'ORGANIZATION' ? 'Ex: OpenAI NOC Principal' : 'Ex: Meu Ollama Local'}
            required
          />

          <Select
            label="Tipo de provedor"
            value={providerType}
            disabled={Boolean(editing)}
            onChange={(e) => handleProviderTypeChange(e.target.value as AiProviderType)}
          >
            {(Object.keys(AI_PROVIDER_TYPE_LABELS) as AiProviderType[]).map((type) => (
              <option key={type} value={type}>
                {AI_PROVIDER_TYPE_LABELS[type]}
              </option>
            ))}
          </Select>

          <Input
            label={defaults.requiresBaseUrl ? 'Base URL (obrigatória)' : 'Base URL (opcional)'}
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={defaults.baseUrl || 'Padrão oficial do provedor'}
            required={defaults.requiresBaseUrl}
          />

          <Input
            label={
              editing
                ? 'Nova API Key (deixe em branco para manter a atual)'
                : defaults.requiresKey
                  ? 'API Key'
                  : 'API Key (opcional)'
            }
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={editing?.keyHint ? `Atual: ${editing.keyHint}` : 'sk-...'}
            required={!editing && defaults.requiresKey}
          />

          <Input
            label="Modelo padrão"
            value={defaultModel}
            onChange={(e) => setDefaultModel(e.target.value)}
            placeholder={defaults.modelPlaceholder}
            required
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Temperatura (opcional)"
              type="number"
              step="0.1"
              min="0"
              max="2"
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              placeholder="0.3"
            />
            <Input
              label="Max Tokens (opcional)"
              type="number"
              min="64"
              max="32768"
              value={maxTokens}
              onChange={(e) => setMaxTokens(e.target.value)}
              placeholder="4096"
            />
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-sm">
            <label className="flex cursor-pointer items-center gap-2 text-noc-text">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="h-4 w-4 rounded border-noc-border bg-noc-bg text-sky-600"
              />
              Definir como padrão
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-noc-text">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-noc-border bg-noc-bg text-sky-600"
              />
              Ativo
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              {editing ? 'Salvar alterações' : 'Cadastrar provedor'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
