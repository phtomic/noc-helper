# 07 — Roadmap de Implementação Incremental

A construção será feita em **6 fases incrementais**. Cada fase só inicia após a conclusão e validação da anterior, garantindo que sempre exista uma aplicação **funcional, executável e testável** em cada marco.

```mermaid
flowchart LR
    F1["Fase 1: Fundação, Multi-tenant & Auth"] --> F2["Fase 2: IA Multi-LLM"]
    F2 --> F3["Fase 3: Mapa, POPs & Monitoramento Local"]
    F3 --> F4["Fase 4: Zabbix, Monsta & The Dude"]
    F4 --> F5["Fase 5: Auxiliador de RFO Integrado"]
    F5 --> F6["Fase 6: Polimento, PWA & Testes"]
    F6 -.-> F7["Futuro: Rede Virtual (Tráfego Real)"]
```

---

## Fase 1 — Fundação, Multi-tenant e Autenticação

**Objetivo:** Estabelecer toda a base executável (monorepo/pastas, banco PostgreSQL, API Express, Frontend React responsivo, isolamento multi-tenant e autenticação segura).

### Entregáveis Backend
- `docker-compose.yml` com PostgreSQL 16 + `.env.example`.
- Projeto `backend/` (Node.js 22 + Express 5 + TypeScript + Prisma + Zod + Pino).
- Schema Prisma inicial (`Organization`, `User`, `OrganizationMember`, `RefreshToken`, `Invitation`, `AuditLog`).
- Utilitário `AES-256-GCM` para segredos em repouso.
- Endpoints completos de Auth (`/login`, `/refresh` com rotação + detecção de reuso, `/logout`, `/me`, `/switch-organization`, convites).
- Gestão de Empresas (`SUPER_ADMIN`), Membros/RBAC (`OWNER`/`ADMIN`) e consulta de `AuditLog`.
- Seed de desenvolvimento criando um `SUPER_ADMIN` e uma empresa exemplo.

### Entregáveis Frontend
- Projeto `frontend/` (React 19 + Vite + TypeScript + Tailwind CSS + shadcn/ui + TanStack Query).
- Dark Mode nativo + alternância Light Mode.
- Layout adaptativo completo (Sidebar + Topbar + Seletor de Empresa no Desktop; Bottom Nav + Drawer no Mobile).
- Telas: Login, Aceitar Convite, Dashboard skeleton, Configurações de Empresa, Usuários/Convites, Auditoria e Painel `SUPER_ADMIN`.

### Critérios de Aceite
- [ ] Login funciona com Access Token em memória e Refresh Token em cookie `HttpOnly`.
- [ ] Usuário vinculado a 2 empresas consegue alternar entre elas sem ver dados residuais da empresa anterior.
- [ ] Matriz RBAC bloqueia ações não autorizadas com `403`.
- [ ] Layout navega corretamente tanto em `1440px` quanto em `390px` (celular).

---

## Fase 2 — Assistente de IA Multi-LLM

**Objetivo:** Entregar o gateway seguro de IA com suporte a qualquer LLM (nuvem ou local) e chaves nos escopos **Empresa** e **Pessoal**.

### Entregáveis Backend
- Schema Prisma (`AiProvider`, `AiConversation`, `AiMessage`).
- Interface `LlmProviderAdapter` + adaptadores: `OPENAI`, `ANTHROPIC`, `GEMINI`, `OPENAI_COMPATIBLE`, `OLLAMA`.
- Proteção SSRF com flag `ALLOW_LOCAL_LLM_URLS`.
- Persistência cifrada de API Keys com mascaramento (`keyHint`) nas respostas.
- Streaming de respostas via **SSE** com suporte a cancelamento (`AbortSignal`).
- Templates/presets de prompts especializados em Telecom/NOC.

### Entregáveis Frontend
- Tela de configuração de Provedores de IA separada em duas abas: **Chaves da Empresa** (Admin) e **Minhas Chaves** (Usuário), com botão **"Testar Conexão"**.
- Interface de chat responsiva com streaming em tempo real, renderização Markdown/blocos de código com botão "Copiar comando", troca rápida de modelo e barra de atalhos NOC.

### Critérios de Aceite
- [ ] Admin cadastra provedor da Empresa; operadores conseguem usá-lo sem ter acesso à chave.
- [ ] Usuário cadastra chave pessoal (invisível ao Admin) e alterna entre chave da Empresa e Pessoal no chat.
- [ ] Teste de conexão valida credenciais reais (incluindo provedor `OPENAI_COMPATIBLE` ou `OLLAMA`).
- [ ] Streaming funciona e pode ser interrompido no meio da geração.

---

## Fase 3 — Mapa de POPs, Recursos, Monitoramento Local e Diagnósticos

**Objetivo:** Disponibilizar o mapa operacional interativo posicionando fisicamente os POPs e Recursos, com monitoramento local funcional e ferramentas de diagnóstico sob demanda.

### Entregáveis Backend
- Schema Prisma (`Pop`, `NetworkResource`, `LocalMonitorRule`, `MonitoringEvent`, `ResourceMetricSample`).
- Motor de monitoramento local (`ICMP`, `TCP`, `HTTP/HTTPS`) com scheduler, anti-flapping (`failureThreshold`) e retenção automática de amostras.
- Canal **SSE** global da empresa (`GET /api/v1/events/stream`) para push instantâneo de mudanças de status e novos alertas.
- Endpoints de diagnósticos sob demanda (`ping`, `traceroute`, `dns`, `tcp`, `rdap`) com validação rígida contra command injection.

### Entregáveis Frontend
- Mapa interativo **Leaflet** (camada escura padrão, clustering, ícones por tipo/status, filtros rápidos).
- Cadastro/edição de POPs e Recursos (com seleção de coordenada clicando direto no mapa).
- **Bottom Sheet** responsivo no mobile e painel lateral no desktop ao selecionar um recurso (mostrando status, gráfico simples de latência/perda, últimos eventos e botão **"Perguntar à IA"** já com contexto do recurso).
- Tela de Alertas/Eventos com ação de `ACK`.
- Tela de Diagnósticos sob demanda + Calculadora CIDR IPv4/IPv6 (client-side).

### Critérios de Aceite
- [ ] Ao cadastrar um POP e um recurso com regra TCP/HTTP/ICMP local, o status atualiza no mapa automaticamente via SSE quando o alvo cai ou volta.
- [ ] Abrir "Perguntar à IA" a partir de um recurso leva o contexto técnico do ativo para a conversa.
- [ ] Ferramentas de diagnóstico rodam com segurança sem permitir injeção de comandos no SO.
- [ ] No celular, tocar em um marcador abre o bottom sheet de forma fluida.

---

## Fase 4 — Integrações: Zabbix, Monsta e MikroTik The Dude

**Objetivo:** Conectar o mapa e o painel de alertas às ferramentas de monitoramento já utilizadas em produção, tudo configurável pela interface.

### Entregáveis Backend
- Schema Prisma (`MonitoringIntegration`) + interface plugável `MonitoringConnector`.
- Conector **Zabbix** (JSON-RPC 2.0 `host.get` + `problem.get` + endpoint Webhook Media Type opcional).
- Conector **Monsta** (endpoint Webhook com mapeamento flexível + conector REST API/polling — **após validação da versão/API da instância real do usuário**).
- Conector **MikroTik The Dude** (endpoint Webhook Push + importação CSV de dispositivos + gerador de script RouterOS `/tool fetch`).
- Fila de **hosts/eventos não vinculados** para mapeamento rápido com POPs/Recursos.
- Criptografia de credenciais e rotação de token de webhook.

### Entregáveis Frontend
- Tela **Integrações** com assistente de configuração por tipo (Zabbix, Monsta, The Dude), botão **"Testar Conexão"**, **"Sincronizar Agora"**, visualização da URL de Webhook e snippet copiável (RouterOS para The Dude / Media Type JS para Zabbix).
- Tela/aba de **Dispositivos não vinculados** permitindo associar um host externo a um POP/Recurso no mapa em poucos cliques.

### Critérios de Aceite
- [ ] Zabbix real (ou mock compatível JSON-RPC) sincroniza hosts e atualiza status de recursos no mapa.
- [ ] Webhook de teste do The Dude usando o script RouterOS gerado cria evento e altera o status do recurso correspondente no mapa em tempo real.
- [ ] Webhook de teste do Monsta é recebido, auditado (`rawPayloadJson`) e normalizado em evento.
- [ ] Credenciais ficam mascaradas na UI e cifradas no banco.

---

## Fase 5 — Auxiliador de RFO Integrado

**Objetivo:** Fechar o ciclo operacional completo: alerta/incidente → diagnóstico → RFO estruturado com apoio de IA → exportação profissional.

### Entregáveis Backend
- Schema Prisma (`Rfo`, `RfoTimelineEvent`, `RfoActionItem`, `RfoResource`, `RfoAttachment`).
- Geração transacional de protocolo (`RFO-YYYY-NNNN`) por empresa e máquina de estados (`DRAFT` → `IN_REVIEW` → `APPROVED` → `PUBLISHED`).
- Cálculo automático de duração e MTTR.
- Upload/download seguro de anexos isolados por empresa.
- Endpoints de IA para RFO (gerar rascunho, gerar versão executiva, checklist de revisão).
- Exportação **PDF** (com logo e cor da empresa, variante técnica ou executiva) + **Markdown** + **texto WhatsApp**.

### Entregáveis Frontend
- Listagem de RFOs com filtros avançados (cards no mobile, tabela no desktop).
- Fluxo **"Abrir RFO deste incidente"** no Mapa e nos Alertas.
- Editor em abas (Identificação, Timeline, Causa Raiz, Versão Técnica/Executiva, Plano de Ação, Anexos) com prévia de textos gerados pela IA.
- Botões de exportação PDF e **"Copiar para WhatsApp"** (1 toque).

### Critérios de Aceite
- [ ] Protocolos são sequenciais e independentes por empresa.
- [ ] RFO criado a partir de um evento do monitoramento herda ativo, POP, horário de detecção e contexto.
- [ ] IA gera rascunho, versão executiva sem detalhes sensíveis e checklist de revisão usando a LLM escolhida.
- [ ] PDF exportado exibe logo/identidade visual da empresa e MTTR calculado corretamente.

---

## Fase 6 — Polimento, PWA, Testes e Preparação para Evoluções

**Objetivo:** Garantir confiabilidade, instalabilidade mobile e base pronta para produção e próximas fases.

### Entregáveis
- Manifesto e Service Worker **PWA** (`vite-plugin-pwa`) com ícones definitivos e estratégia `Network-Only` para APIs.
- Testes automatizados críticos no backend (isolamento multi-tenant, rotação/reuso de refresh token, RBAC, parsers de webhook, workflow de RFO, SSRF/command injection guards).
- Dashboard consolidado com indicadores reais (disponibilidade, incidentes por POP, MTTR médio, RFOs pendentes).
- Documentação de deploy em produção (Docker Compose prod, Nginx/Caddy com HTTPS e headers SSE `proxy_buffering off`, backup PostgreSQL).
- Revisão técnica para habilitar futuramente: **Rede Virtual (fluxo de tráfego real)**, **2FA (TOTP)**, **Web Push** e **importação KML/KMZ/GeoJSON**.

### Critérios de Aceite
- [ ] Aplicação instalável na tela inicial de Android e iOS em modo standalone.
- [ ] Suíte de testes de segurança/isolamento multi-tenant passando sem falhas.
- [ ] Build de produção (`backend` e `frontend`) limpo e documentado.
