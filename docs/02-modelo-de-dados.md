# 02 — Modelo de Dados (PostgreSQL + Prisma)

## 1. Convenções Gerais

- **Chaves Primárias:** `UUID` (ou `UUID v7` gerado na aplicação para melhor localidade de índices).
- **Timestamps:** `createdAt` e `updatedAt` em UTC (`TIMESTAMPTZ`).
- **Multi-tenancy:** Todas as tabelas de domínio possuem `organizationId` indexado e FK para `organizations`.
- **Segredos:** Colunas com prefixo `encrypted*` armazenam envelope `AES-256-GCM` serializado (`version:iv:authTag:ciphertext`).
- **Soft Delete:** Aplicado em `Organization`, `Pop`, `NetworkResource` e `Rfo` (`deletedAt`) para preservar histórico de auditoria e integridade de RFOs antigos.

---

## 2. Diagrama Entidade-Relacionamento (ER)

```mermaid
erDiagram
    ORGANIZATION ||--o{ ORGANIZATION_MEMBER : "possui"
    USER ||--o{ ORGANIZATION_MEMBER : "participa"
    USER ||--o{ REFRESH_TOKEN : "mantem"
    ORGANIZATION ||--o{ INVITATION : "envia"
    ORGANIZATION ||--o{ AUDIT_LOG : "registra"

    ORGANIZATION ||--o{ AI_PROVIDER : "configura (org)"
    USER ||--o{ AI_PROVIDER : "configura (pessoal)"
    ORGANIZATION ||--o{ AI_CONVERSATION : "possui"
    AI_PROVIDER ||--o{ AI_CONVERSATION : "usado em"
    AI_CONVERSATION ||--o{ AI_MESSAGE : "contem"

    ORGANIZATION ||--o{ POP : "opera"
    ORGANIZATION ||--o{ MONITORING_INTEGRATION : "conecta"
    ORGANIZATION ||--o{ NETWORK_RESOURCE : "monitora"
    POP ||--o{ NETWORK_RESOURCE : "abriga"
    MONITORING_INTEGRATION ||--o{ NETWORK_RESOURCE : "alimenta"
    NETWORK_RESOURCE ||--o{ LOCAL_MONITOR_RULE : "verifica"
    NETWORK_RESOURCE ||--o{ MONITORING_EVENT : "gera"
    NETWORK_RESOURCE ||--o{ RESOURCE_METRIC_SAMPLE : "coleta"

    NETWORK_RESOURCE ||--o{ NETWORK_LINK : "origem/destino (futuro)"

    ORGANIZATION ||--o{ RFO : "emite"
    RFO ||--o{ RFO_TIMELINE_EVENT : "detalha"
    RFO ||--o{ RFO_ACTION_ITEM : "planeja"
    RFO ||--o{ RFO_RESOURCE : "afeta"
    NETWORK_RESOURCE ||--o{ RFO_RESOURCE : "vinculado a"
    RFO ||--o{ RFO_ATTACHMENT : "anexa"
```

---

## 3. Especificação das Entidades por Domínio

### 3.1 Domínio: Multi-tenancy & Autenticação

#### `Organization` (`organizations`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador da empresa |
| `name` | `VARCHAR(150)` | NOT NULL | Nome fantasia / razão social |
| `slug` | `VARCHAR(80)` | UNIQUE, NOT NULL | Identificador legível único |
| `cnpj` | `VARCHAR(20)` | NULL | Documento fiscal (opcional) |
| `asn` | `VARCHAR(20)` | NULL | AS da operadora (ex: `AS26XXXX`) |
| `logoUrl` | `TEXT` | NULL | Logo usada na UI e no PDF do RFO |
| `primaryColor` | `VARCHAR(7)` | NULL | Cor de destaque opcional para relatórios |
| `timezone` | `VARCHAR(50)` | DEFAULT `'America/Sao_Paulo'` | Fuso padrão para timelines de RFO |
| `rfoPrefix` | `VARCHAR(15)` | DEFAULT `'RFO'` | Prefixo de protocolo (ex: `RFO-2026-0001`) |
| `isActive` | `BOOLEAN` | DEFAULT `true` | Permite suspender empresa |
| `createdAt` / `updatedAt` / `deletedAt` | `TIMESTAMPTZ` | — | Controle temporal |

#### `User` (`users`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador do usuário |
| `name` | `VARCHAR(120)` | NOT NULL | Nome completo |
| `email` | `VARCHAR(180)` | UNIQUE, NOT NULL | E-mail em lowercase |
| `passwordHash` | `TEXT` | NOT NULL | Hash `Argon2id` |
| `phone` | `VARCHAR(30)` | NULL | Telefone/WhatsApp para contato em plantão |
| `avatarUrl` | `TEXT` | NULL | Foto opcional |
| `isSuperAdmin` | `BOOLEAN` | DEFAULT `false` | Acesso de gestão global da plataforma |
| `isActive` | `BOOLEAN` | DEFAULT `true` | Desativação global |
| `failedLoginAttempts` | `INT` | DEFAULT `0` | Controle de força bruta |
| `lockedUntil` | `TIMESTAMPTZ` | NULL | Bloqueio temporário |
| `lastLoginAt` | `TIMESTAMPTZ` | NULL | Último acesso |

#### `OrganizationMember` (`organization_members`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador do vínculo |
| `organizationId` | `UUID` | FK → `organizations`, NOT NULL | Empresa |
| `userId` | `UUID` | FK → `users`, NOT NULL | Usuário |
| `role` | `ENUM` | `OWNER`, `ADMIN`, `ANALYST_N2`, `OPERATOR_N1`, `VIEWER` | Papel nesta empresa |
| `isActive` | `BOOLEAN` | DEFAULT `true` | Permite revogar acesso à empresa |
| `joinedAt` | `TIMESTAMPTZ` | DEFAULT `now()` | Data de entrada |
| — | `UNIQUE` | `(organizationId, userId)` | Um único vínculo por par empresa/usuário |

#### `RefreshToken` (`refresh_tokens`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `userId` | `UUID` | FK → `users`, INDEX | Proprietário da sessão |
| `familyId` | `UUID` | INDEX, NOT NULL | Família para detecção de reuso |
| `tokenHash` | `VARCHAR(64)` | UNIQUE, NOT NULL | SHA-256 do token opaco |
| `userAgent` | `TEXT` | NULL | Identificação do dispositivo |
| `ipAddress` | `VARCHAR(45)` | NULL | IPv4/IPv6 de origem |
| `expiresAt` | `TIMESTAMPTZ` | NOT NULL | Expiração |
| `revokedAt` | `TIMESTAMPTZ` | NULL | Preenchido ao rotacionar ou revogar |

#### `Invitation` (`invitations`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa do convite |
| `email` | `VARCHAR(180)` | NOT NULL | E-mail convidado |
| `role` | `ENUM` | Mesmo enum de `OrganizationMember` | Papel atribuído |
| `tokenHash` | `VARCHAR(64)` | UNIQUE, NOT NULL | SHA-256 do token do link |
| `invitedById` | `UUID` | FK → `users` | Quem enviou |
| `expiresAt` | `TIMESTAMPTZ` | NOT NULL | Validade (72h) |
| `acceptedAt` | `TIMESTAMPTZ` | NULL | Preenchido no aceite |

#### `AuditLog` (`audit_logs`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `organizationId` | `UUID` | FK → `organizations`, NULL, INDEX | Empresa afetada (`NULL` apenas para eventos globais) |
| `userId` | `UUID` | FK → `users`, NULL, INDEX | Autor da ação |
| `action` | `VARCHAR(80)` | NOT NULL, INDEX | Ex: `RFO_STATUS_CHANGED`, `LOGIN_FAILED` |
| `entityType` | `VARCHAR(60)` | NULL | Ex: `Rfo`, `NetworkResource`, `AiProvider` |
| `entityId` | `UUID` | NULL | ID da entidade |
| `metadataJson` | `JSONB` | NULL | Diff resumido (sem segredos) |
| `ipAddress` | `VARCHAR(45)` | NULL | Origem |
| `createdAt` | `TIMESTAMPTZ` | INDEX | Momento do evento |

---

### 3.2 Domínio: IA Multi-LLM

#### `AiProvider` (`ai_providers`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `scope` | `ENUM` | `ORGANIZATION`, `USER` | Define se é chave da empresa ou pessoal |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa à qual pertence (mesmo para escopo `USER`, vincula ao contexto ou pode ser nulo se global do usuário — **recomendação: manter `organizationId` opcional/nulo quando `USER` para o usuário reutilizar sua chave pessoal entre empresas**) |
| `userId` | `UUID` | FK → `users`, NULL, INDEX | Obrigatório quando `scope = USER`; autor quando `scope = ORGANIZATION` |
| `name` | `VARCHAR(100)` | NOT NULL | Apelido exibido na UI (ex: `"Claude Empresa"`, `"Meu Ollama Local"`) |
| `providerType` | `ENUM` | `OPENAI`, `ANTHROPIC`, `GEMINI`, `OPENAI_COMPATIBLE`, `OLLAMA` | Adaptador usado no gateway |
| `baseUrl` | `TEXT` | NULL | URL customizada (obrigatória para `OPENAI_COMPATIBLE` e `OLLAMA`) |
| `encryptedApiKey` | `TEXT` | NULL | Chave cifrada em `AES-256-GCM` (opcional para Ollama local sem auth) |
| `keyHint` | `VARCHAR(20)` | NULL | Máscara segura exibida na UI (ex: `...a9F2`) |
| `defaultModel` | `VARCHAR(120)` | NOT NULL | Ex: `gpt-4o`, `claude-sonnet-4-5`, `gemini-2.5-flash`, `llama3.1` |
| `extraConfigJson` | `JSONB` | NULL | `temperature`, `maxTokens`, headers customizados não sensíveis |
| `isDefault` | `BOOLEAN` | DEFAULT `false` | Provedor padrão dentro do seu escopo |
| `isActive` | `BOOLEAN` | DEFAULT `true` | Ativo/inativo |
| `lastTestStatus` | `ENUM` | `OK`, `ERROR`, `UNTESTED` | Resultado do último teste de conexão |
| `lastTestedAt` | `TIMESTAMPTZ` | NULL | Data do último teste |

#### `AiConversation` (`ai_conversations`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa ativa da conversa |
| `userId` | `UUID` | FK → `users`, INDEX | Dono da conversa |
| `aiProviderId` | `UUID` | FK → `ai_providers`, NULL | Provedor atualmente selecionado |
| `modelOverride` | `VARCHAR(120)` | NULL | Permite trocar modelo mantendo o provedor |
| `title` | `VARCHAR(200)` | NOT NULL | Título (gerado ou editado) |
| `contextType` | `ENUM` | `GENERAL`, `RESOURCE`, `EVENT`, `RFO` | Origem contextual opcional |
| `contextId` | `UUID` | NULL | ID do recurso/evento/RFO associado |
| `createdAt` / `updatedAt` | `TIMESTAMPTZ` | — | Controle temporal |

#### `AiMessage` (`ai_messages`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `conversationId` | `UUID` | FK → `ai_conversations`, INDEX | Conversa |
| `role` | `ENUM` | `SYSTEM`, `USER`, `ASSISTANT` | Papel da mensagem |
| `content` | `TEXT` | NOT NULL | Texto/Markdown da mensagem |
| `providerUsed` | `VARCHAR(80)` | NULL | Provedor efetivamente usado na resposta |
| `modelUsed` | `VARCHAR(120)` | NULL | Modelo efetivamente usado |
| `tokensInput` / `tokensOutput` | `INT` | NULL | Uso reportado pelo provedor (se disponível) |
| `latencyMs` | `INT` | NULL | Tempo total da resposta |
| `createdAt` | `TIMESTAMPTZ` | INDEX | Ordem cronológica |

---

### 3.3 Domínio: Rede, POPs & Monitoramento

#### `Pop` (`pops`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa |
| `name` | `VARCHAR(120)` | NOT NULL | Ex: `"POP Centro"`, `"Torre Serra"` |
| `code` | `VARCHAR(30)` | NULL | Sigla operacional (ex: `POP-CTR-01`) |
| `description` | `TEXT` | NULL | Observações de acesso, energia, etc. |
| `address` | `TEXT` | NULL | Endereço textual |
| `city` / `state` | `VARCHAR(80)` / `VARCHAR(40)` | NULL | Localidade para filtro |
| `latitude` | `DOUBLE PRECISION` | NOT NULL | Coordenada geográfica física |
| `longitude` | `DOUBLE PRECISION` | NOT NULL | Coordenada geográfica física |
| `deletedAt` | `TIMESTAMPTZ` | NULL | Soft delete |

#### `MonitoringIntegration` (`monitoring_integrations`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa |
| `name` | `VARCHAR(120)` | NOT NULL | Ex: `"Zabbix Principal"`, `"Dude Borda Sul"` |
| `type` | `ENUM` | `ZABBIX`, `MONSTA`, `THE_DUDE`, `LOCAL` | Tipo do conector |
| `baseUrl` | `TEXT` | NULL | URL da API (Zabbix/Monsta) |
| `encryptedCredentials` | `TEXT` | NULL | JSON cifrado (token/user/pass/secret) |
| `webhookTokenHash` | `VARCHAR(64)` | UNIQUE, NULL | Hash do token da URL de webhook |
| `webhookTokenPreview` | `VARCHAR(20)` | NULL | Parte visível/referência na UI |
| `syncIntervalSec` | `INT` | DEFAULT `60` | Frequência de polling (quando aplicável) |
| `configJson` | `JSONB` | NULL | Opções específicas (mapeamento de severidades, endpoints Monsta, etc.) |
| `isActive` | `BOOLEAN` | DEFAULT `true` | Liga/desliga coleta |
| `lastSyncAt` / `lastSyncStatus` | `TIMESTAMPTZ` / `ENUM` | — | Saúde da integração |
| `lastSyncError` | `TEXT` | NULL | Última mensagem de erro (sanitizada) |

#### `NetworkResource` (`network_resources`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa |
| `popId` | `UUID` | FK → `pops`, NULL, INDEX | POP onde o recurso está localizado |
| `name` | `VARCHAR(150)` | NOT NULL | Nome exibido no mapa e nos RFOs |
| `hostname` | `VARCHAR(255)` | NULL | FQDN / hostname |
| `ipAddress` | `VARCHAR(45)` | NULL | IP principal de gerência |
| `resourceType` | `ENUM` | `ROUTER`, `SWITCH`, `OLT`, `SERVER`, `RADIO`, `UPS`, `FIREWALL`, `LINK_ENDPOINT`, `OTHER` | Categoria visual e ícone no mapa |
| `vendor` / `model` | `VARCHAR(80)` | NULL | Ex: `MikroTik CCR2004`, `Huawei NE40E` |
| `latitude` / `longitude` | `DOUBLE PRECISION` | NULL | Coordenada própria (se nula, herda do `Pop` vinculado) |
| `integrationId` | `UUID` | FK → `monitoring_integrations`, NULL | Origem do monitoramento |
| `externalHostId` | `VARCHAR(120)` | NULL | ID/nome do host no Zabbix, Monsta ou The Dude |
| `status` | `ENUM` | `UP`, `DEGRADED`, `DOWN`, `MAINTENANCE`, `UNKNOWN` | Status operacional consolidado |
| `lastStatusChangeAt` | `TIMESTAMPTZ` | NULL | Base para calcular duração da queda |
| `lastCheckedAt` | `TIMESTAMPTZ` | NULL | Última atualização recebida |
| `lastLatencyMs` | `DOUBLE PRECISION` | NULL | Última latência conhecida |
| `lastPacketLossPct` | `DOUBLE PRECISION` | NULL | Última perda de pacotes conhecida |
| `metadataJson` | `JSONB` | NULL | Dados extras sincronizados (grupos, tags, interfaces resumidas) |
| `deletedAt` | `TIMESTAMPTZ` | NULL | Soft delete |

> [!TIP]
> Índice único parcial recomendado: `(integrationId, externalHostId)` onde `externalHostId IS NOT NULL` e `deletedAt IS NULL` — evita duplicidade ao sincronizar hosts de uma mesma integração.

#### `LocalMonitorRule` (`local_monitor_rules`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa |
| `resourceId` | `UUID` | FK → `network_resources`, INDEX | Recurso testado |
| `checkType` | `ENUM` | `ICMP`, `TCP`, `HTTP` | Tipo da sonda local |
| `target` | `VARCHAR(255)` | NOT NULL | IP, host ou URL |
| `port` | `INT` | NULL | Obrigatório para `TCP` |
| `intervalSec` | `INT` | DEFAULT `60` | Intervalo de execução (mínimo configurável, ex: 30s) |
| `timeoutMs` | `INT` | DEFAULT `3000` | Timeout do teste |
| `expectedHttpStatus` | `INT` | NULL | Ex: `200` para `HTTP` |
| `latencyWarnMs` | `INT` | NULL | Limiar para `DEGRADED` |
| `lossWarnPct` | `INT` | NULL | Limiar de perda para `DEGRADED` |
| `failureThreshold` | `INT` | DEFAULT `2` | Falhas consecutivas para marcar `DOWN` |
| `consecutiveFailures` | `INT` | DEFAULT `0` | Contador interno de flapping |
| `isActive` | `BOOLEAN` | DEFAULT `true` | Habilita/desabilita regra |
| `nextRunAt` | `TIMESTAMPTZ` | INDEX | Agendamento eficiente |

#### `MonitoringEvent` (`monitoring_events`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa |
| `resourceId` | `UUID` | FK → `network_resources`, NULL, INDEX | Recurso associado (pode ser `NULL` se webhook ainda não mapeado) |
| `integrationId` | `UUID` | FK → `monitoring_integrations`, NULL | Origem |
| `externalEventId` | `VARCHAR(120)` | NULL | ID do problema na ferramenta externa |
| `severity` | `ENUM` | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO` | Severidade normalizada |
| `status` | `ENUM` | `ACTIVE`, `ACKNOWLEDGED`, `RESOLVED` | Estado do evento |
| `title` | `VARCHAR(255)` | NOT NULL | Resumo do alerta |
| `description` | `TEXT` | NULL | Detalhes técnicos |
| `rawPayloadJson` | `JSONB` | NULL | Payload original (útil para auditoria e parser) |
| `startedAt` | `TIMESTAMPTZ` | INDEX, NOT NULL | Início da ocorrência |
| `acknowledgedAt` / `acknowledgedById` | `TIMESTAMPTZ` / `UUID` | NULL | Registro de ACK |
| `resolvedAt` | `TIMESTAMPTZ` | NULL | Momento da normalização |

#### `ResourceMetricSample` (`resource_metric_samples`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `BIGSERIAL` | PK | Alto volume de inserção |
| `organizationId` | `UUID` | NOT NULL, INDEX | Empresa |
| `resourceId` | `UUID` | FK → `network_resources` | Recurso |
| `ruleId` | `UUID` | FK → `local_monitor_rules`, NULL | Regra que gerou a amostra |
| `status` | `ENUM` | `UP`, `DEGRADED`, `DOWN` | Resultado da coleta |
| `latencyMs` | `DOUBLE PRECISION` | NULL | Latência medida |
| `packetLossPct` | `DOUBLE PRECISION` | NULL | Perda medida |
| `recordedAt` | `TIMESTAMPTZ` | NOT NULL | Timestamp da coleta |
| — | `INDEX` | `(resourceId, recordedAt DESC)` | Gráficos rápidos |

> Retenção configurável na aplicação (ex: limpeza automática de amostras mais antigas que 30 dias via job diário).

---

### 3.4 Domínio: Preparação para "Rede Virtual" (Fase Futura)

> [!NOTE]
> A tabela abaixo não é exposta como cadastro obrigatório na v1, mas define desde já o contrato para a futura fase de **"Rede Virtual"** (onde será possível identificar por qual enlace/caminho o tráfego real está passando).

#### `NetworkLink` (`network_links` — Fase Futura)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador do enlace |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa |
| `name` | `VARCHAR(150)` | NOT NULL | Ex: `"Backbone SP ↔ RJ 100G"` |
| `sourceResourceId` | `UUID` | FK → `network_resources` | Ponta A |
| `targetResourceId` | `UUID` | FK → `network_resources` | Ponta B |
| `sourceInterface` / `targetInterface` | `VARCHAR(80)` | NULL | Nome/index SNMP da interface |
| `linkType` | `ENUM` | `FIBER`, `RADIO`, `TRANSIT`, `IX`, `TUNNEL`, `MPLS` | Tecnologia |
| `capacityMbps` | `INT` | NULL | Capacidade nominal |
| `status` | `ENUM` | `UP`, `DEGRADED`, `DOWN`, `UNKNOWN` | Estado consolidado |
| `pathJson` | `JSONB` | NULL | Coordenadas intermediárias da rota (futuro) |
| `trafficMetaJson` | `JSONB` | NULL | Referências para SNMP/NetFlow/sFlow/BGP (futuro) |

---

### 3.5 Domínio: Auxiliador de RFO

#### `Rfo` (`rfos`)
| Coluna | Tipo | Regras | Descrição |
|---|---|---|---|
| `id` | `UUID` | PK | Identificador |
| `organizationId` | `UUID` | FK → `organizations`, INDEX | Empresa |
| `protocolNumber` | `VARCHAR(30)` | NOT NULL | Ex: `RFO-2026-0001` (unique por empresa) |
| `sequenceYear` / `sequenceNumber` | `INT` | NOT NULL | Controle transacional da numeração |
| `externalTicket` | `VARCHAR(80)` | NULL | Número do chamado no ERP/Helpdesk (IXC, Hubsoft, Jira, etc.) |
| `title` | `VARCHAR(200)` | NOT NULL | Título conciso do incidente |
| `status` | `ENUM` | `DRAFT`, `IN_REVIEW`, `APPROVED`, `PUBLISHED` | Ciclo de vida |
| `severity` | `ENUM` | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` | Criticidade |
| `rootCauseCategory` | `ENUM` | `FIBER_CUT`, `POWER_FAILURE`, `HARDWARE_FAILURE`, `ROUTING_BGP`, `DDOS`, `SOFTWARE_BUG`, `HUMAN_ERROR`, `UPSTREAM_PROVIDER`, `WEATHER`, `OTHER` | Taxonomia telecom |
| `rootCauseDetail` | `TEXT` | NULL | Explicação objetiva da causa raiz |
| `impactSummary` | `TEXT` | NULL | Serviços/regiões impactados |
| `affectedCustomersEstimate` | `INT` | NULL | Estimativa de clientes impactados |
| `technicalReport` | `TEXT` | NULL | Versão Técnica (interna, Markdown) |
| `executiveReport` | `TEXT` | NULL | Versão Executiva (cliente final, Markdown) |
| `incidentStartedAt` | `TIMESTAMPTZ` | NULL | Início real da falha |
| `detectedAt` | `TIMESTAMPTZ` | NULL | Quando o NOC detectou |
| `resolvedAt` | `TIMESTAMPTZ` | NULL | Normalização completa |
| `durationMinutes` | `INT` | NULL | Calculado automaticamente (`resolvedAt - incidentStartedAt`) |
| `mttrMinutes` | `INT` | NULL | Calculado automaticamente (`resolvedAt - detectedAt`) |
| `createdById` / `approvedById` | `UUID` | FK → `users` | Rastreabilidade |
| `approvedAt` / `publishedAt` | `TIMESTAMPTZ` | NULL | Datas de aprovação e publicação |
| `sourceEventId` | `UUID` | FK → `monitoring_events`, NULL | Evento que originou o RFO (se aplicável) |
| `deletedAt` | `TIMESTAMPTZ` | NULL | Soft delete |
| — | `UNIQUE` | `(organizationId, protocolNumber)` | Garante protocolo único por empresa |

#### `RfoTimelineEvent` (`rfo_timeline_events`)
| Coluna | Tipo | Descrição |
|---|---|---|
| `id` | `UUID` (PK) | Identificador |
| `rfoId` | `UUID` (FK → `rfos`, INDEX) | RFO |
| `occurredAt` | `TIMESTAMPTZ` | Data/hora do marco |
| `eventType` | `ENUM` (`DETECTION`, `NOTIFICATION`, `DIAGNOSIS`, `FIELD_ACTION`, `MITIGATION`, `RECOVERY`, `NOTE`) | Classificação |
| `description` | `TEXT` | Descrição da ação ou fato |
| `authorId` | `UUID` (FK → `users`, NULL) | Quem registrou |

#### `RfoActionItem` (`rfo_action_items`)
| Coluna | Tipo | Descrição |
|---|---|---|
| `id` | `UUID` (PK) | Identificador |
| `rfoId` | `UUID` (FK → `rfos`, INDEX) | RFO |
| `actionType` | `ENUM` (`CORRECTIVE`, `PREVENTIVE`) | Corretiva (executada) ou preventiva (futura) |
| `description` | `TEXT` | Ação definida |
| `ownerName` | `VARCHAR(120)` | Responsável (usuário ou equipe externa) |
| `ownerUserId` | `UUID` (FK → `users`, NULL) | Vínculo opcional com usuário interno |
| `dueDate` | `DATE` | Prazo (para preventivas) |
| `status` | `ENUM` (`PENDING`, `IN_PROGRESS`, `DONE`, `CANCELLED`) | Andamento |

#### `RfoResource` (`rfo_resources`)
| Coluna | Tipo | Descrição |
|---|---|---|
| `id` | `UUID` (PK) | Identificador |
| `rfoId` | `UUID` (FK → `rfos`, INDEX) | RFO |
| `resourceId` | `UUID` (FK → `network_resources`, NULL) | Recurso afetado |
| `popId` | `UUID` (FK → `pops`, NULL) | POP afetado |
| `label` | `VARCHAR(150)` | Snapshot do nome na época (preserva histórico) |

#### `RfoAttachment` (`rfo_attachments`)
| Coluna | Tipo | Descrição |
|---|---|---|
| `id` | `UUID` (PK) | Identificador |
| `rfoId` | `UUID` (FK → `rfos`, INDEX) | RFO |
| `fileName` | `VARCHAR(255)` | Nome original |
| `mimeType` | `VARCHAR(100)` | Tipo MIME validado (PNG, JPG, PDF, TXT, LOG) |
| `sizeBytes` | `INT` | Tamanho (limite configurável, ex: 10 MB) |
| `storageKey` | `TEXT` | Caminho seguro em disco (ou bucket S3 futuro) |
| `uploadedById` | `UUID` (FK → `users`) | Quem enviou |
