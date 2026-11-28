import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChainReviewTransition,
  buildAutonomousStagePrompt,
  compactPromptForDispatch,
  computeFinOpsBudgetStatus,
  createInitialOrgState,
  DEFAULT_PLAYBOOKS,
  defaultFinOpsPolicy,
  findRelatedApprovedDeliverables,
  HIVE_TEMPLATES,
  parseAutonomousReviewVerdict,
  reconcileOrgWithAgents,
  recommendModelForChain,
} from '../src/org-hierarchy.ts';

test('Multi-Colmeia inicial nasce com Boss Master + 6 diretorias conectadas por fios', () => {
  const org = createInitialOrgState();
  const ids = org.hives.map((h) => h.id);
  assert.deepEqual(ids, ['conselho', 'dev', 'blue-team', 'red-team', 'edicao', 'social', 'finops']);
  assert.ok(org.links.some((l) => l.fromHiveId === 'red-team' && l.toHiveId === 'blue-team'));
  assert.ok(org.links.some((l) => l.fromHiveId === 'edicao' && l.toHiveId === 'social'));
  assert.ok(org.links.some((l) => l.fromHiveId === 'conselho' && l.toHiveId === 'finops'));
  assert.ok(HIVE_TEMPLATES.some((t) => t.id === 'professora'));
});

test('Auto-organização distribui agentes reais por área e monta cadeia reportsTo até o Boss Supremo', () => {
  const org = createInitialOrgState();
  const sampleAgents = [
    { id: 'ag-jr', name: 'Júnior', role: 'Orquestrador central', roleArea: 'orquestracao', isOrchestrator: true },
    { id: 'ag-hel', name: 'Helena', role: 'Arquiteta de Software', roleArea: 'engenharia' },
    { id: 'ag-caio', name: 'Caio', role: 'QA e revisão independente', roleArea: 'qa', isCorrector: true },
    { id: 'ag-raf', name: 'Rafael', role: 'Dev Frontend', roleArea: 'engenharia' },
    { id: 'ag-davi', name: 'Davi', role: 'Segurança e privacidade', roleArea: 'seguranca' },
    { id: 'ag-theo', name: 'Theo', role: 'Editor de vídeo', roleArea: 'video' },
    { id: 'ag-sofia', name: 'Sofia', role: 'Social media', roleArea: 'social' },
    { id: 'ag-nina', name: 'Nina', role: 'Planejamento e créditos', roleArea: 'produto' },
    { id: 'ag-egg', name: 'Dr. Eggbot / Orquestração e modelos', role: 'Modelos e custo', roleArea: 'produto' },
    { id: 'ag-wa', name: 'Ponte WhatsApp do Júnior', role: 'Canal WhatsApp', roleArea: 'orquestracao' },
  ];
  reconcileOrgWithAgents(org, sampleAgents);

  assert.equal(org.profiles['ag-jr'].rank, 'boss');
  assert.equal(org.profiles['ag-jr'].hiveId, 'conselho');
  assert.equal(org.profiles['ag-jr'].reportsTo, null);

  assert.equal(org.profiles['ag-hel'].hiveId, 'dev');
  assert.equal(org.profiles['ag-hel'].rank, 'cto');
  assert.equal(org.profiles['ag-hel'].reportsTo, 'ag-jr');

  assert.equal(org.profiles['ag-caio'].hiveId, 'dev');
  assert.equal(org.profiles['ag-caio'].rank, 'lead');
  assert.equal(org.profiles['ag-caio'].reportsTo, 'ag-hel');

  assert.equal(org.profiles['ag-raf'].hiveId, 'dev');
  assert.equal(org.profiles['ag-raf'].reportsTo, 'ag-caio');

  assert.equal(org.profiles['ag-davi'].hiveId, 'blue-team');
  assert.equal(org.profiles['ag-theo'].hiveId, 'edicao');
  assert.equal(org.profiles['ag-sofia'].hiveId, 'social');
  assert.equal(org.profiles['ag-wa'].hiveId, 'social');
  assert.equal(org.profiles['ag-nina'].hiveId, 'finops');
  assert.equal(org.profiles['ag-egg'].hiveId, 'finops');
  assert.equal(org.profiles['ag-egg'].rank, 'finops');
});

test('Diretor FinOps economiza em tarefa simples e escala esforço em segurança ou após reprovação', () => {
  const policy = defaultFinOpsPolicy();
  const simple = recommendModelForChain({ prompt: 'Ajustar legenda curta', hiveKind: 'social', policy });
  assert.equal(simple.effort, 'low');
  assert.equal(simple.provider, 'gemini');

  const sec = recommendModelForChain({ prompt: 'Auditoria OWASP e hardening de autenticação', hiveKind: 'blue', policy });
  assert.equal(sec.provider, 'claude');
  assert.equal(sec.effort, 'high');

  const escalated = recommendModelForChain({ prompt: 'Ajustar legenda curta', hiveKind: 'social', policy, reworkCount: 1 });
  assert.equal(escalated.effort, 'medium');
});

test('Cadeia de aprovação faz loop de reprovação (QA/CTO) e só libera para o Dono após aprovação do Boss Supremo', () => {
  const policy = defaultFinOpsPolicy();
  let chain = {
    id: 'ch-1',
    title: 'Implementar tela de alertas',
    prompt: 'Criar alerta de segurança',
    hiveId: 'dev',
    hiveName: 'Engenharia & Dev',
    originTaskId: null,
    stage: 'execucao',
    status: 'em_andamento',
    executorId: 'ag-raf',
    executorName: 'Rafael',
    squadLeadId: 'ag-caio',
    squadLeadName: 'Caio',
    ctoId: 'ag-hel',
    ctoName: 'Helena',
    bossId: 'ag-jr',
    bossName: 'Júnior',
    finopsPlan: recommendModelForChain({ prompt: 'Criar alerta', hiveKind: 'dev', policy }),
    reworkCount: 0,
    deliverableText: '',
    ownerConfirmed: false,
    history: [],
    createdAt: 1,
    updatedAt: 1,
  };

  // 1. Especialista entrega para PR Review (Squad Lead)
  chain = applyChainReviewTransition(chain, 'aprovar', 'PR #42 pronto com testes.', policy, 'dev').updated;
  assert.equal(chain.stage, 'revisao_squad');

  // 2. Líder reprova -> volta para execução com reworkCount = 1 e FinOps escalonado
  const rej = applyChainReviewTransition(chain, 'reprovar', 'Faltou cobrir caso de token expirado.', policy, 'dev');
  chain = rej.updated;
  assert.equal(chain.stage, 'execucao');
  assert.equal(chain.status, 'retrabalho');
  assert.equal(chain.reworkCount, 1);
  assert.equal(rej.beam.kind, 'correcao');

  // 3. Especialista reenvia -> Líder aprova -> CTO aprova -> Boss aprova -> Entrega Final!
  chain = applyChainReviewTransition(chain, 'aprovar', 'PR #42 corrigido com teste de expiração.', policy, 'dev').updated;
  assert.equal(chain.stage, 'revisao_squad');
  chain = applyChainReviewTransition(chain, 'aprovar', 'PR aprovado pelo QA.', policy, 'dev').updated;
  assert.equal(chain.stage, 'revisao_cto');
  chain = applyChainReviewTransition(chain, 'aprovar', 'Arquitetura validada pela CTO.', policy, 'dev').updated;
  assert.equal(chain.stage, 'revisao_boss');
  chain = applyChainReviewTransition(chain, 'aprovar', 'Consolidado e aprovado para o Dono.', policy, 'dev').updated;
  assert.equal(chain.stage, 'aprovado_final');
  assert.equal(chain.status, 'aprovado_final');
  assert.equal(chain.history[chain.history.length - 1].action, 'entregue_dono');
});

test('Fase 2 (B1): parseAutonomousReviewVerdict interpreta entrega, aprovação e reprovação explícita', () => {
  const exec = parseAutonomousReviewVerdict('execucao', 'Relatório pronto com testes passando.');
  assert.equal(exec.decision, 'aprovar');
  assert.equal(exec.deliverableText, 'Relatório pronto com testes passando.');

  const rej = parseAutonomousReviewVerdict('revisao_squad', 'Encontrei falha de CSRF.\nVEREDITO: REPROVADO — corrigir validação de origem.');
  assert.equal(rej.decision, 'reprovar');

  const ok = parseAutonomousReviewVerdict('revisao_cto', 'Arquitetura e testes validados.\nVEREDITO: APROVADO');
  assert.equal(ok.decision, 'aprovar');

  const prompt = buildAutonomousStagePrompt(
    {
      id: 'chain-1',
      title: 'Revisar login',
      prompt: 'Validar cookies HttpOnly',
      hiveId: 'blue-team',
      hiveName: 'Blue Team · Defesa',
      originTaskId: null,
      stage: 'revisao_cto',
      status: 'aguardando_revisao',
      autonomous: true,
      executorId: 'a1',
      executorName: 'Dev',
      squadLeadId: 'a2',
      squadLeadName: 'QA',
      ctoId: 'a3',
      ctoName: 'CTO Blue',
      bossId: 'a4',
      bossName: 'Júnior',
      finopsPlan: recommendModelForChain({ prompt: 'Validar cookies', hiveKind: 'blue', policy: defaultFinOpsPolicy() }),
      reworkCount: 0,
      deliverableText: 'Cookies HttpOnly + SameSite=Lax conferidos.',
      ownerConfirmed: false,
      history: [],
      createdAt: 1,
      updatedAt: 1,
    },
    undefined,
    undefined
  );
  assert.match(prompt, /VEREDITO: APROVADO/);
  assert.match(prompt, /Cookies HttpOnly/);
});

test('Fase 2 (B3): Diretor FinOps faz failover automático quando provedor preferido está limitado ou sem cota', () => {
  const policy = defaultFinOpsPolicy();
  const telemetry = {
    claude: {
      provider: 'claude',
      accountsCount: 1,
      healthyAccounts: 1,
      avgQuotaPct: 6,
      measuredCostUsd24h: 1.2,
      measuredTokens24h: 120000,
      activeTurns: 1,
      recentRateLimitErrors: 3,
      status: 'limitado',
      updatedAt: Date.now(),
      source: 'test',
    },
    codex: {
      provider: 'codex',
      accountsCount: 8,
      healthyAccounts: 8,
      avgQuotaPct: 94,
      measuredCostUsd24h: 0.4,
      measuredTokens24h: 50000,
      activeTurns: 0,
      recentRateLimitErrors: 0,
      status: 'saudavel',
      updatedAt: Date.now(),
      source: 'test',
    },
    gemini: {
      provider: 'gemini',
      accountsCount: 2,
      healthyAccounts: 2,
      avgQuotaPct: 80,
      measuredCostUsd24h: 0.1,
      measuredTokens24h: 20000,
      activeTurns: 0,
      recentRateLimitErrors: 0,
      status: 'saudavel',
      updatedAt: Date.now(),
      source: 'test',
    },
  };
  // Blue Team normalmente escolheria claude -> com claude em 6% (limitado), deve fazer failover para codex!
  const plan = recommendModelForChain({
    prompt: 'Auditar vulnerabilidade OWASP crítica no login',
    hiveKind: 'blue',
    policy,
    telemetry,
  });
  assert.equal(plan.originalProvider, 'claude');
  assert.equal(plan.provider, 'codex');
  assert.equal(plan.failoverApplied, true);
  assert.match(plan.rationale, /Failover automático FinOps/i);
});

test('Fase 3: Compactador real de prompt, busca de entregas aprovadas e Playbooks padrão', () => {
  assert.ok(DEFAULT_PLAYBOOKS.length >= 5);
  const raw = 'Por favor, se puder, gostaria que você pudesse revisar o endpoint https://api.exemplo.com/auth entendeu? Basicamente validar JWT e CORS, tá bom?\nPor favor, se puder, revisar o endpoint https://api.exemplo.com/auth validar JWT e CORS';
  const res = compactPromptForDispatch(raw);
  assert.ok(res.savedCharsPct > 15, `esperava economia > 15%, obteve ${res.savedCharsPct}%`);
  assert.match(res.compacted, /https:\/\/api\.exemplo\.com\/auth/);

  const related = findRelatedApprovedDeliverables('Precisamos criar um plano de aula de energia renovavel com gabarito', [
    {
      id: 'c-ok',
      title: 'Plano de Aula: Energia Renovável + Gabarito',
      prompt: 'Plano de aula',
      hiveId: 'professora',
      hiveName: 'Equipe de Professora',
      originTaskId: null,
      stage: 'aprovado_final',
      status: 'aprovado_final',
      executorId: null,
      executorName: 'Lia',
      squadLeadId: null,
      squadLeadName: 'Beatriz',
      ctoId: null,
      ctoName: 'Clara',
      bossId: null,
      bossName: 'Orion',
      finopsPlan: recommendModelForChain({ prompt: 'aula', hiveKind: 'education', policy: defaultFinOpsPolicy() }),
      reworkCount: 0,
      deliverableText: 'Aula de 50 minutos sobre energia renovável com 6 exercícios e gabarito conferido.',
      ownerConfirmed: false,
      history: [],
      createdAt: 1,
      updatedAt: 1,
    },
  ]);
  assert.equal(related.length, 1);
  assert.equal(related[0].chainId, 'c-ok');
});

test('Fase 3: Teto diário FinOps ativa modo economia automaticamente ao bater 100%', () => {
  const policy = { ...defaultFinOpsPolicy(), mode: 'max_qualidade', dailyBudgetUsd: 10, autoEconomyOnBudget: true };
  const telemetry = {
    codex: {
      provider: 'codex',
      accountsCount: 4,
      healthyAccounts: 4,
      avgQuotaPct: 90,
      measuredCostUsd24h: 12.5,
      measuredTokens24h: 500000,
      activeTurns: 0,
      recentRateLimitErrors: 0,
      status: 'saudavel',
      updatedAt: Date.now(),
      source: 'test',
    },
  };
  const status = computeFinOpsBudgetStatus(policy, telemetry);
  assert.equal(status.alertLevel, 'limite');
  assert.equal(status.pctUsed, 125);

  const plan = recommendModelForChain({
    prompt: 'Ajustar cor do botão no rodapé',
    hiveKind: 'dev',
    policy,
    telemetry,
  });
  assert.equal(plan.budgetGuarded, true);
  assert.equal(plan.mode, 'economia');
  assert.equal(plan.effort, 'low');
});

test('Instagram Studio: template dedicado possui os 5 cargos (Diretor, Pesquisador, Editor, Revisor Visual QA e Publicador) + Playbook', () => {
  const igTpl = HIVE_TEMPLATES.find((t) => t.id === 'instagram');
  assert.ok(igTpl, 'template instagram deve existir em HIVE_TEMPLATES');
  assert.equal(igTpl.roles.length, 5);
  assert.ok(igTpl.roles.some((r) => r.rank === 'cto' && /Diretor Instagram/i.test(r.name)));
  assert.ok(igTpl.roles.some((r) => /Pesquisador/i.test(r.name)));
  assert.ok(igTpl.roles.some((r) => /Editor/i.test(r.name)));
  assert.ok(igTpl.roles.some((r) => r.rank === 'lead' && r.isCorrector && /Revisor Visual/i.test(r.name)));
  assert.ok(igTpl.roles.some((r) => /Publicador/i.test(r.name)));
  assert.ok(DEFAULT_PLAYBOOKS.some((p) => p.id === 'pb-instagram-completo'));
});
