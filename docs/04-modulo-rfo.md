# 04 — Módulo Auxiliador de RFO (Reason for Outage)

## 1. Objetivo

Padronizar, agilizar e dar rastreabilidade à elaboração de **RFOs (Reason for Outage)** para incidentes de redes de telecom, reduzindo o tempo gasto pelos analistas no pós-incidente e elevando a qualidade da comunicação tanto **interna (técnica)** quanto **externa (clientes/executivos)**.

Cada empresa (`Organization`) possui **numeração sequencial própria**, **identidade visual própria** (logo e cor primária para exportação em PDF) e histórico completamente isolado.

---

## 2. Ciclo de Vida e Máquina de Estados

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Criação manual ou via Alerta/Mapa
    DRAFT --> IN_REVIEW : Enviar para revisão (N1/N2/Admin)
    IN_REVIEW --> DRAFT : Solicitar ajustes (N2/Admin)
    IN_REVIEW --> APPROVED : Aprovar RFO (N2/Admin)
    APPROVED --> PUBLISHED : Publicar RFO (N2/Admin)
    APPROVED --> DRAFT : Reabrir para correção (Admin/Owner)
    PUBLISHED --> [*]
```

### Regras de Transição
- **Protocolo automático:** ao criar o RFO, o backend gera transacionalmente o número único da empresa no formato `{rfoPrefix}-{YYYY}-{NNNN}` (ex: `RFO-2026-0001`).
- **Visibilidade:** usuários `VIEWER` enxergam apenas RFOs no estado `PUBLISHED`.
- **Imutabilidade após publicação:** um RFO `PUBLISHED` fica travado para edição direta (eventual correção excepcional gera registro em `AuditLog` e apenas `OWNER`/`ADMIN` pode reabrir).
- **Auditoria:** toda mudança de estado grava autor, timestamp e comentário opcional em `AuditLog`.

---

## 3. Estrutura Completa do RFO

### 3.1 Identificação e Cabeçalho
- **Protocolo** (automático), **Título**, **Ticket Externo** (ex: número no ERP/IXC/Hubsoft/Jira).
- **Severidade:** `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`.
- **Ativos / POPs Afetados:** vínculo N:N com os `POPs` e `Recursos` cadastrados no Mapa (guardando snapshot do nome em `RfoResource.label`).
- **Estimativa de Clientes Impactados** e **Resumo de Impacto**.

### 3.2 Linha do Tempo (Timeline) e Cálculo de MTTR
Cada marco possui data/hora, categoria e descrição:
- `DETECTION` (Detecção no monitoramento / abertura de chamado)
- `NOTIFICATION` (Acionamento de equipe de campo / operadora upstream)
- `DIAGNOSIS` (Identificação da falha)
- `FIELD_ACTION` (Deslocamento / fusão / troca de equipamento)
- `MITIGATION` (Contorno / desvio de tráfego)
- `RECOVERY` (Restabelecimento confirmado)
- `NOTE` (Observação operacional)

**Cálculos automáticos:**
- **Duração Total da Falha:** `resolvedAt - incidentStartedAt` (exibido em formato legível: `2h 14min`).
- **MTTR (Mean Time to Repair):** `resolvedAt - detectedAt`.
- Exibição automática no fuso horário configurado da empresa (`Organization.timezone`).

### 3.3 Taxonomia de Causa Raiz (Telecom)
| Código | Rótulo na UI | Exemplos |
|---|---|---|
| `FIBER_CUT` | Rompimento Óptico | Queda de poste, obra de terceiros, vandalismo, roedores |
| `POWER_FAILURE` | Falha de Energia | Falta de energia comercial + autonomia de bateria esgotada, disjuntor |
| `HARDWARE_FAILURE` | Falha de Equipamento | Queima de placa/SFP/fonte, travamento de OLT/roteador |
| `ROUTING_BGP` | Roteamento / BGP / OSPF | Flap de sessão BGP, vazamento/alteração de rota, MTU |
| `DDOS` | Ataque DDoS | Volumétrico/exaustão de link ou CPU |
| `SOFTWARE_BUG` | Bug de Firmware / Software | Falha conhecida após atualização |
| `HUMAN_ERROR` | Erro Operacional | Alteração indevida em janela ou configuração |
| `UPSTREAM_PROVIDER` | Terceiros / Upstream / PTT | Indisponibilidade em operadora de trânsito ou transporte |
| `WEATHER` | Intempéries / Clima | Temporal, raio, vendaval, alagamento |
| `OTHER` | Outro | Descrito em `rootCauseDetail` |

### 3.4 Relatórios em Duas Versões
- **Versão Técnica (Interna):** detalhamento de causa, interfaces/equipamentos, medições, logs relevantes e lições aprendidas.
- **Versão Executiva (Cliente Final):** linguagem clara, profissional e empática, **sem expor IPs internos, senhas, nomes internos de POPs sensíveis ou dados de outros clientes**.

### 3.5 Plano de Ação (Corretivas & Preventivas)
- **Corretivas:** o que foi feito para restabelecer o serviço.
- **Preventivas:** o que será feito para evitar recorrência (com responsável, prazo e status: `PENDING`, `IN_PROGRESS`, `DONE`, `CANCELLED`).

### 3.6 Anexos / Evidências
- Upload validado por tipo MIME e tamanho (imagens PNG/JPG de campo, prints de gráficos Zabbix/Monsta, logs `.txt`/`.log`, laudos `.pdf`), limite padrão de **10 MB por arquivo**.
- Armazenamento inicial em diretório local isolado por `organizationId` (com interface `StorageAdapter` pronta para migrar a S3/MinIO em produção).

---

## 4. Integração com o Mapa e Monitoramento

Ao visualizar um **Recurso** no mapa ou um **Evento (`MonitoringEvent`)** na lista de alertas, o usuário dispõe da ação **"Abrir RFO deste incidente"**, que:
1. Cria um rascunho já pré-preenchido com `sourceEventId`, título sugerido, severidade, horário de detecção (`startedAt`) e horário de normalização (`resolvedAt`, se já recuperado).
2. Vincula automaticamente o `Resource` e o `Pop` afetados.
3. Insere o primeiro item na timeline com o resumo do alerta recebido do Zabbix/Monsta/The Dude/Local.

---

## 5. Assistência de IA Integrada ao RFO

Reutiliza o gateway Multi-LLM do [Documento 03](./03-modulo-ia-multillm.md) (o usuário escolhe se usa a chave da Empresa ou a própria chave pessoal):

| Ação de IA | Entrada | Saída |
|---|---|---|
| **Gerar rascunho automático** | Notas rápidas digitadas pelo plantonista + timeline + ativos + payload do alerta | Preenche título sugerido, resumo de impacto, detalhe de causa raiz e versão técnica inicial |
| **Gerar Versão Executiva (Cliente)** | Dados estruturados + versão técnica do RFO | Texto formal, objetivo e seguro para enviar ao cliente (sem IPs/detalhes internos sensíveis) |
| **Checklist de revisão inteligente** | RFO completo antes de enviar para aprovação | Aponta inconsistências (ex: horário de recuperação antes da detecção, causa raiz vaga, ausência de ação preventiva, jargão técnico na versão cliente) |
| **Resumo curto (WhatsApp / Telegram)** | Dados principais do RFO | Mensagem compacta com emojis moderados e formatação `*negrito*` pronta para copiar com 1 toque |

> [!IMPORTANT]
> A IA **nunca sobrescreve** automaticamente o conteúdo aprovado sem confirmação: a interface exibe uma prévia lado a lado (ou modal no mobile) para o analista aceitar, ajustar ou descartar o texto gerado.

---

## 6. Exportação e Compartilhamento

- **PDF Padronizado:** cabeçalho com logo da empresa, protocolo, severidade, tabela de ativos/POPs afetados, métricas (início, fim, duração, MTTR), timeline visual, causa raiz, relatório (escolha entre **Técnico** ou **Executivo** na hora de exportar) e plano de ações preventivas.
- **Markdown:** cópia/download para documentação interna (Wiki, Notion, Confluence).
- **Texto formatado para WhatsApp / E-mail:** botão **"Copiar Resumo"** de 1 clique (pensado especialmente para uso no celular em plantão).

---

## 7. Endpoints Principais do Módulo

| Método | Rota | Descrição | Acesso |
|---|---|---|---|
| `GET` | `/api/v1/rfos` | Lista paginada com filtros (status, severidade, causa raiz, período, busca) | Auth (`VIEWER` só `PUBLISHED`) |
| `POST` | `/api/v1/rfos` | Cria RFO (manual ou a partir de `sourceEventId`) | Auth (exceto `VIEWER`) |
| `GET` | `/api/v1/rfos/:id` | Detalhe completo (timeline, ações, recursos, anexos) | Auth (`VIEWER` só `PUBLISHED`) |
| `PATCH` | `/api/v1/rfos/:id` | Atualiza campos do RFO | Auth (exceto `VIEWER`) |
| `DELETE` | `/api/v1/rfos/:id` | Soft delete de rascunho | Regras RBAC |
| `POST` | `/api/v1/rfos/:id/transition` | Avança/retorna estado (`IN_REVIEW`, `APPROVED`, `PUBLISHED`, `DRAFT`) | Conforme RBAC |
| `POST/PATCH/DELETE` | `/api/v1/rfos/:id/timeline` | Gerencia eventos da linha do tempo | Auth (exceto `VIEWER`) |
| `POST/PATCH/DELETE` | `/api/v1/rfos/:id/actions` | Gerencia ações corretivas/preventivas | Auth (exceto `VIEWER`) |
| `POST/DELETE` | `/api/v1/rfos/:id/attachments` | Upload/remoção de anexos | Auth (exceto `VIEWER`) |
| `GET` | `/api/v1/rfos/:id/attachments/:attId/download` | Download autenticado validando tenant | Auth |
| `POST` | `/api/v1/rfos/:id/ai/draft` | Gera rascunho com IA (retorna prévia) | Auth (exceto `VIEWER`) |
| `POST` | `/api/v1/rfos/:id/ai/executive` | Gera versão executiva para cliente | Auth (exceto `VIEWER`) |
| `POST` | `/api/v1/rfos/:id/ai/review` | Executa checklist de revisão inteligente | Auth (exceto `VIEWER`) |
| `GET` | `/api/v1/rfos/:id/export/pdf?variant=executive|technical` | Gera PDF formatado | Auth |
| `GET` | `/api/v1/rfos/:id/export/text?format=whatsapp|markdown` | Gera texto pronto para cópia | Auth |
