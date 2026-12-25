# 05 — Módulo de Rede, Mapa e Integrações de Monitoramento

## 1. Conceito na v1: Monitoria Posicionada no Mapa

Nesta primeira versão, o mapa **não** exige desenho manual de rotas de fibra nem importação KML/KMZ/GeoJSON. O foco é operacional e direto:
1. A empresa cadastra seus **POPs** (pontos físicos com latitude/longitude).
2. Cada **Recurso** monitorado (roteador, OLT, switch, rádio, firewall, servidor, nobreak/UPS, endpoint) é vinculado a um POP (herdando sua coordenada) ou recebe coordenada geográfica própria.
3. Cada Recurso aponta para uma **fonte de monitoria**:
   - Uma integração externa configurada (**Zabbix**, **Monsta** ou **MikroTik The Dude**), **ou**
   - O **Monitoramento Local** integrado (para stacks menores).
4. O mapa exibe em tempo real o status físico de cada ponto e recurso via SSE (`UP`, `DEGRADED`, `DOWN`, `MAINTENANCE`, `UNKNOWN`), com agrupamento inteligente (clustering) quando há vários equipamentos no mesmo POP.

### Experiência Interativa no Mapa
- **Camadas cartográficas:** mapa escuro (padrão NOC via Carto Dark Matter), OpenStreetMap claro e satélite (quando desejado).
- **Cores e ícones padronizados por status:**
  - `UP` (verde) | `DEGRADED` (âmbar) | `DOWN` (vermelho pulsante) | `MAINTENANCE` (azul) | `UNKNOWN` (cinza).
- **Filtros rápidos:** status, POP/cidade, tipo de equipamento e fonte de monitoria (Zabbix / Monsta / The Dude / Local).
- **Ao clicar/tocar em um POP ou Recurso:**
  - Exibe status atual, latência/perda (quando disponível), duração da queda atual, últimos eventos.
  - Ações rápidas: **Testar agora (Ping/TCP/DNS)**, **Perguntar à IA**, **Abrir RFO deste incidente**, **Colocar em manutenção**.

---

## 2. Arquitetura de Conectores Plugáveis

O módulo `integrations/` define uma interface comum (`MonitoringConnector`) para que todas as ferramentas alimentem o mesmo modelo normalizado (`NetworkResource` + `MonitoringEvent`), mantendo o restante da plataforma (Mapa, Alertas, IA, RFO) completamente agnóstico à origem.

```mermaid
flowchart LR
    subgraph Sources["Fontes de Monitoramento"]
        ZBX["Zabbix (JSON-RPC + Webhook)"]
        MST["Monsta (Webhook + REST API)"]
        DUDE["MikroTik The Dude (Webhook Push)"]
        LOC["Sondas Locais (ICMP/TCP/HTTP)"]
    end

    subgraph Backend["Módulo Integrations / Network"]
        Norm["Normalizador de Eventos e Status"]
        Map["Mapa de Vinculação (externalHostId ↔ Resource)"]
    end

    DB[("PostgreSQL (Resources, Events, Metrics)")]
    SSE["SSE Hub → Mapa & Alertas em Tempo Real"]

    ZBX --> Norm
    MST --> Norm
    DUDE --> Norm
    LOC --> Norm
    Norm --> Map
    Map --> DB
    DB --> SSE
```

### Gestão via Interface Web (por Empresa)
Na tela **Integrações**, `OWNER`/`ADMIN` pode:
- Adicionar uma ou mais instâncias de **Zabbix**, **Monsta** e **The Dude** (ex: 2 servidores Zabbix diferentes ou 3 roteadores The Dude em regionais distintas).
- Salvar credenciais cifradas (`AES-256-GCM`).
- Clicar em **"Testar Conexão"** (validação real antes de ativar).
- Copiar a **URL de Webhook única** (com botão de rotacionar token).
- Mapear **hosts não vinculados** (fila de *Unmapped Hosts/Events*) para um Recurso/POP existente ou criar o Recurso com 1 clique já posicionado no mapa.

---

## 3. Detalhamento de Cada Integração

### 3.1 Zabbix
- **Protocolo principal:** API **JSON-RPC 2.0** (`{baseUrl}/api_jsonrpc.php`).
- **Autenticação:** suporte a **API Token** (Zabbix 5.4+/6.x/7.x — recomendado) via header `Authorization: Bearer` ou `user.login` (compatibilidade com versões anteriores).
- **Operações de Polling / Sync:**
  - `host.get` → importa lista de hosts (ID, nome, host, IPs/interfaces, grupos, status) para vinculação com `NetworkResource`.
  - `problem.get` + `trigger.get` → sincroniza problemas ativos e severidades (normalizadas para `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO`).
- **Suporte complementar via Webhook (Media Type):**
  - Endpoint `POST /api/v1/webhooks/zabbix/:token` para recebimento instantâneo de alertas/recuperações sem esperar o ciclo de polling.
  - A UI disponibilizará um snippet JavaScript pronto de *Media Type* do Zabbix para facilitar a configuração.

### 3.2 Monsta
- **Estratégia híbrida (Webhook + REST API configurável):**
  1. **Webhook Push (imediato):** endpoint dedicado `POST /api/v1/webhooks/monsta/:token` capaz de receber payloads JSON de alerta/recuperação disparados pelas ações/webhooks do Monsta. Inclui **mapeador flexível de campos** em `configJson` (para adaptar nomes de campos caso variem entre versões/módulos do Monsta) e grava `rawPayloadJson` para depuração rápida na UI.
  2. **Conector REST API / Polling (opcional):** configurado com `baseUrl`, token de autenticação e endpoints/paths parametrizáveis em `configJson`, permitindo sincronização periódica de ativos/status quando habilitado na instância Monsta.

> [!NOTE]
> **Ponto de validação antes da Fase 4:** Antes de implementar o conector REST específico do Monsta, será necessário confirmar a **versão do Monsta**, o formato exato dos **endpoints/autenticação da API** e um **exemplo real de payload de webhook** da sua instância (obtido na documentação oficial `docs.monsta.com.br` ou capturado de um alerta de teste).

### 3.3 MikroTik The Dude
- **Limitação técnica real no RouterOS v7:** o pacote *The Dude Server* **não expõe API REST nem comandos CLI nativos** (`/rest/dude/...` não existe) para consultar dispositivos, serviços ou outages diretamente. Seu banco interno é um SQLite fechado manipulado pelo protocolo binário proprietário do cliente Dude.
- **Estratégia arquitetural adotada (conforme padrão de mercado):**
  1. **Webhook Push nativo (`POST /api/v1/webhooks/dude/:token`):** recebe eventos de queda (`down`), recuperação (`up`) e instabilidade disparados pelas **Notifications** do The Dude.
  2. **Gerador automático de script RouterOS na UI:** dentro da tela da integração The Dude, o sistema gera prontamente o script `/tool fetch` (com a URL única e o token daquela empresa, já escapado corretamente) para o administrador apenas copiar e colar em *Dude → Notifications → Execute on Server*.
     ```routeros
     # Exemplo ilustrativo gerado pela interface:
     /tool fetch http-method=post http-header-field="Content-Type:application/json" \
       url="https://SUA-API/api/v1/webhooks/dude/SEU_TOKEN" \
       http-data="{\"device\":\"[Device.Name]\",\"ip\":\"[Device.FirstAddress]\",\"service\":\"[Service.Name]\",\"status\":\"[Service.Status]\",\"problem\":\"[Service.ProblemDescription]\",\"time\":\"[TimeAndDate]\"}" \
       keep-result=no
     ```
  3. **Cadastro e Importação CSV de dispositivos:** permite vincular rapidamente a lista de equipamentos do The Dude aos POPs/Recursos no mapa; além disso, se chegar um webhook de um `device` ainda não cadastrado, ele aparece automaticamente na aba **"Dispositivos não vinculados"** para associação em 1 clique.

### 3.4 Monitoramento Local (Stacks Menores)
Ideal para provedores menores, escritórios ou POPs de laboratório que não usam Zabbix/Monsta/Dude:
- Motor/scheduler assíncrono embutido no backend (com controle de concorrência para não sobrecarregar CPU/rede).
- Tipos de sonda em `LocalMonitorRule`:
  - **`ICMP` (Ping):** envia pacote(s) e mede `latencyMs` + `packetLossPct`. *(Requer atenção a permissões de socket ICMP em containers Linux, ex: `NET_RAW` ou fallback configurável para TCP/HTTP).*
  - **`TCP` (Porta):** mede tempo de handshake TCP em portas críticas (ex: `8728` API MikroTik, `22` SSH, `179` BGP, `443` gerência).
  - **`HTTP/HTTPS`:** valida disponibilidade, código HTTP esperado e tempo de resposta.
- **Anti-flapping:** só altera para `DOWN` e gera `MonitoringEvent` após `failureThreshold` falhas consecutivas (padrão: 2).
- **Retenção de histórico:** armazena amostras em `ResourceMetricSample` para exibir gráficos simples de latência/perda na gaveta do recurso.

---

## 4. Ferramentas de Diagnóstico sob Demanda

Executadas a partir do backend (úteis inclusive pelo celular em campo, usando a conectividade do servidor NOC):

| Ferramenta | Descrição | Segurança / Restrições |
|---|---|---|
| **Ping (ICMP)** | Latência mín/méd/máx e perda (1 a 10 pacotes) | `execFile` sem shell, validação estrita de IP/hostname |
| **Traceroute / MTR** | Mapeia saltos até o destino | `execFile` sem shell, timeout máximo (ex: 15s) |
| **Lookup DNS** | Registros `A`, `AAAA`, `CNAME`, `MX`, `TXT`, `PTR`, `NS` | Módulo nativo `dns/promises` do Node.js |
| **Teste de Porta TCP** | Verifica se porta responde e tempo de abertura | Bloqueio opcional a ranges sensíveis + timeout curto |
| **Consulta IP / ASN / BGP** | Busca informações públicas via **RDAP / RIPEstat API** | Cache curto para evitar rate limit externo |
| **Calculadora CIDR (IPv4/IPv6)** | Rede, broadcast, máscara, faixa útil e divisão de sub-redes | Cálculo 100% local (sem chamadas externas) |

---

## 5. Visão Futura: "Rede Virtual" e Fluxo de Tráfego Real

> [!IMPORTANT]
> **Esta seção não faz parte da v1**, mas documenta como a arquitetura atual já deixa o caminho preparado para a evolução solicitada.

Quando a fase de **Rede Virtual** for iniciada, os `POPs` e `NetworkResource`s já cadastrados e monitorados serão conectados via entidade `NetworkLink` (definida preliminarmente no [Documento 02](./02-modelo-de-dados.md)):
1. **Topologia Física x Lógica:** vínculos entre interfaces específicas de roteadores/switches/OLTs (com capacidade nominal em Mbps/Gbps e tecnologia).
2. **Ingestão de Tráfego Real:**
   - Contadores de tráfego por interface via **Zabbix / Monsta / SNMP** (taxa In/Out em bps, % de saturação, erros/descartes).
   - Opcionalmente coletores **NetFlow v5/v9 / IPFIX / sFlow** ou consulta a tabelas **BGP/OSPF** para identificar o caminho efetivo do tráfego entre POPs, trânsitos e PTTs/IX.
3. **Visualização Dinâmica no Mapa:** setas/linhas coloridas por utilização, detecção visual de congestionamento e rastreio do "por onde o tráfego está saindo" em caso de queda ou desvio de rota.
4. **Evolução de Banco:** ativação opcional de **TimescaleDB** (séries temporais de alto volume) e **PostGIS** (rotas geográficas reais) no próprio PostgreSQL 16.

---

## 6. Endpoints Principais do Módulo

| Método | Rota | Descrição | Acesso |
|---|---|---|---|
| `GET/POST/PATCH/DELETE` | `/api/v1/network/pops` | CRUD de POPs físicos | Leitura: todos / Escrita: `N2+` |
| `GET/POST/PATCH/DELETE` | `/api/v1/network/resources` | CRUD de Recursos e coordenadas | Leitura: todos / Escrita: `N2+` |
| `GET` | `/api/v1/network/map` | Payload otimizado para renderização do mapa (POPs + Recursos + status) | Auth |
| `POST` | `/api/v1/network/resources/:id/maintenance` | Ativa/desativa modo manutenção | `N2+` |
| `GET/POST/PATCH/DELETE` | `/api/v1/network/local-rules` | Regras de monitoramento local | Leitura: todos / Escrita: `N2+` |
| `GET` | `/api/v1/network/resources/:id/metrics` | Séries de latência/perda para gráfico | Auth |
| `GET` | `/api/v1/monitoring/events` | Lista eventos/alertas (ativos, reconhecidos, resolvidos) | Auth |
| `POST` | `/api/v1/monitoring/events/:id/ack` | Reconhece (ACK) alerta | `N1+` |
| `GET/POST/PATCH/DELETE` | `/api/v1/integrations` | Configura Zabbix, Monsta e The Dude | `OWNER`/`ADMIN` |
| `POST` | `/api/v1/integrations/:id/test` | Testa conexão com API externa | `OWNER`/`ADMIN` |
| `POST` | `/api/v1/integrations/:id/sync` | Força sincronização imediata (Zabbix/Monsta) | `OWNER`/`ADMIN` |
| `POST` | `/api/v1/integrations/:id/rotate-webhook` | Rotaciona token do webhook | `OWNER`/`ADMIN` |
| `GET` | `/api/v1/integrations/:id/dude-script` | Gera script RouterOS `/tool fetch` pronto | `OWNER`/`ADMIN` |
| `POST` | `/api/v1/webhooks/:provider/:token` | Recebe push de `zabbix`, `monsta` ou `dude` | Token Webhook |
| `POST` | `/api/v1/network/diagnostics/:tool` | Executa `ping`, `traceroute`, `dns`, `tcp`, `rdap` | `N1+` |
| `GET` | `/api/v1/events/stream` | Canal **SSE** de status e alertas em tempo real | Auth |
