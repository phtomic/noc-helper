-- Migration de dados: Importa os 5 RFOs históricos da Centralnet Telecomunicações LTDA
-- Origem: a:\Github\noc\RFOS.md
-- Idempotente: pode ser executada em banco existente ou em banco novo.

DO $$
DECLARE
  v_org_id UUID;
  v_user_id UUID;
  v_seq INT;
  v_rfo_id UUID;
BEGIN
  -- Localiza a empresa Centralnet (ou cria caso o banco ainda não a possua)
  SELECT id INTO v_org_id
  FROM "organizations"
  WHERE "name" ILIKE '%Centralnet%' OR "slug" = 'centralnet'
  ORDER BY "createdAt" ASC
  LIMIT 1;

  IF v_org_id IS NULL THEN
    v_org_id := gen_random_uuid();
    INSERT INTO "organizations" (
      "id", "name", "slug", "timezone", "rfoPrefix", "isActive", "createdAt", "updatedAt"
    ) VALUES (
      v_org_id,
      'Centralnet Telecomunicações LTDA',
      'centralnet',
      'America/Sao_Paulo',
      'RFO',
      true,
      NOW(),
      NOW()
    );
  END IF;

  -- Localiza o usuário autor (prioriza Super Admin)
  SELECT id INTO v_user_id
  FROM "users"
  ORDER BY "isSuperAdmin" DESC, "createdAt" ASC
  LIMIT 1;

  -- Em banco completamente vazio (sem usuários ainda), pula inserção sem falhar a migration
  IF v_user_id IS NULL THEN
    RAISE NOTICE 'Nenhum usuário encontrado em "users"; importação dos RFOs da Centralnet ignorada.';
    RETURN;
  END IF;

  -- Continua a numeração sequencial do ano de 2026 sem colidir com RFOs existentes
  SELECT COALESCE(MAX("sequenceNumber"), 0) INTO v_seq
  FROM "rfos"
  WHERE "organizationId" = v_org_id AND "sequenceYear" = 2026;

  -- ==========================================================================
  -- RFO 1: INC-20261117-SGP
  -- ==========================================================================
  IF NOT EXISTS (
    SELECT 1 FROM "rfos"
    WHERE "organizationId" = v_org_id AND "protocolNumber" = 'INC-20261117-SGP'
  ) THEN
    v_seq := v_seq + 1;
    v_rfo_id := gen_random_uuid();

    INSERT INTO "rfos" (
      "id", "organizationId", "protocolNumber", "sequenceYear", "sequenceNumber",
      "externalTicket", "title", "status", "severity",
      "rootCauseCategory", "rootCauseDetail", "impactSummary",
      "technicalReport", "executiveReport",
      "incidentStartedAt", "detectedAt", "resolvedAt",
      "durationMinutes", "mttrMinutes",
      "createdById", "createdAt", "updatedAt"
    ) VALUES (
      v_rfo_id,
      v_org_id,
      'INC-20261117-SGP',
      2026,
      v_seq,
      'TSMX-261117091000',
      'Indisponibilidade SGP e FreeRADIUS — Esgotamento da partição /var',
      'IN_REVIEW'::"RfoStatus",
      'CRITICAL'::"RfoSeverity",
      'HARDWARE_FAILURE'::"RfoRootCauseCategory",
      'Esgotamento total de disco (100%) na partição /var (157 GB) onde reside o PGDATA do PostgreSQL, agravado pelo acúmulo histórico da tabela admcore_graficotrafego (73 GB) e da base de backup local de março/2026 (7,6 GB). Sem blocos livres para escrita de WAL/transactions, o SGBD interrompeu a operação, derrubando SGP, FreeRADIUS e integrações.',
      'Indisponibilidade total do sistema web ERP/BSS (SGP), autenticação PPPoE/IPoE de novos acessos (FreeRADIUS), aplicativo do assinante e webhooks bancários entre 07:47 e 08:20 de 17/11/2026. Camada física GPON e backbone permaneceram preservados.',
      E'### Resumo do Incidente\nIndisponibilidade crítica do ERP/BSS (SGP) e do FreeRADIUS em 17/11/2026 (a partir das 07:47), com erros HTTP 500/502 Bad Gateway e queda em cascata de integrações (app do assinante, webhooks bancários e APIs). O evento ocorreu pelo esgotamento de 100% da partição /var do servidor local. A tratativa inicial foi retardada pela ausência de plantão do fornecedor antes das 08:00, sendo mitigada de forma paliativa às 08:20 após expurgo de logs, mantendo alerta crítico pela ocupação residual de 97%.\n\n### Infraestrutura Afetada\n- **Transporte / Backbone:** Preservado (sem impacto óptico ou de trânsito).\n- **Servidor Local SGP:** Host com 32 GB de RAM; partição `/var` de 157 GB atingiu 100% de uso.\n- **PostgreSQL (~118 GB em `/var`):** `dbsgp` (106 GB — destaque para `admcore_graficotrafego` com 73 GB [~70%], RADIUS `radacct` com ~11 GB, `netcore_onuhistory` com 9,4 GB e `admcore_history` com 2,8 GB), base legada `backup_dbsgp_20260321111858` (7,6 GB) e `dbfinanceiro` (4 GB).\n- **Aplicação SGP, FreeRADIUS e APIs:** Indisponibilidade total do sistema web, autenticação PPPoE/IPoE de novos acessos, aplicativo do cliente e webhooks bancários.\n- **Acesso / GPON:** Camada física preservada; impacto restrito à autenticação lógica.\n\n### Status Atual\nMitigado / Operacional sob risco crítico (ocupação residual de 97% em `/var`, solução definitiva pendente).',
      E'Informamos que em 17/11/2026, entre 07:47 e 08:20, houve uma indisponibilidade temporária em nossos sistemas de atendimento, aplicativo do assinante e serviços de autenticação de novos acessos, ocasionada por esgotamento de capacidade de armazenamento no servidor de gestão.\n\nNossa infraestrutura de fibra óptica e backbone permaneceu plenamente operacional durante todo o período. A equipe técnica atuou com o fornecedor especializado para liberar espaço em disco e restabelecer os serviços de forma segura.\n\nComo medida definitiva, já está em planejamento a ampliação de capacidade e rotina de saneamento de histórico para evitar novas ocorrências.',
      '2026-11-17T07:47:00-03:00'::timestamptz,
      '2026-11-17T07:47:00-03:00'::timestamptz,
      '2026-11-17T08:20:00-03:00'::timestamptz,
      33,
      33,
      v_user_id,
      NOW(),
      NOW()
    );

    INSERT INTO "rfo_resources" ("id", "rfoId", "label") VALUES
      (gen_random_uuid(), v_rfo_id, 'Servidor Local SGP (32 GB RAM / /var 157 GB)'),
      (gen_random_uuid(), v_rfo_id, 'PostgreSQL — dbsgp / dbfinanceiro / backup legado'),
      (gen_random_uuid(), v_rfo_id, 'Aplicação SGP, FreeRADIUS, App Assinante e Webhooks Bancários');

    INSERT INTO "rfo_timeline_events" ("id", "rfoId", "occurredAt", "eventType", "description", "authorId", "createdAt") VALUES
      (gen_random_uuid(), v_rfo_id, '2026-11-17T07:47:00-03:00'::timestamptz, 'DETECTION'::"RfoTimelineEventType", 'Falha detectada e chamado aberto na TSMX às 07:47. Atendimento automático bloqueou o escalonamento por estar fora do expediente (08h–18h).', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-11-17T08:04:00-03:00'::timestamptz, 'NOTE'::"RfoTimelineEventType", 'Chat encerrado automaticamente pela TSMX às 08:04, totalizando 18 min sem tratativa externa (lacuna de plantão P1).', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-11-17T08:05:00-03:00'::timestamptz, 'NOTIFICATION'::"RfoTimelineEventType", 'Novo chamado aberto às 08:05 (Protocolo TSMX: 261117091000), aguardando 12 min em fila.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-11-17T08:17:00-03:00'::timestamptz, 'RECOVERY'::"RfoTimelineEventType", 'Analista José (TSMX) assumiu às 08:17 e resolveu em 3 min: diagnosticou /var em 100%, apagou ~3,5 GB de logs antigos e reiniciou PostgreSQL, SGP e FreeRADIUS, normalizando às 08:20.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-11-17T08:53:00-03:00'::timestamptz, 'DIAGNOSIS'::"RfoTimelineEventType", 'Entre 08:53 e 09:14, o analista Felipe Fernandes detalhou a volumetria por tabela e recomendou expansão do volume para no mínimo 250 GB.', v_user_id, NOW());

    INSERT INTO "rfo_action_items" ("id", "rfoId", "actionType", "description", "ownerName", "status", "createdAt", "updatedAt") VALUES
      (gen_random_uuid(), v_rfo_id, 'CORRECTIVE'::"RfoActionType", 'Expurgo de ~3,5 GB de logs em /var e reinicialização controlada da stack PostgreSQL/SGP/FreeRADIUS com validação das APIs e webhooks.', 'TSMX / NOC Centralnet', 'DONE'::"RfoActionStatus", NOW(), NOW()),
      (gen_random_uuid(), v_rfo_id, 'PREVENTIVE'::"RfoActionType", 'Agendar janela emergencial para expandir o volume /var para no mínimo 250 GB ou migrar o PGDATA (avaliando /usr/local/sgp com ~78 GB livres como alternativa intermediária). Ocupação residual crítica em 97%.', 'Infraestrutura TI Centralnet', 'PENDING'::"RfoActionStatus", NOW(), NOW()),
      (gen_random_uuid(), v_rfo_id, 'PREVENTIVE'::"RfoActionType", 'Avaliar internamente a exclusão da base backup_dbsgp_20260321111858 (7,6 GB) e expurgo/retenção de admcore_graficotrafego (73 GB) para liberar ~80 GB imediatos.', 'DBA / Gestão SGP Centralnet', 'PENDING'::"RfoActionStatus", NOW(), NOW());
  END IF;

  -- ==========================================================================
  -- RFO 2: INC-20261104-MIMOSO
  -- ==========================================================================
  IF NOT EXISTS (
    SELECT 1 FROM "rfos"
    WHERE "organizationId" = v_org_id AND "protocolNumber" = 'INC-20261104-MIMOSO'
  ) THEN
    v_seq := v_seq + 1;
    v_rfo_id := gen_random_uuid();

    INSERT INTO "rfos" (
      "id", "organizationId", "protocolNumber", "sequenceYear", "sequenceNumber",
      "title", "status", "severity",
      "rootCauseCategory", "rootCauseDetail", "impactSummary",
      "technicalReport", "executiveReport",
      "incidentStartedAt", "detectedAt", "resolvedAt",
      "durationMinutes", "mttrMinutes",
      "createdById", "createdAt", "updatedAt"
    ) VALUES (
      v_rfo_id,
      v_org_id,
      'INC-20261104-MIMOSO',
      2026,
      v_seq,
      'Desenergização do POP Mimoso por intervenção da concessionária (Celpe/Neoenergia)',
      'IN_REVIEW'::"RfoStatus",
      'HIGH'::"RfoSeverity",
      'POWER_FAILURE'::"RfoRootCauseCategory",
      'Interrupção externa causada por equipe operacional a serviço da concessionária de energia (Celpe/Neoenergia) durante procedimento mecânico de troca de postes e remanejamento de condutores elétricos na região de Mimoso. A manobra seccionou a linha de alimentação secundária exclusiva do rack da Centralnet e rompeu 2 cabos drop de clientes adjacentes. Não houve registro de abalroamento em cabos ASU de transporte.',
      'Desligamento por dying gasp dos equipamentos ativos e 100% das PONs do rack Mimoso durante o período de desenergização (04/11 11:40 às 05/11 11:00). Rede de distribuição e acesso central 100% restabelecidos, restando pendente emenda de 2 cabos drop residenciais com OSs abertas.',
      E'### Resumo do Incidente\nInterrupção do fornecimento de energia elétrica CA no rack/gabinete de distribuição do POP Mimoso decorrente de intervenção física de concessionária de energia elétrica externa durante substituição de postes, resultando em desligamento por dying gasp dos equipamentos ativos e indisponibilidade de enlace. Cabos troncos ASU e infraestrutura óptica de transporte permaneceram intactos. O restabelecimento da alimentação elétrica do POP ocorreu na manhã de 05/11, restando pendente a emenda de 2 cabos drop de clientes finais com OSs abertas.\n\n### Infraestrutura Afetada\n- **Transporte / Backbone:** Preservado. Enlace óptico de subida (uplink) e cabos ASU íntegros, sem atenuação ou rompimento de fibras.\n- **Entrada de POP / Racks:** Entrada de energia CA do POP Mimoso seccionada; banco de no-break/alimentação do rack descarregado após término da autonomia.\n- **Acesso / GPON:** Equipamentos centrais/ONUs de terminação offline durante desenergização; 100% das PONs do rack Mimoso impactadas e 100% restabelecidas após retorno elétrico.\n- **CTOs e Distribuição Externa:** Redes preservadas; rompimento mecânico em 2 cabos drop de derivação de clientes adjacentes à substituição dos postes.\n- **Zona Afetada:** Assinantes da localidade de Mimoso.\n\n### Status Atual\nParcialmente Normalizado (Rede de distribuição e acesso central restabelecidos; pendência em 2 acessos drop de assinantes).',
      E'Informamos que entre 04/11/2026 às 11:40 e 05/11/2026 às 11:00 houve interrupção do fornecimento de energia elétrica no ponto de presença da localidade de Mimoso, causada por intervenção externa de troca de postes na rede pública.\n\nNossa infraestrutura óptica principal permaneceu intacta. Assim que a equipe concluiu a recomposição elétrica do ponto de distribuição, todos os serviços centrais e acessos da região foram normalizados.\n\nDois atendimentos individuais impactados pela substituição dos postes seguem em tratamento prioritário por meio de ordens de serviço dedicadas.',
      '2026-11-04T11:40:00-03:00'::timestamptz,
      '2026-11-04T11:40:00-03:00'::timestamptz,
      '2026-11-05T11:00:00-03:00'::timestamptz,
      1400,
      1400,
      v_user_id,
      NOW(),
      NOW()
    );

    INSERT INTO "rfo_resources" ("id", "rfoId", "label") VALUES
      (gen_random_uuid(), v_rfo_id, 'POP Mimoso — Entrada CA e Banco de Baterias / No-break'),
      (gen_random_uuid(), v_rfo_id, 'Equipamentos centrais/ONUs e 100% das PONs do rack Mimoso'),
      (gen_random_uuid(), v_rfo_id, '2 cabos drop residenciais adjacentes (Mimoso)');

    INSERT INTO "rfo_timeline_events" ("id", "rfoId", "occurredAt", "eventType", "description", "authorId", "createdAt") VALUES
      (gen_random_uuid(), v_rfo_id, '2026-11-04T11:40:00-03:00'::timestamptz, 'DETECTION'::"RfoTimelineEventType", 'Alarmes de telemetria registram eventos de dying gasp na terminação do POP Mimoso. NOC inicia triagem por suspeita de blecaute regional.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-11-04T14:00:00-03:00'::timestamptz, 'DIAGNOSIS'::"RfoTimelineEventType", 'Vistoria remota/apoio local constata que a rede pública do entorno estava operante, isolando o problema à entrada CA do rack. Confirmada atuação de empreiteira da concessionária trocando postes no local.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-11-04T14:15:00-03:00'::timestamptz, 'NOTE'::"RfoTimelineEventType", 'Impossibilidade de deslocamento imediato devido à retenção do contingente técnico em contingência crítica no incidente do POP João Alfredo.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-11-05T08:00:00-03:00'::timestamptz, 'FIELD_ACTION'::"RfoTimelineEventType", 'Deslocamento da equipe de infraestrutura para atendimento prioritário no POP Mimoso.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-11-05T11:00:00-03:00'::timestamptz, 'RECOVERY'::"RfoTimelineEventType", 'Recomposição da entrada de energia CA do rack concluída. Equipamentos inicializados e tráfego óptico normalizado em todas as PONs ativas.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-11-05T11:50:00-03:00'::timestamptz, 'DIAGNOSIS'::"RfoTimelineEventType", 'Inspeção física pós-ativação identifica 2 cabos drop residenciais rompidos pela intervenção nos postes. Abertura das OSs individuais.', v_user_id, NOW());

    INSERT INTO "rfo_action_items" ("id", "rfoId", "actionType", "description", "ownerName", "status", "createdAt", "updatedAt") VALUES
      (gen_random_uuid(), v_rfo_id, 'CORRECTIVE'::"RfoActionType", 'Reconstrução da terminação do ramal elétrico de baixa tensão, reconexão ao disjuntor do rack, verificação de tensão (Vca), recarga de baterias e medição óptica nas portas uplink/GPON.', 'Equipe de Infraestrutura Centralnet', 'DONE'::"RfoActionStatus", NOW(), NOW()),
      (gen_random_uuid(), v_rfo_id, 'CORRECTIVE'::"RfoActionType", 'Reparo dos 2 cabos drop residenciais rompidos pela troca de postes (OSs individuais abertas na fila de atendimento externo do NOC).', 'Equipe de Campo / NOC', 'PENDING'::"RfoActionStatus", NOW(), NOW()),
      (gen_random_uuid(), v_rfo_id, 'PREVENTIVE'::"RfoActionType", 'Registro fotográfico dos danos causados pela terceirizada da Celpe/Neoenergia para notificação e apuração formal de responsabilidade por danos a ativos de rede.', 'Administrativo / Jurídico Centralnet', 'PENDING'::"RfoActionStatus", NOW(), NOW());
  END IF;

  -- ==========================================================================
  -- RFO 3: INC-20261019-JA-ENC
  -- ==========================================================================
  IF NOT EXISTS (
    SELECT 1 FROM "rfos"
    WHERE "organizationId" = v_org_id AND "protocolNumber" = 'INC-20261019-JA-ENC'
  ) THEN
    v_seq := v_seq + 1;
    v_rfo_id := gen_random_uuid();

    INSERT INTO "rfos" (
      "id", "organizationId", "protocolNumber", "sequenceYear", "sequenceNumber",
      "externalTicket", "title", "status", "severity",
      "rootCauseCategory", "rootCauseDetail", "impactSummary",
      "technicalReport", "executiveReport",
      "incidentStartedAt", "detectedAt", "resolvedAt",
      "durationMinutes", "mttrMinutes",
      "createdById", "createdAt", "updatedAt"
    ) VALUES (
      v_rfo_id,
      v_org_id,
      'INC-20261019-JA-ENC',
      2026,
      v_seq,
      'DTEL-JA-ENC',
      'Interrupção massiva de backbone e FTTH João Alfredo <> Encruzilhada (CADIC)',
      'IN_REVIEW'::"RfoStatus",
      'CRITICAL'::"RfoSeverity",
      'FIBER_CUT'::"RfoRootCauseCategory",
      'Intervenção externa predatória da empresa CADIC (terceirizada Neoenergia/Celpe). Mesmo com a rede da Centralnet homologada e dentro das normas, a terceirizada efetuou cortes indiscriminados no cabo tronco principal, na rota redundante, no cabo de entrada do POP e promoveu a remoção física de caixas de atendimento (CTOs).',
      'Perda do enlace primário João Alfredo <> Encruzilhada, do circuito de transporte dedicado da DTEL, da rota de redundância óptica, da entrada física do POP central de João Alfredo e danos severos em múltiplos ramais GPON (OLT João Alfredo PONs 0, 1, 2, 4, 5, 7 e 8; PON 6 preservada na rua; OLT Encruzilhada PON 3).',
      E'### Resumo do Incidente\nInterrupção massiva de transporte e distribuição óptica no trecho João Alfredo <> Encruzilhada. O evento causou a perda do circuito de transporte (DTEL), destruição da rota de contingência, perda da entrada física do POP central de João Alfredo e danos severos em múltiplos ramais GPON em duas OLTs distintas.\n\n### Infraestrutura Afetada\n- **Transporte / Backbone:** Enlace primário João Alfredo <> Encruzilhada; Circuito de transporte dedicado para a DTEL; Rota de redundância óptica (backup).\n- **POP Central (João Alfredo):** Cabo troncal de entrada cortado (reconstrução total da entrada).\n- **Rede FTTH — OLT João Alfredo:** PONs 0, 1, 2, 4, 5, 7 e 8 destruídas no centro urbano (na PON 2, CTOs foram fisicamente arrancadas); PON 6 (sítios/zona rural) preservada na rua, afetada apenas pela queda do POP.\n- **Rede FTTH — OLT Encruzilhada:** PON 3 atingida fisicamente durante a passagem das equipes no trecho da Encruzilhada.\n\n### Status Atual\nEm andamento (Backbone e POP 100% ativados em 29/10 | Reconstrução de PONs em fase final).',
      E'Informamos que entre 19/10/2026 e 29/10/2026 registramos uma interrupção severa de conectividade no trecho João Alfredo <> Encruzilhada, ocasionada por intervenções externas de terceiros que danificaram múltiplos cabos de fibra óptica, incluindo nossa rota de contingência e equipamentos de distribuição.\n\nMesmo diante da complexidade do cenário, nossa equipe de infraestrutura mobilizou reconstrução integral do trecho principal e da entrada do ponto central, restabelecendo integralmente o backbone e os links de transporte.\n\nOs reparos residuais em ramais locais de atendimento seguem em fase final de execução gradativa, e todas as providências cabíveis para apuração dos danos estão sendo adotadas.',
      '2026-10-19T08:00:00-03:00'::timestamptz,
      '2026-10-19T08:00:00-03:00'::timestamptz,
      '2026-10-29T18:00:00-03:00'::timestamptz,
      15000,
      15000,
      v_user_id,
      NOW(),
      NOW()
    );

    INSERT INTO "rfo_resources" ("id", "rfoId", "label") VALUES
      (gen_random_uuid(), v_rfo_id, 'Enlace primário João Alfredo <> Encruzilhada'),
      (gen_random_uuid(), v_rfo_id, 'Circuito de transporte dedicado DTEL'),
      (gen_random_uuid(), v_rfo_id, 'Rota de redundância óptica (backup)'),
      (gen_random_uuid(), v_rfo_id, 'POP Central João Alfredo — Cabo troncal de entrada'),
      (gen_random_uuid(), v_rfo_id, 'OLT João Alfredo — PONs 0, 1, 2, 4, 5, 6, 7 e 8'),
      (gen_random_uuid(), v_rfo_id, 'OLT Encruzilhada — PON 3');

    INSERT INTO "rfo_timeline_events" ("id", "rfoId", "occurredAt", "eventType", "description", "authorId", "createdAt") VALUES
      (gen_random_uuid(), v_rfo_id, '2026-10-19T08:00:00-03:00'::timestamptz, 'DETECTION'::"RfoTimelineEventType", 'CADIC inicia cortes na Encruzilhada rompendo a fibra principal (João Alfredo / DTEL) e a PON 3 da OLT Encruzilhada. Redundância assumiu e foi cortada logo em seguida.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-10-20T08:00:00-03:00'::timestamptz, 'NOTE'::"RfoTimelineEventType", 'De 20 a 23/10: Monitoramento de campo e contenção. Ações ativas da CADIC impediram reparos seguros sem perda de novos materiais.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-10-24T18:00:00-03:00'::timestamptz, 'FIELD_ACTION'::"RfoTimelineEventType", 'Concluído o relançamento da fibra principal no trecho intermunicipal.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-10-26T09:00:00-03:00'::timestamptz, 'NOTE'::"RfoTimelineEventType", 'CADIC retorna ao trecho e rompe novamente a fibra nova de 24/10. Equipes avançam para a área urbana de João Alfredo, cortam entrada do POP e arrancam CTOs da PON 2 (PONs 0 a 8 danificadas, exceto a 6).', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-10-27T08:00:00-03:00'::timestamptz, 'FIELD_ACTION'::"RfoTimelineEventType", 'CADIC encerra intervenções destrutivas. Mobilização total da equipe de infraestrutura para reconstrução integral da entrada do POP, fusões e relançamento de cabos.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-10-29T18:00:00-03:00'::timestamptz, 'RECOVERY'::"RfoTimelineEventType", 'Fusão e alinhamento do cabo tronco concluídos. Fibras principais ativadas (circuito DTEL e conectividade central restabelecidos).', v_user_id, NOW());

    INSERT INTO "rfo_action_items" ("id", "rfoId", "actionType", "description", "ownerName", "status", "createdAt", "updatedAt") VALUES
      (gen_random_uuid(), v_rfo_id, 'CORRECTIVE'::"RfoActionType", 'Reconstrução física completa da entrada do POP e organização de bandejas/DIOs.', 'Infraestrutura Centralnet', 'DONE'::"RfoActionStatus", NOW(), NOW()),
      (gen_random_uuid(), v_rfo_id, 'CORRECTIVE'::"RfoActionType", 'Novo lançamento de backbone óptico intermunicipal e normalização de potência para o circuito da DTEL.', 'Infraestrutura Centralnet', 'DONE'::"RfoActionStatus", NOW(), NOW()),
      (gen_random_uuid(), v_rfo_id, 'CORRECTIVE'::"RfoActionType", 'Recomposição de rota, substituição/refusão de CTOs arrancadas na PON 2, reconstrução das PONs 0, 1, 2, 4, 5, 7 e 8 (centro), reparo da PON 3 (Encruzilhada) e reativação de sítios/zona rural.', 'Equipe FTTH Centralnet', 'IN_PROGRESS'::"RfoActionStatus", NOW(), NOW()),
      (gen_random_uuid(), v_rfo_id, 'PREVENTIVE'::"RfoActionType", 'Catalogação de danos materiais e operacionais para suporte a medidas jurídicas contra a terceirizada CADIC.', 'Jurídico / Diretoria Centralnet', 'IN_PROGRESS'::"RfoActionStatus", NOW(), NOW());
  END IF;

  -- ==========================================================================
  -- RFO 4: INC-20261218-001
  -- ==========================================================================
  IF NOT EXISTS (
    SELECT 1 FROM "rfos"
    WHERE "organizationId" = v_org_id AND "protocolNumber" = 'INC-20261218-001'
  ) THEN
    v_seq := v_seq + 1;
    v_rfo_id := gen_random_uuid();

    INSERT INTO "rfos" (
      "id", "organizationId", "protocolNumber", "sequenceYear", "sequenceNumber",
      "externalTicket", "title", "status", "severity",
      "rootCauseCategory", "rootCauseDetail", "impactSummary",
      "technicalReport", "executiveReport",
      "incidentStartedAt", "detectedAt", "resolvedAt",
      "durationMinutes", "mttrMinutes",
      "createdById", "approvedById", "approvedAt", "publishedAt",
      "createdAt", "updatedAt"
    ) VALUES (
      v_rfo_id,
      v_org_id,
      'INC-20261218-001',
      2026,
      v_seq,
      'IND-BB-001 | IND-POP-001 | IND-ACC-001',
      'Indisponibilidade total no POP Rodrigo (Pesqueira) por falta de energia elétrica',
      'PUBLISHED'::"RfoStatus",
      'CRITICAL'::"RfoSeverity",
      'POWER_FAILURE'::"RfoRootCauseCategory",
      'Falta de energia elétrica no POP Rodrigo devido a instalação mal feita da rede de energia, sem ocorrência de rompimento de fibra óptica.',
      'Indisponibilidade total no POP Rodrigo (Pesqueira), afetando o enlace P2P Pesqueira - Socorro - Rodrigo, switch e EDD do POP, POP OLT da região, todas as PONs e circuito de clientes entre 18/12 20:41 e 20/12 09:00 (36h19min).',
      E'### Resumo do Incidente\nIndisponibilidade total no POP Rodrigo (Pesqueira), afetando o enlace P2P Pesqueira - Socorro - Rodrigo, o circuito de clientes, o POP OLT da região e todas as PONs. A falha teve início em 18/12/2026 às 20:41, com parada do switch do POP. Não houve rompimento óptico; a indisponibilidade foi causada por falta de energia elétrica decorrente de instalação mal feita da rede de energia, normalizada em 20/12/2026 às 09:00.\n\n### Infraestrutura Afetada\n- **Região / Trecho:** Pesqueira — POP Rodrigo; rota P2P Pesqueira - Socorro - Rodrigo.\n- **Backbone / Transporte:** P2P Pesqueira - Socorro - Rodrigo afetado pela perda de alimentação no POP Rodrigo.\n- **POP e Equipamentos Centrais:** POP Rodrigo — switch parado, EDD Rodrigo e equipamentos sem alimentação elétrica.\n- **Acesso / GPON:** POP OLT da região — todas as PONs impactadas; circuito de clientes indisponível.\n\n### Identificadores de Indisponibilidade\nIND-BB-001 (Transporte/P2P) | IND-POP-001 (POP/Equipamentos) | IND-ACC-001 (Acesso/PON).',
      E'Informamos que entre 18/12/2026 às 20:41 e 20/12/2026 às 09:00 (duração total de 36h19min), ocorreu indisponibilidade dos serviços atendidos pela região do POP Rodrigo, em Pesqueira.\n\nA falha foi ocasionada por interrupção de energia elétrica no ponto de presença devido a problema na instalação da rede elétrica local, sem rompimento de fibra óptica. Nossa equipe técnica realizou o atendimento presencial, refez a alimentação elétrica e validou o retorno integral de todos os serviços.\n\nPedimos desculpas pelos transtornos e seguimos monitorando continuamente a região.',
      '2026-12-18T20:41:00-03:00'::timestamptz,
      '2026-12-18T20:41:00-03:00'::timestamptz,
      '2026-12-20T09:00:00-03:00'::timestamptz,
      2179,
      2179,
      v_user_id,
      v_user_id,
      NOW(),
      NOW(),
      NOW(),
      NOW()
    );

    INSERT INTO "rfo_resources" ("id", "rfoId", "label") VALUES
      (gen_random_uuid(), v_rfo_id, 'Enlace P2P Pesqueira - Socorro - Rodrigo'),
      (gen_random_uuid(), v_rfo_id, 'POP Rodrigo — Switch e equipamentos centrais'),
      (gen_random_uuid(), v_rfo_id, 'EDD Rodrigo'),
      (gen_random_uuid(), v_rfo_id, 'POP OLT da região (todas as PONs)');

    INSERT INTO "rfo_timeline_events" ("id", "rfoId", "occurredAt", "eventType", "description", "authorId", "createdAt") VALUES
      (gen_random_uuid(), v_rfo_id, '2026-12-18T20:41:00-03:00'::timestamptz, 'DETECTION'::"RfoTimelineEventType", 'Início da indisponibilidade; switch do POP Rodrigo parou. Equipe em campo estava em atendimento em outro setor, sem possibilidade de deslocamento no mesmo dia.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-12-19T08:00:00-03:00'::timestamptz, 'NOTE'::"RfoTimelineEventType", 'Sem disponibilidade de equipe para deslocamento ao POP Rodrigo.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-12-20T08:15:00-03:00'::timestamptz, 'FIELD_ACTION'::"RfoTimelineEventType", 'Saída da equipe técnica a partir de Pesqueira em direção ao POP Rodrigo.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-12-20T08:45:00-03:00'::timestamptz, 'DIAGNOSIS'::"RfoTimelineEventType", 'Identificação em campo de ausência de energia elétrica nos equipamentos e enlace/POP afetado (30 min após a saída).', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-12-20T09:00:00-03:00'::timestamptz, 'RECOVERY'::"RfoTimelineEventType", 'Alimentação elétrica refeita e serviços normalizados (15 min após a identificação).', v_user_id, NOW());

    INSERT INTO "rfo_action_items" ("id", "rfoId", "actionType", "description", "ownerName", "status", "createdAt", "updatedAt") VALUES
      (gen_random_uuid(), v_rfo_id, 'CORRECTIVE'::"RfoActionType", 'Deslocamento da equipe a partir de Pesqueira (08:15), diagnóstico local da falha de energia (08:45), refazimento da alimentação elétrica do POP Rodrigo e validação dos equipamentos e P2P (09:00).', 'Equipe de Campo Pesqueira', 'DONE'::"RfoActionStatus", NOW(), NOW()),
      (gen_random_uuid(), v_rfo_id, 'PREVENTIVE'::"RfoActionType", 'Revisar padrão de instalação elétrica do POP Rodrigo para evitar recorrência.', 'Infraestrutura Centralnet', 'PENDING'::"RfoActionStatus", NOW(), NOW());
  END IF;

  -- ==========================================================================
  -- RFO 5: INC-20261218-002
  -- ==========================================================================
  IF NOT EXISTS (
    SELECT 1 FROM "rfos"
    WHERE "organizationId" = v_org_id AND "protocolNumber" = 'INC-20261218-002'
  ) THEN
    v_seq := v_seq + 1;
    v_rfo_id := gen_random_uuid();

    INSERT INTO "rfos" (
      "id", "organizationId", "protocolNumber", "sequenceYear", "sequenceNumber",
      "externalTicket", "title", "status", "severity",
      "rootCauseCategory", "rootCauseDetail", "impactSummary",
      "technicalReport", "executiveReport",
      "incidentStartedAt", "detectedAt", "resolvedAt",
      "durationMinutes", "mttrMinutes",
      "createdById", "approvedById", "approvedAt", "publishedAt",
      "createdAt", "updatedAt"
    ) VALUES (
      v_rfo_id,
      v_org_id,
      'INC-20261218-002',
      2026,
      v_seq,
      'IND-BB-001 | IND-ACC-001',
      'Rompimento de fibra na rota Esmero - Pesqueira e PON 4 (OLT Esmero 1)',
      'PUBLISHED'::"RfoStatus",
      'MEDIUM'::"RfoSeverity",
      'FIBER_CUT'::"RfoRootCauseCategory",
      'Rompimento físico de fibra óptica na região de subida para Esmero (motivo não identificado), atingindo também a fibra de passagem da PON 4 da OLT Esmero 1.',
      'Rompimento óptico na rota Esmero - Pesqueira com impacto na PON 4 da OLT Esmero 1 (18/12 16:00 às 22:34 — 6h34min). O POP/EDD Esmero permaneceu online via contingência STP com Mutuca.',
      E'### Resumo do Incidente\nRompimento de fibra óptica na rota Esmero - Pesqueira, na região de subida para Esmero, com impacto simultâneo sobre a passagem da PON 4 da OLT Esmero 1. O POP/EDD Esmero manteve-se operacional por contingência via STP com Mutuca. A falha iniciou-se em 18/12/2026 às 16:00 e foi normalizada às 22:34 do mesmo dia.\n\n### Infraestrutura Afetada\n- **Região / Trecho:** Rota Esmero - Pesqueira (região de subida para Esmero) e contingência com Mutuca.\n- **Backbone / Transporte:** Fibra Esmero - Pesqueira rompida; comutação/continuidade operacional de Esmero mantida via STP com Mutuca.\n- **POP e Equipamentos Centrais:** EDD Esmero (sem interrupção de conectividade por contingência STP).\n- **Acesso / GPON:** OLT Esmero 1 — PON 4 impactada.\n\n### Identificadores de Indisponibilidade\nIND-BB-001 (Transporte/Rota Esmero - Pesqueira) | IND-ACC-001 (Acesso/PON 4).',
      E'Informamos que em 18/12/2026, entre 16:00 e 22:34 (duração total de 6h34min), ocorreu um rompimento físico de fibra óptica na região de subida para Esmero, afetando parte dos acessos atendidos pela PON local.\n\nGraças aos mecanismos de redundância da rede, a conectividade principal do ponto de presença de Esmero permaneceu ativa durante todo o período. Nossa equipe técnica realizou o reparo óptico completo e validou o restabelecimento total dos serviços às 22:34.',
      '2026-12-18T16:00:00-03:00'::timestamptz,
      '2026-12-18T16:00:00-03:00'::timestamptz,
      '2026-12-18T22:34:00-03:00'::timestamptz,
      394,
      394,
      v_user_id,
      v_user_id,
      NOW(),
      NOW(),
      NOW(),
      NOW()
    );

    INSERT INTO "rfo_resources" ("id", "rfoId", "label") VALUES
      (gen_random_uuid(), v_rfo_id, 'Rota óptica Esmero - Pesqueira (subida para Esmero)'),
      (gen_random_uuid(), v_rfo_id, 'EDD Esmero (contingência STP com Mutuca)'),
      (gen_random_uuid(), v_rfo_id, 'OLT Esmero 1 — PON 4');

    INSERT INTO "rfo_timeline_events" ("id", "rfoId", "occurredAt", "eventType", "description", "authorId", "createdAt") VALUES
      (gen_random_uuid(), v_rfo_id, '2026-12-18T16:00:00-03:00'::timestamptz, 'DETECTION'::"RfoTimelineEventType", 'Início do evento na rota Esmero - Pesqueira; contingência STP com Mutuca mantém Esmero online.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-12-18T18:30:00-03:00'::timestamptz, 'FIELD_ACTION'::"RfoTimelineEventType", 'Despacho/envio de equipe técnica para atendimento.', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-12-18T20:15:00-03:00'::timestamptz, 'DIAGNOSIS'::"RfoTimelineEventType", 'Identificação formal do rompimento na região de subida para Esmero e do impacto na PON 4 da OLT Esmero 1 (1h45min após envio da equipe).', v_user_id, NOW()),
      (gen_random_uuid(), v_rfo_id, '2026-12-18T22:34:00-03:00'::timestamptz, 'RECOVERY'::"RfoTimelineEventType", 'Reparo concluído e serviços normalizados (2h19min após identificação).', v_user_id, NOW());

    INSERT INTO "rfo_action_items" ("id", "rfoId", "actionType", "description", "ownerName", "status", "createdAt", "updatedAt") VALUES
      (gen_random_uuid(), v_rfo_id, 'CORRECTIVE'::"RfoActionType", 'Manutenção de conectividade via STP com Mutuca, despacho de campo (18:30), localização do rompimento (20:15), recomposição óptica da rota Esmero - Pesqueira e passagem da PON 4 com validação final (22:34).', 'Equipe de Campo / NOC Centralnet', 'DONE'::"RfoActionStatus", NOW(), NOW());
  END IF;
END $$;
