// Testes focados de contrato E2E da Colmeia Office (rodados contra ambiente local 127.0.0.1:8787, sem tocar em Cloudflare/VPS/OpenBot real)
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.COLMEIA_E2E_URL || '';

async function req(path, opts = {}) {
  const res = await fetch(BASE + path, opts);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, json, text };
}

const TEST_EMAIL = process.env.TEST_ADMIN_EMAIL || 'admin@example.com';
const TEST_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'dev-local-password';

async function loginCookie() {
  const s1 = await req('/api/auth/login-start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  assert.equal(s1.status, 200);
  if (s1.json.directLogin) {
    return s1.headers.get('set-cookie').split(';')[0];
  }
  const s2 = await req('/api/auth/verify-2fa', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE },
    body: JSON.stringify({
      challengeId: s1.json.challengeId,
      email: TEST_EMAIL,
      code: s1.json.devPreviewCode,
    }),
  });
  assert.equal(s2.status, 200);
  return s2.headers.get('set-cookie').split(';')[0];
}

test('E2E Colmeia Office: reais vs demo, arquivados, VPS read-only, entrega honesta, recompensas, upgrades, aprendizado e estados', { skip: !BASE }, async () => {
  const cookie = await loginCookie();
  const headers = { 'Content-Type': 'application/json', Origin: BASE, Cookie: cookie };

  // Limpa dados temporários antes de iniciar
  await req('/api/test/scenario', { method: 'POST', headers, body: JSON.stringify({ scenario: 'office_reset_demo' }) });

  // 1. Nome do produto (Colmeia Office) e contagem validada de 11 contas
  const health = await req('/api/health');
  assert.equal(health.json.app, 'Colmeia Office');

  const st0 = await req('/api/state', { headers });
  assert.equal(st0.status, 200);
  assert.equal(st0.json.productName, 'Colmeia Office');
  assert.equal(st0.json.accountsSummary.codex, 8);
  assert.equal(st0.json.accountsSummary.gemini, 2);
  assert.equal(st0.json.accountsSummary.claude, 1);
  assert.equal(st0.json.accountsSummary.total, 11);

  // 2. Arquivamento automático de GTA e Créditos de API preservando todos no conjunto real
  const realAll = st0.json.agents.filter((a) => a.originKind === 'real');
  const archivedReal = realAll.filter((a) => a.archived);
  const activeReal = realAll.filter((a) => !a.archived);
  assert.ok(archivedReal.length >= 10, 'GTA VI e Créditos devem estar em Arquivados');
  assert.ok(activeReal.length >= 15, 'Engenharia, vídeo, design, áudio e QA devem permanecer na vista principal');
  assert.ok(!activeReal.some((a) => /\bgta\b|cr[eé]ditos\s*[—–-]/i.test(a.name)), 'Nenhum agente dedicado a GTA/Créditos na vista principal');

  // Teste de restaurar e arquivar de volta (sem excluir no OpenBot)
  const gtaSample = archivedReal[0];
  const stRestored = await req(`/api/agents/${encodeURIComponent(gtaSample.id)}/archive`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ archived: false, decision: 'keep' }),
  });
  assert.equal(stRestored.status, 200);
  assert.equal(stRestored.json.agents.find((a) => a.id === gtaSample.id).archived, false);

  const stReArchived = await req(`/api/agents/${encodeURIComponent(gtaSample.id)}/archive`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ archived: true, decision: 'archive' }),
  });
  assert.equal(stReArchived.status, 200);
  assert.equal(stReArchived.json.agents.find((a) => a.id === gtaSample.id).archived, true);

  // 3. VPS offline em acompanhamento (403 em qualquer mutação)
  const stVps = await req('/api/test/scenario', {
    method: 'POST',
    headers,
    body: JSON.stringify({ scenario: 'vps_offline_sample' }),
  });
  assert.equal(stVps.status, 200);
  const vpsBridge = stVps.json.bridges.find((b) => b.nodeId === 'vps');
  assert.equal(vpsBridge.readOnlyMonitor, true);
  assert.equal(vpsBridge.online, false);

  assert.equal(
    (await req('/api/orchestrator', { method: 'POST', headers, body: JSON.stringify({ agentId: 'vps:sentinel-monitor' }) })).status,
    403
  );
  assert.equal(
    (await req('/api/agents/vps%3Asentinel-monitor', { method: 'PATCH', headers, body: JSON.stringify({ effort: 'max' }) })).status,
    403
  );
  assert.equal(
    (await req('/api/tasks', { method: 'POST', headers, body: JSON.stringify({ prompt: 'Bloqueio VPS', executorId: 'vps:sentinel-monitor' }) })).status,
    403
  );

  // 4. Analisar (rascunho) vs Orquestrar (idempotente) + Chat direto (/api/messages)
  const beforeTasksCount = stVps.json.tasks.length;
  const preview = await req('/api/tasks/preview', {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt: 'Checar contrato da fila nativa' }),
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.json.draftState, 'rascunho');
  const stAfterPreview = await req('/api/state', { headers });
  assert.equal(stAfterPreview.json.tasks.length, beforeTasksCount);

  const realLocalActive = stAfterPreview.json.agents.filter((a) => a.originKind === 'real' && a.source === 'local' && !a.archived);
  const authorizedAg = realLocalActive.find((a) => a.localScriptsAuthorized) || realLocalActive[0];
  const unauthorizedAg = realLocalActive.find((a) => !a.localScriptsAuthorized);

  // Chat direto autorizado com anexo de imagem + idempotência sem duplicata
  const chatIdem = `test-chat-${Date.now()}`;
  const miniSvg = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#38bdf8"/></svg>').toString('base64');
  const m1 = await req('/api/messages', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      fromAgentId: 'user:owner',
      toAgentId: authorizedAg.id,
      kind: 'consulta',
      summary: 'Teste chat autorizado com print',
      idempotencyKey: chatIdem,
      attachments: [{ name: 'print-teste.svg', mimeType: 'image/svg+xml', previewKind: 'image', previewUrl: miniSvg, sizeBytes: 120 }],
    }),
  });
  assert.equal(m1.status, 201);
  assert.equal(m1.json.deliveryState, 'aceito_colmeia');
  const m2 = await req('/api/messages', {
    method: 'POST',
    headers,
    body: JSON.stringify({ fromAgentId: 'user:owner', toAgentId: authorizedAg.id, kind: 'consulta', summary: 'Teste chat autorizado com print', idempotencyKey: chatIdem }),
  });
  assert.equal(m2.json.idempotentReplay, true);
  assert.equal(m2.json.id, m1.json.id);

  // Apelido visual de conta (PATCH /api/accounts/:id) e restauração do rótulo original
  const firstAcc = st0.json.accounts.find((a) => a.id === 'codex:default');
  if (firstAcc) {
    const ren = await req('/api/accounts/codex%3Adefault', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ label: 'Codex Principal (Apelido Teste)' }),
    });
    assert.equal(ren.status, 200);
    assert.equal(ren.json.accounts.find((a) => a.id === 'codex:default').label, 'Codex Principal (Apelido Teste)');
    await req('/api/accounts/codex%3Adefault', { method: 'PATCH', headers, body: JSON.stringify({ label: firstAcc.label }) });
  }

  // Chat direto para agente sem Local scripts -> falha explícita
  if (unauthorizedAg) {
    const mFail = await req('/api/messages', {
      method: 'POST',
      headers,
      body: JSON.stringify({ fromAgentId: 'user:owner', toAgentId: unauthorizedAg.id, kind: 'consulta', summary: 'Teste falha Local scripts' }),
    });
    assert.equal(mFail.status, 201);
    assert.equal(mFail.json.deliveryState, 'falha');
  }

  // Recibo 'spool' do bridge NÃO marca recebido_openbot!
  const taskIdem = `test-idem-${Date.now()}`;
  const disp1 = await req('/api/tasks', {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt: 'Teste entrega idempotente', executorId: authorizedAg.id, idempotencyKey: taskIdem }),
  });
  assert.equal(disp1.status, 201);
  await req('/api/bridge/ack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dev-bridge-token' },
    body: JSON.stringify({ commandId: 'cmd_dummy', taskId: disp1.json.taskId, status: 'spool', detail: 'Somente spool local' }),
  });
  const stAfterSpool = await req('/api/state', { headers });
  assert.equal(stAfterSpool.json.tasks.find((t) => t.id === disp1.json.taskId).deliveryState, 'aceito_colmeia');

  // 5. Recompensa de entrega aprovada de primeira -> comemoração sem duplicata + 3 upgrades + escolha salva + aprendizado separado pendente!
  const targetRewardAg = realLocalActive.find((a) => a.name.includes('Caio')) || authorizedAg;
  const delivId = `test-deliv-${Date.now()}`;
  const rev1 = await req('/api/deliveries/review', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      deliveryId: delivId,
      agentId: targetRewardAg.id,
      title: 'Validação de contrato e matriz responsiva',
      qualityScore: 95,
      speedVsDeadline: 'adiantado',
      reworkAvoided: true,
      reworkNote: 'Checklist antecipado evitou retrabalho.',
      firstPassApproved: true,
    }),
  });
  assert.equal(rev1.status, 201);
  assert.equal(rev1.json.celebrationEligible, true);
  assert.ok(rev1.json.upgradeOffer && rev1.json.upgradeOffer.options.length === 3);
  assert.ok(rev1.json.skillSuggestion && rev1.json.skillSuggestion.status === 'pendente');

  // Marca como celebrada e reenvia mesmo deliveryId -> NÃO celebra de novo!
  await req(`/api/deliveries/${encodeURIComponent(delivId)}/celebrated`, { method: 'POST', headers, body: '{}' });
  const revDup = await req('/api/deliveries/review', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      deliveryId: delivId,
      agentId: targetRewardAg.id,
      title: 'Validação de contrato e matriz responsiva',
      qualityScore: 95,
      firstPassApproved: true,
    }),
  });
  assert.equal(revDup.json.duplicate, true);
  assert.equal(revDup.json.celebrationEligible, false);

  // Escolhe 1 item dentre as 3 opções e verifica persistência no snapshot (sem aprovar skill automaticamente!)
  const chosenOpt = rev1.json.upgradeOffer.options[0];
  const upgRes = await req(`/api/agents/${encodeURIComponent(targetRewardAg.id)}/upgrades/choose`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ offerId: rev1.json.upgradeOffer.id, itemId: chosenOpt.id }),
  });
  assert.equal(upgRes.status, 200);
  const agAfterUpg = upgRes.json.snapshot.agents.find((a) => a.id === targetRewardAg.id);
  assert.ok(agAfterUpg.installedUpgrades.includes(chosenOpt.id));
  // Garante separação: escolher upgrade visual NUNCA aprova/instala a sugestão de skill!
  const skStillPending = upgRes.json.snapshot.skillSuggestions.find((s) => s.id === rev1.json.skillSuggestion.id);
  assert.equal(skStillPending.status, 'pendente');

  // 6. Troca de Orquestrador (coroa dourada) + restaura Júnior no centro
  const otherLocal = realLocalActive.find((a) => !a.isOrchestrator);
  if (otherLocal) {
    const sw = await req('/api/orchestrator', { method: 'POST', headers, body: JSON.stringify({ agentId: otherLocal.id }) });
    assert.equal(sw.status, 200);
    assert.equal(sw.json.orchestratorId, otherLocal.id);
    const jr = realLocalActive.find((a) => a.name.includes('Júnior'));
    if (jr) await req('/api/orchestrator', { method: 'POST', headers, body: JSON.stringify({ agentId: jr.id }) });
  }

  // 7. Estados reais variados + Rajada de comunicações confirmadas (delegações, respostas inversas e agrupamento)
  const stStates = await req('/api/test/scenario', { method: 'POST', headers, body: JSON.stringify({ scenario: 'office_states_demo' }) });
  assert.equal(stStates.status, 200);
  const statuses = new Set(stStates.json.agents.filter((a) => a.originKind === 'real' && !a.archived).map((a) => a.status));
  assert.ok(statuses.has('em_andamento') && statuses.has('pensando') && statuses.has('preparando_resposta') && statuses.has('respondeu') && statuses.has('esperando'));

  const stComms = await req('/api/test/scenario', { method: 'POST', headers, body: JSON.stringify({ scenario: 'office_comms_burst_demo' }) });
  assert.equal(stComms.status, 200);
  const testComms = (stComms.json.agentComms || []).filter((c) => c.id.startsWith('test-comm-'));
  assert.equal(testComms.length, 8);
  assert.ok(testComms.every((c) => c.confirmedByOpenBot === true));
  assert.ok(testComms.some((c) => c.kind === 'delegacao') && testComms.some((c) => c.kind === 'resposta') && testComms.some((c) => c.kind === 'consulta'));

  // 8. Autonomia total: adicionar novo Orquestrador, Harness multi-agente, delegar/editar tarefa e Estúdio
  const createdOrch = await req('/api/agents', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'Atlas Orquestrador Teste',
      role: 'Orquestração estratégica temporária',
      provider: 'codex',
      model: 'gpt-6-luna',
      effort: 'high',
      paletteIdx: 2,
      makeOrchestrator: true,
    }),
  });
  assert.equal(createdOrch.status, 201);
  const atlas = createdOrch.json.agents.find((a) => a.name === 'Atlas Orquestrador Teste');
  assert.ok(atlas && atlas.isOrchestrator === true && atlas.cellIndex === 0, 'Novo Orquestrador deve nascer no centro [0,0]');

  // Restaura Júnior e remove agente de teste
  const jrBack = createdOrch.json.agents.find((a) => a.originKind === 'real' && a.name.includes('Júnior'));
  if (jrBack) {
    const backRes = await req('/api/orchestrator', { method: 'POST', headers, body: JSON.stringify({ agentId: jrBack.id }) });
    assert.equal(backRes.status, 200);
    assert.equal(backRes.json.orchestratorId, jrBack.id);
  }
  const delAtlas = await req(`/api/agents/${encodeURIComponent(atlas.id)}`, { method: 'DELETE', headers });
  assert.equal(delAtlas.status, 200);
  assert.ok(!delAtlas.json.agents.some((a) => a.id === atlas.id));

  // Harness: alinhamento multi-agente do Orquestrador + delegação + edição de tarefa
  const harnessRes = await req('/api/harness/orchestrate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt: 'Alinhar arquitetura, design e QA para release v3', mode: 'align' }),
  });
  assert.equal(harnessRes.status, 201);
  assert.ok(harnessRes.json.taskId && harnessRes.json.events.length >= 2);

  const patchTask = await req(`/api/tasks/${encodeURIComponent(harnessRes.json.taskId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ status: 'em_execucao', rationale: 'Atualizado via teste E2E' }),
  });
  assert.equal(patchTask.status, 200);
  assert.equal(patchTask.json.tasks.find((t) => t.id === harnessRes.json.taskId).status, 'em_execucao');

  const delTarget = realLocalActive.find((a) => !a.isOrchestrator);
  if (delTarget) {
    const delRes = await req(`/api/tasks/${encodeURIComponent(harnessRes.json.taskId)}/delegate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetAgentIds: [delTarget.id], instruction: 'Validar performance 60fps' }),
    });
    assert.equal(delRes.status, 200);
    assert.ok(delRes.json.delegatedTo.includes(delTarget.id));
  }

  // Preferências do Estúdio de Personalização & Performance
  const savePrefs = await req('/api/studio-prefs', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ bgMode: 'hexgrid', perfProfile: 'ultra', theme: 'obsidiana' }),
  });
  assert.equal(savePrefs.status, 200);
  const getPrefs = await req('/api/studio-prefs', { headers });
  assert.equal(getPrefs.status, 200);
  assert.equal(getPrefs.json.bgMode, 'hexgrid');
  assert.equal(getPrefs.json.perfProfile, 'ultra');

  // Limpa dados temporários de teste
  await req('/api/test/scenario', { method: 'POST', headers, body: JSON.stringify({ scenario: 'office_reset_demo' }) });
});
