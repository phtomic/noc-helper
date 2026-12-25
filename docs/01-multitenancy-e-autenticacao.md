# 01 — Multi-tenancy e Autenticação

## 1. Modelo Multi-tenant

A plataforma atende **múltiplas empresas (`Organization`)** isoladas logicamente dentro do mesmo banco PostgreSQL. Um mesmo usuário pode pertencer a **uma ou várias empresas** (cenário comum em NOCs terceirizados, consultorias de telecom ou grupos com múltiplos provedores/ASNs), possuindo um **papel (role) independente em cada empresa**.

### Camadas de Isolamento
1. **Contexto de Plataforma (`SUPER_ADMIN`):**
   - Flag booleana `isSuperAdmin` no modelo `User` (restrita a administradores da instância).
   - Permite criar/suspender empresas, acompanhar métricas globais da plataforma e designar o primeiro `OWNER` de uma empresa.
   - Não deve misturar dados operacionais de clientes sem entrar explicitamente no contexto da empresa (ação registrada em `AuditLog`).
2. **Contexto de Empresa (`Organization`):**
   - Toda tabela de negócio possui `organizationId` obrigatório (com índice e FK para `Organization`).
   - O `Access Token (JWT)` carrega o `activeOrgId` (empresa selecionada pelo usuário) e o `role` correspondente.
   - O middleware `requireTenant` valida que o vínculo `OrganizationMember` está ativo (`isActive = true`) e que a empresa não está suspensa antes de liberar qualquer rota de negócio.
   - **Troca de empresa sem novo login:** `POST /api/v1/auth/switch-organization` valida o vínculo do usuário com a empresa destino, emite um novo Access Token e atualiza o contexto no frontend (limpando o cache do TanStack Query para evitar qualquer exibição residual de dados da empresa anterior).

---

## 2. Perfis e Matriz de Permissões (RBAC)

Cada vínculo `OrganizationMember` recebe um dos 5 papéis abaixo:

- **`OWNER`:** Dono da empresa na plataforma. Controle total, incluindo exclusão/transferência de propriedade e gestão de outros `OWNER`/`ADMIN`.
- **`ADMIN`:** Administrador operacional do NOC da empresa. Gerencia usuários, integrações de monitoramento, chaves de IA da empresa, branding e auditoria.
- **`ANALYST_N2`:** Analista N2/N3. Gerencia POPs/Recursos, regras de monitoramento local, executa diagnósticos avançados, cria/revisa/aprova RFOs.
- **`OPERATOR_N1`:** Operador de plantão N1. Acompanha mapa e alertas, executa diagnósticos básicos, cria e edita rascunhos de RFO, usa o assistente de IA.
- **`VIEWER`:** Perfil somente leitura (gestores, diretoria ou clientes autorizados). Visualiza mapa, alertas e RFOs publicados.

### Matriz de Permissões por Funcionalidade

| Funcionalidade | `OWNER` | `ADMIN` | `ANALYST_N2` | `OPERATOR_N1` | `VIEWER` |
|---|:---:|:---:|:---:|:---:|:---:|
| Configurar empresa e branding (logo RFO) | Sim | Sim | Não | Não | Não |
| Convidar / remover / alterar papel de usuários | Sim | Sim (exceto `OWNER`) | Não | Não | Não |
| Visualizar trilha de auditoria (`AuditLog`) | Sim | Sim | Não | Não | Não |
| Configurar chaves de IA da **Empresa** | Sim | Sim | Não | Não | Não |
| Usar IA com chaves da Empresa / próprias | Sim | Sim | Sim | Sim | Não |
| Gerenciar suas chaves de IA **Pessoais** | Sim | Sim | Sim | Sim | Não |
| Visualizar Mapa, POPs, Recursos e Alertas | Sim | Sim | Sim | Sim | Sim |
| Criar / editar POPs e Recursos | Sim | Sim | Sim | Não | Não |
| Configurar integrações (Zabbix, Monsta, The Dude) | Sim | Sim | Não | Não | Não |
| Configurar regras de Monitoramento Local | Sim | Sim | Sim | Não | Não |
| Executar diagnósticos sob demanda (Ping/DNS/TCP/RDAP) | Sim | Sim | Sim | Sim | Não |
| Executar Traceroute/MTR sob demanda | Sim | Sim | Sim | Sim | Não |
| Reconhecer (ACK) eventos de monitoramento | Sim | Sim | Sim | Sim | Não |
| Visualizar RFOs **publicados** | Sim | Sim | Sim | Sim | Sim |
| Visualizar RFOs em rascunho / revisão | Sim | Sim | Sim | Sim | Não |
| Criar / editar rascunho de RFO | Sim | Sim | Sim | Sim | Não |
| Enviar RFO para revisão | Sim | Sim | Sim | Sim | Não |
| Aprovar / publicar RFO | Sim | Sim | Sim | Não | Não |
| Excluir rascunho de RFO | Sim | Sim | Sim | Apenas o próprio | Não |

---

## 3. Fluxo de Autenticação Segura

### Estratégia de Tokens
- **Hash de senha:** `Argon2id` (parâmetros recomendados OWASP: `memoryCost`, `timeCost`, `parallelism`).
- **Access Token (JWT HS256/EdDSA):**
  - Vida útil curta: **15 minutos**.
  - Armazenado apenas em **memória** no frontend (nunca em `localStorage`), enviado no header `Authorization: Bearer <token>`.
  - Claims: `sub` (userId), `orgId` (empresa ativa), `role`, `isSuperAdmin`, `jti`, `iat`, `exp`.
- **Refresh Token opaco (256 bits aleatórios):**
  - Armazenado no banco apenas como **hash SHA-256** (`RefreshToken.tokenHash`).
  - Enviado ao navegador em cookie **`HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`**.
  - Vida útil padrão: **7 dias** (expiração deslizante/máxima de 30 dias se marcado "Manter conectado").
  - **Rotação automática:** cada uso de `/auth/refresh` revoga o token atual e emite um novo pertencente à mesma `familyId`.
  - **Detecção de reuso (Token Reuse Detection):** se um refresh token já revogado for apresentado novamente, **toda a família (`familyId`) é revogada imediatamente**, encerrando a sessão e gerando evento em `AuditLog`.

### Diagrama de Sequência — Login, Refresh e Troca de Empresa

```mermaid
sequenceDiagram
    actor User as Usuário (Web/Mobile)
    participant FE as Frontend React
    participant API as Express API
    participant DB as PostgreSQL

    User->>FE: Informa e-mail e senha
    FE->>API: POST /api/v1/auth/login
    API->>DB: Busca usuário + verifica Argon2id + bloqueio
    DB-->>API: Usuário válido + vínculos de empresas
    API->>DB: Grava hash do Refresh Token (nova familyId)
    API->>DB: Registra AuditLog (LOGIN_SUCCESS)
    API-->>FE: 200 OK (accessToken + lista de empresas) + Set-Cookie refresh_token (HttpOnly)

    Note over FE,API: Access Token expira após 15 min
    FE->>API: GET /api/v1/network/resources (401 TOKEN_EXPIRED)
    FE->>API: POST /api/v1/auth/refresh (Cookie automático)
    API->>DB: Valida hash + verifica se não foi revogado
    alt Token válido
        API->>DB: Revoga token antigo e cria novo (mesma familyId)
        API-->>FE: 200 OK (novo accessToken) + novo Set-Cookie refresh_token
        FE->>API: Repete requisição original com novo accessToken
    else Token revogado (possível roubo)
        API->>DB: Revoga TODA a familyId + AuditLog (REFRESH_REUSE_DETECTED)
        API-->>FE: 401 SESSION_REVOKED (força novo login)
    end

    User->>FE: Seleciona outra empresa no menu
    FE->>API: POST /api/v1/auth/switch-organization { organizationId }
    API->>DB: Valida vínculo ativo na empresa destino
    API-->>FE: 200 OK (novo accessToken com novo orgId/role)
    FE->>FE: Limpa cache TanStack Query + reconecta SSE
```

---

## 4. Fluxo de Convite e Onboarding de Usuários

1. **`OWNER`/`ADMIN`** acessa *Configurações → Usuários* e envia um convite informando e-mail e papel desejado (`ADMIN`, `ANALYST_N2`, `OPERATOR_N1` ou `VIEWER`).
2. O backend cria um registro `Invitation` com token aleatório (armazenado como hash), validade de **72 horas** e `organizationId` fixo.
3. Um link de convite é gerado (enviado por e-mail quando SMTP estiver configurado, ou copiável pelo Admin na UI para stacks menores).
4. Ao abrir o link:
   - Se o e-mail **já possui conta** na plataforma, o usuário apenas autentica e aceita o vínculo na nova empresa.
   - Se o e-mail **ainda não possui conta**, define nome e senha (Argon2id) e já entra autenticado na empresa.

---

## 5. Criptografia de Segredos em Repouso

Credenciais sensíveis salvas no banco **nunca** ficam em texto puro:
- API Keys de LLMs (`AiProvider.encryptedApiKey` — tanto da empresa quanto pessoais).
- Tokens/senhas de integrações de monitoramento (`MonitoringIntegration.encryptedCredentials`).
- Segredos de webhook quando aplicável.

### Implementação (`AES-256-GCM`)
- Chave mestra de 32 bytes carregada da variável de ambiente `ENCRYPTION_MASTER_KEY` (base64/hex), com suporte a identificador de versão (`keyVersion`) para permitir **rotação futura de chave** sem indisponibilidade.
- Cada segredo cifrado armazena: `keyVersion`, `iv` (12 bytes aleatórios por registro), `authTag` (16 bytes) e `ciphertext`.
- Na API REST, segredos **nunca retornam completos** — apenas uma máscara (ex: `sk-proj-...9f2A`) e a flag `hasApiKey: true`.

---

## 6. Trilha de Auditoria (`AuditLog`) e Proteções Adicionais

### Eventos Auditados
- Autenticação: `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`, `REFRESH_REUSE_DETECTED`, `PASSWORD_CHANGED`.
- Multi-tenant / Usuários: `ORG_CREATED`, `ORG_UPDATED`, `MEMBER_INVITED`, `MEMBER_ROLE_CHANGED`, `MEMBER_REMOVED`, `ORG_SWITCHED_SUPER_ADMIN`.
- IA & Integrações: `AI_PROVIDER_CREATED/UPDATED/DELETED`, `INTEGRATION_CREATED/UPDATED/DELETED`.
- Rede & RFO: `POP_CREATED/UPDATED/DELETED`, `RESOURCE_CREATED/UPDATED/DELETED`, `RFO_CREATED`, `RFO_STATUS_CHANGED`, `RFO_EXPORTED`.

### Proteções contra Abuso
- **Bloqueio progressivo de login:** após 5 tentativas falhas para o mesmo par `(email, IP)` em 15 minutos, bloqueio temporário de 15 minutos (sem revelar se o e-mail existe ou não na resposta).
- **Rate limiting por IP e por usuário/tenant:** evita exaustão de quotas de LLM ou abuso dos endpoints de diagnóstico.
- **Política de senha:** mínimo de 10 caracteres, validação contra senhas triviais.
- **Sessões ativas:** o usuário pode visualizar e revogar suas próprias sessões ativas (ex: celular perdido em campo).
- **Evolução futura (Fase 6+):** suporte a **2FA (TOTP / Authenticator App)** e **SSO (OIDC/SAML)** para operadoras maiores.

---

## 7. Endpoints Principais do Módulo

| Método | Rota | Descrição | Acesso |
|---|---|---|---|
| `POST` | `/api/v1/auth/login` | Autentica usuário e retorna Access Token + cookie de Refresh | Público |
| `POST` | `/api/v1/auth/refresh` | Rotaciona Refresh Token e renova Access Token | Cookie |
| `POST` | `/api/v1/auth/logout` | Revoga a sessão atual e limpa cookie | Autenticado |
| `POST` | `/api/v1/auth/logout-all` | Revoga todas as sessões do usuário | Autenticado |
| `GET` | `/api/v1/auth/me` | Dados do usuário, empresa ativa e lista de empresas | Autenticado |
| `POST` | `/api/v1/auth/switch-organization` | Alterna empresa ativa e emite novo Access Token | Autenticado |
| `GET` | `/api/v1/auth/invitations/:token` | Consulta metadados públicos de um convite | Público |
| `POST` | `/api/v1/auth/invitations/:token/accept` | Aceita convite (conta existente ou nova) | Público / Auth |
| `GET/POST/PATCH` | `/api/v1/organizations/current` | Consulta e edita dados/branding da empresa ativa | `OWNER`/`ADMIN` |
| `GET/POST` | `/api/v1/organizations/current/members` | Lista membros e cria convites | `OWNER`/`ADMIN` |
| `PATCH/DELETE` | `/api/v1/organizations/current/members/:id` | Altera papel ou desativa membro | `OWNER`/`ADMIN` |
| `GET` | `/api/v1/audit-logs` | Consulta paginada da auditoria da empresa | `OWNER`/`ADMIN` |
| `GET/POST/PATCH` | `/api/v1/admin/organizations` | Gestão global de empresas | `SUPER_ADMIN` |
