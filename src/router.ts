// Motor de Orquestração Inteligente da Colmeia:
// Classifica tarefa -> escolhe modelo, nível de esforço (low/medium/high/max),
// balanceia entre as 10 contas (7 Codex + 1 Claude + 2 Gemini), seleciona executor e agente de correção,
// e estima economia de tokens via protocolo compacto de comunicação entre agentes.

export type EffortLevel = 'low' | 'medium' | 'high' | 'max';
export type ProviderKind = 'codex' | 'claude' | 'gemini';

export interface AccountInfo {
  id: string;
  label: string;
  provider: ProviderKind;
  location: 'local' | 'vps' | 'hibrido';
  status: 'ativa' | 'limite' | 'pausada';
  activeTasks: number;
  quotaPct: number; // 0..100 restante
}

export interface AgentInfo {
  id: string;
  name: string;
  role: string;
  source: 'local' | 'vps';
  provider: ProviderKind;
  model: string;
  effort: EffortLevel;
  accountId: string | null;
  status:
    | 'trabalhando'
    | 'em_andamento'
    | 'pensando'
    | 'preparando_resposta'
    | 'respondeu'
    | 'esperando'
    | 'ocioso'
    | 'terminou'
    | 'corrigindo'
    | 'offline';
  isOrchestrator: boolean;
  isCorrector: boolean;
}

export interface RoutingDecision {
  domain: string;
  complexity: 'simples' | 'moderada' | 'complexa' | 'critica';
  effort: EffortLevel;
  effortLabelPt: 'Baixo' | 'Médio' | 'Alto' | 'Max';
  provider: ProviderKind;
  model: string;
  accountId: string | null;
  accountLabel: string;
  executorId: string | null;
  executorName: string;
  correctorId: string | null;
  correctorName: string;
  needsCorrectionPass: boolean;
  estimatedRawTokens: number;
  estimatedCompactTokens: number;
  estimatedSavedTokens: number;
  savingsPct: number;
  isEstimated: true;
  estimationFormula: string;
  rationale: string;
  failoverNote?: string;
}

const ESTIMATION_FORMULA =
  'Estimativa baseada na comparação entre briefing compacto (resumo + diff) e reenvio integral de histórico; exclui agentes de demonstração e não representa medição real do provedor.';

// Remove preâmbulos internos de roteamento/orquestração para exibir texto limpo ao usuário por padrão
export function stripRoutingPreamble(rawText: string): { cleanText: string; routingMeta: string; hadPreamble: boolean } {
  const text = String(rawText || '').trim();
  if (!text) return { cleanText: '', routingMeta: '', hadPreamble: false };

  const pedidoMatch = text.match(/(?:^|\n)\s*Pedido do usu[aá]rio\s*:\s*\n([\s\S]+)$/i);
  if (pedidoMatch) {
    const idx = pedidoMatch.index ?? 0;
    return {
      cleanText: pedidoMatch[1].trim(),
      routingMeta: text.slice(0, idx).trim(),
      hadPreamble: true,
    };
  }

  const bracketMatch = text.match(/^(\[(?:BAIXO|M[EÉ]DIO|ALTO|MAX)[^\]]*\])\s+([\s\S]+)$/i);
  if (bracketMatch) {
    return {
      cleanText: bracketMatch[2].trim(),
      routingMeta: bracketMatch[1].trim(),
      hadPreamble: true,
    };
  }

  return { cleanText: text, routingMeta: '', hadPreamble: false };
}

const EFFORT_LABELS: Record<EffortLevel, 'Baixo' | 'Médio' | 'Alto' | 'Max'> = {
  low: 'Baixo',
  medium: 'Médio',
  high: 'Alto',
  max: 'Max',
};

const MODEL_BY_PROVIDER_EFFORT: Record<ProviderKind, Record<EffortLevel, string>> = {
  codex: {
    low: 'gpt-6-luna',
    medium: 'gpt-6-luna',
    high: 'gpt-6.2-sol',
    max: 'gpt-6.2-sol',
  },
  claude: {
    low: 'claude-haiku-4.5',
    medium: 'claude-sonnet-4.6',
    high: 'claude-sonnet-4.6',
    max: 'claude-opus-4.6',
  },
  gemini: {
    low: 'gemini-3.8-flash',
    medium: 'gemini-3.8-flash',
    high: 'gemini-4-pro',
    max: 'gemini-4-pro',
  },
};

interface DomainRule {
  domain: string;
  keywords: RegExp;
  preferredProvider: ProviderKind;
  executorHints: RegExp;
  correctorHints: RegExp;
  baseEffort: EffortLevel;
}

const DOMAIN_RULES: DomainRule[] = [
  {
    domain: 'Segurança & Infraestrutura',
    keywords: /seguran|auth|2fa|cripto|lgpd|pentest|vulnerab|firewall|cloudflare|vps|tunnel|ssl|token|permiss/i,
    preferredProvider: 'claude',
    executorHints: /davi|seguran|infra|helena|bruno/i,
    correctorHints: /davi|marcos|caio/i,
    baseEffort: 'high',
  },
  {
    domain: 'Arquitetura & Backend',
    keywords: /arquitet|api|banco|sql|migra|integra|webhook|worker|durable|servidor|backend|contrato|pipeline/i,
    preferredProvider: 'codex',
    executorHints: /helena|bruno|dev integra|rafael/i,
    correctorHints: /marcos|caio|davi/i,
    baseEffort: 'high',
  },
  {
    domain: 'Frontend & UI/UX',
    keywords: /ui|ux|design|tela|layout|css|three|3d|colmeia|bot[aã]o|responsiv|acessib|interface|frontend/i,
    preferredProvider: 'codex',
    executorHints: /rafael|aurora|lia|breno/i,
    correctorHints: /beatriz|lia|marcos/i,
    baseEffort: 'medium',
  },
  {
    domain: 'QA, Testes & Correção',
    keywords: /corrig|bug|erro|falha|test|qa|regress|revis|audit|quebr|fix/i,
    preferredProvider: 'codex',
    executorHints: /marcos|caio|beatriz|bruno/i,
    correctorHints: /beatriz|caio|marcos/i,
    baseEffort: 'medium',
  },
  {
    domain: 'Audiovisual & Conteúdo',
    keywords: /v[ií]deo|corte|roteiro|[aá]udio|mix|edit|gta|youtube|reels|social|instagram|linkedin|post/i,
    preferredProvider: 'gemini',
    executorHints: /theo|lucas|sofia|breno|audiovisual|roteiro/i,
    correctorHints: /[ií]ris|gta vi \| qa|beatriz/i,
    baseEffort: 'medium',
  },
  {
    domain: 'Pesquisa, Produto & Créditos',
    keywords: /pesquis|cr[eé]dit|benef[ií]c|nuvem|document|plano|requisit|estrat[eé]g|radar|resumo/i,
    preferredProvider: 'gemini',
    executorHints: /nina|clara|pesquisa|radar|coordena/i,
    correctorHints: /revis[aã]o|evid[eê]nc|beatriz|marcos/i,
    baseEffort: 'low',
  },
];

function detectComplexity(prompt: string, base: EffortLevel): { complexity: RoutingDecision['complexity']; effort: EffortLevel } {
  const text = prompt.trim();
  const len = text.length;
  const maxSignals = /(cr[ií]tic|produ[çc][aã]o|arquitetura completa|do zero|refator.*inteir|seguran.*total|m[aá]ximo|max|urgente.*complex|auditoria profunda|multi-agente)/i;
  const highSignals = /(integrar|migrar|2fa|cloudflare|vps|tempo real|orquestr|corrig.*complex|otimiz|performance|deploy)/i;
  const lowSignals = /(ajusta|cor|texto|renome|trocar r[oó]tulo|r[aá]pido|simples|listar|resumir|checar status)/i;

  if (maxSignals.test(text) || len > 320) {
    return { complexity: 'critica', effort: 'max' };
  }
  if (highSignals.test(text) || len > 160) {
    return { complexity: 'complexa', effort: base === 'max' ? 'max' : 'high' };
  }
  if (lowSignals.test(text) && len < 90) {
    return { complexity: 'simples', effort: 'low' };
  }
  const map: Record<EffortLevel, RoutingDecision['complexity']> = {
    low: 'simples',
    medium: 'moderada',
    high: 'complexa',
    max: 'critica',
  };
  return { complexity: map[base], effort: base };
}

export function pickBestAccount(
  accounts: AccountInfo[],
  preferredProvider: ProviderKind,
  preferredAccountId?: string | null
): { account: AccountInfo | null; failoverFrom?: string } {
  const isHealthy = (a: AccountInfo) => a.status === 'ativa' && a.quotaPct > 10;
  let failoverFrom: string | undefined;

  if (preferredAccountId) {
    const exact = accounts.find((a) => a.id === preferredAccountId);
    if (exact && isHealthy(exact)) return { account: exact };
    if (exact) failoverFrom = exact.label;
  }

  const sameProvider = accounts
    .filter((a) => a.provider === preferredProvider && isHealthy(a))
    .sort((a, b) => a.activeTasks - b.activeTasks || b.quotaPct - a.quotaPct);
  if (sameProvider.length > 0) return { account: sameProvider[0], failoverFrom };

  const fallback = accounts
    .filter((a) => isHealthy(a))
    .sort((a, b) => a.activeTasks - b.activeTasks || b.quotaPct - a.quotaPct);
  if (fallback.length > 0) {
    return {
      account: fallback[0],
      failoverFrom: failoverFrom || `Pool ${preferredProvider.toUpperCase()} esgotado`,
    };
  }

  const lastResort = accounts
    .filter((a) => a.status === 'ativa')
    .sort((a, b) => b.quotaPct - a.quotaPct)[0];
  return { account: lastResort || accounts[0] || null, failoverFrom };
}

export function planTaskRouting(
  taskText: string,
  agents: AgentInfo[],
  accounts: AccountInfo[],
  overrides?: {
    effort?: EffortLevel | 'auto';
    provider?: ProviderKind | 'auto';
    model?: string;
    executorId?: string;
    correctorId?: string;
    accountId?: string;
  }
): RoutingDecision {
  const matched =
    DOMAIN_RULES.find((r) => r.keywords.test(taskText)) || {
      domain: 'Execução Geral',
      keywords: /.*/,
      preferredProvider: 'codex' as ProviderKind,
      executorHints: /rafael|bruno|dev/i,
      correctorHints: /marcos|caio|beatriz/i,
      baseEffort: 'medium' as EffortLevel,
    };

  const autoComp = detectComplexity(taskText, matched.baseEffort);
  const effort: EffortLevel = overrides?.effort && overrides.effort !== 'auto' ? overrides.effort : autoComp.effort;

  // Escolher executor (evitando colocar o orquestrador central como único executor quando há especialistas)
  const poolExec = agents.filter((a) => !a.isOrchestrator);
  const candidates = poolExec.length > 0 ? poolExec : agents;

  let executor: AgentInfo | undefined;
  if (overrides?.executorId) {
    executor = agents.find((a) => a.id === overrides.executorId);
  }
  if (!executor) {
    executor =
      candidates.find((a) => matched.executorHints.test(`${a.name} ${a.role}`) && a.status === 'ocioso') ||
      candidates.find((a) => matched.executorHints.test(`${a.name} ${a.role}`)) ||
      candidates.find((a) => a.status === 'ocioso') ||
      candidates[0];
  }

  // Escolher agente de correção/revisão distinto do executor
  let corrector: AgentInfo | undefined;
  if (overrides?.correctorId) {
    corrector = agents.find((a) => a.id === overrides.correctorId);
  }
  if (!corrector) {
    const corrPool = agents.filter((a) => a.id !== executor?.id && !a.isOrchestrator);
    corrector =
      corrPool.find((a) => a.isCorrector && matched.correctorHints.test(`${a.name} ${a.role}`)) ||
      corrPool.find((a) => matched.correctorHints.test(`${a.name} ${a.role}`)) ||
      corrPool.find((a) => a.isCorrector) ||
      corrPool[0];
  }

  const provider: ProviderKind =
    overrides?.provider && overrides.provider !== 'auto'
      ? overrides.provider
      : executor?.provider || matched.preferredProvider;

  const picked = pickBestAccount(accounts, provider, overrides?.accountId || executor?.accountId);
  const account = picked.account;
  const finalProvider: ProviderKind = account?.provider || provider;
  const model = overrides?.model?.trim() || MODEL_BY_PROVIDER_EFFORT[finalProvider][effort];
  const failoverNote =
    picked.failoverFrom && account
      ? `Failover automático: "${picked.failoverFrom}" indisponível/baixa cota → redirecionado para "${account.label}".`
      : undefined;

  const needsCorrectionPass = effort === 'medium' || effort === 'high' || effort === 'max';

  // Estimativa de economia de tokens:
  // Sem colmeia (prompt bruto + histórico completo reenviado entre agentes) vs
  // Com colmeia (pacote estruturado compacto + esforço dimensionado + diff apenas para o corretor)
  const baseRaw = 2400 + taskText.length * 8 + (effort === 'max' ? 5200 : effort === 'high' ? 3200 : effort === 'medium' ? 1800 : 900);
  const effortSavingsFactor = effort === 'low' ? 0.42 : effort === 'medium' ? 0.52 : effort === 'high' ? 0.62 : 0.68;
  const estimatedCompactTokens = Math.round(baseRaw * effortSavingsFactor);
  const estimatedSavedTokens = Math.max(0, baseRaw - estimatedCompactTokens);
  const savingsPct = Math.round((estimatedSavedTokens / baseRaw) * 100);

  const rationale = [
    `Domínio: ${matched.domain} (${autoComp.complexity}).`,
    `Esforço ${EFFORT_LABELS[effort]} com ${model} na conta ${account?.label || 'Padrão'}.`,
    needsCorrectionPass && corrector
      ? `Revisão/correção automática designada para ${corrector.name} com envio somente de diff/evidências.`
      : `Tarefa enxuta: dispensa segunda passada pesada para maximizar economia de tokens.`,
  ].join(' ');

  return {
    domain: matched.domain,
    complexity: autoComp.complexity,
    effort,
    effortLabelPt: EFFORT_LABELS[effort],
    provider: finalProvider,
    model,
    accountId: account?.id || null,
    accountLabel: account?.label || 'Pool automático',
    executorId: executor?.id || null,
    executorName: executor?.name || 'Sem agente disponível',
    correctorId: corrector?.id || null,
    correctorName: corrector?.name || 'Sem revisor designado',
    needsCorrectionPass,
    estimatedRawTokens: baseRaw,
    estimatedCompactTokens,
    estimatedSavedTokens,
    savingsPct,
    isEstimated: true,
    estimationFormula: ESTIMATION_FORMULA,
    rationale: failoverNote ? `${rationale} ${failoverNote}` : rationale,
    failoverNote,
  };
}

export function compactMessageTokens(text: string): { compactTokens: number; rawTokensEst: number } {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const compactTokens = Math.max(24, Math.round(words * 1.45) + 18);
  const rawTokensEst = Math.round(compactTokens * 2.65);
  return { compactTokens, rawTokensEst };
}
