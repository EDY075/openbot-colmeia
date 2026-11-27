import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRODUCT_NAME,
  ROOM_UPGRADE_CATALOG,
  classifyAgentWorkspaceScope,
  evaluateDeliveryReview,
  getRoleLearningProfile,
  pickThreeUpgradeOptions,
} from '../src/office-domain.ts';

test('Nome do produto é Colmeia Office e catálogo possui 5 categorias', () => {
  assert.equal(PRODUCT_NAME, 'Colmeia Office');
  const cats = new Set(ROOM_UPGRADE_CATALOG.map((i) => i.category));
  assert.ok(cats.has('pc') && cats.has('cadeira') && cats.has('tapete') && cats.has('quadro') && cats.has('led'));
});

test('Classificação de mapa arquiva GTA e Créditos de API, mantém áreas úteis e marca função mista', () => {
  assert.equal(classifyAgentWorkspaceScope('GTA VI | Roteiro', 'Roteiro original da Operação GTA VI').archivedByDefault, true);
  assert.equal(classifyAgentWorkspaceScope('Créditos — Pesquisa de IA', 'Pesquisa oficial de benefícios de IA').archivedByDefault, true);
  assert.equal(classifyAgentWorkspaceScope('Rafael', 'Engenheiro de software — interface e integração').archivedByDefault, false);
  assert.equal(classifyAgentWorkspaceScope('Theo', 'Editor de vídeo profissional e direção audiovisual').archivedByDefault, false);
  assert.equal(classifyAgentWorkspaceScope('Lucas / Engenharia de Áudio', 'Engenharia de Áudio').archivedByDefault, false);
  assert.equal(classifyAgentWorkspaceScope('Caio', 'QA de automação, regressão e qualidade técnica').archivedByDefault, false);

  const breno = classifyAgentWorkspaceScope('Breno / Social & Design', 'Social & Design');
  assert.equal(breno.archivedByDefault, false);
  assert.equal(breno.mixedRole, true);

  const ponte = classifyAgentWorkspaceScope('Ponte WhatsApp do Júnior', 'Entrada de mensagens para o coordenador Júnior');
  assert.equal(ponte.mixedRole, true);
});

test('Recompensa de entrega exige qualidade primeiro (>= 85)', () => {
  const fastLowQuality = evaluateDeliveryReview({
    qualityScore: 70,
    speedVsDeadline: 'adiantado',
    reworkAvoided: true,
    firstPassApproved: true,
  });
  assert.equal(fastLowQuality.qualifiedForUpgrade, false);
  assert.equal(fastLowQuality.celebrationEligible, false);

  const firstPassHigh = evaluateDeliveryReview({
    qualityScore: 95,
    speedVsDeadline: 'no_prazo',
    reworkAvoided: true,
    firstPassApproved: true,
  });
  assert.equal(firstPassHigh.qualifiedForUpgrade, true);
  assert.equal(firstPassHigh.celebrationEligible, true);
});

test('pickThreeUpgradeOptions seleciona até 3 itens ainda não instalados', () => {
  const first = pickThreeUpgradeOptions([]);
  assert.equal(first.length, 3);

  const afterTwo = pickThreeUpgradeOptions([first[0].id, first[1].id]);
  assert.equal(afterTwo.length, 3);
  assert.ok(!afterTwo.some((i) => i.id === first[0].id || i.id === first[1].id));
});

test('getRoleLearningProfile devolve skills coerentes com a função do agente', () => {
  const qa = getRoleLearningProfile('Caio', 'QA de automação, regressão e qualidade técnica');
  assert.equal(qa.area, 'qa');
  assert.ok(qa.baseSkills.length >= 2);
  assert.ok(qa.nextSkillPool[0].reason.length > 10);
  assert.ok(qa.nextSkillPool[0].sourceLabel.length > 5);
});
