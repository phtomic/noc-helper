# 03 — Módulo de IA Multi-LLM

## 1. Arquitetura Gateway/Proxy no Backend

Todas as chamadas a LLMs passam obrigatoriamente pelo **backend Express**, nunca diretamente pelo navegador. Essa arquitetura garante:
1. **Proteção de chaves:** `API Keys` ficam cifradas no banco (`AES-256-GCM`) e jamais trafegam em texto puro para o cliente.
2. **Eliminação de problemas de CORS:** provedores como Anthropic ou Ollama local não bloqueiam chamadas vindas do navegador.
3. **Interface unificada:** o frontend conversa sempre com um único contrato SSE/REST, independente do provedor selecionado.
4. **Injeção de contexto operacional:** o backend pode anexar com segurança informações do recurso do mapa, evento de alerta ou rascunho de RFO.
5. **Auditoria e controle de uso:** registro de provedor, modelo, latência e consumo de tokens por conversa.

---

## 2. Interface `LlmProviderAdapter` e Provedores Suportados

No backend, o módulo `ai/` define um contrato único:

```ts
export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmStreamChunk {
  type: 'delta' | 'done' | 'error';
  content?: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  errorMessage?: string;
}

export interface LlmProviderAdapter {
  testConnection(config: ResolvedAiConfig): Promise<{ ok: boolean; latencyMs: number; models?: string[]; error?: string }>;
  listModels?(config: ResolvedAiConfig): Promise<string[]>;
  streamChat(config: ResolvedAiConfig, messages: LlmChatMessage[], signal: AbortSignal): AsyncGenerator<LlmStreamChunk>;
}
```

### Provedores Suportados na v1
| `providerType` | Exemplos | Protocolo / Detalhes |
|---|---|---|
| `OPENAI` | GPT-4o, GPT-4.1, o3-mini | API oficial OpenAI (`/v1/chat/completions` streaming SSE) |
| `ANTHROPIC` | Claude Sonnet / Opus / Haiku | API Messages (`/v1/messages`, header `x-api-key` + `anthropic-version`) |
| `GEMINI` | Gemini 2.5 Flash / Pro | Google Generative Language API (`streamGenerateContent?alt=sse`) |
| `OPENAI_COMPATIBLE` | OpenRouter, Groq, DeepSeek, Mistral, Together, Fireworks, vLLM, LM Studio | Qualquer `baseUrl` compatível com OpenAI Chat Completions |
| `OLLAMA` | Modelos locais (Llama, Qwen, DeepSeek-R1, etc.) | API nativa Ollama (`/api/chat` + `/api/tags` para listar modelos instalados) |

> [!TIP]
> Com o adaptador `OPENAI_COMPATIBLE` + os 3 provedores principais + `OLLAMA`, o usuário consegue conectar praticamente **qualquer LLM do mercado ou self-hosted** sem precisar alterar código.

---

## 3. Chaves nos Dois Escopos: Empresa vs Pessoal

A plataforma suporta simultaneamente os dois escopos definidos na arquitetura:

| Aspecto | Escopo `ORGANIZATION` (Empresa) | Escopo `USER` (Pessoal) |
|---|---|---|
| **Quem cria/edita/exclui** | Apenas `OWNER` e `ADMIN` da empresa | O próprio usuário |
| **Quem pode visualizar (metadados)** | Todos os membros da empresa (exceto `VIEWER` sem acesso à IA) | Somente o próprio usuário (nem `ADMIN` da empresa vê a chave pessoal) |
| **Onde a chave fica disponível** | Apenas dentro da empresa que a cadastrou | Disponível para o usuário em qualquer empresa que ele participe |
| **Prioridade padrão** | Se o usuário tiver um provedor pessoal marcado como padrão, ou escolher explicitamente na conversa, usa o escolhido; senão usa o padrão da empresa | Sobrescreve somente nas conversas do próprio usuário |
| **Mascaramento** | API retorna apenas `keyHint` (ex: `...9f2A`) | API retorna apenas `keyHint` |

### Experiência de Seleção na Interface
- No topo do chat de IA (e nos botões de IA do RFO), o usuário vê um seletor agrupado claramente:
  - **Empresa:** `OpenAI GPT-4o (Padrão da equipe)`, `Claude Sonnet (N2)`
  - **Minhas Chaves:** `Meu OpenRouter`, `Ollama Casa`
- É possível **trocar de modelo/provedor no meio de uma conversa** ou escolher um modelo específico (`modelOverride`) dentro do provedor.

---

## 4. Segurança e Proteção SSRF

Como o usuário/admin informa uma `baseUrl` para provedores `OPENAI_COMPATIBLE` e `OLLAMA`, o backend aplica validação contra **SSRF (Server-Side Request Forgery)**:
- Bloqueia sempre URLs com esquemas diferentes de `http://` e `https://`.
- Bloqueia endereços de metadados de nuvem (ex: `169.254.169.254`, `metadata.google.internal`).
- Variável de ambiente **`ALLOW_LOCAL_LLM_URLS`**:
  - `true` (padrão recomendado para instalações on-premise / NOC interno): permite IPs privados (`10.x`, `172.16-31.x`, `192.168.x`, `localhost`) para uso de **Ollama / LM Studio / vLLM** na rede interna.
  - `false` (recomendado para SaaS público multi-tenant): exige URLs públicas resolvidas fora de faixas privadas/loopback.

---

## 5. Experiência Especializada para Telecom / NOC

### System Prompt Base
Todas as conversas recebem um system prompt técnico focado em operação de redes de telecomunicações (em PT-BR por padrão), orientando a IA a:
- Priorizar diagnóstico estruturado por camadas (**L1 óptica/energia → L2 switching/VLAN/PPPoE → L3 IP/OSPF/BGP/MPLS → Aplicação**).
- Fornecer comandos seguros de leitura/verificação antes de alterações (MikroTik RouterOS, Huawei VRP, Cisco IOS/IOS-XR, Juniper JunOS, Linux).
- Nunca inventar resultados de comandos que não foram fornecidos e alertar sobre riscos antes de comandos impactantes.

### Atalhos / Templates Rápidos (Prompt Presets)
1. **Analisar log / syslog:** identifica causa provável, severidade e próximos passos.
2. **Interpretar BGP / OSPF / traceroute:** explica flapping, perda de rota ou salto com perda real vs rate-limit de ICMP.
3. **Checklist de troubleshooting:** gera passo a passo rápido para passar ao técnico em campo via WhatsApp.
4. **Aviso de incidente / manutenção:** redige comunicado claro para clientes/diretoria.
5. **Revisão de RFO:** (detalhado no [Documento 04](./04-modulo-rfo.md)).

### Injeção de Contexto dos Outros Módulos
Ao clicar em **"Perguntar à IA"** em um Recurso no Mapa, em um Alerta de Monitoramento ou em um RFO:
- O backend monta um bloco de contexto estruturado com os dados permitidos pela empresa ativa (ex: nome, POP, IP, status, últimos eventos de queda, métricas recentes) — **sanitizando qualquer credencial**.
- O usuário pode ver um badge indicando qual contexto está anexado àquela conversa.

---

## 6. Streaming via SSE e Cancelamento

Fluxo de envio de mensagem (`POST /api/v1/ai/conversations/:id/messages`):
1. Cliente envia `{ content, aiProviderId?, modelOverride? }` via `fetch` com `Accept: text/event-stream`.
2. Backend valida permissão, resolve o provedor (Empresa ou Pessoal), salva a mensagem do usuário e abre o stream SSE.
3. Conforme os tokens chegam do provedor, o backend repassa eventos `data: {"type":"delta","content":"..."}\n\n`.
4. Ao finalizar, o backend persiste a mensagem `ASSISTANT` completa com metadados (`providerUsed`, `modelUsed`, `tokens`, `latencyMs`) e envia `type: "done"`.
5. Se o usuário clicar em **"Parar geração"**, o `AbortController` no frontend cancela a conexão e o backend propaga o `AbortSignal` ao provedor LLM imediatamente.

---

## 7. Endpoints Principais do Módulo

| Método | Rota | Descrição | Acesso |
|---|---|---|---|
| `GET` | `/api/v1/ai/providers` | Lista provedores disponíveis (Empresa + Pessoais do usuário) | Auth (exceto `VIEWER`) |
| `POST` | `/api/v1/ai/providers` | Cadastra provedor (`scope: ORGANIZATION` exige `OWNER`/`ADMIN`) | Auth / `ADMIN` |
| `PATCH` | `/api/v1/ai/providers/:id` | Atualiza provedor (chave só sobrescreve se enviada) | Dono / `ADMIN` |
| `DELETE` | `/api/v1/ai/providers/:id` | Remove provedor | Dono / `ADMIN` |
| `POST` | `/api/v1/ai/providers/:id/test` | Testa conectividade e opcionalmente lista modelos | Dono / `ADMIN` |
| `GET` | `/api/v1/ai/conversations` | Lista conversas do usuário na empresa ativa | Auth (exceto `VIEWER`) |
| `POST` | `/api/v1/ai/conversations` | Cria nova conversa (com contexto opcional) | Auth (exceto `VIEWER`) |
| `GET` | `/api/v1/ai/conversations/:id` | Obtém histórico da conversa | Dono |
| `DELETE` | `/api/v1/ai/conversations/:id` | Exclui conversa | Dono |
| `POST` | `/api/v1/ai/conversations/:id/messages` | Envia mensagem e recebe resposta via **SSE** | Dono |
| `GET` | `/api/v1/ai/presets` | Lista templates rápidos NOC | Auth (exceto `VIEWER`) |
