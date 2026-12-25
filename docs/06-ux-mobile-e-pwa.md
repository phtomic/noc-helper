# 06 — UX, Responsividade Mobile e PWA

## 1. Princípios de Design para NOC

- **Dark Mode Nativo:** interfaces de NOC ficam abertas em monitores por longos turnos e também são consultadas de madrugada no celular. O tema escuro (contraste calibrado com superfícies grafite/azul-escuro, evitando preto absoluto estourado) é o padrão, com alternância opcional para **Light Mode**.
- **Semântica Visual de Status Consistente:** as mesmas cores e ícones se repetem em Dashboard, Mapa, Alertas e RFOs (`UP` verde, `DEGRADED` âmbar, `DOWN` vermelho, `MAINTENANCE` azul, `UNKNOWN` cinza), acompanhadas de texto/ícone para acessibilidade (daltonismo).
- **Mobile-First de Verdade:** não é apenas "encolher" a tela desktop. Fluxos críticos de plantão (ver quem caiu, rodar um ping rápido, perguntar à IA, copiar resumo de RFO para o WhatsApp) precisam funcionar confortavelmente com **uma mão** em telas de 360px–430px.
- **Áreas de Toque Confortáveis:** botões e itens clicáveis no mobile com altura mínima de `44px`.

---

## 2. Navegação Adaptativa

### Desktop (`>= 1024px`)
- **Sidebar lateral retrátil:** Dashboard, Mapa, Alertas, Diagnósticos, Assistente IA, RFOs, Integrações, Configurações.
- **Topbar compacta:**
  - **Seletor de Empresa (Tenant Switcher)** sempre visível quando o usuário participa de mais de uma empresa.
  - Indicador discreto de conexão em tempo real (SSE online/reconectando).
  - Contador de alertas críticos ativos.
  - Atalho de tema (Dark/Light) e menu do usuário.

### Mobile (`< 1024px`)
- **Header superior enxuto:** logo/nome da empresa ativa (tocável para trocar empresa) + badge de alertas críticos + botão menu/perfil.
- **Bottom Navigation fixa (5 itens principais):**
  1. `Início` (Dashboard)
  2. `Mapa`
  3. `Alertas`
  4. `IA`
  5. `Mais` (abre **Drawer** com RFOs, Diagnósticos, Integrações, Configurações e Logout)
- Respeita `safe-area-inset-bottom` para iPhones/Androids com barra de gestos.

---

## 3. Comportamento Responsivo Tela a Tela

| Tela | Desktop | Mobile (Celular) |
|---|---|---|
| **Dashboard** | Grade de KPIs (POPs/Recursos Online, Quedas Ativas, RFOs em aberto) + lista de eventos recentes + resumo de integrações | Cards KPI em grade 2×2 + feed vertical de alertas críticos com botão rápido de ACK |
| **Mapa** | Mapa em tela cheia + painel lateral retrátil de filtros + popover/painel lateral de detalhes do recurso | Mapa em tela cheia + botão flutuante de **Filtros** (abre sheet) + **Bottom Sheet** deslizável ao tocar em um POP/Recurso (sem depender de hover) |
| **Alertas / Eventos** | Tabela completa com filtros em barra horizontal e paginação | Lista em **cards compactos** (severidade, recurso, POP, duração, botões `ACK` e `Abrir RFO`) |
| **Diagnósticos** | Painel em 2 colunas (formulário + saída tipo terminal monospace) | Formulário em cima + resultado com scroll horizontal seguro e botão "Copiar saída" |
| **Assistente IA** | Lista de conversas à esquerda + área de chat + seletor de modelo (Empresa/Pessoal) no topo | Chat em tela cheia com histórico em drawer deslizante + barra de atalhos rápidos rolável horizontalmente acima do teclado |
| **Auxiliador de RFO** | Tabela de RFOs + editor em abas (Identificação, Timeline, Causa Raiz, Relatórios Técnico/Executivo, Ações, Anexos) com prévia | Cards de RFO + editor em etapas/abas empilhadas + barra fixa inferior com ações (`Salvar`, `Gerar IA`, `Copiar WhatsApp`) |
| **Integrações / Config** | Tabela de integrações + formulário em modal/página lateral com código copiável (script RouterOS) | Cards de status da integração + formulários em coluna única + botão "Copiar Script" em 1 toque |

---

## 4. Especificação PWA (Progressive Web App)

Implementado via `vite-plugin-pwa`:
- **`manifest.webmanifest`:** nome, nome curto (`NOC Hub`), `display: "standalone"`, `orientation: "portrait-primary"` (mas permitindo paisagem no mapa/desktop), `theme_color` e `background_color` compatíveis com o Dark Mode.
- **Ícones:** `192x192`, `512x512` e ícone `maskable` para instalação limpa no Android e iOS.
- **Cache estratégico (Service Worker):**
  - Cache de **assets estáticos** (shell da aplicação, CSS, JS, ícones) para carregamento instantâneo.
  - Chamadas `/api/v1/*` e `/events/stream` **sempre Network-Only** (evita exibir status de rede desatualizado em cache!).
- **Aviso discreto de atualização:** quando uma nova versão do frontend for publicada, exibe toast "Nova versão disponível — Atualizar".
- **Base futura para Web Push:** a estrutura do Service Worker já facilita adicionar notificações push reais para alertas críticos em celulares na Fase 6+.
