# Documentação de Arquitetura e Implementação — Plataforma NOC Telecom

Documentação técnica completa da plataforma **NOC Hub (Multi-tenant)**, cobrindo arquitetura, regras de negócio, modelo de dados, integrações, deploy e roadmap.

## Índice de Documentos

| # | Documento | Conteúdo Principal | Status |
|---|---|---|---|
| 00 | [Visão Geral e Arquitetura](./00-visao-geral-e-arquitetura.md) | Objetivos, stack tecnológica, PostgreSQL vs MongoDB, estrutura de diretórios e padrões da API | Implementado |
| 01 | [Multi-tenancy e Autenticação](./01-multitenancy-e-autenticacao.md) | Isolamento por empresa (`Organization`), RBAC, JWT + Refresh Token rotativo, `AES-256-GCM` e auditoria | Implementado |
| 02 | [Modelo de Dados](./02-modelo-de-dados.md) | Diagrama ER e especificação dos modelos Prisma (Auth, IA, POPs/Monitoramento, RFO e base futura de Rede Virtual) | Implementado |
| 03 | [Módulo de IA Multi-LLM](./03-modulo-ia-multillm.md) | Proxy seguro no backend, adaptadores (OpenAI, Anthropic, Gemini, OpenAI-Compatible, Ollama), chaves Empresa e Pessoal | Implementado |
| 04 | [Módulo Auxiliador de RFO](./04-modulo-rfo.md) | Ciclo de vida (`DRAFT` → `PUBLISHED`), protocolo por empresa, timeline/MTTR, IA integrada e exportação PDF/WhatsApp | Implementado |
| 05 | [Rede, Mapa e Integrações](./05-modulo-rede-mapa-e-integracoes.md) | Mapa físico de POPs/Recursos, conectores Zabbix, Monsta e The Dude, monitoramento local e visão futura de Rede Virtual | Implementado |
| 06 | [UX, Mobile e PWA](./06-ux-mobile-e-pwa.md) | Dark Mode nativo, navegação adaptativa Desktop/Mobile, bottom sheet no mapa e especificação PWA | Implementado |
| 07 | [Roadmap Incremental](./07-roadmap-incremental.md) | Plano em 6 fases incrementais com entregáveis e critérios de aceite | Fases 1–6 concluídas |
| 08 | [Deploy em Produção](./08-deploy-producao.md) | Checklist `.env`, migrations PostgreSQL, `systemd`, Nginx/Caddy com HTTPS + SSE e próximos passos pós-v1.0 | Pronto para uso |

## Status das Fases

- [x] **Fase 1** — Fundação, Multi-tenant e Autenticação (`Argon2id` nativo Node 24, JWT + Refresh rotativo, RBAC, Convites, Auditoria)
- [x] **Fase 2** — Assistente de IA Multi-LLM (OpenAI, Anthropic, Gemini, OpenAI-Compatible, Ollama, chaves Empresa/Pessoal, streaming SSE)
- [x] **Fase 3** — Mapa Leaflet, POPs, Recursos, Monitoramento Local (ICMP/TCP/HTTP), SSE e Diagnósticos (+ Calculadora CIDR)
- [x] **Fase 4** — Integrações Zabbix, Monsta e MikroTik The Dude (+ gerador de script RouterOS `/tool fetch`, importação CSV e fila de descobertas)
- [x] **Fase 5** — Auxiliador de RFO Integrado (timeline/MTTR, IA rascunho/executiva/revisão, anexos, PDF `pdfkit`, WhatsApp/Markdown)
- [x] **Fase 6** — Polimento, PWA instalável, Code-Splitting, Testes de Segurança e Guia de Deploy
- [ ] **Pós-v1.0 (Futuro)** — Rede Virtual (tráfego real por enlace via SNMP/NetFlow/BGP), 2FA TOTP, Web Push e importação KML/GeoJSON
