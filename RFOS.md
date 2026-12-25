RELATÓRIO DE FALHA OPERACIONAL (RFO)Empresa: Centralnet Telecomunicações LTDA ID: INC-20261117-SGP (Protocolo TSMX: 261117091000) Severidade: Crítica (P1) Período: 17/11/2026 — 07:47 às 08:20 (Definitiva pendente) Status: Mitigado / Operacional sob risco crítico

1. RESUMO DO INCIDENTE Indisponibilidade crítica do ERP/BSS (SGP) e do FreeRADIUS em 17/11/2026 (a partir das 07:47), com erros HTTP 500/502 Bad Gateway e queda em cascata de integrações (app do assinante, webhooks bancários e APIs). O evento ocorreu pelo esgotamento de 100% da partição /var do servidor local. A tratativa inicial foi retardada pela ausência de plantão do fornecedor antes das 08:00, sendo mitigada de forma paliativa às 08:20 após expurgo de logs, mantendo alerta crítico pela ocupação residual de 97%.

2. INFRAESTRUTURA AFETADA

- Transporte / Backbone: Preservado (sem impacto óptico ou de trânsito).

- Servidor Local SGP: Host com 32 GB de RAM; partição /var de 157 GB atingiu 100% de uso.

- Serviços Centrais e Integrações:
  - PostgreSQL (~118 GB em /var): dbsgp (106 GB — destaque para admcore_graficotrafego com 73 GB [~70%], RADIUS radacct com ~11 GB, netcore_onuhistory com 9,4 GB e admcore_history com 2,8 GB), base legada backup_dbsgp_20260321111858 (7,6 GB) e dbfinanceiro (4 GB).

  - Aplicação SGP, FreeRADIUS e APIs: Indisponibilidade total do sistema web, autenticação PPPoE/IPoE de novos acessos, aplicativo do cliente e webhooks bancários.

- Acesso / GPON: Camada física preservada; impacto restrito à autenticação lógica.

3. CAUSA RAIZ Esgotamento total de disco (100%) na partição /var (157 GB) onde reside o PGDATA do PostgreSQL, agravado pelo acúmulo histórico da tabela admcore_graficotrafego (73 GB) e da base de backup local de março/2026 (7,6 GB). Sem blocos livres para escrita de WAL/transactions, o SGBD interrompeu a operação, derrubando SGP, FreeRADIUS e integrações.

4. CRONOLOGIA & ANÁLISE DE ATENDIMENTO

- 07:47 a 08:04 (Falta de Plantão P1): Falha detectada e chamado aberto na TSMX às 07:47. O atendimento automático bloqueou o escalonamento por estar fora do expediente (08h–18h) e encerrou o chat às 08:04, gerando 18 min sem tratativa externa.

- 08:05 a 08:17 (Reabertura): Novo chamado aberto às 08:05 (Prot. 261117091000), aguardando 12 min em fila.

- 08:17 a 08:20 (Eficiência Técnica): Ao assumir, o analista José (TSMX) resolveu o incidente em apenas 3 min: diagnosticou /var em 100%, apagou ~3,5 GB de logs antigos e reiniciou PostgreSQL, SGP e FreeRADIUS, normalizando sistema e integrações às 08:20.

- 08:53 a 09:14 (Volumetria): Analista Felipe Fernandes detalhou o consumo por tabela e recomendou expansão para no mínimo 250 GB.

5. AÇÕES EXECUTADAS & MITIGAÇÕES

- Executadas: Expurgo de ~3,5 GB de logs em /var e reinicialização controlada da stack PostgreSQL/SGP/FreeRADIUS com validação das APIs e webhooks.

- Plano de Ação Pendente:
  - Armazenamento (Crítico — 97% em uso): Agendar janela emergencial para expandir o volume para no mínimo 250 GB ou migrar o PGDATA (avaliando /usr/local/sgp com ~78 GB livres como alternativa intermediária).

  - Saneamento de Banco: Avaliar internamente a exclusão da base backup_dbsgp_20260321111858 (7,6 GB) e expurgo/retenção de admcore_graficotrafego (73 GB) para liberar ~80 GB imediatos.
    RELATÓRIO DE FALHA OPERACIONAL (RFO)

Empresa: Centralnet Telecomunicações LTDA

ID do Incidente: INC-20261104-MIMOSO

Severidade: Alta (P2)

Período: 04/11/2026 11:40 às 05/11/2026 11:00 (Normalização Parcial)

Status: Parcialmente Normalizado (Rede de distribuição e acesso central restabelecidos; pendência em 2 acessos drop de assinantes)

1. RESUMO DO INCIDENTE

Interrupção do fornecimento de energia elétrica CA no rack/gabinete de distribuição do POP Mimoso decorrente de intervenção física de concessionária de energia elétrica externa durante substituição de postes, resultando em desligamento por dying gasp dos equipamentos ativos e indisponibilidade de enlace. Cabos troncos ASU e infraestrutura óptica de transporte permaneceram intactos. O restabelecimento da alimentação elétrica do POP ocorreu na manhã de 05/11, restando pendente a emenda de 2 cabos drop de clientes finais com OSs abertas.

2. INFRAESTRUTURA AFETADA

- Transporte / Backbone: Preservado. Enlace óptico de subida (uplink) e cabos ASU íntegros, sem atenuação ou rompimento de fibras.

- Entrada de POP / Racks: Entrada de energia CA do POP Mimoso seccionada; banco de no-break/alimentação do rack descarregado após término da autonomia.

- Acesso / GPON:
  - Ativos: Equipamentos centrais/ONUs de terminação do POP offline por ausência de tensão CA.

  - PONs Afetadas: 100% das PONs do rack Mimoso impactadas durante o período de desenergização; 100% restabelecidas após o retorno elétrico.

  - CTOs e Distribuição Externa: Redes de distribuição óptica preservadas. Registrado rompimento mecânico em 2 cabos drop de derivação de clientes na área adjacente à substituição dos postes.

  - Zona Afetada: Assinantes da localidade de Mimoso.

3. CAUSA RAIZ

Interrupção externa causada por equipe operacional a serviço da concessionária de energia (Celpe/Neoenergia) durante procedimento mecânico de troca de postes e remanejamento de condutores elétricos na região de Mimoso. A manobra seccionou a linha de alimentação secundária exclusiva do rack da Centralnet e rompeu 2 cabos drop de clientes adjacentes. Não houve registro de abalroamento em cabos ASU de transporte.

4. CRONOLOGIA DOS FATOS

- 04/11/2026 11:40: Alarmes de telemetria registram eventos de dying gasp na terminação do POP Mimoso. NOC inicia triagem por suspeita de blecaute na rede elétrica regional.

- 04/11/2026 14:00: Vistoria remota/apoio local constata que a rede pública de energia do entorno estava operante, isolando o problema à entrada CA do rack/padrão do POP. Confirmada atuação de empreiteira da concessionária de energia operando substituição de postes no local.

- 04/11/2026 14:15: Impossibilidade de deslocamento imediato de equipe própria de infraestrutura devido à retenção do contingente técnico em contingência crítica no incidente do POP João Alfredo.

- 05/11/2026 08:00: Deslocamento da equipe de infraestrutura para atendimento prioritário no POP Mimoso.

- 05/11/2026 11:00: Recomposição da entrada de energia CA do rack concluída. Equipamentos inicializados e tráfego óptico normalizado em todas as PONs ativas.

- 05/11/2026 11:50: Inspeção física pós-ativação identifica 2 cabos drop residenciais rompidos pela intervenção nos postes. Abertura das Ordens de Serviço (OS) individuais no sistema de gestão técnica.

5. AÇÕES EXECUTADAS & MITIGAÇÕES

- Técnicas:
  - Reconstrução da terminação do ramal elétrico de baixa tensão e reconexão ao padrão/disjuntor de proteção do rack do POP Mimoso.

  - Verificação de níveis de tensão de entrada (Vca), recarga do sistema de baterias e medição de sinal óptico nas portas do uplink/GPON (níveis de dBm dentro do range nominal de operação).

  - Triagem e abertura de OSs para o reparo dos 2 drops pendentes de atendimento pontual em campo.

- Administrativas:
  - Registro fotográfico dos danos causados pela equipe terceirizada da Celpe/Neoenergia para posterior notificação e apuração formal de responsabilidade por danos a ativos de rede.

  - Alocação das pendências de drop na fila de atendimento externo do NOC para execução
    RELATÓRIO DE FALHA OPERACIONAL (RFO)Centralnet Telecomunicações LTDA

ID: INC-20261019-JA-ENC

Severidade: Crítica (P1 — Transporte / POP / Acesso FTTH)

Período: 19/10/2026 a 29/10/2026 (Backbone ativado)

Status: Em andamento (Backbone e POP 100% | Reconstrução de PONs em fase final)

RESUMO DO INCIDENTE

Interrupção massiva de transporte e distribuição óptica no trecho João Alfredo <> Encruzilhada. O evento causou a perda do circuito de transporte (DTEL), destruição da rota de contingência, perda da entrada física do POP central de João Alfredo e danos severos em múltiplos ramais GPON em duas OLTs distintas.

INFRAESTRUTURA AFETADA

- Transporte / Backbone:
  - Enlace primário João Alfredo <> Encruzilhada

  - Circuito de transporte dedicado para a DTEL

  - Rota de redundância óptica (backup)

- POP Central (João Alfredo):
  - Cabo troncal de entrada cortado (reconstrução total da entrada)

- Rede FTTH — OLT João Alfredo:
  - PONs 0, 1, 2, 4, 5, 7 e 8: Redes destruídas no centro urbano (na PON 2, CTOs foram fisicamente arrancadas)

  - PON 6: Sítios/zona rural (preservada na rua, afetada apenas pela queda do POP)

- Rede FTTH — OLT Encruzilhada:
  - PON 3: Atingida fisicamente durante a passagem das equipes no trecho da Encruzilhada

CAUSA RAIZ

Intervenção externa predatória da empresa CADIC (terceirizada Neoenergia/Celpe). Mesmo com a rede da Centralnet homologada e dentro das normas, a terceirizada efetuou cortes indiscriminados no cabo tronco principal, na rota redundante, no cabo de entrada do POP e promoveu a remoção física de caixas de atendimento (CTOs).

CRONOLOGIA DOS FATOS

- 19/10: CADIC inicia cortes na Encruzilhada rompendo a fibra principal (que alimenta João Alfredo e atende a DTEL) e a PON 3 da OLT Encruzilhada. Redundância assumiu e foi cortada logo em seguida pela mesma empresa.

- 20 a 23/10: Monitoramento de campo e contenção. Ações ativas da CADIC impediram reparos seguros sem perda de novos materiais.

- 24/10: Concluído o relançamento da fibra principal no trecho intermunicipal.

- 26/10: CADIC retorna ao trecho e rompe novamente a fibra nova de 24/10. Equipes avançam para a área urbana de João Alfredo, cortam a entrada do POP e arrancam CTOs da PON 2, danificando as PONs 0 a 8 (exceto a 6).

- 27/10: CADIC encerra intervenções destrutivas na área. Mobilização total da equipe de infraestrutura para reconstrução integral da entrada do POP, fusões e relançamento de cabos.

- 29/10: Fusão e alinhamento do cabo tronco concluídos. Fibras principais ativadas (circuito DTEL e conectividade central restabelecidos).

- Em andamento: Reconstrução e ativação gradativa das PONs 0, 1, 2, 4, 5, 7 e 8 no centro, reparo da PON 3 (Encruzilhada) e reativação dos clientes da zona rural/sítios.

AÇÕES EXECUTADAS & MITIGAÇÕES

1. Reconstrução física completa da entrada do POP e organização de bandejas/DIOs.

2. Novo lançamento de backbone óptico intermunicipal e normalização de potência para o circuito da DTEL.

3. Recomposição de rota, substituição e refusão de CTOs arrancadas na PON 2.

4. Reparo físico do ramal da PON 3 na OLT Encruzilhada.

5. Catalogação de danos materiais e operacionais para suporte a medidas jurídicas contra a terceirizada.
   CENTRALNET TELECOMUNICAÇÕES LTDA
   RELATÓRIO DE FALHA OPERACIONAL (RFO)

- ID do Incidente: INC-20261218-001
- Identificadores de Indisponibilidade: IND-BB-001 (Transporte/P2P) | IND-POP-001 (POP/Equipamentos) | IND-ACC-001 (Acesso/PON)
- Severidade: Crítica (P1) — informado: Altíssima/Crítica
- Período: 18/12/2026 20:41 a 20/12/2026 09:00
- Duração Total Calculada: 36h19min
- Status: Normalizado

1. RESUMO DO INCIDENTE
   Indisponibilidade total no POP Rodrigo (Pesqueira), afetando o enlace P2P Pesqueira - Socorro - Rodrigo, o circuito de clientes, o POP OLT da região e todas as PONs. A falha teve início em 18/12/2026 às 20:41, com parada do switch do POP. Não houve rompimento óptico; a indisponibilidade foi causada por falta de energia elétrica decorrente de instalação mal feita da rede de energia, normalizada em 20/12/2026 às 09:00.

2. INFRAESTRUTURA AFETADA

- Região / Trecho: Pesqueira — POP Rodrigo; rota P2P Pesqueira - Socorro - Rodrigo.
- Backbone / Transporte: P2P Pesqueira - Socorro - Rodrigo afetado pela perda de alimentação no POP Rodrigo.
- POP e Equipamentos Centrais: POP Rodrigo — switch parado, EDD Rodrigo e equipamentos sem alimentação elétrica.
- Acesso / GPON: POP OLT da região — todas as PONs impactadas; circuito de clientes indisponível.

3. CAUSA RAIZ
   Falta de energia elétrica no POP Rodrigo devido a instalação mal feita da rede de energia, sem ocorrência de rompimento de fibra óptica.
4. CRONOLOGIA DOS FATOS

- 18/12/2026 (20:41): Início da indisponibilidade; switch do POP Rodrigo parou. Equipe em campo encontrava-se em atendimento de outro setor, sem possibilidade de deslocamento no mesmo dia.
- 19/12/2026: Sem disponibilidade de equipe para deslocamento ao POP Rodrigo.
- 20/12/2026 (08:15): Saída da equipe técnica a partir de Pesqueira em direção ao POP Rodrigo.
- 20/12/2026 (08:45): Identificação em campo de ausência de energia elétrica nos equipamentos e enlace/POP afetado (30 min após a saída).
- 20/12/2026 (09:00): Alimentação elétrica refeita e serviços normalizados (15 min após a identificação).

5. AÇÕES EXECUTADAS & MITIGAÇÕES

- Técnicas: Deslocamento da equipe a partir de Pesqueira (08:15), diagnóstico local com identificação da falha de energia (08:45), refazimento/restabelecimento da energia elétrica do POP Rodrigo e validação de normalização dos equipamentos e P2P (09:00).
- Administrativas/Operacionais: Sem registro de ações adicionais além da alocação de equipe após conclusão do atendimento anterior.
  CENTRALNET TELECOMUNICAÇÕES LTDA
  RELATÓRIO DE FALHA OPERACIONAL (RFO)

- ID do Incidente: INC-20261218-002
- Identificadores de Indisponibilidade: IND-BB-001 (Transporte/Rota Esmero - Pesqueira) | IND-ACC-001 (Acesso/PON 4)
- Severidade: Média (P3)
- Período: 18/12/2026 16:00 a 18/12/2026 22:34
- Duração Total Calculada: 6h34min
- Status: Normalizado

1. RESUMO DO INCIDENTE
   Rompimento de fibra óptica na rota Esmero - Pesqueira, na região de subida para Esmero, com impacto simultâneo sobre a passagem da PON 4 da OLT Esmero 1. O POP/EDD Esmero manteve-se operacional por contingência via STP com Mutuca. A falha iniciou-se em 18/12/2026 às 16:00 e foi normalizada às 22:34 do mesmo dia.

2. INFRAESTRUTURA AFETADA

- Região / Trecho: Rota Esmero - Pesqueira (região de subida para Esmero) e contingência com Mutuca.
- Backbone / Transporte: Fibra Esmero - Pesqueira rompida; comutação/continuidade operacional de Esmero mantida via STP com Mutuca.
- POP e Equipamentos Centrais: EDD Esmero (sem interrupção de conectividade por contingência STP).
- Acesso / GPON: OLT Esmero 1 — PON 4 impactada (demais PONs/elementos não informados).

3. CAUSA RAIZ
   Rompimento físico de fibra óptica na região de subida para Esmero (motivo não identificado), atingindo também a fibra de passagem da PON 4 da OLT Esmero 1.
4. CRONOLOGIA DOS FATOS

- 18/12/2026 (16:00): Início do evento na rota Esmero - Pesqueira; contingência STP com Mutuca mantém Esmero online.
- 18/12/2026 (18:30): Despacho/envio de equipe técnica para atendimento.
- 18/12/2026 (20:15): Identificação formal do rompimento na região de subida para Esmero e do impacto na PON 4 da OLT Esmero 1 (1h45min após o envio da equipe).
- 18/12/2026 (22:34): Reparo concluído e serviços normalizados (2h19min após a identificação).

5. AÇÕES EXECUTADAS & MITIGAÇÕES

- Técnicas: Manutenção de conectividade do EDD Esmero via STP com Mutuca, envio de equipe técnica (18:30), localização/diagnóstico do rompimento (20:15), recomposição óptica da rota Esmero - Pesqueira e da passagem da PON 4, e validação de normalização (22:34).
- Administrativas/Operacionais: Sem registro de medidas adicionais além do acionamento de campo e acompanhamento pelo NOC.
