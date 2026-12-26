# NOC Hub — Plataforma Multi-tenant para NOCs Telecom (v1.0)

Aplicação web responsiva e **PWA instalável** para operação de **NOCs de redes de telecomunicações**, executada com **API Express + TypeScript + Prisma + PostgreSQL 16** e **Frontend React 19 + Vite + Tailwind CSS + Leaflet**.

A documentação completa está em [`docs/README.md`](./docs/README.md) e o guia de publicação em produção em [`docs/08-deploy-producao.md`](./docs/08-deploy-producao.md).

## Módulos Implementados (Fases 1 a 6)

- **Multi-tenant & Autenticação Segura:** múltiplas empresas (`Organization`), usuário multi-empresa com seletor de contexto, RBAC (`OWNER`, `ADMIN`, `ANALYST_N2`, `OPERATOR_N1`, `VIEWER` + `SUPER_ADMIN`), hash **`Argon2id` nativo do Node 24**, Access Token JWT em memória, Refresh Token rotativo em cookie `HttpOnly` com detecção de reuso, segredos cifrados com **`AES-256-GCM`** e trilha de auditoria (`AuditLog`).
- **Assistente de IA Multi-LLM:** gateway seguro no backend suportando **OpenAI**, **Anthropic (Claude)**, **Google Gemini**, qualquer endpoint **OpenAI-Compatible** (OpenRouter, Groq, DeepSeek, Mistral, LM Studio, vLLM) e **Ollama local**, com **chaves da Empresa e Pessoais** simultaneamente, streaming SSE, proteção SSRF e presets de NOC.
- **Mapa Físico, Monitoramento Local e Diagnósticos:** mapa **Leaflet** (camada escura Carto, OSM e Satélite), cadastro de POPs e Recursos, monitoramento local (`ICMP`, `TCP`, `HTTP`) com anti-flapping e alertas via SSE em tempo real, além de ferramentas sob demanda (**Ping, Traceroute, DNS, Porta TCP, IP/ASN RDAP e Calculadora CIDR IPv4/IPv6**).
- **Integrações Externas:** configuráveis pela interface por empresa para **Zabbix** (JSON-RPC 2.0 + Webhook Media Type JS), **Monsta** (Webhook com mapeamento flexível + REST parametrizável) e **MikroTik The Dude** (Webhook Push + gerador de script RouterOS `/tool fetch` + importação CSV) com fila de dispositivos não vinculados.
- **Auxiliador de RFO Integrado:** protocolo sequencial por empresa, fluxo `DRAFT → IN_REVIEW → APPROVED → PUBLISHED`, linha do tempo e cálculo automático de **Duração/MTTR**, vínculo com Mapa/Alertas, IA integrada (rascunho técnico, versão executiva sem IPs internos e revisão inteligente), anexos e exportação em **PDF**, **Markdown** e **WhatsApp**.
- **Mobile-First & PWA:** Dark Mode nativo, Bottom Navigation + Drawer no celular, *bottom sheet* no mapa, code-splitting por rota e Service Worker (`Network-Only` para APIs e SSE).

## Como Executar com Docker Compose (container único Backend + Frontend)

Na raiz do projeto (`a:\Github\noc`):

```bash
cp .env.example .env
# Edite .env configurando DATABASE_URL, API_PORT, SPA_PORT e segredos
docker compose up -d --build
```

- **Frontend (SPA/PWA):** `http://<IP_DO_SERVIDOR>:<SPA_PORT>` (padrão `8080`), fazendo proxy interno de `/api/*` para a API (sem buffering, compatível com SSE, downloads de PDF e cookies `HttpOnly`).
- **API Express direta:** `http://<IP_DO_SERVIDOR>:<API_PORT>` (padrão `3001`, útil para webhooks de Zabbix/Monsta/The Dude e integrações).
- No boot, o entrypoint roda `prisma migrate deploy` automaticamente (`RUN_MIGRATIONS=true`).
- Os anexos de RFO são persistidos no volume Docker `noc_uploads` (`/app/uploads`).
- `cap_add: [NET_RAW]` já vem habilitado para `ping` ICMP e `traceroute` dentro do container.
- Se estiver acessando por **HTTP** na rede interna (sem HTTPS), mantenha `COOKIE_SECURE=false` em `.env`. Quando colocar HTTPS no proxy reverso, altere para `COOKIE_SECURE=true`.

## Como Executar Localmente (após PostgreSQL da VM estar pronto)

### 1. Backend

```powershell
cd a:\Github\noc\backend
```

Edite `backend/.env` ajustando `DATABASE_URL` para o PostgreSQL da VM e troque os segredos se for expor em rede:

```powershell
npx prisma migrate dev --name init
npm run db:seed
npm run dev
```

- API: `http://localhost:3001`
- Health Check: `http://localhost:3001/api/v1/health`
- Seed dev: `admin@noc.local` / `Admin@123456` (cria 2 empresas exemplo: **NOC Principal Telecom** e **ISP Regional Exemplo**, além de 2 POPs e 3 recursos iniciais).

### 2. Frontend

```powershell
cd a:\Github\noc\frontend
npm run dev
```

Acesse `http://localhost:5173`. Em dev, o Vite faz proxy automático de `/api` para `http://localhost:3001`.

## Scripts de Verificação

- **Backend (`a:\Github\noc\backend`):** `npx prisma validate`, `npx prisma generate`, `npm run typecheck`, `npm run build`, `npm test`.
- **Frontend (`a:\Github\noc\frontend`):** `npm run typecheck`, `npm run build`.
