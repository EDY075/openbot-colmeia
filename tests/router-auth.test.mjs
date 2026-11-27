import test from 'node:test';
import assert from 'node:assert/strict';
import { generateOtp6, signSession, verifySession, timingSafeEqualString, isTrustedOrigin } from '../src/auth.ts';
import { planTaskRouting, compactMessageTokens, stripRoutingPreamble } from '../src/router.ts';

const MOCK_ACCOUNTS = [
  { id: 'c1', label: 'Codex #1', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 2, quotaPct: 80 },
  { id: 'c2', label: 'Codex #2', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95 },
  { id: 'cl1', label: 'Claude #1', provider: 'claude', location: 'hibrido', status: 'ativa', activeTasks: 0, quotaPct: 90 },
  { id: 'g1', label: 'Gemini #1', provider: 'gemini', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 96 },
];

const MOCK_AGENTS = [
  { id: 'orch', name: 'Júnior', role: 'Orquestrador', source: 'local', provider: 'codex', model: 'gpt-6.2-sol', effort: 'high', accountId: 'c1', status: 'trabalhando', isOrchestrator: true, isCorrector: false },
  { id: 'dev', name: 'Rafael', role: 'Engenheiro frontend UI 3D', source: 'local', provider: 'codex', model: 'gpt-6.2-sol', effort: 'medium', accountId: 'c2', status: 'ocioso', isOrchestrator: false, isCorrector: false },
  { id: 'sec', name: 'Davi', role: 'Segurança 2FA Cloudflare', source: 'local', provider: 'claude', model: 'claude-sonnet-4.6', effort: 'high', accountId: 'cl1', status: 'ocioso', isOrchestrator: false, isCorrector: true },
  { id: 'qa', name: 'Marcos', role: 'Revisão independente de código', source: 'local', provider: 'codex', model: 'gpt-6.2-sol', effort: 'high', accountId: 'c2', status: 'ocioso', isOrchestrator: false, isCorrector: true },
];

test('OTP 2FA gera exatamente 6 dígitos numéricos', () => {
  for (let i = 0; i < 30; i++) {
    const code = generateOtp6();
    assert.match(code, /^\d{6}$/);
  }
});

test('Sessão HMAC assina com sv, verifica e rejeita token adulterado', async () => {
  const secret = 'segredo-de-teste-super-seguro-32-chars';
  const token = await signSession({ email: 'user@test.com', role: 'owner', sv: 3, iat: Date.now(), exp: Date.now() + 60_000 }, secret);
  const ok = await verifySession(token, secret);
  assert.equal(ok?.email, 'user@test.com');
  assert.equal(ok?.sv, 3);

  const tampered = token.slice(0, -2) + 'xx';
  const bad = await verifySession(tampered, secret);
  assert.equal(bad, null);
});

test('isTrustedOrigin aceita mesma origem e bloqueia cross-site', () => {
  const same = new Request('https://colmeia.exemplo.com/api/tasks', {
    method: 'POST',
    headers: { Origin: 'https://colmeia.exemplo.com' },
  });
  const evil = new Request('https://colmeia.exemplo.com/api/tasks', {
    method: 'POST',
    headers: { Origin: 'https://site-malicioso.com' },
  });
  assert.equal(isTrustedOrigin(same), true);
  assert.equal(isTrustedOrigin(evil), false);
});

test('timingSafeEqualString compara com precisão', async () => {
  assert.equal(await timingSafeEqualString('abc123', 'abc123'), true);
  assert.equal(await timingSafeEqualString('abc123', 'abc124'), false);
});

test('Roteador escolhe esforço Max para tarefa crítica de segurança e corretor distinto do executor', () => {
  const plan = planTaskRouting(
    'Fazer auditoria profunda de segurança e 2FA em produção na arquitetura completa do Cloudflare',
    MOCK_AGENTS,
    MOCK_ACCOUNTS
  );
  assert.equal(plan.effort, 'max');
  assert.equal(plan.executorId, 'sec');
  assert.notEqual(plan.correctorId, plan.executorId);
  assert.equal(plan.needsCorrectionPass, true);
  assert.ok(plan.savingsPct > 20);
});

test('Roteador faz failover automático quando conta preferida está no limite ou com cota <= 10%', () => {
  const accountsWithLimit = MOCK_ACCOUNTS.map((a) => (a.id === 'c2' ? { ...a, status: 'limite', quotaPct: 5 } : a));
  const plan = planTaskRouting('Melhorar layout CSS da interface', MOCK_AGENTS, accountsWithLimit);
  assert.equal(plan.accountId, 'c1');
  assert.ok(plan.failoverNote && plan.failoverNote.includes('Failover automático'));
});

test('Roteador escolhe esforço Baixo para tarefa simples e economiza tokens', () => {
  const plan = planTaskRouting('Ajustar texto rápido do botão', MOCK_AGENTS, MOCK_ACCOUNTS);
  assert.equal(plan.effort, 'low');
  assert.equal(plan.effortLabelPt, 'Baixo');
  assert.ok(plan.estimatedCompactTokens < plan.estimatedRawTokens);
});

test('compactMessageTokens estima redução consistente de tokens', () => {
  const res = compactMessageTokens('Contrato validado: endpoint /api/tasks pronto para revisão do QA.');
  assert.ok(res.compactTokens < res.rawTokensEst);
});

test('stripRoutingPreamble remove preâmbulo interno de orquestração e preserva apenas o pedido limpo', () => {
  const raw =
    'Você recebeu uma tarefa pelo modo de orquestração da Colmeia.\n' +
    'Planeje a execução e delegue apenas quando necessário.\n\n' +
    'Pedido do usuário:\n' +
    'Verificar contas do OpenBot sem expor credenciais';
  const out = stripRoutingPreamble(raw);
  assert.equal(out.hadPreamble, true);
  assert.equal(out.cleanText, 'Verificar contas do OpenBot sem expor credenciais');
  assert.ok(out.routingMeta.includes('modo de orquestração'));

  const bracket = stripRoutingPreamble('[ALTO · gpt-6.2-sol · Codex #1] Corrigir teste do filtro');
  assert.equal(bracket.hadPreamble, true);
  assert.equal(bracket.cleanText, 'Corrigir teste do filtro');
});

test('Roteador marca economia como estimativa explícita com fórmula explicativa', () => {
  const plan = planTaskRouting('Melhorar acessibilidade da barra móvel', MOCK_AGENTS, MOCK_ACCOUNTS);
  assert.equal(plan.isEstimated, true);
  assert.ok(plan.estimationFormula.toLowerCase().includes('estimativa'));
  assert.ok(plan.estimationFormula.toLowerCase().includes('demonstração'));
});
