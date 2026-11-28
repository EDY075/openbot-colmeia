// Modo Demonstração 100% isolado no navegador (somente leitura para o servidor real).
// Usado para visitantes (GitHub / LinkedIn) explorarem a Constelação 3D, Mini-Colmeias,
// Cadeia de Aprovação (PR -> CTO -> Boss -> Dono), Diretor FinOps e Equipe de Professora
// sem nenhum acesso a agentes reais, conversas privadas ou PC do proprietário.

export function createDemoSandboxSnapshot() {
  const now = Date.now();
  const mkAgent = (id, name, role, hiveId, rank, opts = {}) => ({
    id,
    externalId: id,
    originKind: 'real', // tratado localmente como conjunto ativo do sandbox
    name,
    role,
    source: 'local',
    provider: opts.provider || 'codex',
    model: opts.model || 'gpt-6-luna',
    effort: opts.effort || 'medium',
    accountId: `demo:${opts.provider || 'codex'}`,
    configuredAccountId: `demo:${opts.provider || 'codex'}`,
    turnAccountId: `demo:${opts.provider || 'codex'}`,
    status: opts.status || 'ocioso',
    task: opts.task || role,
    cellIndex: opts.cellIndex ?? 1,
    emphasis: opts.isOrchestrator ? 'foco' : rank === 'cto' || rank === 'finops' ? 'destaque' : 'normal',
    paletteIdx: opts.paletteIdx ?? 0,
    customAccent: opts.accent || null,
    isOrchestrator: Boolean(opts.isOrchestrator),
    isCorrector: Boolean(opts.isCorrector),
    localScriptsAuthorized: true,
    online: true,
    lastSeenAt: now,
    subagents: 0,
    tokensUsed: opts.tokensUsed || 18400,
    tokensSaved: opts.tokensSaved || 14200,
    measuredTokensIn: opts.tokensUsed || 18400,
    measuredTokensOut: Math.round((opts.tokensUsed || 18400) * 0.35),
    measuredCostUsd: 0.04,
    pinned: false,
    archived: false,
    archiveReason: null,
    mixedRole: false,
    mixedRoleReason: null,
    mixedRoleDecision: 'keep',
    roleArea: opts.roleArea || 'geral',
    roleBaseSkills: opts.skills || ['Execução focada', 'Entrega com evidência'],
    activitySource: 'Demonstração interativa (dados ilustrativos)',
    installedUpgrades: opts.upgrades || [],
    updatedAt: now,
    _hiveId: hiveId,
    _rank: rank,
    _reportsTo: opts.reportsTo || null,
    _rules: opts.rules || [`Atuar exclusivamente no escopo da mini-colmeia ${hiveId}.`],
    _commands: opts.commands || [{ label: 'Simular rotina', prompt: `Execute a rotina demonstrativa de ${name}.` }],
  });

  const rawAgents = [
    mkAgent('demo-boss', 'Orion', 'Boss Master — coordena CTOs e aprova entregas finais', 'conselho', 'boss', {
      cellIndex: 0, isOrchestrator: true, status: 'trabalhando', paletteIdx: 0, provider: 'codex', model: 'gpt-6.2-sol', effort: 'high', roleArea: 'orquestracao',
      task: 'Consolidando plano master entre Dev, Blue Team, Edição e Aulas', upgrades: ['tapete-premium', 'led-perimetral'],
    }),
    // Dev
    mkAgent('demo-dev-cto', 'Helena', 'CTO Desenvolvimento — arquitetura e aprovação de PRs', 'dev', 'cto', {
      cellIndex: 1, paletteIdx: 6, status: 'trabalhando', provider: 'codex', model: 'gpt-6.2-sol', effort: 'high', roleArea: 'engenharia', reportsTo: 'demo-boss', isCorrector: true,
      task: 'Validando arquitetura da API e cobertura de testes',
    }),
    mkAgent('demo-dev-qa', 'Caio', 'Líder de Squad / PR Review & QA', 'dev', 'lead', {
      cellIndex: 2, paletteIdx: 6, status: 'corrigindo', provider: 'codex', model: 'gpt-6.2-sol', effort: 'high', roleArea: 'qa', reportsTo: 'demo-dev-cto', isCorrector: true,
      task: 'Revisando PR #42 — testes responsivos e bordas de autenticação',
    }),
    mkAgent('demo-dev-fe', 'Rafael', 'Especialista Frontend & 3D WebGL', 'dev', 'specialist', {
      cellIndex: 3, paletteIdx: 6, status: 'ocioso', provider: 'codex', model: 'gpt-6-luna', effort: 'medium', roleArea: 'engenharia', reportsTo: 'demo-dev-qa',
    }),
    mkAgent('demo-dev-be', 'Bruno', 'Especialista Backend & Workers', 'dev', 'specialist', {
      cellIndex: 4, paletteIdx: 6, status: 'ocioso', provider: 'codex', model: 'gpt-6-luna', effort: 'medium', roleArea: 'engenharia', reportsTo: 'demo-dev-qa',
    }),
    // Blue Team
    mkAgent('demo-blue-cto', 'Davi', 'CTO Blue Team — defesa, hardening e LGPD', 'blue-team', 'cto', {
      cellIndex: 5, paletteIdx: 3, status: 'pensando', provider: 'claude', model: 'claude-sonnet-4.6', effort: 'high', roleArea: 'seguranca', reportsTo: 'demo-boss', isCorrector: true,
      task: 'Auditando headers de segurança e isolamento de sessões',
    }),
    mkAgent('demo-blue-lead', 'Guardião', 'Líder Blue Team — auditoria OWASP e validação de patch', 'blue-team', 'lead', {
      cellIndex: 6, paletteIdx: 3, status: 'ocioso', provider: 'claude', model: 'claude-sonnet-4.6', effort: 'high', roleArea: 'seguranca', reportsTo: 'demo-blue-cto', isCorrector: true,
    }),
    // Red Team
    mkAgent('demo-red-cto', 'CTO Red', 'Diretor Red Team — segurança ofensiva em lab autorizado', 'red-team', 'cto', {
      cellIndex: 7, paletteIdx: 1, status: 'ocioso', provider: 'claude', model: 'claude-sonnet-4.6', effort: 'high', roleArea: 'seguranca', reportsTo: 'demo-boss', isCorrector: true,
    }),
    mkAgent('demo-red-spec', 'Recon', 'Especialista Red Team — enumeração e PoC controlada', 'red-team', 'specialist', {
      cellIndex: 8, paletteIdx: 1, status: 'ocioso', provider: 'codex', model: 'gpt-6.2-sol', effort: 'high', roleArea: 'seguranca', reportsTo: 'demo-red-cto',
    }),
    // Edição
    mkAgent('demo-edit-cto', 'Theo', 'Diretor de Edição — roteiro, ritmo e acabamento', 'edicao', 'cto', {
      cellIndex: 9, paletteIdx: 5, status: 'trabalhando', provider: 'gemini', model: 'gemini-4-pro', effort: 'medium', roleArea: 'video', reportsTo: 'demo-boss',
      task: 'Finalizando vídeo demonstrativo 16:9 da Constelação 3D',
    }),
    mkAgent('demo-edit-aud', 'Lucas', 'Especialista em Áudio e Mixagem', 'edicao', 'specialist', {
      cellIndex: 10, paletteIdx: 5, status: 'ocioso', provider: 'gemini', model: 'gemini-3.8-flash', effort: 'low', roleArea: 'audio', reportsTo: 'demo-edit-cto',
    }),
    mkAgent('demo-edit-cap', 'Aurora', 'Designer de Capas e Miniaturas', 'edicao', 'lead', {
      cellIndex: 11, paletteIdx: 5, status: 'respondeu', provider: 'gemini', model: 'gemini-4-pro', effort: 'medium', roleArea: 'design', reportsTo: 'demo-edit-cto',
      task: 'Capa 1920x1080 pronta para validação',
    }),
    // Social Media
    mkAgent('demo-soc-cto', 'Sofia', 'Diretora Social Media — narrativa e calendário editorial', 'social', 'cto', {
      cellIndex: 12, paletteIdx: 4, status: 'ocioso', provider: 'gemini', model: 'gemini-4-pro', effort: 'medium', roleArea: 'social', reportsTo: 'demo-boss',
    }),
    mkAgent('demo-soc-rev', 'Íris', 'Revisora Editorial — clareza, tom e evidências', 'social', 'lead', {
      cellIndex: 13, paletteIdx: 4, status: 'ocioso', provider: 'gemini', model: 'gemini-3.8-flash', effort: 'low', roleArea: 'social', reportsTo: 'demo-soc-cto', isCorrector: true,
    }),
    // FinOps
    mkAgent('demo-fin-cto', 'Dr. Eggbot', 'Diretor FinOps — seleção de modelos, esforço e economia', 'finops', 'finops', {
      cellIndex: 14, paletteIdx: 2, status: 'pensando', provider: 'gemini', model: 'gemini-4-pro', effort: 'medium', roleArea: 'produto', reportsTo: 'demo-boss',
      task: 'Balanceando modelos econômicos para rascunho e modelos topo para PR/Segurança',
    }),
    mkAgent('demo-fin-spec', 'Nina', 'Analista de Custo e Telemetria de Tokens', 'finops', 'specialist', {
      cellIndex: 15, paletteIdx: 2, status: 'ocioso', provider: 'gemini', model: 'gemini-3.8-flash', effort: 'low', roleArea: 'produto', reportsTo: 'demo-fin-cto',
    }),
    // Equipe de Professora (Template pronto em ação!)
    mkAgent('demo-edu-cto', 'Coord. Clara', 'Diretora Pedagógica — valida planos de aula e gabaritos', 'professora-demo', 'cto', {
      cellIndex: 16, paletteIdx: 2, status: 'respondeu', provider: 'gemini', model: 'gemini-4-pro', effort: 'medium', roleArea: 'produto', reportsTo: 'demo-boss', isCorrector: true,
      task: 'Plano de aula semanal + lista de exercícios aprovados',
    }),
    mkAgent('demo-edu-plan', 'Lia', 'Auxiliar de Aulas — roteiros de 50 min e exemplos práticos', 'professora-demo', 'specialist', {
      cellIndex: 17, paletteIdx: 2, status: 'ocioso', provider: 'gemini', model: 'gemini-3.8-flash', effort: 'low', roleArea: 'produto', reportsTo: 'demo-edu-cto',
    }),
    mkAgent('demo-edu-prov', 'Beatriz', 'Criadora de Provas, Gabaritos e Slides Visuais', 'professora-demo', 'lead', {
      cellIndex: 18, paletteIdx: 2, status: 'ocioso', provider: 'codex', model: 'gpt-6-luna', effort: 'medium', roleArea: 'design', reportsTo: 'demo-edu-cto', isCorrector: true,
    }),
  ];

  const profiles = {};
  for (const a of rawAgents) {
    profiles[a.id] = {
      agentId: a.id,
      hiveId: a._hiveId,
      rank: a._rank,
      reportsTo: a._reportsTo,
      rules: a._rules,
      commands: a._commands,
      approvalGate: 'Critérios objetivos validados com evidência antes de subir ao chefe.',
    };
  }

  const hives = [
    { id: 'conselho', name: 'Boss Master', shortName: 'Boss Master', kind: 'council', accent: '#ffd166', paletteIdx: 0, anchor: [0, 0], leaderAgentId: 'demo-boss', parentHiveId: null, mission: 'Núcleo supremo que coordena os Diretores e libera somente entregas aprovadas.', rules: ['Apenas o Boss Master ocupa o núcleo central.'], createdAt: now },
    { id: 'dev', name: 'Engenharia & Dev', shortName: 'Dev', kind: 'dev', accent: '#38bdf8', paletteIdx: 6, anchor: [-7, 2], leaderAgentId: 'demo-dev-cto', parentHiveId: 'conselho', mission: 'Desenvolvimento, arquitetura e revisão de PRs.', rules: ['Todo PR passa por QA antes do CTO.'], createdAt: now },
    { id: 'blue-team', name: 'Blue Team · Defesa', shortName: 'Blue Team', kind: 'blue', accent: '#22d3ee', paletteIdx: 3, anchor: [6, -2], leaderAgentId: 'demo-blue-cto', parentHiveId: 'conselho', mission: 'Hardening, OWASP e revisão defensiva.', rules: ['Zero exposição de credenciais.'], createdAt: now },
    { id: 'red-team', name: 'Red Team · Ofensiva', shortName: 'Red Team', kind: 'red', accent: '#f43f5e', paletteIdx: 1, anchor: [5, 3], leaderAgentId: 'demo-red-cto', parentHiveId: 'conselho', mission: 'Testes ofensivos em laboratórios autorizados.', rules: ['Somente alvos autorizados.'], createdAt: now },
    { id: 'edicao', name: 'Edição & Vídeo', shortName: 'Edição', kind: 'edit', accent: '#fb923c', paletteIdx: 5, anchor: [-4, -4], leaderAgentId: 'demo-edit-cto', parentHiveId: 'conselho', mission: 'Roteiros, cortes, mixagem e capas.', rules: ['Validar ritmo e áudio antes do Social.'], createdAt: now },
    { id: 'social', name: 'Social Media & Postagem', shortName: 'Social Media', kind: 'social', accent: '#f472b6', paletteIdx: 4, anchor: [-2, 5], leaderAgentId: 'demo-soc-cto', parentHiveId: 'conselho', mission: 'Calendário editorial e publicação.', rules: ['Revisar clareza e evidências.'], createdAt: now },
    { id: 'finops', name: 'Modelos & FinOps', shortName: 'FinOps', kind: 'ops', accent: '#f59e0b', paletteIdx: 2, anchor: [2, -5], leaderAgentId: 'demo-fin-cto', parentHiveId: 'conselho', mission: 'Seleção inteligente de modelos, velocidade e economia.', rules: ['Escalar modelo automaticamente em retrabalho.'], createdAt: now },
    { id: 'professora-demo', name: 'Equipe de Professora', shortName: 'Aulas', kind: 'education', accent: '#a78bfa', paletteIdx: 2, anchor: [6, -6], leaderAgentId: 'demo-edu-cto', parentHiveId: 'conselho', mission: 'Planos de aula, exercícios com gabarito e slides didáticos.', rules: ['Linguagem clara e gabarito 100% conferido.'], createdAt: now },
  ];

  const links = [
    { id: 'dl-1', fromHiveId: 'conselho', toHiveId: 'dev', label: 'Boss → CTO Dev', color: '#38bdf8', kind: 'hierarchy' },
    { id: 'dl-2', fromHiveId: 'conselho', toHiveId: 'blue-team', label: 'Boss → CTO Blue', color: '#22d3ee', kind: 'hierarchy' },
    { id: 'dl-3', fromHiveId: 'conselho', toHiveId: 'red-team', label: 'Boss → CTO Red', color: '#f43f5e', kind: 'hierarchy' },
    { id: 'dl-4', fromHiveId: 'conselho', toHiveId: 'edicao', label: 'Boss → Dir. Edição', color: '#fb923c', kind: 'hierarchy' },
    { id: 'dl-5', fromHiveId: 'conselho', toHiveId: 'social', label: 'Boss → Dir. Social', color: '#f472b6', kind: 'hierarchy' },
    { id: 'dl-6', fromHiveId: 'conselho', toHiveId: 'finops', label: 'Boss → Dir. FinOps', color: '#f59e0b', kind: 'hierarchy' },
    { id: 'dl-7', fromHiveId: 'conselho', toHiveId: 'professora-demo', label: 'Boss → Coord. Pedagógica', color: '#a78bfa', kind: 'hierarchy' },
    { id: 'dl-8', fromHiveId: 'red-team', toHiveId: 'blue-team', label: 'Achados → Defesa', color: '#f43f5e', kind: 'handoff' },
    { id: 'dl-9', fromHiveId: 'blue-team', toHiveId: 'dev', label: 'Hardening → PR Dev', color: '#22d3ee', kind: 'review' },
    { id: 'dl-10', fromHiveId: 'edicao', toHiveId: 'social', label: 'Vídeo Pronto → Post', color: '#fb923c', kind: 'handoff' },
  ];

  const chains = [
    {
      id: 'demo-chain-1',
      title: 'Revisão OWASP e otimização WebGL da Constelação',
      prompt: 'Validar controle de acesso, headers de segurança e redução de draw calls 3D.',
      hiveId: 'dev',
      hiveName: 'Engenharia & Dev',
      originTaskId: null,
      stage: 'revisao_cto',
      status: 'aguardando_revisao',
      executorId: 'demo-dev-fe',
      executorName: 'Rafael',
      squadLeadId: 'demo-dev-qa',
      squadLeadName: 'Caio',
      ctoId: 'demo-dev-cto',
      ctoName: 'Helena',
      bossId: 'demo-boss',
      bossName: 'Orion',
      finopsPlan: { provider: 'codex', model: 'gpt-6.2-sol', effort: 'high', effortLabelPt: 'Alto', mode: 'equilibrado', estimatedSavingsPct: 28, rationale: 'Política equilibrado: gpt-6.2-sol (Alto) para revisão técnica de PR.' },
      reworkCount: 0,
      deliverableText: 'Draw calls reduzidos de 1.185 para ~350 com InstancedMesh e zoom semântico validado em desktop e mobile.',
      ownerConfirmed: false,
      history: [
        { at: now - 180_000, stage: 'execucao', actorId: 'demo-dev-fe', actorName: 'Rafael', action: 'entregue', note: 'PR aberto com instancing 3D e testes em verde.' },
        { at: now - 90_000, stage: 'revisao_squad', actorId: 'demo-dev-qa', actorName: 'Caio', action: 'aprovado', note: 'PR revisado sem regressões — subindo para CTO Helena.' },
      ],
      createdAt: now - 240_000,
      updatedAt: now - 90_000,
    },
    {
      id: 'demo-chain-2',
      title: 'Plano de Aula: Energia Renovável (9º ano) + Lista com Gabarito',
      prompt: 'Preparar roteiro de aula de 50 minutos, 8 slides e 6 exercícios comentados.',
      hiveId: 'professora-demo',
      hiveName: 'Equipe de Professora',
      originTaskId: null,
      stage: 'aprovado_final',
      status: 'aprovado_final',
      executorId: 'demo-edu-plan',
      executorName: 'Lia',
      squadLeadId: 'demo-edu-prov',
      squadLeadName: 'Beatriz',
      ctoId: 'demo-edu-cto',
      ctoName: 'Coord. Clara',
      bossId: 'demo-boss',
      bossName: 'Orion',
      finopsPlan: { provider: 'gemini', model: 'gemini-3.8-flash', effort: 'low', effortLabelPt: 'Baixo', mode: 'equilibrado', estimatedSavingsPct: 58, rationale: 'Tarefa estruturada: gemini-3.8-flash (Baixo) para agilidade e economia.' },
      reworkCount: 0,
      deliverableText: '### Aula de 50 minutos — Energia Renovável\n- **Abertura (10 min):** Comparação prática entre conta de luz solar e convencional.\n- **Desenvolvimento (25 min):** Slides visuais sobre matriz solar, eólica e hidrelétrica.\n- **Exercícios + Gabarito (15 min):** 6 questões progressivas revisadas pela Coord. Clara.',
      ownerConfirmed: false,
      history: [
        { at: now - 600_000, stage: 'aprovado_final', actorId: 'demo-boss', actorName: 'Orion', action: 'entregue_dono', note: 'Aprovado por Beatriz → Coord. Clara → Boss Master e pronto para uso em sala.' },
      ],
      createdAt: now - 900_000,
      updatedAt: now - 600_000,
    },
  ];

  return {
    productName: 'Colmeia Office (Demo)',
    maxCells: 61,
    orchestratorId: 'demo-boss',
    agents: rawAgents,
    realAgentsCount: rawAgents.length,
    activeRealAgentsCount: rawAgents.length,
    archivedRealAgentsCount: 0,
    demoAgentsCount: 0,
    accounts: [
      { id: 'demo:codex', label: 'Pool Codex (Demo)', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 2, quotaPct: 86, identityLabel: 'Demo', identityEmail: null, identitySource: 'demo', originKind: 'real', externalId: null },
      { id: 'demo:claude', label: 'Pool Claude (Demo)', provider: 'claude', location: 'local', status: 'ativa', activeTasks: 1, quotaPct: 91, identityLabel: 'Demo', identityEmail: null, identitySource: 'demo', originKind: 'real', externalId: null },
      { id: 'demo:gemini', label: 'Pool Gemini (Demo)', provider: 'gemini', location: 'local', status: 'ativa', activeTasks: 2, quotaPct: 94, identityLabel: 'Demo', identityEmail: null, identitySource: 'demo', originKind: 'real', externalId: null },
    ],
    accountsSummary: { total: 3, codex: 1, gemini: 1, claude: 1 },
    tasks: [],
    messages: [],
    conversations: [
      {
        id: 'demo-conv-1',
        agentId: 'demo-boss',
        source: 'local',
        threadId: 'demo',
        author: 'assistant',
        cleanText: '### Bem-vindo à demonstração interativa da Colmeia Office\n- **Navegação livre:** arraste para mover o mapa, use o scroll para dar zoom (veja o **Zoom Semântico** revelando os nomes ao aproximar) ou clique em qualquer **Mini-Colmeia** no topo.\n- **Cadeia de Aprovação:** abra **Tarefas** para testar aprovar ou devolver uma revisão de PR, e clique em **Entregas (1)** no topo para ver o plano de aula já aprovado.\n- **Privacidade:** este modo roda 100% no seu navegador com dados ilustrativos.',
        rawText: '',
        hasRoutingPreamble: false,
        attachments: [],
        originKind: 'real',
        createdAt: now - 30_000,
      },
    ],
    queueItems: [],
    materials: [],
    bridges: [
      { nodeId: 'local', label: 'Sandbox Demo', online: true, openbotActive: true, readOnlyMonitor: false, hostName: 'browser-sandbox', syncedAgents: rawAgents.length, lastSeenAt: now, version: 'demo', capabilities: { chat: true, nativeQueue: false, attachments: false, imagePreviews: false, measuredUsage: true, localScriptsApi: false, accountIdentities: false, voiceLocal: false, notes: 'Modo demonstração local no navegador.' } },
    ],
    upgradeCatalog: [],
    deliveryReviews: [],
    roomUpgrades: [],
    pendingUpgradeOffers: [],
    agentLessons: [],
    skillSuggestions: [],
    flowEvents: [],
    agentComms: [
      { id: 'dc-1', source: 'local', fromAgentId: 'demo-boss', fromName: 'Orion', toAgentId: 'demo-dev-cto', toName: 'Helena', kind: 'delegacao', summary: 'Plano Master: validar performance 3D e revisão de PR', replyToId: null, confirmedByOpenBot: true, originKind: 'real', createdAt: now - 120_000 },
      { id: 'dc-2', source: 'local', fromAgentId: 'demo-dev-qa', fromName: 'Caio', toAgentId: 'demo-dev-cto', toName: 'Helena', kind: 'resposta', summary: 'PR #42 aprovado no QA — subindo para CTO Dev', replyToId: null, confirmedByOpenBot: true, originKind: 'real', createdAt: now - 60_000 },
      { id: 'dc-3', source: 'local', fromAgentId: 'demo-edu-cto', fromName: 'Coord. Clara', toAgentId: 'demo-boss', toName: 'Orion', kind: 'resposta', summary: 'Plano de aula + gabarito revisados e liberados para o Dono', replyToId: null, confirmedByOpenBot: true, originKind: 'real', createdAt: now - 25_000 },
    ],
    org: {
      initialized: true,
      anchorVersion: 4,
      layoutMode: 'constelacao',
      hives,
      links,
      profiles,
      finops: { mode: 'equilibrado', autoEscalateOnReject: true, preferEconomyForSimple: true, maxEffortForSecurityAndPR: true, directorAgentId: 'demo-fin-cto', dailyBudgetUsd: 25, autoEconomyOnBudget: true },
      budgetStatus: { spentUsd24h: 0.14, dailyBudgetUsd: 25, pctUsed: 1, alertLevel: 'ok' },
      playbooks: [
        { id: 'pb-instagram-completo', name: 'Post Instagram (Pauta → Edição → QA → Post)', hiveId: 'social', titleTemplate: 'Pacote completo para Instagram', promptTemplate: 'Objetivo: pesquisa de pauta, edição 4:5 com mídia real, QA visual (espaçamento, fonte, imagem) e legenda PT-BR limpa.', autonomous: true, builtIn: true },
        { id: 'pb-dev-pr', name: 'Review de PR & Testes', hiveId: 'dev', titleTemplate: 'Revisar PR e validar testes', promptTemplate: 'Objetivo: revisar diff/PR, rodar testes e listar ajustes objetivos antes do merge.', autonomous: true, builtIn: true },
        { id: 'pb-sec-owasp', name: 'Auditoria OWASP (Red → Blue)', hiveId: 'blue-team', titleTemplate: 'Auditoria OWASP e hardening', promptTemplate: 'Objetivo: auditar autenticação, controle de acesso e headers de segurança (OWASP Top 10).', autonomous: true, builtIn: true },
        { id: 'pb-aula-prof', name: 'Plano de Aula 50 min + Gabarito', hiveId: 'professora-demo', titleTemplate: 'Plano de aula + exercícios revisados', promptTemplate: 'Objetivo: criar plano de aula de 50 min + 6 questões progressivas com gabarito conferido.', autonomous: true, builtIn: true },
      ],
      instagram: {
        accountHandle: 'colmeia_demo',
        connectionMode: 'meta_graph_api',
        defaultAspect: '4:5',
        requireOwnerApprovalBeforePublish: true,
        preferAuthenticMedia: true,
        qaChecklist: [
          'Espaçamento, alinhamento e margens seguras (sem corte no feed 4:5 ou Reels 9:16)',
          'Fonte, hierarquia tipográfica e leitura confortável em 360px no celular',
          'Qualidade da imagem, contraste e capturas reais do projeto (sem visual artificial)',
          'Legenda em PT-BR natural, parágrafos curtos e sem emojis',
          'Ordem das telas, capa, alt-text, conta de destino e confirmação final',
        ],
        lastTestAt: now,
        lastTestStatus: 'pronto_manual',
        lastTestDetail: 'Modo demonstração — na instância real conecta via Meta Graph API (secrets) ou OpenBot local.',
        publishedCount: 0,
      },
      finopsTelemetry: {
        codex: { provider: 'codex', accountsCount: 8, healthyAccounts: 8, avgQuotaPct: 92, measuredCostUsd24h: 0.084, measuredTokens24h: 48200, activeTurns: 2, recentRateLimitErrors: 0, status: 'saudavel', updatedAt: now, source: 'demo-sandbox' },
        gemini: { provider: 'gemini', accountsCount: 2, healthyAccounts: 2, avgQuotaPct: 88, measuredCostUsd24h: 0.032, measuredTokens24h: 26800, activeTurns: 1, recentRateLimitErrors: 0, status: 'saudavel', updatedAt: now, source: 'demo-sandbox' },
        claude: { provider: 'claude', accountsCount: 1, healthyAccounts: 1, avgQuotaPct: 76, measuredCostUsd24h: 0.024, measuredTokens24h: 8400, activeTurns: 1, recentRateLimitErrors: 0, status: 'saudavel', updatedAt: now, source: 'demo-sandbox' },
      },
      lastFailover: null,
      chains,
      templates: [
        {
          id: 'professora',
          name: 'Equipe de Professora',
          shortName: 'Aulas',
          kind: 'education',
          accent: '#a78bfa',
          paletteIdx: 2,
          mission: 'Organizar planos de aula, atividades, provas, slides e materiais didáticos.',
          rules: ['Revisar gabarito antes de entregar.'],
          roles: [{ name: 'Coord. Pedagógica' }, { name: 'Auxiliar de Aulas' }, { name: 'Criador de Provas & Slides' }],
        },
      ],
      missingRolesCount: 0,
      missingRolesPreview: [],
    },
    metrics: {
      totalAgents: rawAgents.length,
      totalRealAgentsAll: rawAgents.length,
      archivedAgents: 0,
      localAgents: rawAgents.length,
      vpsAgents: 0,
      activeAgents: 4,
      demoAgents: 0,
      measuredTokensIn: 62000,
      measuredTokensOut: 21400,
      measuredTokensTotal: 83400,
      measuredCostUsd: 0.14,
      totalTokensUsed: 42000,
      totalTokensSaved: 36500,
      savingsPct: 46,
      estimationLabel: 'Demonstração',
      estimationDetail: 'Dados ilustrativos do modo demonstração.',
    },
    serverTime: now,
  };
}
