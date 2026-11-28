// Arquitetura Multi-Colmeia (Constelação de Equipes), Organograma, Regras/Comandos por Cargo,
// Diretor de Modelos & FinOps, Templates (Dev, Blue, Red, Edição, Social, Professora)
// e Cadeia de Aprovação Multinível (Especialista -> Líder/PR -> CTO -> Boss Supremo -> Dono).

import type { EffortLevel, ProviderKind } from './router';

export type OrgRank = 'boss' | 'finops' | 'cto' | 'lead' | 'specialist';
export type MiniHiveKind = 'council' | 'dev' | 'blue' | 'red' | 'edit' | 'social' | 'education' | 'ops' | 'custom';
export type FinOpsMode = 'equilibrado' | 'economia' | 'velocidade' | 'max_qualidade';
export type ApprovalStage = 'execucao' | 'revisao_squad' | 'revisao_cto' | 'revisao_boss' | 'aprovado_final';
export type ApprovalChainStatus = 'em_andamento' | 'aguardando_revisao' | 'retrabalho' | 'aprovado_final';

export interface OpenBotHiveSyncState {
  status: 'pendente' | 'sincronizado' | 'erro';
  syncedAt: number | null;
  localPath?: string | null;
  detail?: string;
}

export interface MiniHive {
  id: string;
  name: string;
  shortName: string;
  kind: MiniHiveKind;
  accent: string;
  paletteIdx: number;
  anchor: [number, number]; // deslocamento em passos no plano isométrico (qOffset, rOffset)
  leaderAgentId: string | null;
  parentHiveId: string | null;
  mission: string;
  rules: string[];
  openbotSync?: OpenBotHiveSyncState;
  createdAt: number;
}

export interface HiveLink {
  id: string;
  fromHiveId: string;
  toHiveId: string;
  label: string;
  color: string;
  kind: 'hierarchy' | 'handoff' | 'review';
}

export interface AgentCommandShortcut {
  label: string;
  prompt: string;
}

export interface AgentOrgProfile {
  agentId: string;
  hiveId: string;
  rank: OrgRank;
  reportsTo: string | null;
  rules: string[];
  commands: AgentCommandShortcut[];
  approvalGate: string;
}

export interface FinOpsPolicy {
  mode: FinOpsMode;
  autoEscalateOnReject: boolean;
  preferEconomyForSimple: boolean;
  maxEffortForSecurityAndPR: boolean;
  directorAgentId: string | null;
  dailyBudgetUsd?: number;
  autoEconomyOnBudget?: boolean;
}

export interface FinOpsBudgetStatus {
  spentUsd24h: number;
  dailyBudgetUsd: number;
  pctUsed: number;
  alertLevel: 'ok' | 'alerta' | 'limite';
}

export interface OrgPlaybook {
  id: string;
  name: string;
  hiveId: string;
  titleTemplate: string;
  promptTemplate: string;
  autonomous?: boolean;
  builtIn?: boolean;
}

export type InstagramConnectionMode = 'meta_graph_api' | 'meta_business_suite' | 'openbot_browser';
export type InstagramPublishTarget = 'feed' | 'carousel' | 'stories' | 'reels' | 'highlight';

export interface ChainMediaPreview {
  name: string;
  mimeType: string;
  dataUrl: string;
  relativePath?: string;
  isVideo?: boolean;
}

export interface InstagramStudioConfig {
  accountHandle: string;
  connectionMode: InstagramConnectionMode;
  defaultAspect: '4:5' | '9:16' | '1:1';
  requireOwnerApprovalBeforePublish: boolean;
  preferAuthenticMedia: boolean;
  qaChecklist: string[];
  lastTestAt: number | null;
  lastTestStatus: 'nao_testado' | 'conectado' | 'pendente_credenciais' | 'pronto_manual' | 'erro';
  lastTestDetail: string;
  publishedCount: number;
}

export function defaultInstagramConfig(): InstagramStudioConfig {
  return {
    accountHandle: '',
    connectionMode: 'openbot_browser',
    defaultAspect: '4:5',
    requireOwnerApprovalBeforePublish: true,
    preferAuthenticMedia: true,
    qaChecklist: [
      'Espaçamento, alinhamento e margens seguras (sem corte no feed 4:5 ou Reels 9:16)',
      'Fonte, hierarquia tipográfica e leitura confortável em 360px no celular',
      'Qualidade da imagem, contraste e capturas reais do projeto (sem visual artificial)',
      'Legenda em PT-BR natural, parágrafos curtos, sem emojis e sem promessas sem prova',
      'Ordem das telas, capa, alt-text, conta de destino e confirmação final do Ed',
    ],
    lastTestAt: null,
    lastTestStatus: 'pronto_manual',
    lastTestDetail: 'Pronto via Sessão OpenBot Local (Feed, Carrossel, Stories, Reels e Destaques após sua aprovação visual).',
    publishedCount: 0,
  };
}

export interface ProviderQuotaTelemetry {
  provider: ProviderKind;
  accountsCount: number;
  healthyAccounts: number;
  avgQuotaPct: number; // 0..100
  measuredCostUsd24h: number;
  measuredTokens24h: number;
  activeTurns: number;
  recentRateLimitErrors: number;
  status: 'saudavel' | 'atencao' | 'limitado' | 'indisponivel';
  updatedAt: number;
  source: string;
}

export interface FinOpsFailoverEvent {
  at: number;
  fromProvider: ProviderKind;
  toProvider: ProviderKind;
  reason: string;
}

export interface FinOpsRecommendation {
  provider: ProviderKind;
  originalProvider?: ProviderKind;
  failoverApplied?: boolean;
  budgetGuarded?: boolean;
  model: string;
  effort: EffortLevel;
  effortLabelPt: 'Baixo' | 'Médio' | 'Alto' | 'Max';
  mode: FinOpsMode;
  estimatedSavingsPct: number;
  rationale: string;
}

export interface ApprovalHistoryEntry {
  at: number;
  stage: ApprovalStage;
  actorId: string | null;
  actorName: string;
  action: 'criado' | 'finops' | 'entregue' | 'aprovado' | 'reprovado' | 'entregue_dono';
  note: string;
}

export interface ApprovalChainItem {
  id: string;
  title: string;
  prompt: string;
  hiveId: string;
  hiveName: string;
  originTaskId: string | null;
  stage: ApprovalStage;
  status: ApprovalChainStatus;
  autonomous?: boolean;
  maxAutoReworks?: number;
  activeStageAgentId?: string | null;
  executorId: string | null;
  executorName: string;
  squadLeadId: string | null;
  squadLeadName: string;
  ctoId: string | null;
  ctoName: string;
  bossId: string | null;
  bossName: string;
  finopsPlan: FinOpsRecommendation;
  reworkCount: number;
  deliverableText: string;
  mediaPreviews?: ChainMediaPreview[];
  publishTarget?: InstagramPublishTarget;
  highlightTitle?: string;
  publishStatus?: 'nao_publicado' | 'enfileirado_openbot' | 'publicado' | 'erro';
  publishDetail?: string;
  publishedUrl?: string | null;
  ownerConfirmed: boolean;
  history: ApprovalHistoryEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface OrgState {
  initialized: boolean;
  anchorVersion?: number;
  layoutMode: 'constelacao' | 'unica';
  hives: MiniHive[];
  links: HiveLink[];
  profiles: Record<string, AgentOrgProfile>;
  finops: FinOpsPolicy;
  finopsTelemetry?: Partial<Record<ProviderKind, ProviderQuotaTelemetry>>;
  lastFailover?: FinOpsFailoverEvent | null;
  playbooks?: OrgPlaybook[];
  instagram?: InstagramStudioConfig;
  chains: ApprovalChainItem[];
}

export const DEFAULT_PLAYBOOKS: OrgPlaybook[] = [
  {
    id: 'pb-instagram-completo',
    name: 'Post Instagram (Pauta → Edição → QA → Post)',
    hiveId: 'instagram',
    titleTemplate: 'Pacote completo para Instagram',
    promptTemplate:
      'Objetivo: criar pacote completo de Instagram usando telas/fotos reais (sem cara artificial).\n' +
      '1) Pesquisador: levantar fatos reais, gancho, referências e hashtags específicas do nicho.\n' +
      '2) Editor: montar capa + carrossel 4:5 (1080x1350) ou Reel 9:16 + legenda PT-BR natural sem emojis.\n' +
      '3) Revisor Visual QA: validar espaçamento, fonte legível em 360px, recorte de imagem, contraste e ortografia.\n' +
      '4) Publicador: conferir conta de destino, ordem, alt-text e aguardar confirmação final do Ed.\n' +
      'Tema/Projeto: [informe o projeto ou novidade]',
    autonomous: true,
    builtIn: true,
  },
  {
    id: 'pb-dev-pr',
    name: 'Review de PR & Testes',
    hiveId: 'dev',
    titleTemplate: 'Revisar PR e validar testes',
    promptTemplate: 'Objetivo: revisar diff/PR, checar regressões, rodar testes e listar correções objetivas antes do merge.\nEscopo: [informe módulo/arquivo]',
    autonomous: true,
    builtIn: true,
  },
  {
    id: 'pb-sec-owasp',
    name: 'Auditoria OWASP (Red → Blue)',
    hiveId: 'blue-team',
    titleTemplate: 'Auditoria OWASP e hardening',
    promptTemplate: 'Objetivo: auditar autenticação, controle de acesso, segredos e headers de segurança (OWASP Top 10).\nAlvo autorizado: [informe rota/serviço]',
    autonomous: true,
    builtIn: true,
  },
  {
    id: 'pb-video-edit',
    name: 'Roteiro & Edição de Vídeo',
    hiveId: 'edicao',
    titleTemplate: 'Roteiro + corte + áudio para vídeo',
    promptTemplate: 'Objetivo: montar roteiro objetivo (30-45s), cues de motion limpo, narração natural e checklist de áudio (-14 LUFS).\nTema: [informe projeto/novidade]',
    autonomous: true,
    builtIn: true,
  },
  {
    id: 'pb-social-post',
    name: 'Post Editorial LinkedIn',
    hiveId: 'social',
    titleTemplate: 'Post técnico para LinkedIn',
    promptTemplate: 'Objetivo: redigir post direto em PT-BR (sem emojis), com problema real, prova técnica verificada e convite claro.\nAssunto: [informe entrega]',
    autonomous: true,
    builtIn: true,
  },
  {
    id: 'pb-aula-prof',
    name: 'Plano de Aula 50 min + Gabarito',
    hiveId: 'professora',
    titleTemplate: 'Plano de aula + exercícios revisados',
    promptTemplate: 'Objetivo: criar plano de aula de 50 min (abertura, desenvolvimento, atividade prática) + 6 questões progressivas com gabarito conferido.\nTema/Turma: [informe matéria e série]',
    autonomous: true,
    builtIn: true,
  },
];

export interface AgentLite {
  id: string;
  name: string;
  role: string;
  roleArea?: string;
  isOrchestrator?: boolean;
  isCorrector?: boolean;
  archived?: boolean;
  originKind?: string;
}

export interface HiveTemplateSpec {
  id: string;
  name: string;
  shortName: string;
  kind: MiniHiveKind;
  accent: string;
  paletteIdx: number;
  mission: string;
  rules: string[];
  roles: Array<{
    name: string;
    role: string;
    rank: OrgRank;
    provider: ProviderKind;
    model: string;
    effort: EffortLevel;
    isCorrector?: boolean;
    rules: string[];
    commands: AgentCommandShortcut[];
    approvalGate: string;
  }>;
}

export const RANK_LABELS_PT: Record<OrgRank, string> = {
  boss: 'Boss Supremo',
  finops: 'Diretor Modelos & FinOps',
  cto: 'CTO / Diretor de Área',
  lead: 'Líder de Squad / PR Review',
  specialist: 'Especialista',
};

export const CURRENT_ANCHOR_VERSION = 6;

export const DEFAULT_HIVES: MiniHive[] = [
  {
    id: 'conselho',
    name: 'Boss Master',
    shortName: 'Boss Master',
    kind: 'council',
    accent: '#ffd166',
    paletteIdx: 0,
    anchor: [0, 0],
    leaderAgentId: null,
    parentHiveId: null,
    mission: 'Núcleo supremo isolado no centro: o Júnior atua EXCLUSIVAMENTE como Orquestrador Master e Aprovador Final — recebe a demanda do Ed, delega imediatamente em paralelo para TODOS os agentes específicos da frente e só aprova o resultado final.',
    rules: [
      'Júnior é estritamente Orquestrador Master e Aprovador Final — nunca executa tarefas operacionais sozinho no lugar da equipe.',
      'Ao receber uma demanda, delegar imediatamente em paralelo para TODOS os agentes específicos da mini-colmeia (ex.: todos os 5 do Instagram Studio ao mesmo tempo, sem limitar a 2 ou 3 por vez).',
      'Assim que cada agente terminar a sua parte específica, ele para imediatamente de trabalhar (volta para concluído/repouso).',
      'Nenhuma entrega vai para o Dono sem passar por Squad → CTO → Aprovação Final do Júnior.',
    ],
    createdAt: 1,
  },
  {
    id: 'dev',
    name: 'Engenharia & Dev',
    shortName: 'Dev',
    kind: 'dev',
    accent: '#38bdf8',
    paletteIdx: 6,
    anchor: [-8, 3],
    leaderAgentId: null,
    parentHiveId: 'conselho',
    mission: 'Arquitetura, desenvolvimento frontend/backend, integrações e revisão rigorosa de PRs e testes.',
    rules: [
      'Todo código exige revisão de PR pelo Líder/QA antes de subir ao CTO Dev.',
      'Não alterar políticas de segurança sem validação do Blue Team.',
    ],
    createdAt: 1,
  },
  {
    id: 'blue-team',
    name: 'Blue Team · Defesa',
    shortName: 'Blue Team',
    kind: 'blue',
    accent: '#22d3ee',
    paletteIdx: 3,
    anchor: [8, -2],
    leaderAgentId: null,
    parentHiveId: 'conselho',
    mission: 'Hardening, auditoria OWASP/LGPD, proteção de credenciais, correção defensiva e monitoramento contínuo.',
    rules: [
      'Validar todo achado recebido do Red Team e exigir patch testado da equipe Dev.',
      'Zero exposição de segredos, tokens ou bypass de controle de acesso.',
    ],
    createdAt: 1,
  },
  {
    id: 'red-team',
    name: 'Red Team · Ofensiva',
    shortName: 'Red Team',
    kind: 'red',
    accent: '#f43f5e',
    paletteIdx: 1,
    anchor: [5, 3],
    leaderAgentId: null,
    parentHiveId: 'conselho',
    mission: 'Testes ofensivos controlados em laboratórios e alvos autorizados, modelagem de ameaças e prova de conceito defensiva.',
    rules: [
      'Atuar exclusivamente em laboratórios ou alvos expressamente autorizados.',
      'Todo achado deve sair com passos reproduzíveis e encaminhamento direto ao Blue Team.',
    ],
    createdAt: 1,
  },
  {
    id: 'edicao',
    name: 'Edição & Vídeo',
    shortName: 'Edição',
    kind: 'edit',
    accent: '#fb923c',
    paletteIdx: 5,
    anchor: [-5, -3],
    leaderAgentId: null,
    parentHiveId: 'conselho',
    mission: 'Roteiros, decupagem, cortes dinâmicos, mixagem de áudio, motion e capas de alto clique.',
    rules: [
      'Conferir ritmo, áudio nivelado e legibilidade mobile antes de enviar ao Social Media.',
      'Nunca entregar vídeo final sem aprovação de revisão audiovisual.',
    ],
    createdAt: 1,
  },
  {
    id: 'social',
    name: 'Social Media & Postagem',
    shortName: 'Social Media',
    kind: 'social',
    accent: '#f472b6',
    paletteIdx: 4,
    anchor: [-2, 5],
    leaderAgentId: null,
    parentHiveId: 'conselho',
    mission: 'Calendário editorial, copy persuasiva, adaptação por plataforma (Instagram, LinkedIn, YouTube) e distribuição.',
    rules: [
      'Revisar ortografia, promessas verdadeiras e CTAs claros antes de subir para o Diretor.',
      'Sempre sincronizar criativos finais com a mini-colmeia de Edição.',
    ],
    createdAt: 1,
  },
  {
    id: 'finops',
    name: 'Modelos & FinOps',
    shortName: 'FinOps',
    kind: 'ops',
    accent: '#f59e0b',
    paletteIdx: 2,
    anchor: [0, -5],
    leaderAgentId: null,
    parentHiveId: 'conselho',
    mission: 'Orquestrar modelos de IA, nível de esforço, economia de tokens, velocidade de produção e escalonamento automático em retrabalhos.',
    rules: [
      'Definir o modelo mais eficiente antes de cada tarefa descer às mini-colmeias.',
      'Escalar modelo e esforço automaticamente quando houver reprovação em PR/QA.',
    ],
    createdAt: 1,
  },
];

export const DEFAULT_LINKS: HiveLink[] = [
  { id: 'lnk-cons-dev', fromHiveId: 'conselho', toHiveId: 'dev', label: 'Boss Master → CTO Dev', color: '#38bdf8', kind: 'hierarchy' },
  { id: 'lnk-cons-blue', fromHiveId: 'conselho', toHiveId: 'blue-team', label: 'Boss Master → CTO Blue Team', color: '#22d3ee', kind: 'hierarchy' },
  { id: 'lnk-cons-red', fromHiveId: 'conselho', toHiveId: 'red-team', label: 'Boss Master → CTO Red Team', color: '#f43f5e', kind: 'hierarchy' },
  { id: 'lnk-cons-edit', fromHiveId: 'conselho', toHiveId: 'edicao', label: 'Boss Master → Dir. Edição', color: '#fb923c', kind: 'hierarchy' },
  { id: 'lnk-cons-social', fromHiveId: 'conselho', toHiveId: 'social', label: 'Boss Master → Dir. Social', color: '#f472b6', kind: 'hierarchy' },
  { id: 'lnk-cons-finops', fromHiveId: 'conselho', toHiveId: 'finops', label: 'Boss Master → Dir. FinOps', color: '#f59e0b', kind: 'hierarchy' },
  { id: 'lnk-red-blue', fromHiveId: 'red-team', toHiveId: 'blue-team', label: 'Achados → Defesa', color: '#f43f5e', kind: 'handoff' },
  { id: 'lnk-blue-dev', fromHiveId: 'blue-team', toHiveId: 'dev', label: 'Correções → PR Dev', color: '#22d3ee', kind: 'review' },
  { id: 'lnk-edit-social', fromHiveId: 'edicao', toHiveId: 'social', label: 'Vídeos Prontos → Postagem', color: '#fb923c', kind: 'handoff' },
];

export const HIVE_TEMPLATES: HiveTemplateSpec[] = [
  {
    id: 'professora',
    name: 'Equipe de Professora',
    shortName: 'Aulas',
    kind: 'education',
    accent: '#a78bfa',
    paletteIdx: 2,
    mission: 'Organizar planos de aula, atividades, provas, slides e materiais didáticos prontos para sala de aula.',
    rules: [
      'Linguagem clara, didática e alinhada à faixa etária da turma.',
      'Sempre revisar gabarito e clareza das questões antes de entregar para a professora.',
    ],
    roles: [
      {
        name: 'Coord. Pedagógica',
        role: 'Diretora Pedagógica — aprova planos de aula e coerência didática',
        rank: 'cto',
        provider: 'gemini',
        model: 'gemini-4-pro',
        effort: 'medium',
        isCorrector: true,
        rules: ['Aprovar sequência didática, objetivos e tempo de aula antes de entregar à professora.'],
        commands: [
          { label: 'Plano da semana', prompt: 'Monte o cronograma completo de aulas da semana com objetivos, atividades e tempo estimado.' },
          { label: 'Revisar prova', prompt: 'Revise a clareza, o nível de dificuldade e o gabarito completo desta avaliação.' },
        ],
        approvalGate: 'Objetivos claros, tempo realista e gabarito 100% conferido.',
      },
      {
        name: 'Auxiliar de Aulas',
        role: 'Especialista em Planos de Aula e Roteiros Didáticos',
        rank: 'specialist',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        effort: 'low',
        rules: ['Trazer exemplos práticos do cotidiano e dinâmica de engajamento.'],
        commands: [
          { label: 'Criar aula 50min', prompt: 'Crie um plano de aula de 50 minutos com abertura, explicação, exemplo prático e exercício rápido.' },
        ],
        approvalGate: 'Estrutura completa de abertura, desenvolvimento e fechamento.',
      },
      {
        name: 'Criador de Provas & Slides',
        role: 'Líder de Atividades, Exercícios, Gabarito e Slides',
        rank: 'lead',
        provider: 'codex',
        model: 'gpt-6-luna',
        effort: 'medium',
        isCorrector: true,
        rules: ['Gerar questões sem ambiguidade e gabarito comentado.'],
        commands: [
          { label: 'Lista + Gabarito', prompt: 'Crie uma lista de 10 exercícios progressivos (fácil, médio e desafio) com gabarito comentado.' },
          { label: 'Roteiro de Slides', prompt: 'Transforme o tema da aula em 8 slides curtos, visuais e fáceis de explicar.' },
        ],
        approvalGate: 'Questões claras, sem pegadinha confusa e gabarito validado.',
      },
    ],
  },
  {
    id: 'red-team-pack',
    name: 'Squad Red Team Completo',
    shortName: 'Red Team',
    kind: 'red',
    accent: '#f43f5e',
    paletteIdx: 1,
    mission: 'Reconhecimento autorizado, validação de superfície de ataque e relatório executivo para o Blue Team.',
    rules: ['Somente alvos/labs autorizados.', 'Relatório sempre acompanhado de recomendação de correção.'],
    roles: [
      {
        name: 'CTO Red Team',
        role: 'Diretor de Segurança Ofensiva (Lab autorizado)',
        rank: 'cto',
        provider: 'claude',
        model: 'claude-sonnet-4.6',
        effort: 'high',
        isCorrector: true,
        rules: ['Validar autorização de escopo e severidade CVSS antes de escalar ao Boss e Blue Team.'],
        commands: [
          { label: 'Plano de Pentest Lab', prompt: 'Defina o escopo de testes ofensivos autorizados, vetores prioritários e critérios de evidência.' },
        ],
        approvalGate: 'Escopo autorizado, PoC reproduzível e remediação clara.',
      },
      {
        name: 'Analista Ofensiva',
        role: 'Especialista em Recon e Validação de Vulnerabilidades',
        rank: 'specialist',
        provider: 'codex',
        model: 'gpt-6.2-sol',
        effort: 'high',
        rules: ['Documentar cada passo testado sem causar indisponibilidade.'],
        commands: [
          { label: 'Checklist OWASP', prompt: 'Execute revisão orientada ao OWASP Top 10 e liste achados com evidência e severidade.' },
        ],
        approvalGate: 'Evidências objetivas sem falsos positivos.',
      },
    ],
  },
  {
    id: 'atualizacao-pack',
    name: 'Atualização & Filtros',
    shortName: 'Updates',
    kind: 'ops',
    accent: '#34d399',
    paletteIdx: 3,
    mission: 'Filtrar demandas, monitorar atualizações de dependências/sistemas e manter tudo saudável e atualizado.',
    rules: ['Sempre validar changelog e regressão antes de aplicar atualização em produção.'],
    roles: [
      {
        name: 'Diretor de Updates',
        role: 'Líder de Atualizações, Triagem e Filtros',
        rank: 'cto',
        provider: 'codex',
        model: 'gpt-6-luna',
        effort: 'medium',
        isCorrector: true,
        rules: ['Classificar urgência (crítica/alta/normal) e priorizar sem quebrar produção.'],
        commands: [
          { label: 'Triagem diária', prompt: 'Filtre as pendências do dia por impacto, risco e esforço e monte a fila priorizada.' },
        ],
        approvalGate: 'Checklist de regressão e plano de rollback validados.',
      },
      {
        name: 'Curador & Filtros',
        role: 'Especialista em Triagem, Classificação e Resumo',
        rank: 'specialist',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        effort: 'low',
        rules: ['Eliminar ruído e entregar apenas itens acionáveis com prioridade clara.'],
        commands: [
          { label: 'Filtrar novidades', prompt: 'Resuma em 5 bullets apenas o que exige ação prática hoje.' },
        ],
        approvalGate: 'Zero ruído; cada item tem ação e responsável sugerido.',
      },
    ],
  },
  {
    id: 'instagram',
    name: 'Instagram Studio',
    shortName: 'Instagram',
    kind: 'social',
    accent: '#e1306c',
    paletteIdx: 4,
    mission: 'Produção dedicada de Instagram ponta a ponta: pesquisa de pauta, edição visual autoral com mídia real, revisão rigorosa de espaçamento/fonte/imagem e publicação segura sob confirmação.',
    rules: [
      'Priorizar sempre capturas reais, fotos autênticas e design editorial limpo (sem aspecto artificial).',
      'Nenhuma peça sobe para publicação sem aprovação do Revisor Visual & QA (espaçamento, fonte, recorte, contraste e legenda PT-BR sem emojis).',
      'Publicar diretamente apenas após aprovação da cadeia e confirmação explícita do Ed.',
    ],
    roles: [
      {
        name: 'Diretor Instagram',
        role: 'Diretor da Colmeia Instagram — pauta, qualidade editorial e aprovação antes do Boss Master',
        rank: 'cto',
        provider: 'gemini',
        model: 'gemini-4-pro',
        effort: 'medium',
        isCorrector: true,
        rules: [
          'Validar coerência entre pauta, design, legenda e posicionamento real antes de subir ao Boss Master.',
          'Bloquear qualquer peça que não tenha passado pelo checklist completo do Revisor Visual & QA.',
        ],
        commands: [
          { label: 'Aprovar pacote IG', prompt: 'Revise o pacote completo de Instagram (capa, carrossel/Reel, legenda, hashtags e relatório do QA Visual) e dê o veredito.' },
          { label: 'Planejar semana IG', prompt: 'Monte 3 pautas de Instagram baseadas em entregas reais da semana, priorizando provas visuais fortes.' },
        ],
        approvalGate: 'Pacote aprovado no QA Visual, fiel aos fatos e pronto para confirmação final do Ed.',
      },
      {
        name: 'Pesquisador IG',
        role: 'Pesquisa de Pauta, Referências, Empresas Verificadas e Fatos Reais do Projeto',
        rank: 'specialist',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        effort: 'low',
        rules: [
          'Coletar fatos reais do projeto, telas verdadeiras, vocabulário do nicho, perfis oficiais verificados e hashtags específicas.',
          'Nunca inventar métricas, clientes ou parcerias; registrar fontes e data em pesquisa.md.',
        ],
        commands: [
          { label: 'Pesquisar pauta IG', prompt: 'Pesquise ganchos, linguagem do nicho, empresas oficiais verificadas e 6 hashtags específicas para este tema.' },
          { label: 'Levantar provas reais', prompt: 'Liste quais telas, números reais e fluxos do projeto devem aparecer no carrossel ou Reel.' },
        ],
        approvalGate: 'Briefing enxuto com fatos comprovados, gancho específico e referências reais.',
      },
      {
        name: 'Editor & Designer IG',
        role: 'Edição de Capas, Carrosséis 4:5, Reels 9:16, Stories e Legenda Natural PT-BR',
        rank: 'specialist',
        provider: 'gemini',
        model: 'gemini-4-pro',
        effort: 'medium',
        isCorrector: false,
        rules: [
          'Usar mídia e capturas reais em alta nitidez, 1 ideia por página, margens seguras e tipografia legível em 360px.',
          'Redigir legenda direta em PT-BR sem emojis, sem clichês genéricos e com áudio instrumental limpo em Reels/Stories.',
        ],
        commands: [
          { label: 'Montar carrossel 4:5', prompt: 'Crie o roteiro visual página a página (1080x1350) com capa forte, foco no detalhe real e legenda limpa.' },
          { label: 'Roteiro Reel + Story', prompt: 'Estruture um Reel 9:16 objetivo + 4 stories em sequência com leitura confortável sem som.' },
        ],
        approvalGate: 'Arquivos finais em proporção exata, mídia real nítida e legenda revisada.',
      },
      {
        name: 'Revisor Visual QA IG',
        role: 'Conferência Rigorosa de Espaçamento, Fonte, Imagem, Contraste, Legenda e Zero Vazamentos',
        rank: 'lead',
        provider: 'codex',
        model: 'gpt-6.2-sol',
        effort: 'high',
        isCorrector: true,
        rules: [
          'Auditar obrigatoriamente: espaçamento, margens seguras, tamanho e hierarquia da fonte em 360px, nitidez/recorte da imagem e contraste WCAG.',
          'Conferir ortografia PT-BR, ausência de emojis/clichês de IA, ausência de dados privados e correspondência exata entre legenda e telas.',
          'Se qualquer item falhar, reprovar com ponto exato e devolver imediatamente para o Editor & Designer IG.',
        ],
        commands: [
          { label: 'Auditar espaçamento/fonte', prompt: 'Execute o checklist completo de QA Visual (espaçamento, fonte em 360px, recorte de imagem, contraste, ortografia e privacidade) e emita VEREDITO: APROVADO ou REPROVADO.' },
        ],
        approvalGate: '5/5 itens do checklist visual e editorial aprovados sem sobreposição, corte ou erro de texto.',
      },
      {
        name: 'Publicador & Conexão IG',
        role: 'Conexão Instagram Business (Meta Graph API / Business Suite), Prévia, Alt-Text e Postagem Confirmada',
        rank: 'specialist',
        provider: 'codex',
        model: 'gpt-6-luna',
        effort: 'low',
        isCorrector: false,
        rules: [
          'Confirmar conta de destino, ordem exata do carrossel, capa, texto alternativo (alt-text) e legenda antes de qualquer envio.',
          'NUNCA publicar sem aprovação final da cadeia e confirmação explícita do Ed; registrar URL publicada no manifesto para evitar duplicidade.',
        ],
        commands: [
          { label: 'Checklist pré-postagem', prompt: 'Confira conta de destino, conexão ativa, ordem das mídias, capa, alt-text e legenda antes de pedir o OK final do Ed.' },
          { label: 'Preparar publicação', prompt: 'Valide se a conexão oficial está pronta e gere o manifesto de pré-publicação com status honesto.' },
        ],
        approvalGate: 'Conexão validada, prévia conferida, aprovação do Ed registrada e URL confirmada após envio.',
      },
    ],
  },
];

// Cargos essenciais que completam a estrutura de 6 diretorias quando faltam agentes reais naquela cadeira
export interface MissingRoleBlueprint {
  key: string;
  hiveId: string;
  rank: OrgRank;
  name: string;
  role: string;
  provider: ProviderKind;
  model: string;
  effort: EffortLevel;
  paletteIdx: number;
  isCorrector: boolean;
  rules: string[];
  commands: AgentCommandShortcut[];
  approvalGate: string;
}

export const ESSENTIAL_ORG_BLUEPRINTS: MissingRoleBlueprint[] = [
  {
    key: 'finops-director',
    hiveId: 'finops',
    rank: 'finops',
    name: 'Diretor FinOps',
    role: 'Orquestrador de Modelos, Economia, Velocidade e Nível de Esforço',
    provider: 'gemini',
    model: 'gemini-4-pro',
    effort: 'medium',
    paletteIdx: 0,
    isCorrector: false,
    rules: [
      'Escolher o modelo mais econômico que garanta qualidade sem retrabalho.',
      'Escalar esforço/modelo automaticamente se uma entrega for reprovada no PR/QA.',
    ],
    commands: [
      { label: 'Otimizar custos', prompt: 'Analise as tarefas ativas e sugira o melhor modelo e nível de esforço para máxima economia com qualidade.' },
      { label: 'Auditar modelos', prompt: 'Verifique se algum agente simples está usando esforço alto sem necessidade.' },
    ],
    approvalGate: 'Modelo e esforço compatíveis com complexidade e risco da tarefa.',
  },
  {
    key: 'red-team-cto',
    hiveId: 'red-team',
    rank: 'cto',
    name: 'CTO Red Team',
    role: 'Diretor de Segurança Ofensiva (Labs e Alvos Autorizados)',
    provider: 'claude',
    model: 'claude-sonnet-4.6',
    effort: 'high',
    paletteIdx: 1,
    isCorrector: true,
    rules: [
      'Validar autorização de escopo antes de qualquer teste ofensivo.',
      'Enviar todo achado reproduzível direto ao CTO Blue Team com severidade e correção sugerida.',
    ],
    commands: [
      { label: 'Revisar superfície', prompt: 'Mapeie a superfície de ataque autorizada e priorize os 5 vetores mais críticos.' },
      { label: 'Relatório p/ Blue Team', prompt: 'Consolide os achados validados em formato reproduzível para o Blue Team corrigir.' },
    ],
    approvalGate: 'Prova reproduzível + impacto real + recomendação de mitigação.',
  },
  {
    key: 'red-team-spec',
    hiveId: 'red-team',
    rank: 'specialist',
    name: 'Recon Ofensiva',
    role: 'Especialista Red Team — Enumeração, Testes de Lab e PoC',
    provider: 'codex',
    model: 'gpt-6.2-sol',
    effort: 'high',
    paletteIdx: 1,
    isCorrector: false,
    rules: [
      'Executar testes estritamente em ambiente autorizado e registrar evidências limpas.',
      'Submeter achados ao CTO Red Team antes de reportar ao Conselho.',
    ],
    commands: [
      { label: 'Checklist OWASP', prompt: 'Rode o checklist OWASP Top 10 sobre o alvo autorizado e documente evidências.' },
    ],
    approvalGate: 'Passos reproduzíveis e zero falso positivo.',
  },
  {
    key: 'blue-team-lead',
    hiveId: 'blue-team',
    rank: 'lead',
    name: 'Guardião Blue',
    role: 'Líder Blue Team — Hardening, Auditoria Defensiva e Validação de Patch',
    provider: 'claude',
    model: 'claude-sonnet-4.6',
    effort: 'high',
    paletteIdx: 3,
    isCorrector: true,
    rules: [
      'Bloquear qualquer PR com credenciais expostas, XSS, SQLi ou quebra de permissão.',
      'Validar que toda vulnerabilidade reportada pelo Red Team recebeu teste de regressão.',
    ],
    commands: [
      { label: 'Auditar hardening', prompt: 'Revise headers, autenticação, controle de acesso e sanitização de entradas do projeto.' },
    ],
    approvalGate: 'Zero vulnerabilidade crítica/alta e teste defensivo passando.',
  },
];

export function defaultFinOpsPolicy(): FinOpsPolicy {
  return {
    mode: 'equilibrado',
    autoEscalateOnReject: true,
    preferEconomyForSimple: true,
    maxEffortForSecurityAndPR: true,
    directorAgentId: null,
  };
}

export function createInitialOrgState(): OrgState {
  return {
    initialized: true,
    anchorVersion: CURRENT_ANCHOR_VERSION,
    layoutMode: 'constelacao',
    hives: DEFAULT_HIVES.map((h) => ({ ...h, anchor: [...h.anchor] as [number, number], rules: [...h.rules] })),
    links: DEFAULT_LINKS.map((l) => ({ ...l })),
    profiles: {},
    finops: defaultFinOpsPolicy(),
    chains: [],
  };
}

export function inferHiveAndRankForAgent(agent: AgentLite): { hiveId: string; rank: OrgRank } {
  const txt = `${agent.name || ''} ${agent.role || ''}`.toLowerCase();
  const area = (agent.roleArea || '').toLowerCase();

  // Ponte WhatsApp nunca é Boss Master mesmo tendo "do Júnior" no nome
  if (/ponte\s+whatsapp/i.test(txt)) {
    return { hiveId: 'social', rank: 'specialist' };
  }
  // Núcleo central 'conselho' (Boss Master) é EXCLUSIVO do Boss Supremo!
  if (agent.isOrchestrator || /^j[uú]nior\b|boss\s*master|boss\s*supremo|\bceo\b/i.test(txt)) {
    return { hiveId: 'conselho', rank: 'boss' };
  }
  if (/eggbot|finops|modelo|custo|economia|roteador|cr[eé]dit|planejamento|estrat[eé]g|nina|clara/i.test(txt) && !/dev|v[ií]deo|social/i.test(txt)) {
    return { hiveId: 'finops', rank: /eggbot|finops|diretor/i.test(txt) ? 'finops' : 'specialist' };
  }
  if (/red\s*team|ofensiv|pentest|recon|ataque/i.test(txt)) {
    return { hiveId: 'red-team', rank: /cto|diretor|l[ií]der/i.test(txt) ? 'cto' : 'specialist' };
  }
  if (/blue\s*team|defesa|hardening|seguran[çc]a|privacidade|davi/i.test(txt) || area === 'seguranca') {
    return { hiveId: 'blue-team', rank: /davi|cto|diretor/i.test(txt) ? 'cto' : /guardi|l[ií]der|qa/i.test(txt) ? 'lead' : 'specialist' };
  }
  if (/social|post|instagram|linkedin|editorial|distribui|sofia|breno|[ií]ris|whatsapp/i.test(txt) || area === 'social') {
    return { hiveId: 'social', rank: /sofia|cto|diretor/i.test(txt) ? 'cto' : /[ií]ris|revis|l[ií]der/i.test(txt) ? 'lead' : 'specialist' };
  }
  if (/v[ií]deo|edi[çc][aã]o|audiovisual|[aá]udio|mix|design|ux|capa|thumb|theo|lucas|aurora|lia/i.test(txt) || area === 'video' || area === 'audio' || area === 'design') {
    return { hiveId: 'edicao', rank: /theo|cto|diretor/i.test(txt) ? 'cto' : /aurora|lia|l[ií]der/i.test(txt) ? 'lead' : 'specialist' };
  }
  if (/caio|marcos|beatriz|qa|revis|qualidade|teste|pr\b/i.test(txt) || area === 'qa') {
    return { hiveId: 'dev', rank: 'lead' };
  }
  if (/helena|bruno|rafael|dev|engenheir|arquitet|integra|desktop|software|eggbot/i.test(txt) || area === 'engenharia') {
    return { hiveId: 'dev', rank: /helena|cto|arquitet/i.test(txt) ? 'cto' : 'specialist' };
  }
  if (area === 'produto') {
    return { hiveId: 'finops', rank: 'specialist' };
  }
  return { hiveId: 'dev', rank: 'specialist' };
}

function defaultRulesForRank(rank: OrgRank, hiveName: string): { rules: string[]; commands: AgentCommandShortcut[]; approvalGate: string } {
  if (rank === 'boss') {
    return {
      rules: [
        'Atuar EXCLUSIVAMENTE como Orquestrador Master e Aprovador Final — nunca executar tarefas operacionais sozinho.',
        'Ao receber qualquer tarefa do Ed, delegar imediatamente em paralelo para TODOS os agentes específicos da mini-colmeia responsável (sem limitar a 2 ou 3 por vez).',
        'Garantir que cada agente trabalhe focado na sua especialidade e pare imediatamente assim que terminar sua entrega.',
        'Só liberar o resultado final ao Dono após aprovação da Squad, do Diretor/CTO e validação final do Júnior.',
      ],
      commands: [
        { label: 'Delegar em paralelo', prompt: 'Delegue imediatamente esta demanda em paralelo para TODOS os agentes específicos da mini-colmeia responsável, sem executar sozinho, encerrando cada agente assim que concluir.' },
        { label: 'Reunião do Conselho', prompt: 'Reúna os CTOs relevantes, feche o Plano Master e distribua em paralelo para as mini-colmeias.' },
        { label: 'Resumo executivo', prompt: 'Mostre apenas o que já está 100% aprovado e o que aguarda decisão crítica.' },
      ],
      approvalGate: 'Todos os agentes específicos da frente concluíram e pararam; Squad e CTO aprovaram.',
    };
  }
  if (rank === 'finops') {
    return {
      rules: [
        'Definir o modelo e esforço ideais combinando economia, velocidade e precisão.',
        'Escalar automaticamente modelo/esforço quando houver retrabalho em revisão.',
      ],
      commands: [
        { label: 'Balancear modelos', prompt: 'Revise a distribuição de modelos entre tarefas simples e críticas para economizar tokens.' },
      ],
      approvalGate: 'Custo/benefício justificado sem sacrificar qualidade crítica.',
    };
  }
  if (rank === 'cto') {
    return {
      rules: [
        `Liderar a mini-colmeia ${hiveName}, definir padrões técnicos e aprovar ou devolver entregas.`,
        'Reportar ao Boss Supremo somente quando a entrega da área estiver validada.',
      ],
      commands: [
        { label: 'Revisar entregas da área', prompt: `Audite as entregas pendentes da mini-colmeia ${hiveName} e aprove ou devolva com ajustes claros.` },
      ],
      approvalGate: `Qualidade técnica, aderência às regras de ${hiveName} e zero regressão.`,
    };
  }
  if (rank === 'lead') {
    return {
      rules: [
        `Revisar PRs e entregas dos especialistas da mini-colmeia ${hiveName}.`,
        'Se encontrar erro, devolver imediatamente ao especialista com checklist objetivo; se aprovar, subir ao CTO.',
      ],
      commands: [
        { label: 'Revisar PR / QA', prompt: 'Faça revisão crítica de qualidade, bordas e testes; aprove ou liste exatamente o que corrigir.' },
      ],
      approvalGate: 'Critérios de aceite atendidos e evidência verificável de funcionamento.',
    };
  }
  return {
    rules: [
      `Executar tarefas focadas exclusivamente no escopo da mini-colmeia ${hiveName}.`,
      'Sempre enviar o resultado para revisão do Líder/QA da squad antes de concluir.',
    ],
    commands: [
      { label: 'Executar & enviar p/ revisão', prompt: 'Execute a tarefa atribuída com evidências objetivas e envie para o Líder da squad revisar.' },
    ],
    approvalGate: 'Entrega completa, limpa e pronta para revisão de PR/QA.',
  };
}

// Reconcilia os agentes existentes na estrutura Multi-Colmeia sem apagar personalizações manuais do usuário
export function reconcileOrgWithAgents(org: OrgState, agents: AgentLite[]): OrgState {
  // Migração automática para Constelação v3: Boss Master sozinho no centro + FinOps dedicada + espaçamento largo
  if ((org.anchorVersion || 1) < CURRENT_ANCHOR_VERSION) {
    const defById = new Map(DEFAULT_HIVES.map((h) => [h.id, h]));
    for (const h of org.hives) {
      const def = defById.get(h.id);
      if (def) {
        h.anchor = [...def.anchor] as [number, number];
        if (h.id === 'conselho') {
          h.name = def.name;
          h.shortName = def.shortName;
          h.mission = def.mission;
          h.rules = [...def.rules];
        }
      } else if (h.id === 'instagram') {
        h.anchor = [6, -5];
      }
    }
    // Atualiza também as regras do perfil do Boss Master (Júnior) para fixar delegação paralela obrigatória
    for (const ag of agents) {
      const p = org.profiles[ag.id];
      if (p && (p.rank === 'boss' || ag.isOrchestrator)) {
        const bossDef = defaultRulesForRank('boss', 'Boss Master');
        p.rules = [...bossDef.rules];
        p.approvalGate = bossDef.approvalGate;
      }
    }
    if (!org.hives.some((h) => h.id === 'finops')) {
      const finDef = defById.get('finops');
      if (finDef) org.hives.push({ ...finDef, anchor: [...finDef.anchor] as [number, number], rules: [...finDef.rules] });
    }
    if (!org.links.some((l) => l.fromHiveId === 'conselho' && l.toHiveId === 'finops')) {
      org.links.push({ id: 'lnk-cons-finops', fromHiveId: 'conselho', toHiveId: 'finops', label: 'Boss Master → Dir. FinOps', color: '#f59e0b', kind: 'hierarchy' });
    }
    // Garante que apenas o Boss Supremo fique isolado no núcleo central 'conselho'!
    for (const ag of agents) {
      const p = org.profiles[ag.id];
      if (p && p.hiveId === 'conselho' && p.rank !== 'boss' && !ag.isOrchestrator) {
        const inferred = inferHiveAndRankForAgent(ag);
        p.hiveId = inferred.hiveId === 'conselho' ? 'finops' : inferred.hiveId;
        p.rank = inferred.rank === 'boss' ? 'specialist' : inferred.rank;
      }
    }
    org.anchorVersion = CURRENT_ANCHOR_VERSION;
  }

  const activeAgents = agents.filter((a) => !a.archived);
  const hivesById = new Map(org.hives.map((h) => [h.id, h]));

  const boss =
    activeAgents.find((a) => org.profiles[a.id]?.rank === 'boss') ||
    activeAgents.find((a) => a.isOrchestrator) ||
    activeAgents[0] ||
    null;

  // 1. Garante perfil básico para todo agente ativo ainda sem perfil (ou cuja hive sumiu)
  for (const ag of activeAgents) {
    const existing = org.profiles[ag.id];
    if (existing && hivesById.has(existing.hiveId)) {
      if (ag.isOrchestrator && existing.rank !== 'boss') {
        existing.rank = 'boss';
        existing.hiveId = 'conselho';
        existing.reportsTo = null;
      }
      continue;
    }
    const inferred = inferHiveAndRankForAgent(ag);
    const hive = hivesById.get(inferred.hiveId) || org.hives[0];
    const defaults = defaultRulesForRank(inferred.rank, hive.name);
    org.profiles[ag.id] = {
      agentId: ag.id,
      hiveId: hive.id,
      rank: inferred.rank,
      reportsTo: null,
      rules: defaults.rules,
      commands: defaults.commands,
      approvalGate: defaults.approvalGate,
    };
  }

  // 2. Define líder/CTO de cada mini-colmeia se ainda não estiver apontando para um agente ativo
  const activeIds = new Set(activeAgents.map((a) => a.id));
  for (const hive of org.hives) {
    if (hive.leaderAgentId && activeIds.has(hive.leaderAgentId)) continue;
    const members = activeAgents.filter((a) => org.profiles[a.id]?.hiveId === hive.id);
    if (hive.id === 'conselho') {
      hive.leaderAgentId = boss?.id || members[0]?.id || null;
    } else {
      const cto =
        members.find((a) => org.profiles[a.id]?.rank === 'cto') ||
        members.find((a) => org.profiles[a.id]?.rank === 'lead') ||
        members[0] ||
        null;
      hive.leaderAgentId = cto?.id || null;
      if (cto && org.profiles[cto.id] && org.profiles[cto.id].rank === 'specialist') {
        org.profiles[cto.id].rank = 'cto';
      }
    }
  }

  // 3. Ajusta cadeia reportsTo padrão (Especialista -> Lead -> CTO -> Boss) quando reportsTo está vazio ou inválido
  for (const ag of activeAgents) {
    const p = org.profiles[ag.id];
    if (!p) continue;
    if (p.rank === 'boss') {
      p.reportsTo = null;
      continue;
    }
    if (p.reportsTo && activeIds.has(p.reportsTo) && p.reportsTo !== ag.id) continue;
    const hive = hivesById.get(p.hiveId);
    const members = activeAgents.filter((a) => org.profiles[a.id]?.hiveId === p.hiveId);
    const ctoId = hive?.leaderAgentId && hive.leaderAgentId !== ag.id ? hive.leaderAgentId : null;
    const leadId = members.find((a) => org.profiles[a.id]?.rank === 'lead' && a.id !== ag.id)?.id || null;

    if (p.rank === 'cto' || p.rank === 'finops') {
      p.reportsTo = boss && boss.id !== ag.id ? boss.id : null;
    } else if (p.rank === 'lead') {
      p.reportsTo = ctoId || (boss && boss.id !== ag.id ? boss.id : null);
    } else {
      p.reportsTo = leadId || ctoId || (boss && boss.id !== ag.id ? boss.id : null);
    }
  }

  // 4. Define diretor FinOps padrão se não definido
  if (!org.finops.directorAgentId || !activeIds.has(org.finops.directorAgentId)) {
    const fin = activeAgents.find((a) => org.profiles[a.id]?.rank === 'finops');
    org.finops.directorAgentId = fin?.id || boss?.id || null;
  }

  return org;
}

export function computeFinOpsBudgetStatus(
  policy: FinOpsPolicy,
  telemetry?: Partial<Record<ProviderKind, ProviderQuotaTelemetry>>
): FinOpsBudgetStatus {
  const dailyBudgetUsd = Math.max(0, Number(policy.dailyBudgetUsd ?? 25));
  const spentUsd24h = Number(
    Object.values(telemetry || {})
      .reduce((acc, t) => acc + Number(t?.measuredCostUsd24h || 0), 0)
      .toFixed(4)
  );
  if (dailyBudgetUsd <= 0) {
    return { spentUsd24h, dailyBudgetUsd: 0, pctUsed: 0, alertLevel: 'ok' };
  }
  const pctUsed = Math.round((spentUsd24h / dailyBudgetUsd) * 100);
  const alertLevel: FinOpsBudgetStatus['alertLevel'] =
    pctUsed >= 100 ? 'limite' : pctUsed >= 80 ? 'alerta' : 'ok';
  return { spentUsd24h, dailyBudgetUsd, pctUsed, alertLevel };
}

// Compactador real de briefing: reduz verbosidade preservando fatos, caminhos, URLs e código
export function compactPromptForDispatch(prompt: string): {
  compacted: string;
  originalChars: number;
  compactedChars: number;
  savedCharsPct: number;
} {
  const original = String(prompt || '').trim();
  if (!original) return { compacted: '', originalChars: 0, compactedChars: 0, savedCharsPct: 0 };

  const fillerRegex =
    /\b(?:por\s+favor|por\s+gentileza|se\s+puder|se\s+poss[íi]vel|gostaria\s+que\s+voc[êe]\s+(?:pudesse\s+)?|queria\s+que\s+voc[êe]\s+|eu\s+preciso\s+que\s+voc[êe]\s+|basicamente|entendeu\??|t[áa]\s+bom\??|beleza\??|por\s+acaso)\b[,\s]*/gi;

  const lines = original
    .split(/\r?\n/)
    .map((line) => {
      // Preserva linhas de código ou caminhos literais sem mexer
      if (/^\s*(?:```|import |const |let |var |function |class |def |https?:\/\/|[A-Za-z]:\\)/.test(line)) {
        return line.trimEnd();
      }
      return line.replace(fillerRegex, '').replace(/[ \t]{2,}/g, ' ').trim();
    })
    .filter((l, idx, arr) => l.length > 0 && (idx === 0 || l.toLowerCase() !== arr[idx - 1].toLowerCase()));

  const compacted = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() || original;
  const savedCharsPct = original.length > 0 ? Math.max(0, Math.round(((original.length - compacted.length) / original.length) * 100)) : 0;
  return {
    compacted,
    originalChars: original.length,
    compactedChars: compacted.length,
    savedCharsPct,
  };
}

// Busca entregas finais já aprovadas similares para reaproveitar conhecimento sem gastar tokens refazendo do zero
export function findRelatedApprovedDeliverables(
  prompt: string,
  chains: ApprovalChainItem[],
  limit = 3
): Array<{ chainId: string; title: string; hiveName: string; excerpt: string; score: number }> {
  const stop = new Set(['para', 'com', 'sem', 'como', 'mais', 'isso', 'essa', 'esse', 'aqui', 'fazer', 'criar', 'sobre', 'pelo', 'pela', 'uma', 'uns', 'das', 'dos', 'que', 'nao', 'por']);
  const tokenize = (s: string) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !stop.has(w));

  const queryTokens = new Set(tokenize(prompt));
  if (!queryTokens.size) return [];

  return (chains || [])
    .filter((c) => c.stage === 'aprovado_final' && (c.deliverableText || c.prompt))
    .map((c) => {
      const targetTokens = new Set(tokenize(`${c.title} ${c.hiveName} ${c.deliverableText || c.prompt}`));
      let overlap = 0;
      for (const tok of queryTokens) if (targetTokens.has(tok)) overlap++;
      return {
        chainId: c.id,
        title: c.title,
        hiveName: c.hiveName,
        excerpt: String(c.deliverableText || c.prompt).slice(0, 260),
        score: overlap,
      };
    })
    .filter((x) => x.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// Motor do Diretor de Modelos & FinOps: escolhe modelo + esforço ideal considerando área, política, retrabalho, orçamento e telemetria real de cotas!
export function recommendModelForChain(input: {
  prompt: string;
  hiveKind: MiniHiveKind;
  policy: FinOpsPolicy;
  reworkCount?: number;
  stage?: ApprovalStage;
  telemetry?: Partial<Record<ProviderKind, ProviderQuotaTelemetry>>;
}): FinOpsRecommendation {
  const text = (input.prompt || '').trim();
  const rework = Math.max(0, Number(input.reworkCount || 0));
  const isSecurity = input.hiveKind === 'blue' || input.hiveKind === 'red' || /seguran|pentest|owasp|lgpd|auth|vulnerab/i.test(text);
  const isComplex = text.length > 180 || /arquitet|migra|refator|integra|pr\b|produ[çc][aã]o|cr[ií]tic/i.test(text);
  const isSimple = text.length < 95 && !isSecurity && !isComplex;

  const budget = computeFinOpsBudgetStatus(input.policy, input.telemetry);
  const budgetGuarded = Boolean(
    input.policy.autoEconomyOnBudget !== false &&
    budget.dailyBudgetUsd > 0 &&
    budget.alertLevel === 'limite' &&
    rework === 0
  );
  const effectiveMode: FinOpsMode = budgetGuarded ? 'economia' : input.policy.mode;

  let provider: ProviderKind = 'codex';
  if (isSecurity) provider = 'claude';
  else if (input.hiveKind === 'edit' || input.hiveKind === 'social' || input.hiveKind === 'education') provider = 'gemini';

  const originalProvider: ProviderKind = provider;
  let failoverApplied = false;
  let failoverReason = '';

  // Failover automático baseado na telemetria real de cotas/saúde vinda do Bridge!
  const tel = input.telemetry;
  if (tel && tel[provider]) {
    const curTel = tel[provider]!;
    const needsFailover =
      curTel.status === 'indisponivel' ||
      curTel.status === 'limitado' ||
      curTel.healthyAccounts <= 0 ||
      curTel.avgQuotaPct <= 10;
    if (needsFailover) {
      const order: ProviderKind[] = isSecurity ? ['claude', 'codex', 'gemini'] : ['codex', 'gemini', 'claude'];
      const healthyCandidates = order
        .filter((p) => p !== provider)
        .map((p) => ({ p, t: tel[p] }))
        .filter(({ t }) => !t || (t.status !== 'indisponivel' && t.status !== 'limitado' && t.healthyAccounts > 0 && t.avgQuotaPct > 10))
        .sort((a, b) => (b.t?.avgQuotaPct ?? 80) - (a.t?.avgQuotaPct ?? 80));
      if (healthyCandidates.length > 0) {
        const chosen = healthyCandidates[0];
        provider = chosen.p;
        failoverApplied = true;
        failoverReason = `Failover automático FinOps: ${originalProvider} estava ${curTel.status} (cota ${curTel.avgQuotaPct}%) → redirecionado para ${provider} (${chosen.t?.avgQuotaPct ?? 95}% livre).`;
      }
    }
  }

  let effort: EffortLevel = 'medium';
  if (effectiveMode === 'max_qualidade') {
    effort = isSecurity || isComplex ? 'max' : 'high';
  } else if (effectiveMode === 'economia') {
    effort = isSecurity && input.policy.maxEffortForSecurityAndPR ? 'high' : isComplex ? 'medium' : 'low';
  } else if (effectiveMode === 'velocidade') {
    effort = isSecurity ? 'medium' : 'low';
  } else {
    // equilibrado
    if (isSecurity && input.policy.maxEffortForSecurityAndPR) effort = 'high';
    else if (isComplex) effort = 'high';
    else if (isSimple && input.policy.preferEconomyForSimple) effort = 'low';
    else effort = 'medium';
  }

  // Escala automaticamente se houve reprovação em revisão de PR/CTO!
  let escalated = false;
  if (rework > 0 && input.policy.autoEscalateOnReject) {
    if (effort === 'low') effort = 'medium';
    else if (effort === 'medium') effort = 'high';
    else if (effort === 'high') effort = 'max';
    escalated = true;
  }

  const MODELS: Record<ProviderKind, Record<EffortLevel, string>> = {
    codex: { low: 'gpt-6-luna', medium: 'gpt-6-luna', high: 'gpt-6.2-sol', max: 'gpt-6.2-sol' },
    claude: { low: 'claude-haiku-4.5', medium: 'claude-sonnet-4.6', high: 'claude-sonnet-4.6', max: 'claude-opus-4.6' },
    gemini: { low: 'gemini-3.8-flash', medium: 'gemini-3.8-flash', high: 'gemini-4-pro', max: 'gemini-4-pro' },
  };
  const LABELS: Record<EffortLevel, FinOpsRecommendation['effortLabelPt']> = {
    low: 'Baixo',
    medium: 'Médio',
    high: 'Alto',
    max: 'Max',
  };
  const savingsMap: Record<EffortLevel, number> = { low: 58, medium: 42, high: 28, max: 18 };
  const model = MODELS[provider][effort];

  const reasons = [
    `Política ${effectiveMode}: ${model} (esforço ${LABELS[effort]}).`,
    isSecurity ? 'Área de segurança prioriza precisão e revisão rigorosa.' : isSimple ? 'Tarefa enxuta prioriza velocidade e economia.' : 'Equilíbrio entre velocidade e qualidade.',
  ];
  if (budgetGuarded) reasons.push(`Auto-economia ativada: teto diário de US$${budget.dailyBudgetUsd} atingido (${budget.pctUsed}%).`);
  if (escalated) reasons.push(`Escalonado automaticamente após ${rework} reprovação(ões) na revisão.`);
  if (failoverApplied && failoverReason) reasons.push(failoverReason);

  return {
    provider,
    originalProvider,
    failoverApplied,
    budgetGuarded,
    model,
    effort,
    effortLabelPt: LABELS[effort],
    mode: effectiveMode,
    estimatedSavingsPct: savingsMap[effort],
    rationale: reasons.join(' '),
  };
}

// Interpreta automaticamente a resposta real de um agente no OpenBot para avançar ou devolver a cadeia autônoma
export function parseAutonomousReviewVerdict(
  stage: ApprovalStage,
  responseText: string
): { decision: 'aprovar' | 'reprovar'; note: string; deliverableText?: string } {
  const clean = String(responseText || '').trim();
  if (stage === 'execucao') {
    return {
      decision: 'aprovar',
      note: clean ? clean.slice(0, 320) : 'Execução concluída pelo agente e encaminhada para revisão.',
      deliverableText: clean,
    };
  }
  const explicitReject =
    /(?:^|\n)\s*(?:\[?veredito\]?\s*:\s*)?(?:reprovad[oa]|rejeitad[oa]|bloquead[oa]|solicitar\s+ajustes|devolver)\b/i.test(clean) ||
    /veredito\s*:\s*reprovad/i.test(clean);
  const explicitApprove =
    /(?:^|\n)\s*(?:\[?veredito\]?\s*:\s*)?(?:aprovad[oa]|aceit[oa]|liberado|ok\s+para\s+avan[çc]ar)\b/i.test(clean) ||
    /veredito\s*:\s*aprovad/i.test(clean);

  const decision: 'aprovar' | 'reprovar' = explicitReject && !explicitApprove ? 'reprovar' : 'aprovar';
  return {
    decision,
    note: clean.slice(0, 420) || (decision === 'aprovar' ? 'Aprovado automaticamente na revisão.' : 'Ajustes solicitados na revisão.'),
  };
}

// Monta o prompt estruturado de cada etapa da cadeia autônoma para o Bridge executar no OpenBot
export function buildAutonomousStagePrompt(
  chain: ApprovalChainItem,
  hive: MiniHive | undefined,
  profile: AgentOrgProfile | undefined,
  squadMembers?: Array<{ name: string; role: string; rank: OrgRank }>
): string {
  const rulesBlock = profile?.rules?.length ? `\nRegras do seu cargo:\n- ${profile.rules.join('\n- ')}` : '';
  const gateBlock = profile?.approvalGate ? `\nCritério de aprovação: ${profile.approvalGate}` : '';
  const reworkBlock =
    chain.reworkCount > 0 && chain.history.length
      ? `\nRetrabalho #${chain.reworkCount} — último parecer:\n${chain.history[chain.history.length - 1].note}`
      : '';
  const squadBlock =
    Array.isArray(squadMembers) && squadMembers.length > 0
      ? `\nEquipe completa desta mini-colmeia (${squadMembers.length} agentes — TODOS devem trabalhar em paralelo na sua especialidade e parar imediatamente ao terminar):\n` +
        squadMembers.map((m, idx) => `${idx + 1}. ${m.name} (${m.rank}) — ${m.role}`).join('\n')
      : '';

  if (chain.stage === 'execucao') {
    return `[Colmeia Office · Cadeia Autônoma ${chain.id} · Etapa: ORQUESTRAÇÃO PARALELA + EXECUÇÃO]
REGRA OBRIGATÓRIA DO BOSS MASTER (JÚNIOR):
- O Júnior atua APENAS como Orquestrador Master e Aprovador Final. NÃO execute a tarefa sozinho.
- Delegue IMEDIATAMENTE em paralelo para TODOS os ${squadMembers?.length || 'agentes'} da mini-colmeia abaixo (nunca apenas 2 ou 3 por vez).
- Assim que cada agente terminar a sua parte específica, ele deve parar imediatamente de trabalhar.
- Para prévias visuais na Colmeia Office, salve todos os arquivos gerados (imagens/slides/vídeos) localmente e liste os caminhos absolutos na resposta.

Mini-Colmeia: ${hive?.name || chain.hiveName}
Modelo FinOps sugerido: ${chain.finopsPlan.model} (${chain.finopsPlan.effortLabelPt})${squadBlock}${rulesBlock}${gateBlock}${reworkBlock}

Demanda do Ed:
${chain.prompt}

Consolide o resultado produzido pelos agentes da frente e entregue pronto para revisão do QA/Squad.`;
  }

  const roleTitle =
    chain.stage === 'revisao_squad'
      ? 'REVISÃO DE SQUAD / PR'
      : chain.stage === 'revisao_cto'
        ? 'REVISÃO DO CTO DE ÁREA'
        : 'VALIDAÇÃO FINAL DO BOSS SUPREMO';

  return `[Colmeia Office · Cadeia Autônoma ${chain.id} · Etapa: ${roleTitle}]
Mini-Colmeia: ${hive?.name || chain.hiveName}
Título: ${chain.title}${rulesBlock}${gateBlock}

Pedido original:
${chain.prompt}

Entrega produzida até agora (resumo compacto para economia de tokens):
${compactPromptForDispatch(chain.deliverableText || '').compacted.slice(0, 900) || '(Sem texto prévio — revise o histórico da demanda)'}

Avalie com rigor e encerre obrigatoriamente sua resposta com uma das linhas exatas:
VEREDITO: APROVADO
ou
VEREDITO: REPROVADO — <motivo objetivo para correção>`;
}

// Calcula próxima transição da Cadeia de Aprovação (Especialista -> Líder/PR -> CTO -> Boss Supremo -> Dono)
export function applyChainReviewTransition(
  chain: ApprovalChainItem,
  decision: 'aprovar' | 'reprovar',
  note: string,
  policy: FinOpsPolicy,
  hiveKind: MiniHiveKind,
  now = Date.now(),
  telemetry?: Partial<Record<ProviderKind, ProviderQuotaTelemetry>>
): { updated: ApprovalChainItem; beam: { fromId: string | null; toId: string | null; kind: 'delegacao' | 'correcao' | 'resposta' } } {
  const c: ApprovalChainItem = { ...chain, history: [...chain.history], updatedAt: now };
  const cleanNote = note.trim();

  if (decision === 'reprovar') {
    c.reworkCount = (c.reworkCount || 0) + 1;
    c.status = 'retrabalho';
    c.finopsPlan = recommendModelForChain({
      prompt: c.prompt,
      hiveKind,
      policy,
      reworkCount: c.reworkCount,
      stage: c.stage,
      telemetry,
    });

    if (c.stage === 'revisao_boss') {
      // Boss reprovou -> devolve ao CTO da área
      c.history.push({
        at: now,
        stage: 'revisao_boss',
        actorId: c.bossId,
        actorName: c.bossName,
        action: 'reprovado',
        note: cleanNote || 'Boss Supremo solicitou ajustes ao CTO da área.',
      });
      c.stage = 'revisao_cto';
      return { updated: c, beam: { fromId: c.bossId, toId: c.ctoId || c.executorId, kind: 'correcao' } };
    }
    if (c.stage === 'revisao_cto') {
      // CTO reprovou -> devolve ao Líder/PR da mini-colmeia (que devolve ao especialista)
      c.history.push({
        at: now,
        stage: 'revisao_cto',
        actorId: c.ctoId,
        actorName: c.ctoName,
        action: 'reprovado',
        note: cleanNote || 'CTO reprovou e devolveu para a mini-colmeia corrigir.',
      });
      c.stage = 'execucao';
      return { updated: c, beam: { fromId: c.ctoId, toId: c.executorId || c.squadLeadId, kind: 'correcao' } };
    }
    // Líder/QA da mini-colmeia reprovou -> devolve ao Especialista
    c.history.push({
      at: now,
      stage: c.stage,
      actorId: c.squadLeadId || c.ctoId,
      actorName: c.squadLeadName || c.ctoName,
      action: 'reprovado',
      note: cleanNote || 'PR / QA reprovado — devolvido ao especialista para correção.',
    });
    c.stage = 'execucao';
    return { updated: c, beam: { fromId: c.squadLeadId || c.ctoId, toId: c.executorId, kind: 'correcao' } };
  }

  // Aprovação: avança na hierarquia!
  if (c.stage === 'execucao') {
    c.stage = 'revisao_squad';
    c.status = 'aguardando_revisao';
    if (cleanNote) c.deliverableText = cleanNote;
    c.history.push({
      at: now,
      stage: 'execucao',
      actorId: c.executorId,
      actorName: c.executorName,
      action: 'entregue',
      note: cleanNote || 'Entrega enviada para revisão de PR / QA da mini-colmeia.',
    });
    return { updated: c, beam: { fromId: c.executorId, toId: c.squadLeadId || c.ctoId, kind: 'resposta' } };
  }

  if (c.stage === 'revisao_squad') {
    c.stage = 'revisao_cto';
    c.status = 'aguardando_revisao';
    c.history.push({
      at: now,
      stage: 'revisao_squad',
      actorId: c.squadLeadId,
      actorName: c.squadLeadName,
      action: 'aprovado',
      note: cleanNote || 'Aprovado no PR/QA da mini-colmeia → subindo para o CTO.',
    });
    return { updated: c, beam: { fromId: c.squadLeadId || c.executorId, toId: c.ctoId || c.bossId, kind: 'resposta' } };
  }

  if (c.stage === 'revisao_cto') {
    c.stage = 'revisao_boss';
    c.status = 'aguardando_revisao';
    c.history.push({
      at: now,
      stage: 'revisao_cto',
      actorId: c.ctoId,
      actorName: c.ctoName,
      action: 'aprovado',
      note: cleanNote || 'Aprovado pelo CTO da área → subindo para validação do Boss Supremo.',
    });
    return { updated: c, beam: { fromId: c.ctoId, toId: c.bossId, kind: 'resposta' } };
  }

  // Boss Supremo aprova -> Entrega Final pronta para o Dono!
  c.stage = 'aprovado_final';
  c.status = 'aprovado_final';
  if (cleanNote && !c.deliverableText) c.deliverableText = cleanNote;
  c.history.push({
    at: now,
    stage: 'aprovado_final',
    actorId: c.bossId,
    actorName: c.bossName,
    action: 'entregue_dono',
    note: cleanNote || 'Aprovado em toda a cadeia (Squad → CTO → Boss) e liberado para o Dono!',
  });
  return { updated: c, beam: { fromId: c.bossId, toId: c.bossId, kind: 'resposta' } };
}

export function pickNextCustomHiveAnchor(existingHives: MiniHive[]): [number, number] {
  const candidates: Array<[number, number]> = [
    [2, -6],
    [-8, -2],
    [8, 1],
    [-6, 6],
    [6, 6],
    [0, -7],
    [-9, 3],
    [9, -4],
  ];
  for (const [q, r] of candidates) {
    const clash = existingHives.some((h) => Math.hypot(h.anchor[0] - q, h.anchor[1] - r) < 4.2);
    if (!clash) return [q, r];
  }
  const n = existingHives.length;
  const ang = (n * 1.15) % (Math.PI * 2);
  return [Math.round(Math.cos(ang) * 9), Math.round(Math.sin(ang) * 7)];
}
