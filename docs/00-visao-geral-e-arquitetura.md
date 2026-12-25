# 00 — Visão Geral e Arquitetura

## 1. Objetivo da Plataforma

Esta aplicação é uma plataforma modular voltada para **NOCs (Network Operations Centers) de redes de telecomunicações e ISPs**, projetada desde o início para operar em modelo **multi-tenant** (múltiplas empresas/operadoras isoladas logicamente em uma mesma instância), com experiência **responsiva / mobile-first** e pronta para crescer incrementalmente com novos módulos.

### Escopo Inicial Consolidado
- **API Express + Frontend React** desacoplados e tipados em TypeScript.
- **Autenticação segura multiusuário e multi-tenant** com RBAC granular por empresa.
- **Compatibilidade total com celular (PWA)** para plantonistas e equipes em campo.
- **Assistente de IA agnóstico de provedor (BYOK)** com conexão via proxy seguro no backend e suporte a chaves da empresa e chaves pessoais.
- **Auxiliador de RFO (Reason for Outage)** integrado aos ativos do mapa, eventos de monitoramento e IA.
- **Analisador de rede com mapa físico** de POPs e recursos monitorados, com **integrações nativas configuráveis** (Zabbix, Monsta, MikroTik The Dude) e **monitoramento local** (ICMP/TCP/HTTP) para stacks menores.

---

## 2. Stack Tecnológica

### Backend (`backend/`)
| Camada | Tecnologia | Motivo da Escolha |
|---|---|---|
| Runtime | **Node.js 22 LTS** | Suporte nativo a `fetch`, `Web Streams`, performance sólida e LTS atual |
| Linguagem | **TypeScript 5.x** | Tipagem estática para contratos de API, conectores e adaptadores LLM |
| Framework HTTP | **Express 5** | Requisito explícito do projeto, maduro, leve e extensível |
| ORM / Migrations | **Prisma ORM** | Migrations versionadas, client fortemente tipado e produtividade alta em schemas relacionais |
| Banco de Dados | **PostgreSQL 16** | Integridade relacional multi-tenant, `JSONB` e evolução natural (PostGIS/TimescaleDB) |
| Validação | **Zod** | Validação runtime de payloads, query params, webhooks e variáveis de ambiente |
| Logs | **Pino** | Logs estruturados em JSON com redação automática de campos sensíveis (`password`, `apiKey`, `token`) |
| Tempo Real | **SSE (Server-Sent Events)** | Ideal para streaming de IA e push unidirecional de alertas/status no mapa (mais simples que WebSocket para atravessar proxies) |
| Segurança | **Helmet, CORS, express-rate-limit, Argon2id, crypto (AES-256-GCM)** | Boas práticas de segurança de aplicação e proteção de segredos em repouso |
| PDF (RFO) | **PDFKit** ou **Playwright/Puppeteer (HTML→PDF)** | Geração de RFO profissional com identidade visual por empresa (definir na Fase 5) |
| Scheduler | **node-cron** / loop controlado em memória | Agendamento do monitoramento local e sync de integrações na v1 (com abstração pronta para BullMQ + Redis se escalar) |

### Frontend (`frontend/`)
| Camada | Tecnologia | Motivo da Escolha |
|---|---|---|
| Build / Dev | **React 19 + Vite + TypeScript** | Inicialização instantânea, build otimizado e tipagem ponta a ponta |
| Estilização / UI | **Tailwind CSS + shadcn/ui** | Componentes acessíveis, fáceis de adaptar para mobile e com **Dark Mode nativo** |
| Estado de Servidor | **TanStack Query v5** | Cache, revalidação automática, estados de loading/erro e invalidação em eventos SSE |
| Roteamento | **React Router v7** | Rotas protegidas, lazy loading por módulo e contexto de empresa |
| Formulários | **React Hook Form + Zod** | Validação consistente com o backend e ótima UX em formulários complexos (RFO, integrações) |
| Mapas | **Leaflet + React-Leaflet** | Gratuito, leve em mobile, tiles OpenStreetMap/Carto Dark e ótima base para evoluir a camadas futuras |
| Ícones / Gráficos | **Lucide React + Recharts** | Conjunto consistente de ícones e gráficos responsivos de latência/uptime |
| PWA | **vite-plugin-pwa** | Manifesto, service worker e instalação em Android/iOS |

### Infraestrutura de Desenvolvimento
- **Docker Compose** contendo inicialmente `postgres:16-alpine` (e opcionalmente `backend`/`frontend` em containers para staging/produção).
- Arquivo `.env.example` documentado em ambos os pacotes (sem segredos commitados).

---

## 3. Por que PostgreSQL em vez de MongoDB?

| Critério | PostgreSQL 16 (Escolhido) | MongoDB |
|---|---|---|
| **Isolamento Multi-tenant** | Constraints compostas (`(organizationId, id)`), FKs reais e suporte futuro a **Row-Level Security (RLS)** | Exige disciplina maior na aplicação; sem FKs nativas para garantir integridade entre empresas |
| **Domínio Relacional** | Usuários ↔ Empresas ↔ Papéis ↔ POPs ↔ Recursos ↔ RFOs ↔ Ações formam um grafo fortemente relacional | Requer múltiplos `$lookup` ou duplicação de dados (difícil manter consistência em RFOs e status) |
| **Payloads Variáveis (Webhooks/LLMs)** | Tipo **`JSONB`** com indexação GIN atende perfeitamente metadados de Zabbix, Monsta, The Dude e configs de LLM | Nativo, porém sem vantagem decisiva frente ao `JSONB` |
| **Numeração Sequencial de RFO** | Transações ACID garantem `RFO-2026-0001` sem colisão por empresa | Requer collection de contadores manual com cuidados extras |
| **Evolução para Rede Virtual** | Extensões **PostGIS** (geometria/rotas ópticas) e **TimescaleDB** (séries temporais de tráfego real) no mesmo banco | Menos natural para consultas espaciais complexas + séries temporais em telecom |

---

## 4. Diagrama de Arquitetura de Alto Nível

```mermaid
flowchart TB
    subgraph Clients["Clientes (Responsivo / PWA)"]
        Web["Desktop Browser (NOC 24x7)"]
        Mobile["Celular / PWA (Plantão e Campo)"]
    end

    subgraph Backend["Backend API — Node.js 22 + Express 5 + TypeScript"]
        MW["Middlewares (Helmet, CORS, Rate Limit, Auth JWT, Tenant Guard, Zod)"]
        subgraph Modules["Módulos de Domínio"]
            Auth["Auth & Multi-tenant"]
            AI["IA Multi-LLM Gateway"]
            RFO["Auxiliador de RFO"]
            Net["Rede, Mapa & Diagnósticos"]
            Int["Conectores & Webhooks"]
            Mon["Monitoramento Local (ICMP/TCP/HTTP)"]
        end
        SSE["SSE Event Hub (Status, Alertas, Stream IA)"]
        Crypto["Cofre AES-256-GCM (Segredos em repouso)"]
    end

    DB[("PostgreSQL 16 (Prisma ORM)")]

    subgraph External["Sistemas Externos"]
        LLMs["LLMs (OpenAI, Anthropic, Gemini, OpenRouter, Ollama...)"]
        Zabbix["Zabbix (JSON-RPC + Webhook)"]
        Monsta["Monsta (Webhook + REST API)"]
        Dude["MikroTik The Dude (Webhook Push)"]
        Targets["Hosts / Equipamentos (Sondas Locais)"]
    end

    Web -->|"HTTPS / REST + SSE"| MW
    Mobile -->|"HTTPS / REST + SSE"| MW
    MW --> Modules
    Modules --> DB
    Modules --> Crypto
    Modules --> SSE
    AI -->|"Proxy Seguro + Stream"| LLMs
    Int <--> Zabbix
    Int <--> Monsta
    Dude -->|"POST /api/v1/webhooks/dude/:token"| Int
    Mon -->|"ICMP / TCP / HTTP"| Targets
```

---

## 5. Estrutura de Diretórios Proposta

```text
noc/
├── docs/                          # Documentação arquitetural e de implementação (00 a 07)
├── docker-compose.yml             # PostgreSQL 16 para dev local (+ serviços opcionais em prod)
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # Schema completo do banco
│   │   ├── migrations/            # Histórico de migrations SQL
│   │   └── seed.ts                # Dados iniciais de dev (Super Admin + empresa exemplo)
│   └── src/
│       ├── app.ts                 # Bootstrap do Express, middlewares e registro de rotas
│       ├── server.ts              # Inicialização HTTP, scheduler e graceful shutdown
│       ├── config/                # env (Zod), logger (Pino), prisma client, crypto
│       ├── middlewares/           # authenticate, requireTenant, requirePermission, validate, errorHandler
│       ├── shared/                # Tipos, erros de domínio, paginação, SSRF guard, SSE hub
│       └── modules/
│           ├── auth/              # Login, refresh, logout, convites, perfil
│           ├── organizations/     # Empresas, membros, papéis, branding (logo RFO)
│           ├── audit/             # Registro e consulta de trilha de auditoria
│           ├── ai/                # Providers (Empresa/Usuário), adapters LLM, chat SSE, templates NOC
│           ├── network/           # POPs, Recursos, Mapa, Diagnósticos sob demanda, Monitoramento local
│           ├── integrations/      # Zabbix, Monsta, The Dude, Webhook endpoints, sync scheduler
│           └── rfo/               # CRUD, workflow, timeline/MTTR, anexos, IA RFO, exportação PDF/texto
└── frontend/
    ├── public/                    # Ícones PWA e assets estáticos
    └── src/
        ├── app/                   # Providers (QueryClient, Theme, Auth, Tenant), router
        ├── components/            # UI base (shadcn/ui), layout adaptativo, bottom sheets, badges
        ├── lib/                   # API client (Axios/Fetch + interceptor refresh), utils, formatadores
        ├── hooks/                 # useSSE, useMediaQuery, useActiveOrg, usePermissions
        └── features/
            ├── auth/              # Login, seleção de empresa, aceitar convite
            ├── dashboard/         # Resumo operacional (alertas, status POPs, RFOs ativos)
            ├── map/               # Mapa Leaflet, filtros, bottom sheet de recurso, CRUD POP/recurso
            ├── monitoring/        # Eventos/alertas, métricas locais, ferramentas de diagnóstico
            ├── integrations/      # Config UI de Zabbix, Monsta, The Dude (+ gerador de script RouterOS)
            ├── ai/                # Chat streaming, seletor de modelo, gestão de chaves (Empresa/Pessoal)
            ├── rfo/               # Lista, editor em etapas, timeline, assistente IA, exportação
            └── settings/          # Empresa, usuários/RBAC, branding, auditoria
```

---

## 6. Padrões Transversais da API

### 6.1 Versionamento e Prefixo
- Todas as rotas autenticadas e de negócio vivem sob **`/api/v1/`**.
- Webhooks externos vivem sob **`/api/v1/webhooks/:provider/:token`** (autenticados por token/assinatura própria, sem JWT de usuário).
- Endpoint de saúde: **`GET /api/v1/health`** (verifica API + conexão com PostgreSQL).

### 6.2 Formato Padrão de Resposta e Erro
- **Sucesso (item único):**
  ```json
  { "data": { ... } }
  ```
- **Sucesso (listagem paginada):**
  ```json
  {
    "data": [ ... ],
    "meta": { "page": 1, "limit": 20, "total": 143, "totalPages": 8 }
  }
  ```
- **Erro padronizado (RFC-like enxuto):**
  ```json
  {
    "error": {
      "code": "RESOURCE_NOT_FOUND",
      "message": "Recurso de rede não encontrado nesta empresa.",
      "details": [],
      "requestId": "req_01J..."
    }
  }
  ```

### 6.3 Eventos em Tempo Real (SSE)
- Endpoint: `GET /api/v1/events/stream` (escopado ao `organizationId` ativo).
- Eventos principais:
  - `resource.status_changed` — atualização imediata de cor/status do marcador no mapa.
  - `monitoring.event_created` / `monitoring.event_resolved` — novo alerta ou normalização.
  - `rfo.updated` — mudança de status de RFO na equipe.
- O streaming de respostas da IA usa seu próprio endpoint `POST /api/v1/ai/conversations/:id/messages` com `Content-Type: text/event-stream`.

### 6.4 Segurança Transversal
- **Helmet** com CSP adequada.
- **CORS** restrito à(s) origem(ns) configurada(s) em `CORS_ORIGINS`.
- **Rate Limiting** diferenciado: mais estrito em `/auth/login`, `/auth/refresh` e `/network/diagnostics/*`; moderado nas rotas de IA; tolerante em `/webhooks/*` (limitado por integração).
- **Prevenção de vazamento entre tenants:** toda query no backend recebe obrigatoriamente `organizationId` vindo do token/contexto validado — **nunca** confiado diretamente de um campo solto no body sem verificação de pertencimento.
- **Proteção SSRF:** requisições de saída feitas pelo backend (diagnósticos HTTP, conectores de monitoramento, LLMs customizadas) validam protocolo/host e respeitam variáveis de controle para redes internas (`ALLOW_PRIVATE_NETWORK_TARGETS` / `ALLOW_LOCAL_LLM_URLS`).
- **Prevenção de Command Injection:** ferramentas como `ping` e `traceroute` usam `execFile` (array de argumentos, **sem shell**) e validação estrita de IP/hostname via regex + biblioteca de parsing.
