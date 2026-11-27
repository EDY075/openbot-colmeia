import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChainReviewTransition,
  createInitialOrgState,
  defaultFinOpsPolicy,
  HIVE_TEMPLATES,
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
