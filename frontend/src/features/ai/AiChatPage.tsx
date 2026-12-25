import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  History,
  KeyRound,
  MessageSquarePlus,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { streamAiMessage } from '@/lib/aiStream';
import { apiData, ApiError } from '@/lib/api';
import type {
  AiConversationDetail,
  AiConversationSummary,
  AiMessageItem,
  AiPromptPreset,
  AiProvidersResponse,
} from '@/types/ai';
import { AlertBox, Badge, Button, Spinner } from '@/components/ui';
import { MarkdownMessage } from './MarkdownMessage';

export function AiChatPage() {
  const { activeOrganization } = useAuth();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activeContextLabel, setActiveContextLabel] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessageItem[]>([]);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingMeta, setStreamingMeta] = useState<{ provider: string; model: string } | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);

  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [modelOverride, setModelOverride] = useState('');
  const [inputText, setInputText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const { data: providersData } = useQuery({
    queryKey: ['ai', 'providers', activeOrganization?.id],
    queryFn: () => apiData<AiProvidersResponse>('/api/v1/ai/providers'),
  });

  const { data: presets } = useQuery({
    queryKey: ['ai', 'presets'],
    queryFn: () => apiData<AiPromptPreset[]>('/api/v1/ai/presets'),
    staleTime: Infinity,
  });

  const { data: conversations, isLoading: loadingConvs } = useQuery({
    queryKey: ['ai', 'conversations', activeOrganization?.id],
    queryFn: () => apiData<AiConversationSummary[]>('/api/v1/ai/conversations'),
  });

  const activeOrgProviders = (providersData?.organizationProviders ?? []).filter((p) => p.isActive);
  const activePersonalProviders = (providersData?.personalProviders ?? []).filter((p) => p.isActive);
  const hasAnyProvider = activeOrgProviders.length > 0 || activePersonalProviders.length > 0;

  // Limpa estado ao trocar de empresa
  useEffect(() => {
    setActiveConvId(null);
    setActiveContextLabel(null);
    setMessages([]);
    setStreamingContent('');
    setSelectedProviderId('');
    setError(null);
  }, [activeOrganization?.id]);

  // Carrega conversa passada via ?conv=<id> (ex: botão "Perguntar à IA" no Mapa)
  const queryConvId = searchParams.get('conv');
  useEffect(() => {
    if (queryConvId && queryConvId !== activeConvId) {
      void selectConversation(queryConvId);
    }
  }, [queryConvId]);

  // Define provedor padrão automaticamente
  useEffect(() => {
    if (selectedProviderId) return;
    const defPersonal = activePersonalProviders.find((p) => p.isDefault);
    const defOrg = activeOrgProviders.find((p) => p.isDefault);
    const chosen = defPersonal ?? defOrg ?? activeOrgProviders[0] ?? activePersonalProviders[0];
    if (chosen) {
      setSelectedProviderId(chosen.id);
    }
  }, [activeOrgProviders, activePersonalProviders, selectedProviderId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  async function selectConversation(id: string) {
    setError(null);
    setHistoryDrawerOpen(false);
    try {
      const detail = await apiData<AiConversationDetail>(`/api/v1/ai/conversations/${id}`);
      setActiveConvId(detail.id);
      setActiveContextLabel(detail.contextType !== 'GENERAL' ? detail.contextType : null);
      setMessages(detail.messages);
      if (detail.aiProviderId) {
        setSelectedProviderId(detail.aiProviderId);
      }
      setModelOverride(detail.modelOverride ?? '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar conversa.');
    }
  }

  function startNewConversation() {
    abortRef.current?.abort();
    setActiveConvId(null);
    setActiveContextLabel(null);
    setMessages([]);
    setStreamingContent('');
    setStreamingMeta(null);
    setError(null);
    setHistoryDrawerOpen(false);
  }

  const deleteConvMutation = useMutation({
    mutationFn: (id: string) => apiData(`/api/v1/ai/conversations/${id}`, { method: 'DELETE' }),
    onSuccess: async (_res, id) => {
      if (activeConvId === id) {
        startNewConversation();
      }
      await queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
    },
  });

  function stopStreaming() {
    abortRef.current?.abort();
  }

  async function handleSend(e?: FormEvent) {
    e?.preventDefault();
    const content = inputText.trim();
    if (!content || isStreaming) return;

    setError(null);
    setInputText('');

    try {
      let convId = activeConvId;
      if (!convId) {
        const created = await apiData<AiConversationDetail>('/api/v1/ai/conversations', {
          method: 'POST',
          body: JSON.stringify({
            aiProviderId: selectedProviderId || null,
            modelOverride: modelOverride.trim() || null,
          }),
        });
        convId = created.id;
        setActiveConvId(convId);
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      setStreamingContent('');

      const tempUserMsg: AiMessageItem = {
        id: `temp-${Date.now()}`,
        conversationId: convId,
        role: 'USER',
        content,
        providerUsed: null,
        modelUsed: null,
        tokensInput: null,
        tokensOutput: null,
        latencyMs: null,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, tempUserMsg]);

      let accumulated = '';

      await streamAiMessage({
        conversationId: convId,
        content,
        aiProviderId: selectedProviderId || null,
        modelOverride: modelOverride.trim() || null,
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === 'meta') {
            setStreamingMeta({ provider: event.providerUsed, model: event.modelUsed });
            setMessages((prev) => prev.map((m) => (m.id === tempUserMsg.id ? event.userMessage : m)));
          } else if (event.type === 'delta') {
            accumulated += event.content;
            setStreamingContent(accumulated);
          } else if (event.type === 'error') {
            setError(event.errorMessage);
          } else if (event.type === 'done' && event.message) {
            setMessages((prev) => [...prev, event.message!]);
            setStreamingContent('');
          }
        },
      });

      await queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(err instanceof ApiError ? err.message : 'Erro ao conversar com a IA.');
      }
    } finally {
      setIsStreaming(false);
      setStreamingContent('');
      setStreamingMeta(null);
      abortRef.current = null;
    }
  }

  const conversationListJsx = (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-noc-border p-3">
        <Button onClick={startNewConversation} className="w-full" size="sm">
          <MessageSquarePlus className="h-4 w-4" />
          Nova conversa
        </Button>
        <Link to="/ia/provedores" className="block">
          <Button variant="secondary" className="w-full" size="sm">
            <KeyRound className="h-4 w-4" />
            Provedores e Chaves
          </Button>
        </Link>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {loadingConvs ? (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        ) : (conversations ?? []).length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-noc-muted">
            Nenhuma conversa ainda.
          </p>
        ) : (
          (conversations ?? []).map((c) => (
            <div
              key={c.id}
              className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                activeConvId === c.id
                  ? 'bg-sky-500/15 text-sky-400'
                  : 'text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text'
              }`}
            >
              <button
                type="button"
                onClick={() => void selectConversation(c.id)}
                className="min-w-0 flex-1 text-left"
              >
                <p className="truncate font-medium">{c.title}</p>
                <p className="text-[10px] opacity-75">{c._count.messages} msg(s)</p>
              </button>
              <button
                type="button"
                onClick={() => deleteConvMutation.mutate(c.id)}
                className="rounded p-1 opacity-70 hover:bg-rose-500/10 hover:text-rose-400"
                aria-label="Excluir conversa"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100vh-9.5rem)] min-h-[480px] gap-4 lg:h-[calc(100vh-7rem)]">
      {/* Sidebar Desktop de Conversas */}
      <aside className="hidden w-64 shrink-0 overflow-hidden rounded-xl border border-noc-border bg-noc-surface lg:block">
        {conversationListJsx}
      </aside>

      {/* Área Principal do Chat */}
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-noc-border bg-noc-surface">
        {/* Barra Superior do Chat */}
        <div className="flex flex-wrap items-center gap-2 border-b border-noc-border px-3 py-2.5">
          <button
            type="button"
            onClick={() => setHistoryDrawerOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-noc-border text-noc-text lg:hidden"
            aria-label="Histórico de conversas"
          >
            <History className="h-4 w-4" />
          </button>

          <Bot className="hidden h-5 w-5 shrink-0 text-sky-400 sm:block" />

          <select
            aria-label="Selecionar provedor de IA"
            value={selectedProviderId}
            onChange={(e) => setSelectedProviderId(e.target.value)}
            className="h-9 min-w-[160px] flex-1 rounded-lg border border-noc-border bg-noc-bg px-2.5 text-xs font-medium text-noc-text focus:border-sky-500 focus:outline-none sm:max-w-[280px]"
          >
            {!hasAnyProvider && <option value="">Nenhum provedor configurado</option>}
            {activeOrgProviders.length > 0 && (
              <optgroup label="Chaves da Empresa">
                {activeOrgProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.defaultModel}
                  </option>
                ))}
              </optgroup>
            )}
            {activePersonalProviders.length > 0 && (
              <optgroup label="Minhas Chaves Pessoais">
                {activePersonalProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.defaultModel}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <input
            type="text"
            value={modelOverride}
            onChange={(e) => setModelOverride(e.target.value)}
            placeholder="Override modelo (opcional)"
            className="hidden h-9 w-44 rounded-lg border border-noc-border bg-noc-bg px-2.5 font-mono text-xs text-noc-text placeholder:text-noc-muted/70 focus:border-sky-500 focus:outline-none md:block"
          />

          {activeContextLabel && (
            <Badge variant="sky">Contexto: {activeContextLabel}</Badge>
          )}

          <Link to="/ia/provedores" className="ml-auto lg:hidden">
            <Button variant="secondary" size="sm" aria-label="Configurar chaves">
              <KeyRound className="h-4 w-4" />
            </Button>
          </Link>
        </div>

        {/* Mensagens */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {!hasAnyProvider && (
            <AlertBox variant="info">
              Nenhum provedor de IA ativo ainda.{' '}
              <Link to="/ia/provedores" className="font-semibold underline">
                Configure uma chave da empresa ou pessoal
              </Link>{' '}
              (OpenAI, Claude, Gemini, OpenRouter ou Ollama local) para começar.
            </AlertBox>
          )}

          {error && <AlertBox variant="error">{error}</AlertBox>}

          {messages.length === 0 && !isStreaming && (
            <div className="flex h-full flex-col items-center justify-center gap-3 py-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
                <Bot className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-noc-text">Assistente NOC Multi-LLM</h2>
              <p className="max-w-md text-xs text-noc-muted">
                Especializado em diagnóstico L1–L3, BGP, OSPF, GPON/OLT, comandos MikroTik/Huawei/Cisco e apoio a RFOs. Use um atalho abaixo ou digite sua dúvida.
              </p>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'USER' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[82%] ${
                  msg.role === 'USER'
                    ? 'bg-sky-600 text-white text-sm whitespace-pre-wrap'
                    : 'border border-noc-border bg-noc-bg'
                }`}
              >
                {msg.role === 'USER' ? (
                  msg.content
                ) : (
                  <>
                    <MarkdownMessage content={msg.content} />
                    {(msg.modelUsed || msg.latencyMs) && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-noc-border/60 pt-1.5 text-[10px] text-noc-muted">
                        {msg.providerUsed && <Badge variant="slate">{msg.providerUsed}</Badge>}
                        {msg.modelUsed && <span className="font-mono">{msg.modelUsed}</span>}
                        {msg.latencyMs && <span>{(msg.latencyMs / 1000).toFixed(1)}s</span>}
                        {(msg.tokensInput || msg.tokensOutput) && (
                          <span>
                            {msg.tokensInput ?? 0} in / {msg.tokensOutput ?? 0} out
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}

          {isStreaming && (
            <div className="flex justify-start">
              <div className="max-w-[92%] rounded-2xl border border-noc-border bg-noc-bg px-4 py-3 sm:max-w-[82%]">
                {streamingContent ? (
                  <MarkdownMessage content={streamingContent} />
                ) : (
                  <div className="flex items-center gap-2 text-xs text-noc-muted">
                    <Spinner className="h-4 w-4" />
                    <span>
                      Gerando resposta{streamingMeta ? ` (${streamingMeta.model})` : ''}...
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Barra de Atalhos Rápidos NOC */}
        {(presets ?? []).length > 0 && (
          <div className="flex gap-2 overflow-x-auto border-t border-noc-border bg-noc-bg/50 px-3 py-2">
            {(presets ?? []).map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                onClick={() => setInputText(preset.prompt)}
                className="shrink-0 rounded-full border border-noc-border bg-noc-surface px-3 py-1 text-xs font-medium text-noc-muted transition-colors hover:border-sky-500/50 hover:text-sky-400"
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <form onSubmit={(e) => void handleSend(e)} className="flex items-end gap-2 border-t border-noc-border p-3">
          <textarea
            rows={2}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Descreva o incidente, cole um log ou peça um comando..."
            className="max-h-40 min-h-[44px] flex-1 resize-none rounded-xl border border-noc-border bg-noc-bg px-3.5 py-2.5 text-sm text-noc-text placeholder:text-noc-muted/70 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
          />
          {isStreaming ? (
            <Button type="button" variant="danger" onClick={stopStreaming} className="shrink-0">
              <Square className="h-4 w-4" />
              <span className="hidden sm:inline">Parar</span>
            </Button>
          ) : (
            <Button
              type="submit"
              disabled={!inputText.trim() || !hasAnyProvider}
              className="shrink-0"
              aria-label="Enviar mensagem"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Enviar</span>
            </Button>
          )}
        </form>
      </section>

      {/* Drawer Mobile de Histórico */}
      {historyDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setHistoryDrawerOpen(false)} />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-noc-border bg-noc-surface shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-noc-border px-4">
              <span className="text-sm font-semibold">Conversas</span>
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-noc-muted hover:bg-noc-surfaceHover"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">{conversationListJsx}</div>
          </div>
        </div>
      )}
    </div>
  );
}
