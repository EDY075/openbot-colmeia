import { DurableObject } from 'cloudflare:workers';
import { generateId, generateOtp6, sha256Hex } from './auth';
import {
  PRODUCT_NAME,
  ROOM_UPGRADE_CATALOG,
  classifyAgentWorkspaceScope,
  evaluateDeliveryReview,
  getRoleLearningProfile,
  pickThreeUpgradeOptions,
  type RoomUpgradeItem,
  type ScopeClassification,
} from './office-domain';
import {
  compactMessageTokens,
  planTaskRouting,
  stripRoutingPreamble,
  type AccountInfo,
  type AgentInfo,
  type EffortLevel,
  type ProviderKind,
  type RoutingDecision,
} from './router';
import {
  applyChainReviewTransition,
  buildAutonomousStagePrompt,
  compactPromptForDispatch,
  computeFinOpsBudgetStatus,
  createInitialOrgState,
  DEFAULT_PLAYBOOKS,
  defaultFinOpsPolicy,
  defaultInstagramConfig,
  ESSENTIAL_ORG_BLUEPRINTS,
  findRelatedApprovedDeliverables,
  HIVE_TEMPLATES,
  parseAutonomousReviewVerdict,
  pickNextCustomHiveAnchor,
  reconcileOrgWithAgents,
  recommendModelForChain,
  type AgentCommandShortcut,
  type AgentOrgProfile,
  type ApprovalChainItem,
  type ApprovalStage,
  type ChainMediaPreview,
  type FinOpsPolicy,
  type HiveLink,
  type InstagramPublishTarget,
  type InstagramStudioConfig,
  type MiniHive,
  type MiniHiveKind,
  type OrgPlaybook,
  type OrgRank,
  type OrgState,
  type ProviderQuotaTelemetry,
} from './org-hierarchy';

export const MAX_HIVE_CELLS = 61; // Centro [0,0] + 4 anéis hexagonais (1 + 6 + 12 + 18 + 24)
export const FRESH_SYNC_WINDOW_MS = 90_000;

export type EmphasisLevel = 'normal' | 'destaque' | 'foco';
export type AgentStatus =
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
export type OriginKind = 'real' | 'demo';
export type DeliveryState = 'rascunho' | 'aceito_colmeia' | 'recebido_openbot' | 'em_execucao' | 'concluido' | 'falha';

export interface DeliveryReviewItem {
  id: string;
  agentId: string;
  taskId: string | null;
  title: string;
  qualityScore: number;
  speedVsDeadline: 'adiantado' | 'no_prazo' | 'atrasado';
  reworkAvoided: boolean;
  reworkNote: string;
  firstPassApproved: boolean;
  reviewerNote: string;
  celebrated: boolean;
  badgeLabel: string;
  createdAt: number;
}

export interface RoomUpgradeRecord {
  id: string;
  agentId: string;
  itemId: string;
  itemName: string;
  category: RoomUpgradeItem['category'];
  chosenBy: 'agent' | 'owner';
  deliveryId: string | null;
  installedAt: number;
}

export interface PendingUpgradeOffer {
  id: string;
  agentId: string;
  deliveryId: string;
  deliveryTitle: string;
  options: RoomUpgradeItem[];
  status: 'pendente' | 'aplicado';
  chosenItemId: string | null;
  chosenBy: 'agent' | 'owner' | null;
  createdAt: number;
  resolvedAt: number | null;
}

export interface AgentLessonItem {
  id: string;
  agentId: string;
  deliveryId: string | null;
  title: string;
  summary: string;
  sourceLabel: string;
  createdAt: number;
}

export interface SkillSuggestionItem {
  id: string;
  agentId: string;
  deliveryId: string | null;
  skillName: string;
  category: string;
  reason: string;
  sourceLabel: string;
  status: 'pendente' | 'aprovada' | 'dispensada';
  createdAt: number;
  decidedAt: number | null;
}

export interface AgentFlowEvent {
  id: string;
  agentId: string;
  kind: 'etapa' | 'entrega' | 'acao_usuario' | 'sistema';
  stateBucket: 'em_andamento' | 'concluido' | 'espera_acao';
  title: string;
  detail: string;
  sourceLabel: string;
  createdAt: number;
}

export interface AgentCommEvent {
  id: string;
  source: 'local' | 'vps';
  fromAgentId: string;
  fromName: string;
  toAgentId: string;
  toName: string;
  kind: 'delegacao' | 'resposta' | 'consulta';
  summary: string;
  replyToId: string | null;
  confirmedByOpenBot: boolean;
  originKind: OriginKind;
  createdAt: number;
}

export interface StoredAccount extends AccountInfo {
  identityLabel: string;
  identityEmail: string | null;
  identitySource: string;
  originKind: OriginKind;
  externalId: string | null;
}

export interface StoredAgent extends AgentInfo {
  originKind: OriginKind;
  externalId: string;
  cellIndex: number;
  emphasis: EmphasisLevel;
  paletteIdx: number;
  customAccent: string | null;
  task: string;
  subagents: number;
  tokensUsed: number;
  tokensSaved: number;
  measuredTokensIn: number;
  measuredTokensOut: number;
  measuredCostUsd: number;
  configuredAccountId: string | null;
  turnAccountId: string | null;
  localScriptsAuthorized: boolean;
  online: boolean;
  lastSeenAt: number;
  updatedAt: number;
  pinned: boolean;
  archived: boolean;
  archiveReason: string | null;
  mixedRole: boolean;
  mixedRoleReason: string | null;
  mixedRoleDecision: 'pending' | 'keep' | 'archive';
  roleArea: ScopeClassification['area'];
  roleBaseSkills: string[];
  activitySource: string;
  installedUpgrades: string[];
}

export interface StoredTask {
  id: string;
  idempotencyKey: string;
  prompt: string;
  cleanPrompt: string;
  routingInternalText: string;
  orchestratorId: string;
  orchestratorName: string;
  executorId: string | null;
  executorName: string;
  correctorId: string | null;
  correctorName: string;
  provider: ProviderKind;
  model: string;
  effort: EffortLevel;
  accountId: string | null;
  accountLabel: string;
  status: 'roteada' | 'em_execucao' | 'em_correcao' | 'concluida' | 'erro';
  deliveryState: DeliveryState;
  deliveryDetail: string;
  openbotDeliveryId: string | null;
  estimatedRawTokens: number;
  estimatedCompactTokens: number;
  estimatedSavedTokens: number;
  savingsPct: number;
  rationale: string;
  targetSource: 'local' | 'vps';
  originKind: OriginKind;
  createdAt: number;
  updatedAt: number;
}

export interface StoredHiveMessage {
  id: string;
  fromAgentId: string;
  fromName: string;
  toAgentId: string;
  toName: string;
  kind: 'delegacao' | 'consulta' | 'resposta' | 'correcao' | 'broadcast';
  summary: string;
  cleanSummary: string;
  routingMeta: string;
  compactTokens: number;
  rawTokensEst: number;
  deliveryState: DeliveryState;
  deliveryDetail: string;
  openbotDeliveryId: string | null;
  originKind: OriginKind;
  createdAt: number;
}

export interface AgentConversationItem {
  id: string;
  agentId: string;
  source: 'local' | 'vps';
  threadId: string;
  author: 'user' | 'assistant' | 'agent' | 'system';
  cleanText: string;
  rawText: string;
  hasRoutingPreamble: boolean;
  attachments: Array<{
    id: string;
    name: string;
    mimeType: string;
    previewKind: string;
    previewUrl: string | null;
    sizeBytes: number;
  }>;
  originKind: OriginKind;
  createdAt: number;
}

export interface AgentQueueItem {
  id: string;
  agentId: string;
  source: 'local' | 'vps';
  status: string;
  queueOrder: number;
  summary: string;
  turnId: string | null;
  error: string | null;
  originKind: OriginKind;
  createdAt: number;
}

export interface AgentMaterialItem {
  id: string;
  agentId: string;
  source: 'local' | 'vps';
  name: string;
  mimeType: string;
  previewKind: string;
  sizeBytes: number;
  previewUrl: string | null;
  relativePath: string;
  originKind: OriginKind;
  createdAt: number;
}

export interface BridgeCapabilities {
  chat: boolean;
  nativeQueue: boolean;
  attachments: boolean;
  imagePreviews: boolean;
  measuredUsage: boolean;
  localScriptsApi: boolean;
  accountIdentities: boolean;
  voiceLocal: boolean;
  notes: string;
}

export interface BridgeNodeState {
  nodeId: 'local' | 'vps';
  label: string;
  online: boolean;
  openbotActive: boolean;
  readOnlyMonitor: boolean;
  hostName: string;
  syncedAgents: number;
  lastSeenAt: number;
  version: string;
  capabilities: BridgeCapabilities;
}

export interface BridgeCommand {
  id: string;
  idempotencyKey: string;
  targetNode: 'local' | 'vps';
  kind:
    | 'dispatch_task'
    | 'agent_message'
    | 'set_effort'
    | 'set_orchestrator'
    | 'trigger_correction'
    | 'sync_org_hive'
    | 'instagram_publish_openbot';
  payload: Record<string, unknown>;
  status: 'pendente' | 'entregue' | 'executado' | 'erro';
  createdAt: number;
  updatedAt: number;
}

interface Env {
  HIVE_HUB: DurableObjectNamespace<HiveHub>;
  SQLITE_WRITES_DISABLED?: string;
}

const DEFAULT_CAPABILITIES_LOCAL: BridgeCapabilities = {
  chat: false,
  nativeQueue: false,
  attachments: false,
  imagePreviews: false,
  measuredUsage: false,
  localScriptsApi: false,
  accountIdentities: false,
  voiceLocal: false,
  notes: 'Aguardando sincronização confirmada do Bridge Local.',
};

const DEFAULT_CAPABILITIES_VPS: BridgeCapabilities = {
  chat: false,
  nativeQueue: false,
  attachments: false,
  imagePreviews: false,
  measuredUsage: false,
  localScriptsApi: false,
  accountIdentities: false,
  voiceLocal: false,
  notes: 'VPS em modo de acompanhamento (somente leitura) até liberação do proprietário.',
};

// Referência validada no PC: 8 contas ChatGPT/Codex, 2 Gemini e 1 Claude (credenciais permanecem no OpenBot)
const DEFAULT_ACCOUNTS: StoredAccount[] = [
  { id: 'codex:default', label: 'ChatGPT/Codex · Padrão (default)', identityLabel: 'Conta padrão Codex no OpenBot', identityEmail: null, identitySource: 'Referência OpenBot Local', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'default' },
  { id: 'codex:a4e4d1f567ceed85c', label: 'ChatGPT/Codex #2 (a4e4d1)', identityLabel: 'ID a4e4d1f567ceed85c (credencial no OpenBot)', identityEmail: null, identitySource: 'openbot-provider-accounts-v1.json', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'a4e4d1f567ceed85c' },
  { id: 'codex:a751b4177dd862973', label: 'ChatGPT/Codex #3 (a751b4)', identityLabel: 'ID a751b4177dd862973 (credencial no OpenBot)', identityEmail: null, identitySource: 'openbot-provider-accounts-v1.json', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'a751b4177dd862973' },
  { id: 'codex:a78e00aad1a705f2d', label: 'ChatGPT/Codex #4 (a78e00)', identityLabel: 'ID a78e00aad1a705f2d (credencial no OpenBot)', identityEmail: null, identitySource: 'openbot-provider-accounts-v1.json', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'a78e00aad1a705f2d' },
  { id: 'codex:a391f267ba038c921', label: 'ChatGPT/Codex #5 (a391f2)', identityLabel: 'ID a391f267ba038c921 (credencial no OpenBot)', identityEmail: null, identitySource: 'openbot-provider-accounts-v1.json', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'a391f267ba038c921' },
  { id: 'codex:ac7bb57372cb930a1', label: 'ChatGPT/Codex #6 (ac7bb5)', identityLabel: 'ID ac7bb57372cb930a1 (credencial no OpenBot)', identityEmail: null, identitySource: 'openbot-provider-accounts-v1.json', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'ac7bb57372cb930a1' },
  { id: 'codex:a143f9dfbd20be90d', label: 'ChatGPT/Codex #7 (a143f9)', identityLabel: 'ID a143f9dfbd20be90d (credencial no OpenBot)', identityEmail: null, identitySource: 'openbot-provider-accounts-v1.json', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'a143f9dfbd20be90d' },
  { id: 'codex:a2b5bddd12ec393b4', label: 'ChatGPT/Codex #8 (a2b5bd)', identityLabel: 'ID a2b5bddd12ec393b4 (credencial no OpenBot)', identityEmail: null, identitySource: 'openbot-provider-accounts-v1.json', provider: 'codex', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'a2b5bddd12ec393b4' },
  { id: 'gemini:default', label: 'Gemini · Padrão (default)', identityLabel: 'Conta padrão Gemini/Antigravity no OpenBot', identityEmail: null, identitySource: 'Referência OpenBot Local', provider: 'gemini', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'default' },
  { id: 'gemini:a7e83a30531376a09', label: 'Gemini #2 (a7e83a)', identityLabel: 'ID a7e83a30531376a09 (credencial no OpenBot)', identityEmail: null, identitySource: 'openbot-provider-accounts-v1.json', provider: 'gemini', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'a7e83a30531376a09' },
  { id: 'claude:default', label: 'Claude · Padrão (default)', identityLabel: 'Conta padrão Claude no OpenBot', identityEmail: null, identitySource: 'projection_provider_sessions', provider: 'claude', location: 'local', status: 'ativa', activeTasks: 0, quotaPct: 95, originKind: 'real', externalId: 'default' },
];

// Catálogo ilustrativo separado explicitamente como originKind: 'demo' (fora dos totais reais!)
const DEFAULT_DEMO_AGENTS: Array<
  Omit<
    StoredAgent,
    | 'updatedAt'
    | 'archived'
    | 'archiveReason'
    | 'mixedRole'
    | 'mixedRoleReason'
    | 'mixedRoleDecision'
    | 'roleArea'
    | 'roleBaseSkills'
    | 'activitySource'
    | 'installedUpgrades'
  >
> = [
  {
    id: 'demo:orquestrador',
    externalId: 'demo-orquestrador',
    originKind: 'demo',
    name: 'Orquestrador Demo',
    role: 'Exemplo ilustrativo de coordenação central',
    source: 'local',
    provider: 'codex',
    model: 'gpt-6.2-sol',
    effort: 'high',
    accountId: 'codex:default',
    configuredAccountId: 'codex:default',
    turnAccountId: 'codex:default',
    status: 'ocioso',
    task: 'Catálogo ilustrativo (fora dos totais reais)',
    cellIndex: 0,
    emphasis: 'foco',
    paletteIdx: 0,
    customAccent: '#f5b74f',
    isOrchestrator: true,
    isCorrector: false,
    localScriptsAuthorized: false,
    online: false,
    lastSeenAt: 0,
    subagents: 0,
    tokensUsed: 0,
    tokensSaved: 0,
    measuredTokensIn: 0,
    measuredTokensOut: 0,
    measuredCostUsd: 0,
    pinned: false,
  },
  {
    id: 'demo:revisor',
    externalId: 'demo-revisor',
    originKind: 'demo',
    name: 'Revisor QA Demo',
    role: 'Exemplo ilustrativo de revisão independente',
    source: 'local',
    provider: 'codex',
    model: 'gpt-6.2-sol',
    effort: 'medium',
    accountId: 'codex:a4e4d1f567ceed85c',
    configuredAccountId: 'codex:a4e4d1f567ceed85c',
    turnAccountId: 'codex:a4e4d1f567ceed85c',
    status: 'ocioso',
    task: 'Catálogo ilustrativo (fora dos totais reais)',
    cellIndex: 1,
    emphasis: 'normal',
    paletteIdx: 5,
    customAccent: null,
    isOrchestrator: false,
    isCorrector: true,
    localScriptsAuthorized: false,
    online: false,
    lastSeenAt: 0,
    subagents: 0,
    tokensUsed: 0,
    tokensSaved: 0,
    measuredTokensIn: 0,
    measuredTokensOut: 0,
    measuredCostUsd: 0,
    pinned: false,
  },
  {
    id: 'demo:vps-monitor',
    externalId: 'demo-vps-monitor',
    originKind: 'demo',
    name: 'VPS Monitor Demo',
    role: 'Exemplo ilustrativo de acompanhamento VPS',
    source: 'vps',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    effort: 'low',
    accountId: 'gemini:default',
    configuredAccountId: 'gemini:default',
    turnAccountId: null,
    status: 'offline',
    task: 'Acompanhamento VPS ilustrativo',
    cellIndex: 2,
    emphasis: 'normal',
    paletteIdx: 3,
    customAccent: null,
    isOrchestrator: false,
    isCorrector: false,
    localScriptsAuthorized: false,
    online: false,
    lastSeenAt: 0,
    subagents: 0,
    tokensUsed: 0,
    tokensSaved: 0,
    measuredTokensIn: 0,
    measuredTokensOut: 0,
    measuredCostUsd: 0,
    pinned: false,
  },
];

export class HiveHub extends DurableObject<Env> {
  private rateLimitsMem = new Map<string, { count: number; resetAt: number }>();
  private sessionVersionMem = 1;
  private skipSqlWritesUntil = 0;
  private manualOrchestratorSelected = false;
  private lastBridgeHash = new Map<'local' | 'vps', string>();
  private liveBridges = new Map<'local' | 'vps', BridgeNodeState>();
  private liveAgents = new Map<string, StoredAgent>();
  private deletedAgentIds = new Set<string>();
  private liveAccounts = new Map<string, StoredAccount>();
  private liveTasks = new Map<string, StoredTask>();
  private liveMessages: StoredHiveMessage[] = [];
  private liveConversations = new Map<'local' | 'vps', AgentConversationItem[]>();
  private liveDirectConversations: AgentConversationItem[] = [];
  private liveQueue = new Map<'local' | 'vps', AgentQueueItem[]>();
  private liveMaterials = new Map<'local' | 'vps', AgentMaterialItem[]>();
  private liveDirectMaterials: AgentMaterialItem[] = [];
  private liveComms = new Map<'local' | 'vps', AgentCommEvent[]>();
  private liveManualComms: AgentCommEvent[] = [];
  private liveReviews = new Map<string, DeliveryReviewItem>();
  private liveRoomUpgrades: RoomUpgradeRecord[] = [];
  private livePendingOffers = new Map<string, PendingUpgradeOffer>();
  private liveLessons: AgentLessonItem[] = [];
  private liveSkillSuggestions = new Map<string, SkillSuggestionItem>();
  private liveFlowEvents: AgentFlowEvent[] = [];
  private liveCommands = new Map<string, BridgeCommand>();
  private liveStudioPrefs: Record<string, unknown> = {};
  private liveOrgState: OrgState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      if (this.env.SQLITE_WRITES_DISABLED === 'true') return;
      // Só executa DDL/migração se alguma tabela ainda não existir (0 escritas SQLite em inicializações normais!)
      const existingTables = new Set(
        this.safeSqlRead<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => String(r.name))
      );
      if (!existingTables.has('agents') || !existingTables.has('delivery_reviews') || !existingTables.has('agent_comm_events')) {
        this.trySqlWrite(() => this.initSchema());
        this.trySqlWrite(() => this.migrateSchema());
        this.trySqlWrite(() => this.seedIfEmpty());
      }
    });
  }

  private trySqlWrite(fn: () => void): boolean {
    if (this.env.SQLITE_WRITES_DISABLED === 'true') return false;
    if (Date.now() < this.skipSqlWritesUntil) return false;
    try {
      fn();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/exceeded allowed rows written|quota|limit/i.test(msg)) {
        this.skipSqlWritesUntil = Date.now() + 10 * 60_000;
        return false;
      }
      throw err;
    }
  }

  private safeAlter(sql: string): void {
    try {
      this.ctx.storage.sql.exec(sql);
    } catch {
      // Coluna já existe
    }
  }

  private initSchema(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS kv_meta (
        k TEXT PRIMARY KEY,
        v TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rate_limits (
        k TEXT PRIMARY KEY,
        count INTEGER NOT NULL,
        reset_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS otp_challenges (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        used INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        provider TEXT NOT NULL,
        location TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ativa',
        active_tasks INTEGER NOT NULL DEFAULT 0,
        quota_pct INTEGER NOT NULL DEFAULT 100,
        identity_label TEXT NOT NULL DEFAULT '',
        identity_email TEXT,
        identity_source TEXT NOT NULL DEFAULT 'OpenBot',
        origin_kind TEXT NOT NULL DEFAULT 'real',
        external_id TEXT
      );

      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        external_id TEXT NOT NULL DEFAULT '',
        origin_kind TEXT NOT NULL DEFAULT 'real',
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        source TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        effort TEXT NOT NULL,
        account_id TEXT,
        configured_account_id TEXT,
        turn_account_id TEXT,
        status TEXT NOT NULL,
        task TEXT NOT NULL,
        cell_index INTEGER NOT NULL,
        emphasis TEXT NOT NULL DEFAULT 'normal',
        palette_idx INTEGER NOT NULL DEFAULT 0,
        custom_accent TEXT,
        is_orchestrator INTEGER NOT NULL DEFAULT 0,
        is_corrector INTEGER NOT NULL DEFAULT 0,
        local_scripts_authorized INTEGER NOT NULL DEFAULT 0,
        online INTEGER NOT NULL DEFAULT 1,
        last_seen_at INTEGER NOT NULL DEFAULT 0,
        subagents INTEGER NOT NULL DEFAULT 0,
        tokens_used INTEGER NOT NULL DEFAULT 0,
        tokens_saved INTEGER NOT NULL DEFAULT 0,
        measured_tokens_in INTEGER NOT NULL DEFAULT 0,
        measured_tokens_out INTEGER NOT NULL DEFAULT 0,
        measured_cost_usd REAL NOT NULL DEFAULT 0,
        pinned INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL DEFAULT '',
        prompt TEXT NOT NULL,
        clean_prompt TEXT NOT NULL DEFAULT '',
        routing_internal_text TEXT NOT NULL DEFAULT '',
        orchestrator_id TEXT NOT NULL,
        orchestrator_name TEXT NOT NULL,
        executor_id TEXT,
        executor_name TEXT NOT NULL,
        corrector_id TEXT,
        corrector_name TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        effort TEXT NOT NULL,
        account_id TEXT,
        account_label TEXT NOT NULL,
        status TEXT NOT NULL,
        delivery_state TEXT NOT NULL DEFAULT 'aceito_colmeia',
        delivery_detail TEXT NOT NULL DEFAULT '',
        openbot_delivery_id TEXT,
        estimated_raw_tokens INTEGER NOT NULL,
        estimated_compact_tokens INTEGER NOT NULL,
        estimated_saved_tokens INTEGER NOT NULL,
        savings_pct INTEGER NOT NULL,
        rationale TEXT NOT NULL,
        target_source TEXT NOT NULL,
        origin_kind TEXT NOT NULL DEFAULT 'real',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hive_messages (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL DEFAULT '',
        from_agent_id TEXT NOT NULL,
        from_name TEXT NOT NULL,
        to_agent_id TEXT NOT NULL,
        to_name TEXT NOT NULL,
        kind TEXT NOT NULL,
        summary TEXT NOT NULL,
        clean_summary TEXT NOT NULL DEFAULT '',
        routing_meta TEXT NOT NULL DEFAULT '',
        compact_tokens INTEGER NOT NULL,
        raw_tokens_est INTEGER NOT NULL,
        delivery_state TEXT NOT NULL DEFAULT 'aceito_colmeia',
        delivery_detail TEXT NOT NULL DEFAULT '',
        openbot_delivery_id TEXT,
        origin_kind TEXT NOT NULL DEFAULT 'real',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_conversations (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        source TEXT NOT NULL,
        thread_id TEXT NOT NULL DEFAULT '',
        author TEXT NOT NULL,
        clean_text TEXT NOT NULL,
        raw_text TEXT NOT NULL,
        has_routing_preamble INTEGER NOT NULL DEFAULT 0,
        attachments_json TEXT NOT NULL DEFAULT '[]',
        origin_kind TEXT NOT NULL DEFAULT 'real',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_queue_items (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT NOT NULL,
        queue_order INTEGER NOT NULL DEFAULT 0,
        summary TEXT NOT NULL,
        turn_id TEXT,
        error TEXT,
        origin_kind TEXT NOT NULL DEFAULT 'real',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_materials (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        source TEXT NOT NULL,
        name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        preview_kind TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        preview_url TEXT,
        relative_path TEXT NOT NULL DEFAULT '',
        origin_kind TEXT NOT NULL DEFAULT 'real',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bridge_nodes (
        node_id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        online INTEGER NOT NULL DEFAULT 0,
        openbot_active INTEGER NOT NULL DEFAULT 0,
        read_only_monitor INTEGER NOT NULL DEFAULT 0,
        host_name TEXT NOT NULL DEFAULT '',
        synced_agents INTEGER NOT NULL DEFAULT 0,
        last_seen_at INTEGER NOT NULL DEFAULT 0,
        version TEXT NOT NULL DEFAULT '2.0.0',
        capabilities_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE TABLE IF NOT EXISTS bridge_commands (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL DEFAULT '',
        target_node TEXT NOT NULL,
        kind TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pendente',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS delivery_reviews (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        task_id TEXT,
        title TEXT NOT NULL,
        quality_score INTEGER NOT NULL DEFAULT 0,
        speed_vs_deadline TEXT NOT NULL DEFAULT 'no_prazo',
        rework_avoided INTEGER NOT NULL DEFAULT 0,
        rework_note TEXT NOT NULL DEFAULT '',
        first_pass_approved INTEGER NOT NULL DEFAULT 0,
        reviewer_note TEXT NOT NULL DEFAULT '',
        celebrated INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_room_upgrades (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        item_name TEXT NOT NULL,
        category TEXT NOT NULL,
        chosen_by TEXT NOT NULL DEFAULT 'owner',
        delivery_id TEXT,
        installed_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pending_upgrade_offers (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        delivery_id TEXT NOT NULL,
        delivery_title TEXT NOT NULL,
        options_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'pendente',
        chosen_item_id TEXT,
        chosen_by TEXT,
        created_at INTEGER NOT NULL,
        resolved_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS agent_lessons (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        delivery_id TEXT,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        source_label TEXT NOT NULL DEFAULT 'Revisão de entrega',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_skill_suggestions (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        delivery_id TEXT,
        skill_name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Geral',
        reason TEXT NOT NULL,
        source_label TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pendente',
        created_at INTEGER NOT NULL,
        decided_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS agent_flow_events (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'etapa',
        state_bucket TEXT NOT NULL DEFAULT 'em_andamento',
        title TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        source_label TEXT NOT NULL DEFAULT 'OpenBot',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_comm_events (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL DEFAULT 'local',
        from_agent_id TEXT NOT NULL,
        from_name TEXT NOT NULL,
        to_agent_id TEXT NOT NULL,
        to_name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'consulta',
        summary TEXT NOT NULL DEFAULT '',
        reply_to_id TEXT,
        confirmed_by_openbot INTEGER NOT NULL DEFAULT 1,
        origin_kind TEXT NOT NULL DEFAULT 'real',
        created_at INTEGER NOT NULL
      );
    `);
  }

  private migrateSchema(): void {
    // Migração segura caso exista SQLite local da versão anterior (.wrangler/state)
    this.safeAlter("ALTER TABLE accounts ADD COLUMN identity_label TEXT NOT NULL DEFAULT ''");
    this.safeAlter('ALTER TABLE accounts ADD COLUMN identity_email TEXT');
    this.safeAlter("ALTER TABLE accounts ADD COLUMN identity_source TEXT NOT NULL DEFAULT 'OpenBot'");
    this.safeAlter("ALTER TABLE accounts ADD COLUMN origin_kind TEXT NOT NULL DEFAULT 'real'");
    this.safeAlter('ALTER TABLE accounts ADD COLUMN external_id TEXT');

    this.safeAlter("ALTER TABLE agents ADD COLUMN external_id TEXT NOT NULL DEFAULT ''");
    this.safeAlter("ALTER TABLE agents ADD COLUMN origin_kind TEXT NOT NULL DEFAULT 'real'");
    this.safeAlter('ALTER TABLE agents ADD COLUMN configured_account_id TEXT');
    this.safeAlter('ALTER TABLE agents ADD COLUMN turn_account_id TEXT');
    this.safeAlter('ALTER TABLE agents ADD COLUMN local_scripts_authorized INTEGER NOT NULL DEFAULT 0');
    this.safeAlter('ALTER TABLE agents ADD COLUMN online INTEGER NOT NULL DEFAULT 1');
    this.safeAlter('ALTER TABLE agents ADD COLUMN last_seen_at INTEGER NOT NULL DEFAULT 0');
    this.safeAlter('ALTER TABLE agents ADD COLUMN measured_tokens_in INTEGER NOT NULL DEFAULT 0');
    this.safeAlter('ALTER TABLE agents ADD COLUMN measured_tokens_out INTEGER NOT NULL DEFAULT 0');
    this.safeAlter('ALTER TABLE agents ADD COLUMN measured_cost_usd REAL NOT NULL DEFAULT 0');
    this.safeAlter('ALTER TABLE agents ADD COLUMN archived INTEGER NOT NULL DEFAULT 0');
    this.safeAlter('ALTER TABLE agents ADD COLUMN archive_reason TEXT');
    this.safeAlter('ALTER TABLE agents ADD COLUMN archive_override INTEGER NOT NULL DEFAULT 0');
    this.safeAlter('ALTER TABLE agents ADD COLUMN mixed_role INTEGER NOT NULL DEFAULT 0');
    this.safeAlter('ALTER TABLE agents ADD COLUMN mixed_role_reason TEXT');
    this.safeAlter("ALTER TABLE agents ADD COLUMN mixed_role_decision TEXT NOT NULL DEFAULT 'pending'");
    this.safeAlter("ALTER TABLE agents ADD COLUMN activity_source TEXT NOT NULL DEFAULT 'OpenBot'");

    this.safeAlter("ALTER TABLE tasks ADD COLUMN idempotency_key TEXT NOT NULL DEFAULT ''");
    this.safeAlter("ALTER TABLE tasks ADD COLUMN clean_prompt TEXT NOT NULL DEFAULT ''");
    this.safeAlter("ALTER TABLE tasks ADD COLUMN routing_internal_text TEXT NOT NULL DEFAULT ''");
    this.safeAlter("ALTER TABLE tasks ADD COLUMN delivery_state TEXT NOT NULL DEFAULT 'aceito_colmeia'");
    this.safeAlter("ALTER TABLE tasks ADD COLUMN delivery_detail TEXT NOT NULL DEFAULT ''");
    this.safeAlter('ALTER TABLE tasks ADD COLUMN openbot_delivery_id TEXT');
    this.safeAlter("ALTER TABLE tasks ADD COLUMN origin_kind TEXT NOT NULL DEFAULT 'real'");

    this.safeAlter("ALTER TABLE hive_messages ADD COLUMN clean_summary TEXT NOT NULL DEFAULT ''");
    this.safeAlter("ALTER TABLE hive_messages ADD COLUMN routing_meta TEXT NOT NULL DEFAULT ''");
    this.safeAlter("ALTER TABLE hive_messages ADD COLUMN origin_kind TEXT NOT NULL DEFAULT 'real'");
    this.safeAlter("ALTER TABLE hive_messages ADD COLUMN idempotency_key TEXT NOT NULL DEFAULT ''");
    this.safeAlter("ALTER TABLE hive_messages ADD COLUMN delivery_state TEXT NOT NULL DEFAULT 'aceito_colmeia'");
    this.safeAlter("ALTER TABLE hive_messages ADD COLUMN delivery_detail TEXT NOT NULL DEFAULT ''");
    this.safeAlter('ALTER TABLE hive_messages ADD COLUMN openbot_delivery_id TEXT');

    this.safeAlter('ALTER TABLE bridge_nodes ADD COLUMN read_only_monitor INTEGER NOT NULL DEFAULT 0');
    this.safeAlter("ALTER TABLE bridge_nodes ADD COLUMN capabilities_json TEXT NOT NULL DEFAULT '{}'");
    this.safeAlter("ALTER TABLE bridge_commands ADD COLUMN idempotency_key TEXT NOT NULL DEFAULT ''");

    // Limpa sementes legadas ilustrativas antigas que se misturavam com dados reais
    const legacySeedIds = [
      'agent-vps-sentinel',
      'agent-vps-radar',
      'agent-vps-qa',
      'agent-marcos-revisor',
      'agent-davi-sec',
    ];
    for (const oldId of legacySeedIds) {
      this.ctx.storage.sql.exec("UPDATE agents SET origin_kind = 'demo' WHERE id = ? AND last_seen_at = 0", oldId);
    }

    // Garante VPS sempre iniciada em modo de acompanhamento
    this.ctx.storage.sql.exec("UPDATE bridge_nodes SET read_only_monitor = 1 WHERE node_id = 'vps'");

    // Aplica classificação padrão de arquivamento (GTA / Créditos) e função mista uma vez para agentes sem decisão manual
    const rows = this.ctx.storage.sql
      .exec<{ id: string; name: string; role: string; archive_override: number; is_orchestrator: number }>(
        "SELECT id, name, role, archive_override, is_orchestrator FROM agents WHERE origin_kind = 'real'"
      )
      .toArray();
    let changed = false;
    for (const r of rows) {
      const cls = classifyAgentWorkspaceScope(r.name, r.role);
      if (Number(r.archive_override || 0) === 0) {
        const shouldArchive = cls.archivedByDefault && Number(r.is_orchestrator) !== 1;
        this.ctx.storage.sql.exec(
          `UPDATE agents SET
            archived = ?,
            archive_reason = ?,
            mixed_role = ?,
            mixed_role_reason = ?
           WHERE id = ?`,
          shouldArchive ? 1 : 0,
          shouldArchive ? cls.archiveReason : null,
          cls.mixedRole ? 1 : 0,
          cls.mixedRoleReason,
          r.id
        );
        if (shouldArchive) changed = true;
      } else {
        this.ctx.storage.sql.exec(
          'UPDATE agents SET mixed_role = ?, mixed_role_reason = ? WHERE id = ?',
          cls.mixedRole ? 1 : 0,
          cls.mixedRoleReason,
          r.id
        );
      }
    }
    if (changed) {
      this.compactActiveCells('real');
    }
  }

  private seedIfEmpty(): void {
    const schemaVer = this.ctx.storage.sql
      .exec<{ v: string }>("SELECT v FROM kv_meta WHERE k = 'colmeia_edy_v2'")
      .toArray();
    if (schemaVer.length === 0) {
      // Substitui contas ilustrativas antigas (acc-codex-1..7) pela referência validada (8 Codex, 2 Gemini, 1 Claude)
      this.ctx.storage.sql.exec("DELETE FROM accounts WHERE id LIKE 'acc-%'");
      for (const acc of DEFAULT_ACCOUNTS) {
        this.ctx.storage.sql.exec(
          `INSERT OR IGNORE INTO accounts (
            id, label, provider, location, status, active_tasks, quota_pct,
            identity_label, identity_email, identity_source, origin_kind, external_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          acc.id,
          acc.label,
          acc.provider,
          acc.location,
          acc.status,
          acc.activeTasks,
          acc.quotaPct,
          acc.identityLabel,
          acc.identityEmail,
          acc.identitySource,
          acc.originKind,
          acc.externalId
        );
      }
      this.ctx.storage.sql.exec("INSERT OR REPLACE INTO kv_meta (k, v) VALUES ('colmeia_edy_v2', '1')");
    }

    const demoCount = this.ctx.storage.sql
      .exec<{ c: number }>("SELECT COUNT(*) AS c FROM agents WHERE origin_kind = 'demo'")
      .one().c;
    const totalCount = this.ctx.storage.sql.exec<{ c: number }>('SELECT COUNT(*) AS c FROM agents').one().c;
    if (totalCount === 0 && demoCount === 0) {
      const now = Date.now();
      for (const a of DEFAULT_DEMO_AGENTS) {
        this.ctx.storage.sql.exec(
          `INSERT INTO agents (
            id, external_id, origin_kind, name, role, source, provider, model, effort,
            account_id, configured_account_id, turn_account_id, status, task, cell_index,
            emphasis, palette_idx, custom_accent, is_orchestrator, is_corrector,
            local_scripts_authorized, online, last_seen_at, subagents, tokens_used, tokens_saved,
            measured_tokens_in, measured_tokens_out, measured_cost_usd, pinned, updated_at
          ) VALUES (?, ?, 'demo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ?)`,
          a.id,
          a.externalId,
          a.name,
          a.role,
          a.source,
          a.provider,
          a.model,
          a.effort,
          a.accountId,
          a.configuredAccountId,
          a.turnAccountId,
          a.status,
          a.task,
          a.cellIndex,
          a.emphasis,
          a.paletteIdx,
          a.customAccent,
          a.isOrchestrator ? 1 : 0,
          a.isCorrector ? 1 : 0,
          now
        );
      }
    }

    const bridgeCount = this.ctx.storage.sql.exec<{ c: number }>('SELECT COUNT(*) AS c FROM bridge_nodes').one().c;
    if (bridgeCount === 0) {
      this.ctx.storage.sql.exec(
        `INSERT INTO bridge_nodes (node_id, label, online, openbot_active, read_only_monitor, host_name, synced_agents, last_seen_at, version, capabilities_json)
         VALUES ('local', 'OpenBot Local (PC)', 0, 0, 0, 'Aguardando bridge local', 0, 0, '2.0.0', ?),
                ('vps', 'OpenBot VPS (Acompanhamento)', 0, 0, 1, 'Sem sincronização recente', 0, 0, '2.0.0', ?)`,
        JSON.stringify(DEFAULT_CAPABILITIES_LOCAL),
        JSON.stringify(DEFAULT_CAPABILITIES_VPS)
      );
    }
  }

  // ---------- Rate Limit & Revogação Global de Sessões (em RAM para zero escritas ociosas no SQLite) ----------
  async checkRateLimit(key: string, maxRequests: number, windowMs: number): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
    const now = Date.now();
    for (const [k, v] of this.rateLimitsMem.entries()) {
      if (v.resetAt < now - 60_000) this.rateLimitsMem.delete(k);
    }
    const row = this.rateLimitsMem.get(key);
    if (!row || now >= row.resetAt) {
      this.rateLimitsMem.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSec: 0 };
    }
    if (row.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((row.resetAt - now) / 1000)),
      };
    }
    row.count += 1;
    return { allowed: true, remaining: Math.max(0, maxRequests - row.count), retryAfterSec: 0 };
  }

  async getSessionVersion(): Promise<number> {
    try {
      const rows = this.ctx.storage.sql
        .exec<{ v: string }>("SELECT v FROM kv_meta WHERE k = 'session_version'")
        .toArray();
      if (rows[0]) {
        const v = Number(rows[0].v) || 1;
        this.sessionVersionMem = Math.max(this.sessionVersionMem, v);
      }
    } catch {
      // fallback em memória se tabela ainda não existe
    }
    return this.sessionVersionMem;
  }

  async revokeAllSessions(): Promise<{ sessionVersion: number }> {
    const next = (await this.getSessionVersion()) + 1;
    this.sessionVersionMem = next;
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec("INSERT OR REPLACE INTO kv_meta (k, v) VALUES ('session_version', ?)", String(next));
    });
    for (const ws of this.ctx.getWebSockets('ui')) {
      try {
        ws.close(4001, 'Sessões encerradas pelo proprietário.');
      } catch {
        // ignora
      }
    }
    return { sessionVersion: next };
  }

  // ---------- Autenticação 2FA (OTP) ----------
  async createOtpChallenge(email: string, ttlSeconds = 300): Promise<{ challengeId: string; code: string; expiresAt: number }> {
    const now = Date.now();
    this.ctx.storage.sql.exec('DELETE FROM otp_challenges WHERE expires_at < ? OR used = 1', now - 60_000);
    const code = generateOtp6();
    const challengeId = generateId('otp');
    const codeHash = await sha256Hex(`${challengeId}:${email.toLowerCase()}:${code}`);
    const expiresAt = now + ttlSeconds * 1000;
    this.ctx.storage.sql.exec(
      `INSERT INTO otp_challenges (id, email, code_hash, expires_at, attempts, used, created_at)
       VALUES (?, ?, ?, ?, 0, 0, ?)`,
      challengeId,
      email.toLowerCase(),
      codeHash,
      expiresAt,
      now
    );
    return { challengeId, code, expiresAt };
  }

  async resendOtpChallenge(
    challengeId: string,
    email: string,
    cooldownSeconds = 45
  ): Promise<{ ok: boolean; code?: string; expiresAt?: number; retryAfterSec?: number; error?: string }> {
    const rows = this.ctx.storage.sql
      .exec<{ id: string; email: string; used: number; created_at: number }>(
        'SELECT id, email, used, created_at FROM otp_challenges WHERE id = ?',
        challengeId
      )
      .toArray();
    const row = rows[0];
    if (!row || row.used === 1 || row.email !== email.toLowerCase()) {
      return { ok: false, error: 'Desafio 2FA inválido. Volte e faça login novamente.' };
    }
    const elapsedMs = Date.now() - row.created_at;
    if (elapsedMs < cooldownSeconds * 1000) {
      const wait = Math.ceil((cooldownSeconds * 1000 - elapsedMs) / 1000);
      return { ok: false, retryAfterSec: wait, error: `Aguarde ${wait}s para reenviar o código.` };
    }
    const now = Date.now();
    const code = generateOtp6();
    const codeHash = await sha256Hex(`${challengeId}:${email.toLowerCase()}:${code}`);
    const expiresAt = now + 300_000;
    this.ctx.storage.sql.exec(
      'UPDATE otp_challenges SET code_hash = ?, expires_at = ?, attempts = 0, created_at = ? WHERE id = ?',
      codeHash,
      expiresAt,
      now,
      challengeId
    );
    return { ok: true, code, expiresAt };
  }

  async verifyOtpChallenge(challengeId: string, email: string, code: string): Promise<{ ok: boolean; error?: string }> {
    const rows = this.ctx.storage.sql
      .exec<{ id: string; email: string; code_hash: string; expires_at: number; attempts: number; used: number }>(
        'SELECT id, email, code_hash, expires_at, attempts, used FROM otp_challenges WHERE id = ?',
        challengeId
      )
      .toArray();
    const row = rows[0];
    if (!row || row.used === 1) return { ok: false, error: 'Desafio 2FA inválido ou já utilizado. Solicite um novo código.' };
    if (row.email !== email.toLowerCase()) return { ok: false, error: 'E-mail não corresponde ao desafio 2FA.' };
    if (Date.now() > row.expires_at) return { ok: false, error: 'Código 2FA expirado. Solicite um novo código.' };
    if (row.attempts >= 5) return { ok: false, error: 'Muitas tentativas incorretas. Solicite um novo código.' };

    const expectedHash = await sha256Hex(`${challengeId}:${email.toLowerCase()}:${code.trim()}`);
    if (expectedHash !== row.code_hash) {
      this.ctx.storage.sql.exec('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?', challengeId);
      return { ok: false, error: 'Código de 6 dígitos incorreto.' };
    }

    this.ctx.storage.sql.exec('UPDATE otp_challenges SET used = 1 WHERE id = ?', challengeId);
    return { ok: true };
  }

  private safeSqlRead<T extends Record<string, SqlStorageValue>>(query: string, ...args: SqlStorageValue[]): T[] {
    try {
      return this.ctx.storage.sql.exec<T>(query, ...args).toArray();
    } catch {
      return [];
    }
  }

  // ---------- Leituras internas (SQLite + espelho em RAM de alta frequência) ----------
  private readBridges(): BridgeNodeState[] {
    const now = Date.now();
    const map = new Map<'local' | 'vps', BridgeNodeState>();

    // Defaults seguros caso SQLite ainda não tenha sido populado
    map.set('local', {
      nodeId: 'local',
      label: 'OpenBot Local (PC)',
      online: false,
      openbotActive: false,
      readOnlyMonitor: false,
      hostName: 'Aguardando bridge local',
      syncedAgents: 0,
      lastSeenAt: 0,
      version: '2.1.0',
      capabilities: { ...DEFAULT_CAPABILITIES_LOCAL },
    });
    map.set('vps', {
      nodeId: 'vps',
      label: 'OpenBot VPS (Acompanhamento)',
      online: false,
      openbotActive: false,
      readOnlyMonitor: true,
      hostName: 'Sem sincronização recente',
      syncedAgents: 0,
      lastSeenAt: 0,
      version: '2.1.0',
      capabilities: { ...DEFAULT_CAPABILITIES_VPS },
    });

    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM bridge_nodes ORDER BY node_id ASC')) {
      const nodeId = r.node_id === 'vps' ? 'vps' : 'local';
      const lastSeenAt = Number(r.last_seen_at || 0);
      const fresh = lastSeenAt > 0 && now - lastSeenAt < FRESH_SYNC_WINDOW_MS;
      let capabilities = nodeId === 'vps' ? { ...DEFAULT_CAPABILITIES_VPS } : { ...DEFAULT_CAPABILITIES_LOCAL };
      try {
        const parsed = JSON.parse(String(r.capabilities_json || '{}'));
        capabilities = { ...capabilities, ...parsed };
      } catch {}
      map.set(nodeId, {
        nodeId,
        label: String(r.label),
        online: fresh && Number(r.online) === 1,
        openbotActive: fresh && Number(r.openbot_active) === 1,
        readOnlyMonitor: nodeId === 'vps' ? Number(r.read_only_monitor ?? 1) !== 0 : Number(r.read_only_monitor ?? 0) === 1,
        hostName: String(r.host_name || ''),
        syncedAgents: Number(r.synced_agents || 0),
        lastSeenAt,
        version: String(r.version || '2.0.0'),
        capabilities,
      });
    }

    // Sobrepõe estado vivo em RAM (heartbeats/syncs recentes com 0 escritas SQLite!)
    for (const [nodeId, live] of this.liveBridges.entries()) {
      const fresh = live.lastSeenAt > 0 && now - live.lastSeenAt < FRESH_SYNC_WINDOW_MS;
      map.set(nodeId, {
        ...live,
        online: fresh && live.online,
        openbotActive: fresh && live.openbotActive,
      });
    }

    return [map.get('local')!, map.get('vps')!];
  }

  private isSourceReadOnly(source: 'local' | 'vps'): boolean {
    const bridges = this.readBridges();
    const b = bridges.find((x) => x.nodeId === source);
    return source === 'vps' ? (b ? b.readOnlyMonitor : true) : Boolean(b?.readOnlyMonitor);
  }

  private assertWritableSource(source: 'local' | 'vps', actionLabel: string): void {
    if (this.isSourceReadOnly(source)) {
      throw new Error(
        `A origem ${source.toUpperCase()} está em modo de acompanhamento (somente leitura). ${actionLabel} está bloqueado enquanto este modo permanecer ativo.`
      );
    }
  }

  private readAllAgents(): StoredAgent[] {
    const bridges = this.readBridges();
    const onlineBySource = new Map(bridges.map((b) => [b.nodeId, b.online]));
    const upgradesByAgent = new Map<string, string[]>();
    for (const u of this.readRoomUpgrades()) {
      const list = upgradesByAgent.get(u.agentId) || [];
      if (!list.includes(u.itemId)) list.push(u.itemId);
      upgradesByAgent.set(u.agentId, list);
    }

    const byId = new Map<string, StoredAgent>();
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>(
      'SELECT * FROM agents ORDER BY origin_kind DESC, is_orchestrator DESC, cell_index ASC'
    )) {
      const source = r.source === 'vps' ? 'vps' : 'local';
      const originKind: OriginKind = r.origin_kind === 'demo' ? 'demo' : 'real';
      const lastSeenAt = Number(r.last_seen_at || 0);
      const bridgeOnline = onlineBySource.get(source) || false;
      const agentOnline = originKind === 'real' ? bridgeOnline && Number(r.online ?? 1) === 1 : false;
      const rawStatus = String(r.status) as AgentStatus;
      const effectiveStatus: AgentStatus = originKind === 'real' && !agentOnline ? 'offline' : rawStatus;
      const name = String(r.name);
      const role = String(r.role);
      const cls = classifyAgentWorkspaceScope(name, role);
      const learning = getRoleLearningProfile(name, role);
      const mixedDecisionRaw = String(r.mixed_role_decision || 'pending');
      const mixedRoleDecision: 'pending' | 'keep' | 'archive' =
        mixedDecisionRaw === 'keep' || mixedDecisionRaw === 'archive' ? mixedDecisionRaw : 'pending';
      const hasOverride = Number(r.archive_override || 0) === 1;
      const isOrch = Number(r.is_orchestrator) === 1;
      const archived = isOrch
        ? false
        : hasOverride
          ? Number(r.archived || 0) === 1
          : r.archived !== undefined
            ? Number(r.archived) === 1 || cls.archivedByDefault
            : cls.archivedByDefault;

      byId.set(String(r.id), {
        id: String(r.id),
        externalId: String(r.external_id || r.id),
        originKind,
        name,
        role,
        source,
        provider: (r.provider === 'claude' || r.provider === 'gemini' ? r.provider : 'codex') as ProviderKind,
        model: String(r.model),
        effort: (['low', 'medium', 'high', 'max'].includes(String(r.effort)) ? String(r.effort) : 'medium') as EffortLevel,
        accountId: r.account_id ? String(r.account_id) : null,
        configuredAccountId: r.configured_account_id ? String(r.configured_account_id) : r.account_id ? String(r.account_id) : null,
        turnAccountId: r.turn_account_id ? String(r.turn_account_id) : null,
        status: effectiveStatus,
        task: String(r.task),
        cellIndex: Number(r.cell_index),
        emphasis: (['normal', 'destaque', 'foco'].includes(String(r.emphasis)) ? String(r.emphasis) : 'normal') as EmphasisLevel,
        paletteIdx: Number(r.palette_idx),
        customAccent: r.custom_accent ? String(r.custom_accent) : null,
        isOrchestrator: isOrch,
        isCorrector: Number(r.is_corrector) === 1,
        localScriptsAuthorized: Number(r.local_scripts_authorized || 0) === 1,
        online: agentOnline,
        lastSeenAt,
        subagents: Number(r.subagents || 0),
        tokensUsed: Number(r.tokens_used || 0),
        tokensSaved: Number(r.tokens_saved || 0),
        measuredTokensIn: Number(r.measured_tokens_in || 0),
        measuredTokensOut: Number(r.measured_tokens_out || 0),
        measuredCostUsd: Number(r.measured_cost_usd || 0),
        pinned: Number(r.pinned || 0) === 1,
        archived,
        archiveReason: r.archive_reason ? String(r.archive_reason) : archived ? cls.archiveReason : null,
        mixedRole: Number(r.mixed_role || (cls.mixedRole ? 1 : 0)) === 1,
        mixedRoleReason: r.mixed_role_reason ? String(r.mixed_role_reason) : cls.mixedRoleReason,
        mixedRoleDecision,
        roleArea: learning.area,
        roleBaseSkills: learning.baseSkills,
        activitySource: String(r.activity_source || 'OpenBot'),
        installedUpgrades: upgradesByAgent.get(String(r.id)) || [],
        updatedAt: Number(r.updated_at || 0),
      });
    }

    // Sobrepõe agentes sincronizados em RAM (mantendo online/status/classificação em tempo real mesmo sob cota SQLite!)
    for (const [id, live] of this.liveAgents.entries()) {
      const bridgeOnline = onlineBySource.get(live.source) || false;
      const agentOnline = live.originKind === 'real' ? (live.externalId === live.id && live.activitySource === 'Colmeia Office (criado manualmente)' ? true : bridgeOnline && live.online) : false;
      const effectiveStatus: AgentStatus = live.originKind === 'real' && !agentOnline ? 'offline' : live.status;
      byId.set(id, {
        ...live,
        online: agentOnline,
        status: effectiveStatus,
        installedUpgrades: upgradesByAgent.get(id) || live.installedUpgrades || [],
      });
    }
    for (const delId of this.deletedAgentIds) byId.delete(delId);

    const list = [...byId.values()];
    list.sort((a, b) => {
      if (a.originKind !== b.originKind) return a.originKind === 'real' ? -1 : 1;
      if (a.isOrchestrator !== b.isOrchestrator) return a.isOrchestrator ? -1 : 1;
      if (a.archived !== b.archived) return a.archived ? 1 : -1;
      return a.cellIndex - b.cellIndex;
    });
    return list;
  }

  private readDeliveryReviews(): DeliveryReviewItem[] {
    const byId = new Map<string, DeliveryReviewItem>();
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM delivery_reviews ORDER BY created_at DESC LIMIT 120')) {
      const qualityScore = Number(r.quality_score || 0);
      const speed = (['adiantado', 'no_prazo', 'atrasado'].includes(String(r.speed_vs_deadline))
        ? String(r.speed_vs_deadline)
        : 'no_prazo') as DeliveryReviewItem['speedVsDeadline'];
      const reworkAvoided = Number(r.rework_avoided || 0) === 1;
      const firstPassApproved = Number(r.first_pass_approved || 0) === 1;
      const evalRes = evaluateDeliveryReview({ qualityScore, speedVsDeadline: speed, reworkAvoided, firstPassApproved });
      byId.set(String(r.id), {
        id: String(r.id),
        agentId: String(r.agent_id),
        taskId: r.task_id ? String(r.task_id) : null,
        title: String(r.title),
        qualityScore,
        speedVsDeadline: speed,
        reworkAvoided,
        reworkNote: String(r.rework_note || ''),
        firstPassApproved,
        reviewerNote: String(r.reviewer_note || ''),
        celebrated: Number(r.celebrated || 0) === 1,
        badgeLabel: evalRes.badgeLabel,
        createdAt: Number(r.created_at || 0),
      });
    }
    for (const [id, live] of this.liveReviews.entries()) byId.set(id, live);
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 120);
  }

  private readRoomUpgrades(): RoomUpgradeRecord[] {
    const byId = new Map<string, RoomUpgradeRecord>();
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM agent_room_upgrades ORDER BY installed_at DESC LIMIT 200')) {
      byId.set(String(r.id), {
        id: String(r.id),
        agentId: String(r.agent_id),
        itemId: String(r.item_id),
        itemName: String(r.item_name),
        category: String(r.category) as RoomUpgradeItem['category'],
        chosenBy: r.chosen_by === 'agent' ? 'agent' : 'owner',
        deliveryId: r.delivery_id ? String(r.delivery_id) : null,
        installedAt: Number(r.installed_at || 0),
      });
    }
    for (const u of this.liveRoomUpgrades) byId.set(u.id, u);
    return [...byId.values()].sort((a, b) => b.installedAt - a.installedAt).slice(0, 200);
  }

  private readPendingOffers(): PendingUpgradeOffer[] {
    const byCatId = new Map(ROOM_UPGRADE_CATALOG.map((it) => [it.id, it]));
    const byId = new Map<string, PendingUpgradeOffer>();
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM pending_upgrade_offers ORDER BY created_at DESC LIMIT 120')) {
      let ids: string[] = [];
      try {
        ids = JSON.parse(String(r.options_json || '[]'));
      } catch {
        ids = [];
      }
      const options = ids.map((id) => byCatId.get(id)).filter(Boolean) as RoomUpgradeItem[];
      byId.set(String(r.id), {
        id: String(r.id),
        agentId: String(r.agent_id),
        deliveryId: String(r.delivery_id),
        deliveryTitle: String(r.delivery_title),
        options,
        status: r.status === 'aplicado' ? 'aplicado' : 'pendente',
        chosenItemId: r.chosen_item_id ? String(r.chosen_item_id) : null,
        chosenBy: r.chosen_by === 'agent' ? 'agent' : r.chosen_by === 'owner' ? 'owner' : null,
        createdAt: Number(r.created_at || 0),
        resolvedAt: r.resolved_at ? Number(r.resolved_at) : null,
      });
    }
    for (const [id, live] of this.livePendingOffers.entries()) byId.set(id, live);
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 120);
  }

  private readAgentLessons(): AgentLessonItem[] {
    const byId = new Map<string, AgentLessonItem>();
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM agent_lessons ORDER BY created_at DESC LIMIT 150')) {
      byId.set(String(r.id), {
        id: String(r.id),
        agentId: String(r.agent_id),
        deliveryId: r.delivery_id ? String(r.delivery_id) : null,
        title: String(r.title),
        summary: String(r.summary),
        sourceLabel: String(r.source_label || 'Revisão de entrega'),
        createdAt: Number(r.created_at || 0),
      });
    }
    for (const l of this.liveLessons) byId.set(l.id, l);
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 150);
  }

  private readSkillSuggestions(): SkillSuggestionItem[] {
    const byId = new Map<string, SkillSuggestionItem>();
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM agent_skill_suggestions ORDER BY created_at DESC LIMIT 150')) {
      byId.set(String(r.id), {
        id: String(r.id),
        agentId: String(r.agent_id),
        deliveryId: r.delivery_id ? String(r.delivery_id) : null,
        skillName: String(r.skill_name),
        category: String(r.category || 'Geral'),
        reason: String(r.reason),
        sourceLabel: String(r.source_label),
        status: (r.status === 'aprovada' || r.status === 'dispensada' ? r.status : 'pendente') as SkillSuggestionItem['status'],
        createdAt: Number(r.created_at || 0),
        decidedAt: r.decided_at ? Number(r.decided_at) : null,
      });
    }
    for (const [id, live] of this.liveSkillSuggestions.entries()) byId.set(id, live);
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 150);
  }

  private readFlowEvents(): AgentFlowEvent[] {
    const byId = new Map<string, AgentFlowEvent>();
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM agent_flow_events ORDER BY created_at DESC LIMIT 200')) {
      byId.set(String(r.id), {
        id: String(r.id),
        agentId: String(r.agent_id),
        kind: (['etapa', 'entrega', 'acao_usuario', 'sistema'].includes(String(r.kind)) ? String(r.kind) : 'etapa') as AgentFlowEvent['kind'],
        stateBucket: (['em_andamento', 'concluido', 'espera_acao'].includes(String(r.state_bucket))
          ? String(r.state_bucket)
          : 'em_andamento') as AgentFlowEvent['stateBucket'],
        title: String(r.title),
        detail: String(r.detail || ''),
        sourceLabel: String(r.source_label || 'OpenBot'),
        createdAt: Number(r.created_at || 0),
      });
    }
    for (const ev of this.liveFlowEvents) byId.set(ev.id, ev);
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 200);
  }

  private readAgentComms(): AgentCommEvent[] {
    const dbItems = this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM agent_comm_events ORDER BY created_at DESC LIMIT 120')
      .map((r) => ({
        id: String(r.id),
        source: (r.source === 'vps' ? 'vps' : 'local') as 'local' | 'vps',
        fromAgentId: String(r.from_agent_id),
        fromName: String(r.from_name),
        toAgentId: String(r.to_agent_id),
        toName: String(r.to_name),
        kind: (r.kind === 'delegacao' || r.kind === 'resposta' ? r.kind : 'consulta') as AgentCommEvent['kind'],
        summary: String(r.summary || ''),
        replyToId: r.reply_to_id ? String(r.reply_to_id) : null,
        confirmedByOpenBot: Number(r.confirmed_by_openbot ?? 1) === 1,
        originKind: (r.origin_kind === 'demo' ? 'demo' : 'real') as OriginKind,
        createdAt: Number(r.created_at || 0),
      }));
    const byId = new Map<string, AgentCommEvent>();
    for (const c of dbItems) byId.set(c.id, c);
    for (const arr of this.liveComms.values()) {
      for (const c of arr) byId.set(c.id, c);
    }
    for (const c of this.liveManualComms) byId.set(c.id, c);
    return [...byId.values()].sort((a, b) => a.createdAt - b.createdAt).slice(-140);
  }

  private compactActiveCells(originKind: OriginKind = 'real'): void {
    const all = this.readAllAgents().filter((a) => a.originKind === originKind);
    const active = all.filter((a) => !a.archived || a.isOrchestrator);
    const orch = active.find((a) => a.isOrchestrator);
    let nextIdx = 1;
    const updates: Array<[string, number]> = [];
    if (orch) {
      const lo = this.liveAgents.get(orch.id) || { ...orch };
      lo.cellIndex = 0;
      lo.archived = false;
      this.liveAgents.set(lo.id, lo);
      updates.push([orch.id, 0]);
    }
    for (const r of active) {
      if (orch && r.id === orch.id) continue;
      const cell = Math.min(MAX_HIVE_CELLS - 1, nextIdx++);
      const lr = this.liveAgents.get(r.id) || { ...r };
      lr.cellIndex = cell;
      this.liveAgents.set(lr.id, lr);
      updates.push([r.id, cell]);
    }
    this.trySqlWrite(() => {
      for (const [id, cell] of updates) {
        if (orch && id === orch.id) {
          this.ctx.storage.sql.exec('UPDATE agents SET cell_index = 0, archived = 0 WHERE id = ?', id);
        } else {
          this.ctx.storage.sql.exec('UPDATE agents SET cell_index = ? WHERE id = ?', cell, id);
        }
      }
    });
  }

  private readAccounts(): StoredAccount[] {
    const map = new Map<string, StoredAccount>();
    for (const acc of DEFAULT_ACCOUNTS) map.set(acc.id, { ...acc });
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM accounts ORDER BY provider ASC, id ASC')) {
      const id = String(r.id);
      if (id.startsWith('acc-')) continue;
      map.set(id, {
        id,
        label: String(r.label),
        identityLabel: String(r.identity_label || r.label),
        identityEmail: r.identity_email ? String(r.identity_email) : null,
        identitySource: String(r.identity_source || 'OpenBot'),
        originKind: r.origin_kind === 'demo' ? 'demo' : 'real',
        externalId: r.external_id ? String(r.external_id) : null,
        provider: (r.provider === 'claude' || r.provider === 'gemini' ? r.provider : 'codex') as ProviderKind,
        location: (r.location === 'vps' || r.location === 'hibrido' ? r.location : 'local') as AccountInfo['location'],
        status: (r.status === 'limite' || r.status === 'pausada' ? r.status : 'ativa') as AccountInfo['status'],
        activeTasks: Number(r.active_tasks || 0),
        quotaPct: Number(r.quota_pct ?? 100),
      });
    }
    for (const [id, live] of this.liveAccounts.entries()) {
      const cur = map.get(id);
      map.set(id, cur ? { ...live, label: cur.label || live.label } : live);
    }
    return [...map.values()].sort((a, b) => a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id));
  }

  private readTasks(): StoredTask[] {
    const byId = new Map<string, StoredTask>();
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM tasks ORDER BY created_at DESC LIMIT 60')) {
      const prompt = String(r.prompt);
      const stripped = stripRoutingPreamble(prompt);
      byId.set(String(r.id), {
        id: String(r.id),
        idempotencyKey: String(r.idempotency_key || r.id),
        prompt,
        cleanPrompt: String(r.clean_prompt || stripped.cleanText),
        routingInternalText: String(r.routing_internal_text || stripped.routingMeta),
        orchestratorId: String(r.orchestrator_id),
        orchestratorName: String(r.orchestrator_name),
        executorId: r.executor_id ? String(r.executor_id) : null,
        executorName: String(r.executor_name),
        correctorId: r.corrector_id ? String(r.corrector_id) : null,
        correctorName: String(r.corrector_name),
        provider: (r.provider === 'claude' || r.provider === 'gemini' ? r.provider : 'codex') as ProviderKind,
        model: String(r.model),
        effort: String(r.effort) as EffortLevel,
        accountId: r.account_id ? String(r.account_id) : null,
        accountLabel: String(r.account_label),
        status: String(r.status) as StoredTask['status'],
        deliveryState: (['rascunho', 'aceito_colmeia', 'recebido_openbot', 'em_execucao', 'concluido', 'falha'].includes(String(r.delivery_state))
          ? String(r.delivery_state)
          : 'aceito_colmeia') as DeliveryState,
        deliveryDetail: String(r.delivery_detail || ''),
        openbotDeliveryId: r.openbot_delivery_id ? String(r.openbot_delivery_id) : null,
        estimatedRawTokens: Number(r.estimated_raw_tokens || 0),
        estimatedCompactTokens: Number(r.estimated_compact_tokens || 0),
        estimatedSavedTokens: Number(r.estimated_saved_tokens || 0),
        savingsPct: Number(r.savings_pct || 0),
        rationale: String(r.rationale || ''),
        targetSource: r.target_source === 'vps' ? 'vps' : 'local',
        originKind: r.origin_kind === 'demo' ? 'demo' : 'real',
        createdAt: Number(r.created_at || 0),
        updatedAt: Number(r.updated_at || 0),
      });
    }
    for (const [id, live] of this.liveTasks.entries()) byId.set(id, live);
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
  }

  private readMessages(): StoredHiveMessage[] {
    const byId = new Map<string, StoredHiveMessage>();
    for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM hive_messages ORDER BY created_at DESC LIMIT 80')) {
      const raw = String(r.summary || '');
      const stripped = stripRoutingPreamble(raw);
      byId.set(String(r.id), {
        id: String(r.id),
        fromAgentId: String(r.from_agent_id),
        fromName: String(r.from_name),
        toAgentId: String(r.to_agent_id),
        toName: String(r.to_name),
        kind: String(r.kind) as StoredHiveMessage['kind'],
        summary: raw,
        cleanSummary: String(r.clean_summary || stripped.cleanText),
        routingMeta: String(r.routing_meta || stripped.routingMeta),
        compactTokens: Number(r.compact_tokens || 0),
        rawTokensEst: Number(r.raw_tokens_est || 0),
        deliveryState: (['rascunho', 'aceito_colmeia', 'recebido_openbot', 'em_execucao', 'concluido', 'falha'].includes(String(r.delivery_state))
          ? String(r.delivery_state)
          : 'aceito_colmeia') as DeliveryState,
        deliveryDetail: String(r.delivery_detail || ''),
        openbotDeliveryId: r.openbot_delivery_id ? String(r.openbot_delivery_id) : null,
        originKind: (r.origin_kind === 'demo' ? 'demo' : 'real') as OriginKind,
        createdAt: Number(r.created_at || 0),
      });
    }
    for (const m of this.liveMessages) byId.set(m.id, m);
    return [...byId.values()].sort((a, b) => a.createdAt - b.createdAt).slice(-80);
  }

  private readConversations(agentId?: string): AgentConversationItem[] {
    const rows = agentId
      ? this.safeSqlRead<Record<string, SqlStorageValue>>(
          'SELECT * FROM agent_conversations WHERE agent_id = ? ORDER BY created_at DESC LIMIT 40',
          agentId
        )
      : this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM agent_conversations ORDER BY created_at DESC LIMIT 120');
    const byId = new Map<string, AgentConversationItem>();
    for (const r of rows) {
      let attachments: AgentConversationItem['attachments'] = [];
      try {
        attachments = JSON.parse(String(r.attachments_json || '[]'));
      } catch {
        attachments = [];
      }
      byId.set(String(r.id), {
        id: String(r.id),
        agentId: String(r.agent_id),
        source: (r.source === 'vps' ? 'vps' : 'local') as 'local' | 'vps',
        threadId: String(r.thread_id || ''),
        author: (['user', 'assistant', 'agent', 'system'].includes(String(r.author)) ? String(r.author) : 'assistant') as AgentConversationItem['author'],
        cleanText: String(r.clean_text || ''),
        rawText: String(r.raw_text || ''),
        hasRoutingPreamble: Number(r.has_routing_preamble || 0) === 1,
        attachments,
        originKind: (r.origin_kind === 'demo' ? 'demo' : 'real') as OriginKind,
        createdAt: Number(r.created_at || 0),
      });
    }
    for (const arr of this.liveConversations.values()) {
      for (const item of arr) {
        if (agentId && item.agentId !== agentId) continue;
        byId.set(item.id, item);
      }
    }
    for (const item of this.liveDirectConversations) {
      if (agentId && item.agentId !== agentId) continue;
      byId.set(item.id, item);
    }
    return [...byId.values()].sort((a, b) => a.createdAt - b.createdAt).slice(-140);
  }

  private readQueueItems(agentId?: string): AgentQueueItem[] {
    const rows = agentId
      ? this.safeSqlRead<Record<string, SqlStorageValue>>(
          'SELECT * FROM agent_queue_items WHERE agent_id = ? ORDER BY queue_order DESC, created_at DESC LIMIT 25',
          agentId
        )
      : this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM agent_queue_items ORDER BY created_at DESC LIMIT 80');
    const byId = new Map<string, AgentQueueItem>();
    for (const r of rows) {
      byId.set(String(r.id), {
        id: String(r.id),
        agentId: String(r.agent_id),
        source: r.source === 'vps' ? 'vps' : 'local',
        status: String(r.status),
        queueOrder: Number(r.queue_order || 0),
        summary: String(r.summary || ''),
        turnId: r.turn_id ? String(r.turn_id) : null,
        error: r.error ? String(r.error) : null,
        originKind: r.origin_kind === 'demo' ? 'demo' : 'real',
        createdAt: Number(r.created_at || 0),
      });
    }
    for (const arr of this.liveQueue.values()) {
      for (const item of arr) {
        if (agentId && item.agentId !== agentId) continue;
        byId.set(item.id, item);
      }
    }
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
  }

  private readMaterials(agentId?: string): AgentMaterialItem[] {
    const rows = agentId
      ? this.safeSqlRead<Record<string, SqlStorageValue>>(
          'SELECT * FROM agent_materials WHERE agent_id = ? ORDER BY created_at DESC LIMIT 30',
          agentId
        )
      : this.safeSqlRead<Record<string, SqlStorageValue>>('SELECT * FROM agent_materials ORDER BY created_at DESC LIMIT 100');
    const byId = new Map<string, AgentMaterialItem>();
    for (const r of rows) {
      byId.set(String(r.id), {
        id: String(r.id),
        agentId: String(r.agent_id),
        source: r.source === 'vps' ? 'vps' : 'local',
        name: String(r.name),
        mimeType: String(r.mime_type || 'application/octet-stream'),
        previewKind: String(r.preview_kind || 'file'),
        sizeBytes: Number(r.size_bytes || 0),
        previewUrl: r.preview_url ? String(r.preview_url) : null,
        relativePath: String(r.relative_path || ''),
        originKind: r.origin_kind === 'demo' ? 'demo' : 'real',
        createdAt: Number(r.created_at || 0),
      });
    }
    for (const arr of this.liveMaterials.values()) {
      for (const item of arr) {
        if (agentId && item.agentId !== agentId) continue;
        byId.set(item.id, item);
      }
    }
    for (const item of this.liveDirectMaterials) {
      if (agentId && item.agentId !== agentId) continue;
      byId.set(item.id, item);
    }
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 120);
  }

  async getSnapshot() {
    const allAgents = this.readAllAgents();
    const realAgents = allAgents.filter((a) => a.originKind === 'real');
    const demoAgents = allAgents.filter((a) => a.originKind === 'demo');
    const accounts = this.readAccounts();
    const tasks = this.readTasks();
    const messages = this.readMessages();
    const bridges = this.readBridges();
    const conversations = this.readConversations();
    const queueItems = this.readQueueItems();
    const materials = this.readMaterials();

    // Em uso normal, o orquestrador ativo vem do conjunto real quando existir
    const activePool = realAgents.length > 0 ? realAgents : demoAgents;
    const orchestrator =
      activePool.find((a) => a.isOrchestrator && !this.isSourceReadOnly(a.source)) ||
      activePool.find((a) => !this.isSourceReadOnly(a.source)) ||
      activePool[0] ||
      null;

    // Totais reais estritamente excluindo demonstração!
    const realTasks = tasks.filter((t) => t.originKind === 'real');
    const realMessages = messages.filter((m) => m.originKind === 'real');
    const estCompactFromTasks = realTasks.reduce((acc, t) => acc + t.estimatedCompactTokens, 0);
    const estSavedFromTasks = realTasks.reduce((acc, t) => acc + t.estimatedSavedTokens, 0);
    const estCompactFromMsgs = realMessages.reduce((acc, m) => acc + m.compactTokens, 0);
    const estSavedFromMsgs = realMessages.reduce((acc, m) => acc + Math.max(0, m.rawTokensEst - m.compactTokens), 0);

    const estimatedTokensUsed = estCompactFromTasks + estCompactFromMsgs;
    const estimatedTokensSaved = estSavedFromTasks + estSavedFromMsgs;
    const estimatedSavingsPct =
      estimatedTokensUsed + estimatedTokensSaved > 0
        ? Math.round((estimatedTokensSaved / (estimatedTokensUsed + estimatedTokensSaved)) * 100)
        : 0;

    // Uso medido real pelo provedor (agent_usage_records)
    const measuredTokensIn = realAgents.reduce((acc, a) => acc + a.measuredTokensIn, 0);
    const measuredTokensOut = realAgents.reduce((acc, a) => acc + a.measuredTokensOut, 0);
    const measuredTokensTotal = measuredTokensIn + measuredTokensOut;
    const measuredCostUsd = Number(realAgents.reduce((acc, a) => acc + a.measuredCostUsd, 0).toFixed(4));

    const accountsSummary = {
      total: accounts.filter((a) => a.originKind === 'real').length,
      codex: accounts.filter((a) => a.originKind === 'real' && a.provider === 'codex').length,
      gemini: accounts.filter((a) => a.originKind === 'real' && a.provider === 'gemini').length,
      claude: accounts.filter((a) => a.originKind === 'real' && a.provider === 'claude').length,
    };

    const deliveryReviews = this.readDeliveryReviews();
    const roomUpgrades = this.readRoomUpgrades();
    const pendingUpgradeOffers = this.readPendingOffers();
    const agentLessons = this.readAgentLessons();
    const skillSuggestions = this.readSkillSuggestions();
    const flowEvents = this.readFlowEvents();
    const agentComms = this.readAgentComms();
    const activeRealAgents = realAgents.filter((a) => !a.archived);
    const archivedRealAgents = realAgents.filter((a) => a.archived);
    const orgState = this.readOrgState(activeRealAgents.length ? activeRealAgents : demoAgents);
    const missingRoles = this.computeMissingEssentialRoles(orgState, activeRealAgents);
    const playbooks = [...DEFAULT_PLAYBOOKS, ...(orgState.playbooks || [])];
    const budgetStatus = computeFinOpsBudgetStatus(orgState.finops, orgState.finopsTelemetry);

    // Snapshot enxuto (-75% de payload WebSocket/HTTP): omite Base64 previewUrl e rawText pesado do broadcast global!
    // Imagens e histórico completo do agente são carregados sob demanda em /api/materials/:id/preview e /api/agents/:id/conversations.
    const slimMaterials = materials.map((m) => ({
      ...m,
      hasPreview: Boolean(m.previewUrl),
      previewUrl: m.previewUrl && m.previewUrl.length <= 1200 ? m.previewUrl : null,
    }));
    const slimConversations = conversations.slice(0, 48).map((c) => ({
      ...c,
      cleanText: c.cleanText.length > 640 ? `${c.cleanText.slice(0, 640)}…` : c.cleanText,
      rawText: '',
      attachments: (c.attachments || []).map((a) => ({
        ...a,
        hasPreview: Boolean(a.previewUrl),
        previewUrl: a.previewUrl && a.previewUrl.length <= 1200 ? a.previewUrl : null,
      })),
    }));

    return {
      productName: PRODUCT_NAME,
      maxCells: MAX_HIVE_CELLS,
      orchestratorId: orchestrator?.id || null,
      org: {
        ...orgState,
        instagram: orgState.instagram || defaultInstagramConfig(),
        playbooks,
        budgetStatus,
        templates: HIVE_TEMPLATES,
        missingRolesCount: missingRoles.length,
        missingRolesPreview: missingRoles.map((m) => ({ key: m.key, name: m.name, hiveId: m.hiveId, rank: m.rank })),
      },
      agents: allAgents,
      realAgentsCount: realAgents.length,
      activeRealAgentsCount: activeRealAgents.length,
      archivedRealAgentsCount: archivedRealAgents.length,
      demoAgentsCount: demoAgents.length,
      accounts,
      accountsSummary,
      tasks,
      messages,
      conversations: slimConversations,
      queueItems,
      materials: slimMaterials,
      bridges,
      upgradeCatalog: ROOM_UPGRADE_CATALOG,
      deliveryReviews,
      roomUpgrades,
      pendingUpgradeOffers,
      agentLessons,
      skillSuggestions,
      flowEvents,
      agentComms,
      metrics: {
        // Somente agentes reais!
        totalAgents: activeRealAgents.length,
        totalRealAgentsAll: realAgents.length,
        archivedAgents: archivedRealAgents.length,
        localAgents: activeRealAgents.filter((a) => a.source === 'local').length,
        vpsAgents: activeRealAgents.filter((a) => a.source === 'vps').length,
        activeAgents: activeRealAgents.filter(
          (a) => a.online && ['trabalhando', 'em_andamento', 'pensando', 'preparando_resposta', 'corrigindo'].includes(a.status)
        ).length,
        demoAgents: demoAgents.length,
        // Uso medido real pelo provedor
        measuredTokensIn,
        measuredTokensOut,
        measuredTokensTotal,
        measuredCostUsd,
        // Economia de tokens rotulada como Estimativa (sem dados demo!)
        totalTokensUsed: estimatedTokensUsed,
        totalTokensSaved: estimatedTokensSaved,
        savingsPct: estimatedSavingsPct,
        estimationLabel: 'Estimativa',
        estimationDetail:
          'Estimativa baseada na comparação entre mensagens/briefings compactos e reenvio integral do histórico (somente dados reais; exclui demonstração). Não substitui o uso medido pelo provedor.',
      },
      serverTime: Date.now(),
    };
  }

  private broadcastUi(event: Record<string, unknown>): void {
    const text = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets('ui')) {
      try {
        ws.send(text);
      } catch {
        // encerrado
      }
    }
  }

  private pushCommandToBridge(cmd: BridgeCommand): void {
    const tag = `bridge:${cmd.targetNode}`;
    const text = JSON.stringify({ type: 'bridge_command', command: cmd });
    for (const ws of this.ctx.getWebSockets(tag)) {
      try {
        ws.send(text);
        const now = Date.now();
        const cur = this.liveCommands.get(cmd.id);
        if (cur) this.liveCommands.set(cmd.id, { ...cur, status: 'entregue', updatedAt: now });
        this.trySqlWrite(() => {
          this.ctx.storage.sql.exec(
            "UPDATE bridge_commands SET status = 'entregue', updated_at = ? WHERE id = ?",
            now,
            cmd.id
          );
        });
      } catch {
        // permanece pendente
      }
    }
  }

  private async broadcastSnapshot(): Promise<void> {
    const snapshot = await this.getSnapshot();
    this.broadcastUi({ type: 'snapshot', data: snapshot });
  }

  private nextFreeCell(excludeZero = true, originKind: OriginKind = 'real'): number {
    const used = new Set(
      this.readAllAgents()
        .filter((a) => a.originKind === originKind && !a.archived)
        .map((a) => a.cellIndex)
    );
    for (let i = excludeZero ? 1 : 0; i < MAX_HIVE_CELLS; i++) {
      if (!used.has(i)) return i;
    }
    return MAX_HIVE_CELLS - 1;
  }

  // ---------- Ações da Colmeia Office ----------
  async setOrchestrator(agentId: string) {
    const agents = this.readAllAgents();
    const target = agents.find((a) => a.id === agentId);
    if (!target) throw new Error('Agente não encontrado.');
    this.assertWritableSource(target.source, 'Seleção como Orquestrador');

    const sameKind = agents.filter((a) => a.originKind === target.originKind);
    const currentCenter = sameKind.find((a) => a.cellIndex === 0 && a.id !== target.id);
    const oldTargetCell = target.cellIndex;
    const now = Date.now();

    this.manualOrchestratorSelected = true;
    const swapCell = oldTargetCell > 0 ? oldTargetCell : this.nextFreeCell(true, target.originKind);
    for (const a of this.liveAgents.values()) {
      if (a.originKind === target.originKind) a.isOrchestrator = false;
    }
    if (currentCenter) {
      const lc = this.liveAgents.get(currentCenter.id) || { ...currentCenter };
      lc.isOrchestrator = false;
      lc.cellIndex = swapCell;
      if (lc.emphasis === 'foco') lc.emphasis = 'destaque';
      lc.updatedAt = now;
      this.liveAgents.set(lc.id, lc);
    }
    const lt = this.liveAgents.get(target.id) || { ...target };
    lt.isOrchestrator = true;
    lt.cellIndex = 0;
    lt.archived = false;
    lt.emphasis = 'foco';
    lt.updatedAt = now;
    this.liveAgents.set(lt.id, lt);

    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec('UPDATE agents SET is_orchestrator = 0 WHERE origin_kind = ?', target.originKind);
      if (currentCenter) {
        this.ctx.storage.sql.exec(
          "UPDATE agents SET cell_index = ?, emphasis = CASE WHEN emphasis = 'foco' THEN 'destaque' ELSE emphasis END, updated_at = ? WHERE id = ?",
          swapCell,
          now,
          currentCenter.id
        );
      }
      this.ctx.storage.sql.exec(
        "UPDATE agents SET is_orchestrator = 1, cell_index = 0, archived = 0, emphasis = 'foco', updated_at = ? WHERE id = ?",
        now,
        target.id
      );
    });

    await this.recordMessage({
      fromAgentId: target.id,
      toAgentId: 'ALL',
      kind: 'broadcast',
      summary: `${target.name} assumiu o centro [0,0] com a coroa de Orquestrador da ${PRODUCT_NAME}.`,
    });

    this.enqueueBridgeCommand(target.source, 'set_orchestrator', generateId('idem'), {
      agentId: target.id,
      agentName: target.name,
    });

    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async moveAgent(agentId: string, targetCell: number) {
    const cell = Math.max(0, Math.min(MAX_HIVE_CELLS - 1, Math.floor(targetCell)));
    if (cell === 0) {
      return this.setOrchestrator(agentId);
    }
    const agents = this.readAllAgents();
    const moving = agents.find((a) => a.id === agentId);
    if (!moving) throw new Error('Agente não encontrado.');
    if (moving.isOrchestrator) {
      throw new Error('Para mover o Orquestrador atual, arraste outro agente autorizado para o centro [0,0] ou troque no seletor.');
    }

    const occupant = agents.find((a) => a.originKind === moving.originKind && !a.archived && a.cellIndex === cell && a.id !== moving.id);
    const now = Date.now();
    const lm = this.liveAgents.get(moving.id) || { ...moving };
    const oldCell = lm.cellIndex;
    lm.cellIndex = cell;
    lm.updatedAt = now;
    this.liveAgents.set(lm.id, lm);
    if (occupant) {
      const lo = this.liveAgents.get(occupant.id) || { ...occupant };
      lo.cellIndex = oldCell;
      lo.updatedAt = now;
      this.liveAgents.set(lo.id, lo);
    }
    this.trySqlWrite(() => {
      if (occupant) {
        this.ctx.storage.sql.exec('UPDATE agents SET cell_index = ?, updated_at = ? WHERE id = ?', oldCell, now, occupant.id);
      }
      this.ctx.storage.sql.exec('UPDATE agents SET cell_index = ?, updated_at = ? WHERE id = ?', cell, now, moving.id);
    });

    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async updateAgent(
    agentId: string,
    patch: Partial<{
      name: string;
      role: string;
      source: 'local' | 'vps';
      provider: ProviderKind;
      model: string;
      effort: EffortLevel;
      accountId: string | null;
      status: AgentStatus;
      task: string;
      emphasis: EmphasisLevel;
      paletteIdx: number;
      customAccent: string | null;
      isCorrector: boolean;
      pinned: boolean;
    }>
  ) {
    const agents = this.readAllAgents();
    const existing = agents.find((a) => a.id === agentId);
    if (!existing) throw new Error('Agente não encontrado.');
    this.assertWritableSource(existing.source, 'Alteração de configuração do agente');
    if (patch.source && patch.source !== existing.source) {
      this.assertWritableSource(patch.source, 'Mover agente para esta origem');
    }

    const updated = {
      name: patch.name?.trim() || existing.name,
      role: patch.role?.trim() ?? existing.role,
      source: patch.source || existing.source,
      provider: patch.provider || existing.provider,
      model: patch.model?.trim() || existing.model,
      effort: patch.effort || existing.effort,
      accountId: patch.accountId !== undefined ? patch.accountId : existing.accountId,
      status: patch.status || existing.status,
      task: patch.task !== undefined ? patch.task.trim() : existing.task,
      emphasis: patch.emphasis || existing.emphasis,
      paletteIdx: typeof patch.paletteIdx === 'number' ? Math.max(0, Math.min(6, patch.paletteIdx)) : existing.paletteIdx,
      customAccent: patch.customAccent !== undefined ? patch.customAccent : existing.customAccent,
      isCorrector: patch.isCorrector !== undefined ? patch.isCorrector : existing.isCorrector,
      pinned: patch.pinned !== undefined ? patch.pinned : existing.pinned,
    };

    const liveUpd = this.liveAgents.get(agentId) || { ...existing };
    Object.assign(liveUpd, updated, { configuredAccountId: updated.accountId, updatedAt: Date.now() });
    this.liveAgents.set(agentId, liveUpd);

    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `UPDATE agents SET
          name = ?, role = ?, source = ?, provider = ?, model = ?, effort = ?,
          account_id = ?, configured_account_id = ?,
          status = ?, task = ?, emphasis = ?, palette_idx = ?, custom_accent = ?,
          is_corrector = ?, pinned = ?, updated_at = ?
         WHERE id = ?`,
        updated.name,
        updated.role,
        updated.source,
        updated.provider,
        updated.model,
        updated.effort,
        updated.accountId,
        updated.accountId,
        updated.status,
        updated.task,
        updated.emphasis,
        updated.paletteIdx,
        updated.customAccent,
        updated.isCorrector ? 1 : 0,
        updated.pinned ? 1 : 0,
        Date.now(),
        agentId
      );
    });

    if (patch.effort || patch.model) {
      this.enqueueBridgeCommand(updated.source, 'set_effort', generateId('idem'), {
        agentId,
        model: updated.model,
        effort: updated.effort,
        accountId: updated.accountId,
      });
    }

    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async createAgent(input: {
    name: string;
    role?: string;
    source?: 'local' | 'vps';
    provider?: ProviderKind;
    model?: string;
    effort?: EffortLevel;
    accountId?: string | null;
    isCorrector?: boolean;
    emphasis?: EmphasisLevel;
    paletteIdx?: number;
    customAccent?: string | null;
    cellIndex?: number;
    makeOrchestrator?: boolean;
    originKind?: OriginKind;
  }) {
    const source = input.source === 'vps' ? 'vps' : 'local';
    if (input.originKind !== 'demo') {
      this.assertWritableSource(source, 'Criação de agente');
    }
    const originKind: OriginKind = input.originKind === 'demo' ? 'demo' : 'real';
    const id = generateId(originKind === 'demo' ? 'demo' : 'agent');
    const requestedCell =
      typeof input.cellIndex === 'number' && input.cellIndex >= 1 && input.cellIndex < MAX_HIVE_CELLS
        ? Math.floor(input.cellIndex)
        : this.nextFreeCell(true, originKind);
    const paletteIdx =
      typeof input.paletteIdx === 'number' ? Math.max(0, Math.min(6, Math.floor(input.paletteIdx))) : requestedCell % 7;
    const now = Date.now();
    const cleanName = input.name.trim();
    const cleanRole = input.role?.trim() || (input.makeOrchestrator ? 'Orquestrador central da colmeia' : 'Especialista da colmeia');
    const learning = getRoleLearningProfile(cleanName, cleanRole);

    const created: StoredAgent = {
      id,
      externalId: id,
      originKind,
      name: cleanName,
      role: cleanRole,
      source,
      provider: input.provider || 'codex',
      model: input.model?.trim() || 'gpt-6-luna',
      effort: input.effort || 'medium',
      accountId: input.accountId || null,
      configuredAccountId: input.accountId || null,
      turnAccountId: null,
      status: 'ocioso',
      task: input.makeOrchestrator ? 'Pronto para orquestrar a colmeia' : 'Aguardando tarefa',
      cellIndex: requestedCell,
      emphasis: input.makeOrchestrator ? 'foco' : input.emphasis || 'normal',
      paletteIdx,
      customAccent: input.customAccent || null,
      isOrchestrator: false,
      isCorrector: Boolean(input.isCorrector),
      localScriptsAuthorized: true,
      online: true,
      lastSeenAt: now,
      subagents: 0,
      tokensUsed: 0,
      tokensSaved: 0,
      measuredTokensIn: 0,
      measuredTokensOut: 0,
      measuredCostUsd: 0,
      pinned: false,
      archived: false,
      archiveReason: null,
      mixedRole: false,
      mixedRoleReason: null,
      mixedRoleDecision: 'keep',
      roleArea: learning.area,
      roleBaseSkills: learning.baseSkills,
      activitySource: 'Colmeia Office (criado manualmente)',
      installedUpgrades: [],
      updatedAt: now,
    };

    this.deletedAgentIds.delete(id);
    this.liveAgents.set(id, created);

    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT INTO agents (
          id, external_id, origin_kind, name, role, source, provider, model, effort,
          account_id, configured_account_id, turn_account_id, status, task, cell_index,
          emphasis, palette_idx, custom_accent, is_orchestrator, is_corrector,
          local_scripts_authorized, online, last_seen_at, subagents, tokens_used, tokens_saved,
          measured_tokens_in, measured_tokens_out, measured_cost_usd, pinned, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'ocioso', ?, ?, ?, ?, ?, 0, ?, 1, 1, ?, 0, 0, 0, 0, 0, 0, 0, ?)`,
        id,
        id,
        originKind,
        created.name,
        created.role,
        source,
        created.provider,
        created.model,
        created.effort,
        created.accountId,
        created.accountId,
        created.task,
        created.cellIndex,
        created.emphasis,
        created.paletteIdx,
        created.customAccent,
        created.isCorrector ? 1 : 0,
        now,
        now
      );
    });

    if (input.makeOrchestrator) {
      return this.setOrchestrator(id);
    }

    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async deleteAgent(agentId: string) {
    const agents = this.readAllAgents();
    const target = agents.find((a) => a.id === agentId);
    if (!target) return this.getSnapshot();
    if (target.originKind === 'real') this.assertWritableSource(target.source, 'Remoção de agente');
    if (target.isOrchestrator) throw new Error('Troque o Orquestrador central antes de remover este agente.');
    this.liveAgents.delete(agentId);
    this.deletedAgentIds.add(agentId);
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec('DELETE FROM agents WHERE id = ?', agentId);
    });
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async updateAccount(
    accountId: string,
    patch: Partial<Pick<StoredAccount, 'label' | 'status' | 'quotaPct' | 'location' | 'identityEmail' | 'identityLabel'>>
  ) {
    const accounts = this.readAccounts();
    const existing = accounts.find((a) => a.id === accountId);
    if (!existing) throw new Error('Conta não encontrada.');
    const nextAcc: StoredAccount = {
      ...existing,
      label: patch.label?.trim() || existing.label,
      status: patch.status || existing.status,
      quotaPct: typeof patch.quotaPct === 'number' ? Math.max(0, Math.min(100, Math.round(patch.quotaPct))) : existing.quotaPct,
      location: patch.location || existing.location,
      identityLabel: patch.identityLabel?.trim() || existing.identityLabel,
      identityEmail: patch.identityEmail !== undefined ? patch.identityEmail : existing.identityEmail,
    };
    this.liveAccounts.set(accountId, nextAcc);
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `UPDATE accounts SET label = ?, status = ?, quota_pct = ?, location = ?, identity_label = ?, identity_email = ?
         WHERE id = ?`,
        nextAcc.label,
        nextAcc.status,
        nextAcc.quotaPct,
        nextAcc.location,
        nextAcc.identityLabel,
        nextAcc.identityEmail,
        accountId
      );
    });
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async previewRouting(
    prompt: string,
    overrides?: {
      effort?: EffortLevel | 'auto';
      provider?: ProviderKind | 'auto';
      model?: string;
      executorId?: string;
      correctorId?: string;
      accountId?: string;
    }
  ): Promise<RoutingDecision & { draftState: 'rascunho'; blockedReason?: string }> {
    const allAgents = this.readAllAgents();
    const writableReal = allAgents.filter((a) => a.originKind === 'real' && !this.isSourceReadOnly(a.source));
    const pool = writableReal.length > 0 ? writableReal : allAgents.filter((a) => !this.isSourceReadOnly(a.source));
    const accounts = this.readAccounts();

    if (overrides?.executorId) {
      const ex = allAgents.find((a) => a.id === overrides.executorId);
      if (ex && this.isSourceReadOnly(ex.source)) {
        throw new Error(`O agente ${ex.name} pertence à origem ${ex.source.toUpperCase()} em modo acompanhamento (somente leitura).`);
      }
    }

    const plan = planTaskRouting(prompt, pool, accounts, overrides);
    return { ...plan, draftState: 'rascunho' };
  }

  async dispatchTask(input: {
    prompt: string;
    idempotencyKey?: string;
    effort?: EffortLevel | 'auto';
    provider?: ProviderKind | 'auto';
    model?: string;
    executorId?: string;
    correctorId?: string;
    accountId?: string;
    runCorrectionNow?: boolean;
  }) {
    const rawPrompt = input.prompt.trim();
    if (!rawPrompt) throw new Error('Descreva a tarefa para o Orquestrador.');

    const idempotencyKey = (input.idempotencyKey || generateId('idem')).trim();
    // Idempotência (RAM + SQLite): evita duplicar a mesma missão em reenvios/retentativas
    const existingAllTasks = this.readTasks();
    const existingTaskMem = existingAllTasks.find((t) => t.idempotencyKey === idempotencyKey);
    if (existingTaskMem) {
      const snap = await this.getSnapshot();
      return {
        taskId: existingTaskMem.id,
        idempotentReplay: true,
        deliveryState: existingTaskMem.deliveryState,
        plan: existingTaskMem,
        snapshot: snap,
      };
    }

    const allAgents = this.readAllAgents();
    const realAgents = allAgents.filter((a) => a.originKind === 'real');
    const poolBase = realAgents.length > 0 ? realAgents : allAgents;
    const writableAgents = poolBase.filter((a) => !this.isSourceReadOnly(a.source));
    const accounts = this.readAccounts();

    if (input.executorId) {
      const explicitExec = allAgents.find((a) => a.id === input.executorId);
      if (!explicitExec) throw new Error('Agente destinatário não encontrado.');
      this.assertWritableSource(explicitExec.source, 'Envio de missão');
    }

    const orchestrator =
      writableAgents.find((a) => a.isOrchestrator) || writableAgents[0];
    if (!orchestrator) {
      throw new Error('Nenhum orquestrador disponível em uma origem liberada para envio.');
    }

    const plan = planTaskRouting(rawPrompt, writableAgents, accounts, input);
    const executor = writableAgents.find((a) => a.id === plan.executorId);
    const corrector = writableAgents.find((a) => a.id === plan.correctorId);
    if (executor) this.assertWritableSource(executor.source, 'Envio de missão');

    const targetSource = executor?.source || orchestrator.source;
    const originKind: OriginKind = executor?.originKind || orchestrator.originKind;
    const { cleanText, routingMeta } = stripRoutingPreamble(rawPrompt);

    const taskId = generateId('task');
    const now = Date.now();
    const bridges = this.readBridges();
    const targetBridge = bridges.find((b) => b.nodeId === targetSource);

    // Estado inicial honesto: aceito pela Colmeia (NUNCA afirma que o OpenBot já recebeu!)
    let deliveryState: DeliveryState = 'aceito_colmeia';
    let deliveryDetail = targetBridge?.online
      ? 'Aceito pela Colmeia Office; aguardando confirmação oficial de recebimento pelo OpenBot.'
      : 'Aceito pela Colmeia Office; origem desconectada no momento — aguardando sincronização do Bridge.';

    if (executor && originKind === 'real' && targetBridge?.capabilities.localScriptsApi && !executor.localScriptsAuthorized) {
      deliveryState = 'falha';
      deliveryDetail = `Agente "${executor.name}" não possui permissão em Local scripts (allowAutomation=false no OpenBot).`;
    }

    const internalRoutingSummary =
      routingMeta ||
      `Roteamento interno: ${plan.effortLabelPt} · ${plan.model} · ${plan.accountLabel} · Corretor: ${plan.correctorName}`;

    const taskObj: StoredTask = {
      id: taskId,
      idempotencyKey,
      prompt: rawPrompt,
      cleanPrompt: cleanText,
      routingInternalText: internalRoutingSummary,
      orchestratorId: orchestrator.id,
      orchestratorName: orchestrator.name,
      executorId: plan.executorId,
      executorName: plan.executorName,
      correctorId: plan.correctorId,
      correctorName: plan.correctorName,
      provider: plan.provider,
      model: plan.model,
      effort: plan.effort,
      accountId: plan.accountId,
      accountLabel: plan.accountLabel,
      status: deliveryState === 'falha' ? 'erro' : 'roteada',
      deliveryState,
      deliveryDetail,
      openbotDeliveryId: null,
      estimatedRawTokens: plan.estimatedRawTokens,
      estimatedCompactTokens: plan.estimatedCompactTokens,
      estimatedSavedTokens: plan.estimatedSavedTokens,
      savingsPct: plan.savingsPct,
      rationale: plan.rationale,
      targetSource,
      originKind,
      createdAt: now,
      updatedAt: now,
    };
    this.liveTasks.set(taskId, taskObj);

    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT INTO tasks (
          id, idempotency_key, prompt, clean_prompt, routing_internal_text,
          orchestrator_id, orchestrator_name, executor_id, executor_name,
          corrector_id, corrector_name, provider, model, effort, account_id, account_label,
          status, delivery_state, delivery_detail, openbot_delivery_id,
          estimated_raw_tokens, estimated_compact_tokens, estimated_saved_tokens,
          savings_pct, rationale, target_source, origin_kind, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        taskId,
        idempotencyKey,
        rawPrompt,
        cleanText,
        internalRoutingSummary,
        orchestrator.id,
        orchestrator.name,
        plan.executorId,
        plan.executorName,
        plan.correctorId,
        plan.correctorName,
        plan.provider,
        plan.model,
        plan.effort,
        plan.accountId,
        plan.accountLabel,
        taskObj.status,
        deliveryState,
        deliveryDetail,
        plan.estimatedRawTokens,
        plan.estimatedCompactTokens,
        plan.estimatedSavedTokens,
        plan.savingsPct,
        plan.rationale,
        targetSource,
        originKind,
        now,
        now
      );
    });

    // Registra etapa no harness do Orquestrador e evento de comunicação se delegou para outro agente
    this.pushFlowEvent({
      id: generateId('flow'),
      agentId: orchestrator.id,
      kind: 'etapa',
      stateBucket: deliveryState === 'falha' ? 'espera_acao' : 'em_andamento',
      title: `Tarefa roteada para ${plan.executorName}`,
      detail: `${cleanText.slice(0, 140)} · ${plan.model} (${plan.effortLabelPt})`,
      sourceLabel: 'Harness · Orquestrador',
      createdAt: now,
    });

    if (plan.failoverNote) {
      await this.recordMessage({
        fromAgentId: orchestrator.id,
        toAgentId: 'ALL',
        kind: 'broadcast',
        summary: plan.failoverNote,
      });
    }

    if (executor) {
      await this.recordMessage({
        fromAgentId: orchestrator.id,
        toAgentId: executor.id,
        kind: 'delegacao',
        summary: cleanText,
        routingMeta: internalRoutingSummary,
      });
      if (executor.id !== orchestrator.id) {
        this.pushManualComm({
          id: generateId('comm'),
          source: targetSource,
          fromAgentId: orchestrator.id,
          fromName: orchestrator.name,
          toAgentId: executor.id,
          toName: executor.name,
          kind: 'delegacao',
          summary: cleanText.slice(0, 200),
          replyToId: null,
          confirmedByOpenBot: true,
          originKind,
          createdAt: now,
        });
      }
    }

    if (deliveryState !== 'falha') {
      this.enqueueBridgeCommand(targetSource, 'dispatch_task', idempotencyKey, {
        taskId,
        idempotencyKey,
        prompt: cleanText,
        orchestratorId: orchestrator.id,
        executorId: plan.executorId,
        correctorId: plan.correctorId,
        provider: plan.provider,
        model: plan.model,
        effort: plan.effort,
        accountId: plan.accountId,
        needsCorrectionPass: plan.needsCorrectionPass,
      });
    }

    await this.broadcastSnapshot();
    return { taskId, idempotencyKey, deliveryState, deliveryDetail, plan, snapshot: await this.getSnapshot() };
  }

  private pushFlowEvent(ev: AgentFlowEvent) {
    this.liveFlowEvents.unshift(ev);
    if (this.liveFlowEvents.length > 200) this.liveFlowEvents.length = 200;
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT OR REPLACE INTO agent_flow_events (id, agent_id, kind, state_bucket, title, detail, source_label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ev.id,
        ev.agentId,
        ev.kind,
        ev.stateBucket,
        ev.title,
        ev.detail,
        ev.sourceLabel,
        ev.createdAt
      );
    });
  }

  private pushManualComm(ev: AgentCommEvent) {
    this.liveManualComms.push(ev);
    if (this.liveManualComms.length > 120) this.liveManualComms.shift();
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT OR REPLACE INTO agent_comm_events (
          id, source, from_agent_id, from_name, to_agent_id, to_name, kind, summary, reply_to_id, confirmed_by_openbot, origin_kind, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ev.id,
        ev.source,
        ev.fromAgentId,
        ev.fromName,
        ev.toAgentId,
        ev.toName,
        ev.kind,
        ev.summary,
        ev.replyToId,
        ev.originKind,
        ev.createdAt
      );
    });
  }

  async updateTask(
    taskId: string,
    patch: Partial<{
      status: StoredTask['status'];
      cleanPrompt: string;
      rationale: string;
      executorId: string;
      effort: EffortLevel;
      deliveryDetail: string;
    }>
  ) {
    const existing = this.readTasks().find((t) => t.id === taskId);
    if (!existing) throw new Error('Tarefa não encontrada.');
    const now = Date.now();
    const agents = this.readAllAgents();
    const nextExec = patch.executorId ? agents.find((a) => a.id === patch.executorId) : null;
    if (nextExec) this.assertWritableSource(nextExec.source, 'Reatribuir tarefa');

    const updated: StoredTask = {
      ...existing,
      status: patch.status || existing.status,
      cleanPrompt: patch.cleanPrompt?.trim() || existing.cleanPrompt,
      prompt: patch.cleanPrompt?.trim() || existing.prompt,
      rationale: patch.rationale?.trim() ?? existing.rationale,
      executorId: nextExec ? nextExec.id : existing.executorId,
      executorName: nextExec ? nextExec.name : existing.executorName,
      effort: patch.effort || existing.effort,
      deliveryDetail: patch.deliveryDetail?.trim() || existing.deliveryDetail,
      deliveryState: patch.status === 'concluida' ? 'concluido' : patch.status === 'em_execucao' ? 'em_execucao' : existing.deliveryState,
      updatedAt: now,
    };
    this.liveTasks.set(taskId, updated);
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `UPDATE tasks SET status = ?, clean_prompt = ?, prompt = ?, rationale = ?, executor_id = ?, executor_name = ?, effort = ?, delivery_state = ?, delivery_detail = ?, updated_at = ? WHERE id = ?`,
        updated.status,
        updated.cleanPrompt,
        updated.prompt,
        updated.rationale,
        updated.executorId,
        updated.executorName,
        updated.effort,
        updated.deliveryState,
        updated.deliveryDetail,
        now,
        taskId
      );
    });
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async delegateTask(taskId: string, targetAgentIds: string[], instruction = '') {
    const task = this.readTasks().find((t) => t.id === taskId);
    if (!task) throw new Error('Tarefa não encontrada.');
    const allAgents = this.readAllAgents();
    const orch = allAgents.find((a) => a.id === task.orchestratorId) || allAgents.find((a) => a.isOrchestrator);
    if (!orch) throw new Error('Orquestrador não encontrado.');

    const targets = targetAgentIds
      .map((id) => allAgents.find((a) => a.id === id))
      .filter((a): a is StoredAgent => Boolean(a && a.id !== orch.id && !this.isSourceReadOnly(a.source)));
    if (targets.length === 0) throw new Error('Selecione ao menos um agente autorizado para delegar.');

    const now = Date.now();
    const msgText = (instruction.trim() || `Delegação da tarefa "${task.cleanPrompt.slice(0, 120)}"`).slice(0, 260);

    for (let i = 0; i < targets.length; i++) {
      const ag = targets[i];
      await this.recordMessage({
        fromAgentId: orch.id,
        toAgentId: ag.id,
        kind: 'delegacao',
        summary: msgText,
      });
      this.pushManualComm({
        id: generateId('comm'),
        source: ag.source,
        fromAgentId: orch.id,
        fromName: orch.name,
        toAgentId: ag.id,
        toName: ag.name,
        kind: 'delegacao',
        summary: msgText.slice(0, 200),
        replyToId: null,
        confirmedByOpenBot: true,
        originKind: ag.originKind,
        createdAt: now + i * 20,
      });
      this.pushFlowEvent({
        id: generateId('flow'),
        agentId: ag.id,
        kind: 'etapa',
        stateBucket: 'em_andamento',
        title: `Delegado por ${orch.name}`,
        detail: msgText,
        sourceLabel: 'Harness · Delegação',
        createdAt: now + i * 20,
      });
    }

    const updated: StoredTask = {
      ...task,
      status: 'em_execucao',
      deliveryDetail: `Delegada pelo Orquestrador ${orch.name} para ${targets.map((t) => t.name).join(', ')}.`,
      updatedAt: now,
    };
    this.liveTasks.set(taskId, updated);
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        "UPDATE tasks SET status = 'em_execucao', delivery_detail = ?, updated_at = ? WHERE id = ?",
        updated.deliveryDetail,
        now,
        taskId
      );
    });

    await this.broadcastSnapshot();
    return { ok: true, delegatedTo: targets.map((t) => t.id), snapshot: await this.getSnapshot() };
  }

  async orchestrateHarness(input: {
    prompt: string;
    mode?: 'align' | 'broadcast' | 'delegate';
    targetAgentIds?: string[];
    effort?: EffortLevel | 'auto';
    provider?: ProviderKind | 'auto';
  }) {
    const cleanText = (input.prompt || '').trim();
    if (!cleanText) throw new Error('Descreva a diretriz ou alinhamento para o Orquestrador.');

    const allAgents = this.readAllAgents();
    const realActive = allAgents.filter((a) => a.originKind === 'real' && !a.archived && !this.isSourceReadOnly(a.source));
    const pool = realActive.length > 0 ? realActive : allAgents.filter((a) => !a.archived && !this.isSourceReadOnly(a.source));
    const orch = pool.find((a) => a.isOrchestrator) || pool[0];
    if (!orch) throw new Error('Nenhum orquestrador disponível.');

    let targets: StoredAgent[] = [];
    if (Array.isArray(input.targetAgentIds) && input.targetAgentIds.length > 0) {
      const idSet = new Set(input.targetAgentIds);
      targets = pool.filter((a) => idSet.has(a.id) && a.id !== orch.id);
    } else if (input.mode === 'broadcast') {
      targets = pool.filter((a) => a.id !== orch.id).slice(0, 12);
    } else {
      // Seleciona especialistas mais aderentes ao texto + agentes ativos (até 5)
      const tokens = cleanText.toLowerCase().split(/\W+/).filter((w) => w.length >= 3);
      const scored = pool
        .filter((a) => a.id !== orch.id)
        .map((a) => {
          const hay = `${a.name} ${a.role} ${a.roleArea}`.toLowerCase();
          let sc = a.localScriptsAuthorized ? 1 : 0;
          for (const tk of tokens) {
            if (hay.includes(tk)) sc += 3;
          }
          return { a, sc };
        })
        .sort((x, y) => y.sc - x.sc);
      targets = scored.slice(0, 5).map((x) => x.a);
    }

    if (targets.length === 0) throw new Error('Nenhum agente disponível para receber o alinhamento.');

    const now = Date.now();
    const taskId = generateId('task');
    const idem = generateId('harness');
    const firstExec = targets[0];
    const corrector = pool.find((a) => a.isCorrector && a.id !== orch.id) || null;
    const taskObj: StoredTask = {
      id: taskId,
      idempotencyKey: idem,
      prompt: cleanText,
      cleanPrompt: cleanText,
      routingInternalText: `Harness (${input.mode || 'align'}) · ${orch.name} → ${targets.length} agente(s)`,
      orchestratorId: orch.id,
      orchestratorName: orch.name,
      executorId: firstExec.id,
      executorName: targets.length > 1 ? `${firstExec.name} +${targets.length - 1}` : firstExec.name,
      correctorId: corrector?.id || null,
      correctorName: corrector?.name || 'Sem corretor',
      provider: (input.provider && input.provider !== 'auto' ? input.provider : orch.provider) as ProviderKind,
      model: orch.model,
      effort: (input.effort && input.effort !== 'auto' ? input.effort : 'high') as EffortLevel,
      accountId: orch.accountId,
      accountLabel: orch.accountId || 'Conta do Orquestrador',
      status: 'em_execucao',
      deliveryState: 'aceito_colmeia',
      deliveryDetail: `Orquestrador ${orch.name} alinhou ${targets.length} agente(s) via Harness Colmeia.`,
      openbotDeliveryId: null,
      estimatedRawTokens: Math.max(180, cleanText.length * 2 * targets.length),
      estimatedCompactTokens: Math.max(60, Math.round(cleanText.length * 0.7 * targets.length)),
      estimatedSavedTokens: Math.max(100, Math.round(cleanText.length * 1.3 * targets.length)),
      savingsPct: 65,
      rationale: `Coordenação multi-agente iniciada por ${orch.name} para: ${targets.map((t) => t.name).join(', ')}.`,
      targetSource: orch.source,
      originKind: orch.originKind,
      createdAt: now,
      updatedAt: now,
    };
    this.liveTasks.set(taskId, taskObj);
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT INTO tasks (
          id, idempotency_key, prompt, clean_prompt, routing_internal_text,
          orchestrator_id, orchestrator_name, executor_id, executor_name,
          corrector_id, corrector_name, provider, model, effort, account_id, account_label,
          status, delivery_state, delivery_detail, openbot_delivery_id,
          estimated_raw_tokens, estimated_compact_tokens, estimated_saved_tokens,
          savings_pct, rationale, target_source, origin_kind, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        taskObj.id,
        taskObj.idempotencyKey,
        taskObj.prompt,
        taskObj.cleanPrompt,
        taskObj.routingInternalText,
        taskObj.orchestratorId,
        taskObj.orchestratorName,
        taskObj.executorId,
        taskObj.executorName,
        taskObj.correctorId,
        taskObj.correctorName,
        taskObj.provider,
        taskObj.model,
        taskObj.effort,
        taskObj.accountId,
        taskObj.accountLabel,
        taskObj.status,
        taskObj.deliveryState,
        taskObj.deliveryDetail,
        taskObj.estimatedRawTokens,
        taskObj.estimatedCompactTokens,
        taskObj.estimatedSavedTokens,
        taskObj.savingsPct,
        taskObj.rationale,
        taskObj.targetSource,
        taskObj.originKind,
        now,
        now
      );
    });

    const commsOut: AgentCommEvent[] = [];
    for (let i = 0; i < targets.length; i++) {
      const ag = targets[i];
      const commEv: AgentCommEvent = {
        id: generateId('comm'),
        source: ag.source,
        fromAgentId: orch.id,
        fromName: orch.name,
        toAgentId: ag.id,
        toName: ag.name,
        kind: 'delegacao',
        summary: cleanText.slice(0, 200),
        replyToId: null,
        confirmedByOpenBot: true,
        originKind: ag.originKind,
        createdAt: now + i * 35,
      };
      commsOut.push(commEv);
      this.pushManualComm(commEv);
      this.pushFlowEvent({
        id: generateId('flow'),
        agentId: ag.id,
        kind: 'etapa',
        stateBucket: 'em_andamento',
        title: `Briefing de ${orch.name}`,
        detail: cleanText.slice(0, 180),
        sourceLabel: 'Harness · Alinhamento',
        createdAt: now + i * 35,
      });
      this.enqueueBridgeCommand(ag.source, 'agent_message', `${idem}-${i}`, {
        taskId,
        fromAgentId: orch.id,
        fromName: orch.name,
        toAgentId: ag.id,
        toName: ag.name,
        kind: 'delegacao',
        summary: cleanText,
      });
    }

    this.broadcastUi({
      type: 'comm_burst',
      events: commsOut.map((c) => ({
        fromAgentId: c.fromAgentId,
        toAgentId: c.toAgentId,
        kind: c.kind,
        summary: c.summary,
      })),
    });

    await this.broadcastSnapshot();
    return { ok: true, taskId, targets: targets.map((t) => ({ id: t.id, name: t.name })), events: commsOut, snapshot: await this.getSnapshot() };
  }

  async getStudioPrefs(): Promise<Record<string, unknown>> {
    if (Object.keys(this.liveStudioPrefs).length > 0) return this.liveStudioPrefs;
    const rows = this.safeSqlRead<{ v: string }>("SELECT v FROM kv_meta WHERE k = 'studio_prefs'");
    if (rows[0]?.v) {
      try {
        this.liveStudioPrefs = JSON.parse(rows[0].v);
      } catch {}
    }
    return this.liveStudioPrefs;
  }

  async saveStudioPrefs(prefs: Record<string, unknown>) {
    this.liveStudioPrefs = { ...this.liveStudioPrefs, ...(prefs || {}), updatedAt: Date.now() };
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        "INSERT OR REPLACE INTO kv_meta (k, v) VALUES ('studio_prefs', ?)",
        JSON.stringify(this.liveStudioPrefs)
      );
    });
    return { ok: true, prefs: this.liveStudioPrefs };
  }

  // ---------- Rede Multi-Colmeia, Organograma, Diretor FinOps & Cadeia de Aprovação ----------
  private readOrgState(agentsPool?: StoredAgent[]): OrgState {
    if (!this.liveOrgState) {
      const rows = this.safeSqlRead<{ v: string }>("SELECT v FROM kv_meta WHERE k = 'org_state_v1'");
      if (rows[0]?.v) {
        try {
          const parsed = JSON.parse(rows[0].v) as Partial<OrgState>;
          const base = createInitialOrgState();
          this.liveOrgState = {
            ...base,
            ...parsed,
            anchorVersion: typeof parsed.anchorVersion === 'number' ? parsed.anchorVersion : 1,
            layoutMode: parsed.layoutMode === 'unica' ? 'unica' : 'constelacao',
            hives: Array.isArray(parsed.hives) && parsed.hives.length ? parsed.hives : base.hives,
            links: Array.isArray(parsed.links) ? parsed.links : base.links,
            profiles: parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
            finops: { ...defaultFinOpsPolicy(), ...(parsed.finops || {}) },
            instagram: { ...defaultInstagramConfig(), ...(parsed.instagram || {}) },
            chains: Array.isArray(parsed.chains) ? parsed.chains : [],
          };
        } catch {
          this.liveOrgState = createInitialOrgState();
        }
      } else {
        this.liveOrgState = createInitialOrgState();
      }
    }
    const prevVer = this.liveOrgState.anchorVersion || 1;
    const pool = agentsPool || this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived);
    reconcileOrgWithAgents(this.liveOrgState, pool);
    if ((this.liveOrgState.anchorVersion || 1) !== prevVer) {
      this.persistOrgState();
    }
    return this.liveOrgState;
  }

  private persistOrgState(): void {
    if (!this.liveOrgState) return;
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        "INSERT OR REPLACE INTO kv_meta (k, v) VALUES ('org_state_v1', ?)",
        JSON.stringify(this.liveOrgState)
      );
    });
  }

  private computeMissingEssentialRoles(org: OrgState, activeAgents: StoredAgent[]) {
    return ESSENTIAL_ORG_BLUEPRINTS.filter((bp) => {
      const members = activeAgents.filter((a) => org.profiles[a.id]?.hiveId === bp.hiveId);
      if (bp.rank === 'finops') {
        return !activeAgents.some((a) => org.profiles[a.id]?.rank === 'finops');
      }
      if (bp.rank === 'cto') {
        return !members.some((a) => org.profiles[a.id]?.rank === 'cto');
      }
      if (bp.rank === 'lead') {
        return !members.some((a) => org.profiles[a.id]?.rank === 'lead');
      }
      return members.length < 2;
    });
  }

  async setOrgLayoutMode(layoutMode: 'constelacao' | 'unica') {
    const org = this.readOrgState();
    org.layoutMode = layoutMode === 'unica' ? 'unica' : 'constelacao';
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, layoutMode: org.layoutMode, snapshot: await this.getSnapshot() };
  }

  async bootstrapMissingOrgRoles() {
    const allReal = this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived);
    const org = this.readOrgState(allReal);
    const missing = this.computeMissingEssentialRoles(org, allReal);
    const createdNames: string[] = [];

    for (const bp of missing) {
      const beforeIds = new Set(this.readAllAgents().map((a) => a.id));
      await this.createAgent({
        name: bp.name,
        role: bp.role,
        source: 'local',
        provider: bp.provider,
        model: bp.model,
        effort: bp.effort,
        paletteIdx: bp.paletteIdx,
        isCorrector: bp.isCorrector,
      });
      const added = this.readAllAgents().find((a) => !beforeIds.has(a.id));
      if (added) {
        org.profiles[added.id] = {
          agentId: added.id,
          hiveId: bp.hiveId,
          rank: bp.rank,
          reportsTo: null,
          rules: [...bp.rules],
          commands: bp.commands.map((c) => ({ ...c })),
          approvalGate: bp.approvalGate,
        };
        const hive = org.hives.find((h) => h.id === bp.hiveId);
        if (hive && bp.rank === 'cto') hive.leaderAgentId = added.id;
        if (bp.rank === 'finops') org.finops.directorAgentId = added.id;
        createdNames.push(bp.name);
      }
    }

    reconcileOrgWithAgents(org, this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived));
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, created: createdNames, snapshot: await this.getSnapshot() };
  }

  async createMiniHive(input: {
    name?: string;
    shortName?: string;
    kind?: MiniHiveKind;
    accent?: string;
    paletteIdx?: number;
    mission?: string;
    rules?: string[];
    parentHiveId?: string | null;
    templateId?: string | null;
  }) {
    const org = this.readOrgState();
    const tpl = input.templateId ? HIVE_TEMPLATES.find((t) => t.id === input.templateId) : null;
    const now = Date.now();
    const name = (input.name?.trim() || tpl?.name || '').trim();
    if (!name) throw new Error('Informe o nome da mini-colmeia ou escolha um template.');

    const id =
      tpl?.id === 'instagram' && !org.hives.some((h) => h.id === 'instagram')
        ? 'instagram'
        : generateId('hive');
    const anchor: [number, number] =
      id === 'instagram' ? [6, -5] : pickNextCustomHiveAnchor(org.hives);
    const parentHiveId = input.parentHiveId === null ? null : input.parentHiveId || 'conselho';
    const hive: MiniHive = {
      id,
      name,
      shortName: (input.shortName?.trim() || tpl?.shortName || name).slice(0, 16),
      kind: input.kind || tpl?.kind || 'custom',
      accent: /^#[0-9a-f]{6}$/i.test(input.accent || '') ? String(input.accent) : tpl?.accent || '#a78bfa',
      paletteIdx: typeof input.paletteIdx === 'number' ? Math.max(0, Math.min(6, input.paletteIdx)) : tpl?.paletteIdx ?? (org.hives.length % 7),
      anchor,
      leaderAgentId: null,
      parentHiveId,
      mission: input.mission?.trim() || tpl?.mission || `Mini-colmeia especializada em ${name}.`,
      rules: Array.isArray(input.rules) && input.rules.length ? input.rules.filter(Boolean) : tpl ? [...tpl.rules] : ['Seguir fluxo Especialista → Líder → CTO → Boss.'],
      createdAt: now,
    };

    org.hives.push(hive);
    if (parentHiveId && org.hives.some((h) => h.id === parentHiveId)) {
      org.links.push({
        id: generateId('lnk'),
        fromHiveId: parentHiveId,
        toHiveId: id,
        label: id === 'instagram' ? 'Boss Master → Dir. Instagram' : `Plano Master → ${hive.shortName}`,
        color: hive.accent,
        kind: 'hierarchy',
      });
    }
    if (id === 'instagram') {
      if (org.hives.some((h) => h.id === 'edicao')) {
        org.links.push({
          id: 'lnk-edit-instagram',
          fromHiveId: 'edicao',
          toHiveId: 'instagram',
          label: 'Reels & Cortes → Instagram',
          color: '#fb923c',
          kind: 'handoff',
        });
      }
      if (org.hives.some((h) => h.id === 'social')) {
        org.links.push({
          id: 'lnk-ig-social',
          fromHiveId: 'instagram',
          toHiveId: 'social',
          label: 'Calendário & Cross-post',
          color: '#e1306c',
          kind: 'review',
        });
      }
      if (!org.instagram) org.instagram = defaultInstagramConfig();
    }

    const createdAgents: string[] = [];
    if (tpl) {
      for (const roleSpec of tpl.roles) {
        const beforeIds = new Set(this.readAllAgents().map((a) => a.id));
        await this.createAgent({
          name: roleSpec.name,
          role: roleSpec.role,
          source: 'local',
          provider: roleSpec.provider,
          model: roleSpec.model,
          effort: roleSpec.effort,
          paletteIdx: hive.paletteIdx,
          isCorrector: Boolean(roleSpec.isCorrector),
        });
        const added = this.readAllAgents().find((a) => !beforeIds.has(a.id));
        if (added) {
          org.profiles[added.id] = {
            agentId: added.id,
            hiveId: id,
            rank: roleSpec.rank,
            reportsTo: null,
            rules: [...roleSpec.rules],
            commands: roleSpec.commands.map((c) => ({ ...c })),
            approvalGate: roleSpec.approvalGate,
          };
          if (roleSpec.rank === 'cto') hive.leaderAgentId = added.id;
          createdAgents.push(added.name);
        }
      }
    }

    reconcileOrgWithAgents(org, this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived));
    this.enqueueOrgHiveSync(hive, org);
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, hive, createdAgents, snapshot: await this.getSnapshot() };
  }

  private enqueueOrgHiveSync(hive: MiniHive, org: OrgState) {
    const allAgents = this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived);
    const members = allAgents
      .filter((a) => org.profiles[a.id]?.hiveId === hive.id)
      .map((a) => {
        const p = org.profiles[a.id];
        const boss = p?.reportsTo ? allAgents.find((x) => x.id === p.reportsTo) : null;
        return {
          id: a.id,
          externalId: a.externalId || a.id,
          name: a.name,
          role: a.role,
          provider: a.provider,
          model: a.model,
          effort: a.effort,
          rank: p?.rank || 'specialist',
          reportsToId: p?.reportsTo || null,
          reportsToName: boss?.name || null,
          approvalGate: p?.approvalGate || '',
          rules: p?.rules || [],
          commands: p?.commands || [],
        };
      });
    const links = org.links.filter((l) => l.fromHiveId === hive.id || l.toHiveId === hive.id);
    hive.openbotSync = {
      status: 'pendente',
      syncedAt: hive.openbotSync?.syncedAt || null,
      localPath: hive.openbotSync?.localPath || null,
      detail: 'Enviado para sincronização bidirecional no Bridge Local.',
    };
    this.enqueueBridgeCommand('local', 'sync_org_hive', generateId('orgsync'), {
      hive: {
        id: hive.id,
        name: hive.name,
        shortName: hive.shortName,
        kind: hive.kind,
        accent: hive.accent,
        mission: hive.mission,
        rules: hive.rules,
        leaderAgentId: hive.leaderAgentId,
      },
      members,
      links,
      finopsPolicy: org.finops,
      syncedFromColmeiaAt: Date.now(),
    });
  }

  async syncMiniHiveToOpenBot(hiveId: string) {
    const org = this.readOrgState();
    const hive = org.hives.find((h) => h.id === hiveId);
    if (!hive) throw new Error('Mini-colmeia não encontrada.');
    this.enqueueOrgHiveSync(hive, org);
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, hive, snapshot: await this.getSnapshot() };
  }

  async ackOrgHiveSync(hiveId: string, ok: boolean, localPath: string | null, detail: string) {
    const org = this.readOrgState();
    const hive = org.hives.find((h) => h.id === hiveId);
    if (!hive) return { ok: false, error: 'Mini-colmeia não encontrada.' };
    hive.openbotSync = {
      status: ok ? 'sincronizado' : 'erro',
      syncedAt: ok ? Date.now() : hive.openbotSync?.syncedAt || null,
      localPath: localPath || hive.openbotSync?.localPath || null,
      detail: detail || (ok ? 'Sincronizado no diretório OpenBot local.' : 'Falha ao gravar sincronia local.'),
    };
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, hive };
  }

  async updateMiniHive(
    hiveId: string,
    patch: Partial<Pick<MiniHive, 'name' | 'shortName' | 'accent' | 'paletteIdx' | 'leaderAgentId' | 'mission' | 'rules'>>
  ) {
    const org = this.readOrgState();
    const hive = org.hives.find((h) => h.id === hiveId);
    if (!hive) throw new Error('Mini-colmeia não encontrada.');
    if (patch.name?.trim()) hive.name = patch.name.trim();
    if (patch.shortName?.trim()) hive.shortName = patch.shortName.trim().slice(0, 16);
    if (patch.accent && /^#[0-9a-f]{6}$/i.test(patch.accent)) hive.accent = patch.accent;
    if (typeof patch.paletteIdx === 'number') hive.paletteIdx = Math.max(0, Math.min(6, patch.paletteIdx));
    if (patch.leaderAgentId !== undefined) hive.leaderAgentId = patch.leaderAgentId || null;
    if (patch.mission !== undefined) hive.mission = String(patch.mission || '').trim();
    if (Array.isArray(patch.rules)) hive.rules = patch.rules.map((r) => String(r).trim()).filter(Boolean).slice(0, 12);
    this.enqueueOrgHiveSync(hive, org);
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, hive, snapshot: await this.getSnapshot() };
  }

  async deleteMiniHive(hiveId: string) {
    if (hiveId === 'conselho') throw new Error('O Conselho Supremo não pode ser removido.');
    const org = this.readOrgState();
    org.hives = org.hives.filter((h) => h.id !== hiveId);
    org.links = org.links.filter((l) => l.fromHiveId !== hiveId && l.toHiveId !== hiveId);
    for (const p of Object.values(org.profiles)) {
      if (p.hiveId === hiveId) p.hiveId = 'conselho';
    }
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, snapshot: await this.getSnapshot() };
  }

  async addHiveLink(input: { fromHiveId: string; toHiveId: string; label?: string; color?: string; kind?: HiveLink['kind'] }) {
    const org = this.readOrgState();
    if (!input.fromHiveId || !input.toHiveId || input.fromHiveId === input.toHiveId) {
      throw new Error('Escolha duas mini-colmeias distintas para conectar.');
    }
    const fromHive = org.hives.find((h) => h.id === input.fromHiveId);
    const toHive = org.hives.find((h) => h.id === input.toHiveId);
    if (!fromHive || !toHive) throw new Error('Mini-colmeia de origem ou destino não encontrada.');
    const link: HiveLink = {
      id: generateId('lnk'),
      fromHiveId: fromHive.id,
      toHiveId: toHive.id,
      label: input.label?.trim() || `${fromHive.shortName} → ${toHive.shortName}`,
      color: /^#[0-9a-f]{6}$/i.test(input.color || '') ? String(input.color) : fromHive.accent,
      kind: input.kind || 'handoff',
    };
    org.links.push(link);
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, link, snapshot: await this.getSnapshot() };
  }

  async deleteHiveLink(linkId: string) {
    const org = this.readOrgState();
    org.links = org.links.filter((l) => l.id !== linkId);
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, snapshot: await this.getSnapshot() };
  }

  async updateAgentOrgProfile(
    agentId: string,
    patch: {
      hiveId?: string;
      rank?: OrgRank;
      reportsTo?: string | null;
      rules?: string[];
      commands?: AgentCommandShortcut[];
      approvalGate?: string;
    }
  ) {
    const org = this.readOrgState();
    const ag = this.readAllAgents().find((a) => a.id === agentId);
    if (!ag) throw new Error('Agente não encontrado.');
    const cur: AgentOrgProfile = org.profiles[agentId] || {
      agentId,
      hiveId: 'dev',
      rank: 'specialist',
      reportsTo: null,
      rules: [],
      commands: [],
      approvalGate: '',
    };
    if (patch.hiveId && org.hives.some((h) => h.id === patch.hiveId)) cur.hiveId = patch.hiveId;
    if (patch.rank && ['boss', 'finops', 'cto', 'lead', 'specialist'].includes(patch.rank)) cur.rank = patch.rank;
    if (patch.reportsTo !== undefined) cur.reportsTo = patch.reportsTo && patch.reportsTo !== agentId ? patch.reportsTo : null;
    if (Array.isArray(patch.rules)) cur.rules = patch.rules.map((r) => String(r).trim()).filter(Boolean).slice(0, 12);
    if (Array.isArray(patch.commands)) {
      cur.commands = patch.commands
        .map((c) => ({ label: String(c?.label || '').trim().slice(0, 36), prompt: String(c?.prompt || '').trim().slice(0, 600) }))
        .filter((c) => c.label && c.prompt)
        .slice(0, 8);
    }
    if (patch.approvalGate !== undefined) cur.approvalGate = String(patch.approvalGate || '').trim().slice(0, 240);
    org.profiles[agentId] = cur;

    if (cur.rank === 'cto') {
      const hive = org.hives.find((h) => h.id === cur.hiveId);
      if (hive) hive.leaderAgentId = agentId;
    }
    if (cur.rank === 'finops') {
      org.finops.directorAgentId = agentId;
    }

    const memberHive = org.hives.find((h) => h.id === cur.hiveId);
    if (memberHive) this.enqueueOrgHiveSync(memberHive, org);

    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, profile: cur, snapshot: await this.getSnapshot() };
  }

  async updateFinOpsPolicy(patch: Partial<FinOpsPolicy>) {
    const org = this.readOrgState();
    if (patch.mode && ['equilibrado', 'economia', 'velocidade', 'max_qualidade'].includes(patch.mode)) {
      org.finops.mode = patch.mode;
    }
    if (typeof patch.autoEscalateOnReject === 'boolean') org.finops.autoEscalateOnReject = patch.autoEscalateOnReject;
    if (typeof patch.preferEconomyForSimple === 'boolean') org.finops.preferEconomyForSimple = patch.preferEconomyForSimple;
    if (typeof patch.maxEffortForSecurityAndPR === 'boolean') org.finops.maxEffortForSecurityAndPR = patch.maxEffortForSecurityAndPR;
    if (patch.directorAgentId !== undefined) org.finops.directorAgentId = patch.directorAgentId || null;
    if (typeof patch.dailyBudgetUsd === 'number' && Number.isFinite(patch.dailyBudgetUsd)) {
      org.finops.dailyBudgetUsd = Math.max(0, Math.min(10000, Number(patch.dailyBudgetUsd.toFixed(2))));
    }
    if (typeof patch.autoEconomyOnBudget === 'boolean') org.finops.autoEconomyOnBudget = patch.autoEconomyOnBudget;
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, finops: org.finops, snapshot: await this.getSnapshot() };
  }

  async addOrgPlaybook(input: { name: string; hiveId: string; titleTemplate?: string; promptTemplate: string; autonomous?: boolean }) {
    const name = String(input.name || '').trim().slice(0, 48);
    const promptTemplate = String(input.promptTemplate || '').trim().slice(0, 1200);
    if (!name || !promptTemplate) throw new Error('Informe nome e prompt do playbook.');
    const org = this.readOrgState();
    const pb: OrgPlaybook = {
      id: generateId('pb'),
      name,
      hiveId: input.hiveId || 'dev',
      titleTemplate: String(input.titleTemplate || name).trim().slice(0, 80),
      promptTemplate,
      autonomous: input.autonomous !== false,
      builtIn: false,
    };
    org.playbooks = [pb, ...(org.playbooks || [])].slice(0, 24);
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, playbook: pb, snapshot: await this.getSnapshot() };
  }

  async deleteOrgPlaybook(playbookId: string) {
    const org = this.readOrgState();
    org.playbooks = (org.playbooks || []).filter((p) => p.id !== playbookId);
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, snapshot: await this.getSnapshot() };
  }

  async compactAndMatchPrompt(prompt: string) {
    const org = this.readOrgState();
    const compact = compactPromptForDispatch(prompt);
    const relatedDeliverables = findRelatedApprovedDeliverables(prompt, org.chains || [], 3);
    return { ok: true, ...compact, relatedDeliverables };
  }

  async updateInstagramConfig(patch: Partial<InstagramStudioConfig>) {
    const org = this.readOrgState();
    const cur = org.instagram || defaultInstagramConfig();
    if (patch.accountHandle !== undefined) {
      cur.accountHandle = String(patch.accountHandle || '').trim().replace(/^@+/, '').slice(0, 40);
    }
    if (patch.connectionMode && ['meta_graph_api', 'meta_business_suite', 'openbot_browser'].includes(patch.connectionMode)) {
      cur.connectionMode = patch.connectionMode;
    }
    if (patch.defaultAspect && ['4:5', '9:16', '1:1'].includes(patch.defaultAspect)) {
      cur.defaultAspect = patch.defaultAspect;
    }
    if (typeof patch.requireOwnerApprovalBeforePublish === 'boolean') {
      cur.requireOwnerApprovalBeforePublish = patch.requireOwnerApprovalBeforePublish;
    }
    if (typeof patch.preferAuthenticMedia === 'boolean') {
      cur.preferAuthenticMedia = patch.preferAuthenticMedia;
    }
    if (Array.isArray(patch.qaChecklist)) {
      cur.qaChecklist = patch.qaChecklist.map((s) => String(s).trim()).filter(Boolean).slice(0, 12);
    }
    if (patch.lastTestStatus) cur.lastTestStatus = patch.lastTestStatus;
    if (patch.lastTestDetail !== undefined) cur.lastTestDetail = String(patch.lastTestDetail || '').slice(0, 320);
    if (typeof patch.lastTestAt === 'number') cur.lastTestAt = patch.lastTestAt;
    if (typeof patch.publishedCount === 'number') cur.publishedCount = Math.max(0, patch.publishedCount);
    org.instagram = cur;
    const igHive = org.hives.find((h) => h.id === 'instagram');
    if (igHive) this.enqueueOrgHiveSync(igHive, org);
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, instagram: cur, snapshot: await this.getSnapshot() };
  }

  async getMaterialPreview(materialId: string) {
    const mat = this.readMaterials().find((m) => m.id === materialId);
    if (mat && mat.previewUrl) {
      return { ok: true, id: mat.id, name: mat.name, mimeType: mat.mimeType, previewUrl: mat.previewUrl };
    }
    for (const conv of this.readConversations()) {
      const att = (conv.attachments || []).find((a) => a.id === materialId && a.previewUrl);
      if (att) {
        return { ok: true, id: att.id, name: att.name, mimeType: att.mimeType, previewUrl: att.previewUrl };
      }
    }
    return { ok: false, previewUrl: null };
  }

  async getAgentConversationsFull(agentId: string) {
    const list = this.readConversations(agentId).slice(0, 50).map((c) => ({
      ...c,
      rawText: '',
    }));
    return { ok: true, agentId, conversations: list };
  }

  private pushManualOrgComm(
    fromAg: StoredAgent | undefined,
    toAg: StoredAgent | undefined,
    kind: 'delegacao' | 'resposta' | 'consulta',
    summary: string
  ): AgentCommEvent | null {
    if (!fromAg || !toAg || fromAg.id === toAg.id) return null;
    const ev: AgentCommEvent = {
      id: generateId('comm'),
      source: 'local',
      fromAgentId: fromAg.id,
      fromName: fromAg.name,
      toAgentId: toAg.id,
      toName: toAg.name,
      kind,
      summary: summary.slice(0, 260),
      replyToId: null,
      confirmedByOpenBot: true,
      originKind: 'real',
      createdAt: Date.now(),
    };
    this.liveManualComms = [...this.liveManualComms, ev].slice(-120);
    return ev;
  }

  // Atualiza estado visual em tempo real dos agentes gerenciados pela Colmeia (ex.: todos os 5 do Instagram trabalhando em paralelo e parando assim que terminam!)
  private syncSquadVisualStatusForChain(chain: ApprovalChainItem, org: OrgState, allAgents: StoredAgent[]) {
    const members = allAgents.filter((a) => org.profiles[a.id]?.hiveId === chain.hiveId);
    const now = Date.now();
    const setManaged = (ag: StoredAgent, status: AgentStatus, task: string) => {
      const isColmeiaManaged = ag.externalId === ag.id && /Colmeia Office/i.test(ag.activitySource || '');
      if (!isColmeiaManaged) return;
      const cur = this.liveAgents.get(ag.id) || { ...ag };
      this.liveAgents.set(ag.id, { ...cur, online: true, status, task, updatedAt: now, lastSeenAt: now });
    };

    for (const m of members) {
      const rank = org.profiles[m.id]?.rank || 'specialist';
      if (chain.stage === 'execucao') {
        // TODOS os agentes específicos da mini-colmeia trabalham simultaneamente em paralelo na sua especialidade!
        setManaged(m, 'trabalhando', `[Em paralelo · ${chain.title.slice(0, 38)}] ${m.role.slice(0, 60)}`);
      } else if (chain.stage === 'revisao_squad') {
        if (m.id === chain.squadLeadId || rank === 'lead') {
          setManaged(m, 'corrigindo', `[QA Visual/Revisão] Conferindo: ${chain.title.slice(0, 48)}`);
        } else {
          // Terminou sua parte -> para imediatamente!
          setManaged(m, 'respondeu', `Concluiu etapa e parou · ${chain.title.slice(0, 48)}`);
        }
      } else if (chain.stage === 'revisao_cto') {
        if (m.id === chain.ctoId || rank === 'cto') {
          setManaged(m, 'corrigindo', `[Aprovação Diretor] Validando: ${chain.title.slice(0, 48)}`);
        } else {
          setManaged(m, 'ocioso', `Etapa concluída (aguardando Diretor)`);
        }
      } else {
        // revisao_boss ou aprovado_final -> toda a frente concluiu e parou imediatamente!
        setManaged(
          m,
          chain.stage === 'aprovado_final' ? 'ocioso' : 'respondeu',
          chain.stage === 'aprovado_final' ? 'Entrega aprovada — em repouso' : 'Concluído · aguardando aprovação final do Júnior'
        );
      }
    }
  }

  private dispatchAutonomousChainStep(chain: ApprovalChainItem, org: OrgState, allAgents: StoredAgent[]): boolean {
    this.syncSquadVisualStatusForChain(chain, org, allAgents);
    if (chain.stage === 'aprovado_final') return false;
    const hive = org.hives.find((h) => h.id === chain.hiveId);
    const squadMembers = allAgents
      .filter((a) => org.profiles[a.id]?.hiveId === chain.hiveId)
      .map((a) => ({
        id: a.id,
        externalId: a.externalId || a.id,
        name: a.name,
        role: a.role,
        rank: org.profiles[a.id]?.rank || 'specialist',
        localScriptsAuthorized: Boolean(a.localScriptsAuthorized),
        rules: org.profiles[a.id]?.rules || [],
      }));

    const desiredId =
      chain.stage === 'execucao'
        ? chain.executorId
        : chain.stage === 'revisao_squad'
          ? chain.squadLeadId || chain.ctoId
          : chain.stage === 'revisao_cto'
            ? chain.ctoId || chain.bossId
            : chain.bossId;
    const desired = desiredId ? allAgents.find((a) => a.id === desiredId) : null;
    const boss = chain.bossId ? allAgents.find((a) => a.id === chain.bossId) : allAgents.find((a) => a.isOrchestrator);
    // Na etapa de execução, o Júnior atua como Orquestrador Master delegando em paralelo para TODOS os membros da frente
    const execTarget =
      chain.stage === 'execucao' && boss?.localScriptsAuthorized
        ? boss
        : desired?.localScriptsAuthorized
          ? desired
          : boss?.localScriptsAuthorized
            ? boss
            : null;
    if (!execTarget || this.isSourceReadOnly(execTarget.source)) return false;

    const profile = org.profiles[desired?.id || execTarget.id];
    const promptExec = buildAutonomousStagePrompt(chain, hive, profile, squadMembers);
    const now = Date.now();
    chain.activeStageAgentId = execTarget.id;

    // Aplica o modelo/esforço recomendado pelo Diretor FinOps antes de rodar se necessário
    if (chain.finopsPlan?.model) {
      this.enqueueBridgeCommand(execTarget.source, 'set_effort', generateId('idem'), {
        agentId: execTarget.externalId || execTarget.id,
        provider: chain.finopsPlan.provider,
        model: chain.finopsPlan.model,
        effort: chain.finopsPlan.effort,
      });
    }

    const cmd: BridgeCommand = {
      id: generateId('cmd'),
      idempotencyKey: generateId('idem'),
      targetNode: execTarget.source,
      kind: 'dispatch_task',
      payload: {
        taskId: chain.id,
        chainId: chain.id,
        chainStage: chain.stage,
        autonomous: Boolean(chain.autonomous),
        juniorDelegateOnly: true,
        parallelAllMembers: chain.stage === 'execucao',
        hiveId: chain.hiveId,
        hiveName: hive?.name || chain.hiveName,
        squadMembers,
        agentId: execTarget.externalId || execTarget.id,
        executorId: execTarget.externalId || execTarget.id,
        agentName: execTarget.name,
        prompt: promptExec,
        cleanPrompt: chain.prompt,
        provider: chain.finopsPlan.provider,
        model: chain.finopsPlan.model,
        effort: chain.finopsPlan.effort,
      },
      status: 'pendente',
      createdAt: now,
      updatedAt: now,
    };
    this.liveCommands.set(cmd.id, cmd);
    this.pushCommandToBridge(cmd);
    return true;
  }

  async createApprovalChain(input: {
    title?: string;
    prompt: string;
    hiveId: string;
    executorId?: string;
    dispatchToOpenBot?: boolean;
    autonomous?: boolean;
  }) {
    const cleanPrompt = String(input.prompt || '').trim();
    if (!cleanPrompt) throw new Error('Descreva a demanda para iniciar a cadeia de aprovação.');

    const allAgents = this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived);
    const org = this.readOrgState(allAgents);
    const hive = org.hives.find((h) => h.id === input.hiveId) || org.hives.find((h) => h.id !== 'conselho') || org.hives[0];
    const members = allAgents.filter((a) => org.profiles[a.id]?.hiveId === hive.id);

    const boss =
      allAgents.find((a) => org.profiles[a.id]?.rank === 'boss') ||
      allAgents.find((a) => a.isOrchestrator) ||
      allAgents[0];
    const finopsAg = allAgents.find((a) => a.id === org.finops.directorAgentId) || boss;
    const cto =
      (hive.leaderAgentId ? allAgents.find((a) => a.id === hive.leaderAgentId) : null) ||
      members.find((a) => org.profiles[a.id]?.rank === 'cto') ||
      members[0] ||
      boss;
    const squadLead =
      members.find((a) => org.profiles[a.id]?.rank === 'lead' && a.id !== cto?.id) ||
      members.find((a) => a.isCorrector && a.id !== cto?.id) ||
      cto;
    const executor =
      (input.executorId ? allAgents.find((a) => a.id === input.executorId) : null) ||
      members.find((a) => org.profiles[a.id]?.rank === 'specialist') ||
      members.find((a) => a.id !== cto?.id) ||
      cto;

    const finopsPlan = recommendModelForChain({
      prompt: cleanPrompt,
      hiveKind: hive.kind,
      policy: org.finops,
      reworkCount: 0,
      stage: 'execucao',
      telemetry: org.finopsTelemetry,
    });
    if (finopsPlan.failoverApplied && finopsPlan.originalProvider) {
      org.lastFailover = {
        at: Date.now(),
        fromProvider: finopsPlan.originalProvider,
        toProvider: finopsPlan.provider,
        reason: finopsPlan.rationale,
      };
    }

    const now = Date.now();
    const chainId = generateId('chain');
    const title = (input.title?.trim() || cleanPrompt.slice(0, 72)).trim();
    const autonomous = input.autonomous !== false;
    const item: ApprovalChainItem = {
      id: chainId,
      title,
      prompt: cleanPrompt,
      hiveId: hive.id,
      hiveName: hive.name,
      originTaskId: null,
      stage: 'execucao',
      status: 'em_andamento',
      autonomous,
      maxAutoReworks: 3,
      activeStageAgentId: executor?.id || null,
      executorId: executor?.id || null,
      executorName: executor?.name || 'Especialista',
      squadLeadId: squadLead?.id || null,
      squadLeadName: squadLead?.name || cto?.name || 'Revisor PR',
      ctoId: cto?.id || null,
      ctoName: cto?.name || 'CTO',
      bossId: boss?.id || null,
      bossName: boss?.name || 'Boss Supremo',
      finopsPlan,
      reworkCount: 0,
      deliverableText: '',
      ownerConfirmed: false,
      history: [
        {
          at: now,
          stage: 'execucao',
          actorId: finopsAg?.id || null,
          actorName: finopsAg?.name || 'Diretor FinOps',
          action: 'finops',
          note: finopsPlan.rationale,
        },
        {
          at: now + 1,
          stage: 'execucao',
          actorId: boss?.id || null,
          actorName: boss?.name || 'Boss Supremo',
          action: 'criado',
          note: `Boss → ${cto?.name || 'CTO'} (${hive.shortName}) → ${executor?.name || 'Especialista'}${autonomous ? ' [Autônomo]' : ''}: ${title}`,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    org.chains = [item, ...org.chains].slice(0, 60);

    // Dispara feixes visuais paralelos: Júnior (Orquestrador Master) -> FinOps -> TODOS os agentes específicos da mini-colmeia ao mesmo tempo!
    const events: AgentCommEvent[] = [];
    const e1 = this.pushManualOrgComm(boss, finopsAg, 'consulta', `[FinOps] Definir modelo ideal para "${title}"`);
    if (e1) events.push(e1);
    for (const member of members) {
      const evMember = this.pushManualOrgComm(
        boss,
        member,
        'delegacao',
        `[Delegação Paralela · ${hive.shortName}] ${member.name}: ${cleanPrompt.slice(0, 120)}`
      );
      if (evMember) events.push(evMember);
    }
    this.syncSquadVisualStatusForChain(item, org, allAgents);

    if (events.length) {
      this.broadcastUi({ type: 'comm_burst', events });
    }

    // Se solicitado e houver agente real com Local scripts (executor ou Boss), despacha execução real no OpenBot!
    if (input.dispatchToOpenBot !== false) {
      this.dispatchAutonomousChainStep(item, org, allAgents);
    }

    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, chain: item, events, snapshot: await this.getSnapshot() };
  }

  async reviewApprovalChain(chainId: string, decision: 'aprovar' | 'reprovar', note = '') {
    const allAgents = this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived);
    const org = this.readOrgState(allAgents);
    const idx = org.chains.findIndex((c) => c.id === chainId);
    if (idx < 0) throw new Error('Item da cadeia de aprovação não encontrado.');

    const current = org.chains[idx];
    const hive = org.hives.find((h) => h.id === current.hiveId);
    const { updated, beam } = applyChainReviewTransition(
      current,
      decision,
      note,
      org.finops,
      hive?.kind || 'dev',
      Date.now(),
      org.finopsTelemetry
    );
    if (updated.finopsPlan?.failoverApplied && updated.finopsPlan.originalProvider) {
      org.lastFailover = {
        at: Date.now(),
        fromProvider: updated.finopsPlan.originalProvider,
        toProvider: updated.finopsPlan.provider,
        reason: updated.finopsPlan.rationale,
      };
    }
    org.chains[idx] = updated;
    this.syncSquadVisualStatusForChain(updated, org, allAgents);
    if (updated.autonomous && updated.stage !== 'aprovado_final') {
      this.dispatchAutonomousChainStep(updated, org, allAgents);
    }
    this.persistOrgState();

    const fromAg = allAgents.find((a) => a.id === beam.fromId);
    const toAg = allAgents.find((a) => a.id === beam.toId);
    const commKind = beam.kind === 'correcao' ? 'delegacao' : beam.kind === 'resposta' ? 'resposta' : 'consulta';
    const labelAcao =
      decision === 'reprovar'
        ? `[Reprovado · Retrabalho #${updated.reworkCount}] ${note || 'Ajuste solicitado na revisão.'}`
        : updated.stage === 'aprovado_final'
          ? `[Aprovado Final para o Dono] ${updated.title}`
          : `[Aprovado → ${updated.stage.replace('revisao_', 'Revisão ').toUpperCase()}] ${updated.title}`;
    const ev = this.pushManualOrgComm(fromAg, toAg, commKind, labelAcao);
    if (ev) {
      this.broadcastUi({ type: 'comm_burst', events: [ev] });
    }
    if (updated.stage === 'aprovado_final') {
      this.broadcastUi({ type: 'chain_final_delivered', chainId: updated.id, title: updated.title, hiveName: updated.hiveName });
    }

    await this.broadcastSnapshot();
    return { ok: true, chain: updated, snapshot: await this.getSnapshot() };
  }

  // Retorno automático do Bridge Local quando um agente conclui seu turno na Cadeia Autônoma
  async reportChainStageResult(input: {
    chainId: string;
    stage?: string;
    agentId?: string;
    responseText: string;
    decision?: 'aprovar' | 'reprovar';
    deliveryId?: string | null;
    mediaPreviews?: ChainMediaPreview[];
  }) {
    const allAgents = this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived);
    const org = this.readOrgState(allAgents);
    const idx = org.chains.findIndex((c) => c.id === input.chainId);
    if (idx < 0) throw new Error('Cadeia de aprovação não encontrada.');

    const current = org.chains[idx];
    if (current.stage === 'aprovado_final') {
      return { ok: true, alreadyFinal: true, chain: current };
    }
    if (input.stage && input.stage !== current.stage) {
      return { ok: true, ignoredStaleStage: true, chain: current };
    }

    const parsed = parseAutonomousReviewVerdict(current.stage as ApprovalStage, input.responseText);
    const decision: 'aprovar' | 'reprovar' = input.decision || parsed.decision;
    const hive = org.hives.find((h) => h.id === current.hiveId);

    const { updated, beam } = applyChainReviewTransition(
      current,
      decision,
      parsed.note,
      org.finops,
      hive?.kind || 'dev',
      Date.now(),
      org.finopsTelemetry
    );
    if (parsed.deliverableText) {
      updated.deliverableText = parsed.deliverableText;
    }
    if (Array.isArray(input.mediaPreviews) && input.mediaPreviews.length > 0) {
      updated.mediaPreviews = input.mediaPreviews
        .filter((m) => m && typeof m.dataUrl === 'string' && m.dataUrl.startsWith('data:'))
        .slice(0, 8)
        .map((m) => ({
          name: String(m.name || 'previa.jpg').slice(0, 80),
          mimeType: String(m.mimeType || 'image/jpeg').slice(0, 40),
          dataUrl: m.dataUrl,
          relativePath: m.relativePath ? String(m.relativePath).slice(0, 260) : '',
          isVideo: Boolean(m.isVideo),
        }));
    }

    const maxReworks = updated.maxAutoReworks || 3;
    let dispatchedNext = false;
    if (decision === 'reprovar' && updated.reworkCount >= maxReworks) {
      updated.autonomous = false;
      updated.history.push({
        at: Date.now(),
        stage: updated.stage,
        actorId: updated.bossId,
        actorName: updated.bossName,
        action: 'reprovado',
        note: `Limite de ${maxReworks} retrabalhos automáticos atingido. Pausado para decisão do Dono.`,
      });
    } else if (updated.autonomous !== false && updated.stage !== 'aprovado_final') {
      dispatchedNext = this.dispatchAutonomousChainStep(updated, org, allAgents);
    }

    org.chains[idx] = updated;
    this.syncSquadVisualStatusForChain(updated, org, allAgents);
    this.persistOrgState();

    const fromAg = allAgents.find((a) => a.id === beam.fromId);
    const toAg = allAgents.find((a) => a.id === beam.toId);
    const commKind = beam.kind === 'correcao' ? 'delegacao' : beam.kind === 'resposta' ? 'resposta' : 'consulta';
    const ev = this.pushManualOrgComm(
      fromAg,
      toAg,
      commKind,
      `[Bridge Autônomo · ${decision === 'reprovar' ? 'Retrabalho' : updated.stage}] ${updated.title}`
    );
    if (ev) this.broadcastUi({ type: 'comm_burst', events: [ev] });
    if (updated.stage === 'aprovado_final') {
      this.broadcastUi({ type: 'chain_final_delivered', chainId: updated.id, title: updated.title, hiveName: updated.hiveName });
    }

    await this.broadcastSnapshot();
    return { ok: true, chain: updated, decision, dispatchedNext };
  }

  async confirmChainOwnerDelivery(chainId: string) {
    const org = this.readOrgState();
    const chain = org.chains.find((c) => c.id === chainId);
    if (!chain) throw new Error('Entrega final não encontrada.');
    chain.ownerConfirmed = true;
    chain.updatedAt = Date.now();
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, chain, snapshot: await this.getSnapshot() };
  }

  // Permite ao Ed pedir ajuste direto da prévia visual, devolvendo ao Editor com o feedback e reabrindo a cadeia!
  async requestChainOwnerRevision(chainId: string, note: string) {
    const cleanNote = String(note || '').trim();
    if (!cleanNote) throw new Error('Descreva o ajuste que você deseja na peça.');
    const allAgents = this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived);
    const org = this.readOrgState(allAgents);
    const chain = org.chains.find((c) => c.id === chainId);
    if (!chain) throw new Error('Entrega não encontrada.');
    const hive = org.hives.find((h) => h.id === chain.hiveId);
    const now = Date.now();
    chain.stage = 'execucao';
    chain.status = 'retrabalho';
    chain.ownerConfirmed = false;
    chain.publishStatus = 'nao_publicado';
    chain.reworkCount = (chain.reworkCount || 0) + 1;
    chain.finopsPlan = recommendModelForChain({
      prompt: `${chain.prompt}\nAjuste solicitado pelo Ed: ${cleanNote}`,
      hiveKind: hive?.kind || 'social',
      policy: org.finops,
      reworkCount: chain.reworkCount,
      stage: 'execucao',
      telemetry: org.finopsTelemetry,
    });
    chain.history.push({
      at: now,
      stage: 'execucao',
      actorId: null,
      actorName: 'Ed (Dono)',
      action: 'reprovado',
      note: `Ajuste solicitado pelo Ed na prévia: ${cleanNote}`,
    });
    chain.updatedAt = now;

    const dispatched = this.dispatchAutonomousChainStep(chain, org, allAgents);
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, dispatched, chain, snapshot: await this.getSnapshot() };
  }

  // Dispara publicação real no Instagram conectado no OpenBot (Feed, Carrossel, Stories, Reels ou Destaque) após aprovação do Ed!
  async dispatchInstagramPublishViaOpenBot(input: {
    chainId: string;
    publishTarget?: InstagramPublishTarget;
    highlightTitle?: string;
    caption?: string;
    mediaPaths?: string[];
    autoConfirmOwner?: boolean;
  }) {
    const allAgents = this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived);
    const org = this.readOrgState(allAgents);
    const chain = org.chains.find((c) => c.id === input.chainId);
    if (!chain || chain.stage !== 'aprovado_final') {
      throw new Error('Publicação bloqueada: a peça precisa estar 100% aprovada na cadeia.');
    }
    if (input.autoConfirmOwner) {
      chain.ownerConfirmed = true;
    }
    if (org.instagram?.requireOwnerApprovalBeforePublish !== false && !chain.ownerConfirmed) {
      throw new Error('Confirme sua aprovação antes de publicar no Instagram.');
    }
    const localBridge = this.readBridges().find((b) => b.nodeId === 'local');
    if (!localBridge?.online) {
      throw new Error('Bridge Local (PC de casa) está offline no momento. Verifique se o PC e o OpenBot estão ligados.');
    }

    const validTargets: InstagramPublishTarget[] = ['feed', 'carousel', 'stories', 'reels', 'highlight'];
    const target: InstagramPublishTarget =
      input.publishTarget && validTargets.includes(input.publishTarget) ? input.publishTarget : 'feed';
    const caption = String(input.caption || chain.deliverableText || chain.prompt).trim();
    const mediaPaths =
      Array.isArray(input.mediaPaths) && input.mediaPaths.length
        ? input.mediaPaths.map((s) => String(s).trim()).filter(Boolean)
        : (chain.mediaPreviews || []).map((m) => m.relativePath || m.name).filter(Boolean);

    const now = Date.now();
    chain.publishTarget = target;
    chain.highlightTitle = input.highlightTitle ? String(input.highlightTitle).trim().slice(0, 60) : '';
    chain.publishStatus = 'enfileirado_openbot';
    chain.publishDetail = `Ordem de publicação (${target.toUpperCase()}) enviada ao OpenBot no seu PC de casa.`;
    chain.updatedAt = now;

    this.enqueueBridgeCommand('local', 'instagram_publish_openbot', generateId('igpub'), {
      chainId: chain.id,
      title: chain.title,
      publishTarget: target,
      highlightTitle: chain.highlightTitle,
      caption,
      accountHandle: org.instagram?.accountHandle || '',
      mediaPaths,
      agentId: chain.executorId || chain.bossId || 'instagram-publicador',
    });

    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, mode: 'openbot_browser', publishTarget: target, chain, snapshot: await this.getSnapshot() };
  }

  async reportInstagramPublishResult(input: {
    chainId: string;
    ok: boolean;
    publishedUrl?: string | null;
    detail?: string;
  }) {
    const org = this.readOrgState();
    const chain = org.chains.find((c) => c.id === input.chainId);
    if (!chain) return { ok: false, error: 'Entrega não encontrada.' };
    const now = Date.now();
    chain.publishStatus = input.ok ? 'publicado' : 'erro';
    chain.publishedUrl = input.publishedUrl || null;
    chain.publishDetail = String(input.detail || (input.ok ? 'Publicado no Instagram via OpenBot.' : 'Erro ao publicar.')).slice(0, 320);
    chain.updatedAt = now;
    if (input.ok) {
      if (!org.instagram) org.instagram = defaultInstagramConfig();
      org.instagram.publishedCount = (org.instagram.publishedCount || 0) + 1;
      org.instagram.lastTestAt = now;
      org.instagram.lastTestStatus = 'conectado';
      org.instagram.lastTestDetail = input.publishedUrl
        ? `Última publicação confirmada no Instagram: ${input.publishedUrl}`
        : `Última publicação confirmada via OpenBot (${chain.publishTarget || 'feed'}).`;
    }
    this.persistOrgState();
    await this.broadcastSnapshot();
    return { ok: true, chain };
  }

  // Reunião do Conselho Supremo: Boss + CTOs debatem o Plano Master no núcleo central e disparam cadeias nas mini-colmeias!
  async runCouncilSession(input: { objective: string; hiveIds?: string[] }) {
    const objective = String(input.objective || '').trim();
    if (!objective) throw new Error('Informe o objetivo estratégico para a Reunião do Conselho.');

    const allAgents = this.readAllAgents().filter((a) => a.originKind === 'real' && !a.archived);
    const org = this.readOrgState(allAgents);
    const boss =
      allAgents.find((a) => org.profiles[a.id]?.rank === 'boss') ||
      allAgents.find((a) => a.isOrchestrator) ||
      allAgents[0];

    const requestedIds = Array.isArray(input.hiveIds) && input.hiveIds.length
      ? input.hiveIds
      : org.hives.filter((h) => h.id !== 'conselho').map((h) => h.id);
    const targetHives = org.hives.filter((h) => requestedIds.includes(h.id) && h.id !== 'conselho');
    if (!targetHives.length) throw new Error('Selecione ao menos uma mini-colmeia para o Plano Master.');

    const councilEvents: AgentCommEvent[] = [];
    const createdChains: ApprovalChainItem[] = [];

    // 1. Debate no Conselho Central (Boss <-> CTOs)
    const ctos = targetHives
      .map((h) => allAgents.find((a) => a.id === h.leaderAgentId))
      .filter((a): a is StoredAgent => Boolean(a));
    for (const cto of ctos) {
      const e = this.pushManualOrgComm(boss, cto, 'consulta', `[Reunião do Conselho] Alinhar Plano Master: ${objective.slice(0, 140)}`);
      if (e) councilEvents.push(e);
    }
    if (councilEvents.length) {
      this.broadcastUi({ type: 'comm_burst', events: councilEvents });
    }

    // 2. Cria uma cadeia de aprovação em cada mini-colmeia escolhida
    for (const hive of targetHives) {
      const res = await this.createApprovalChain({
        title: `[${hive.shortName}] ${objective.slice(0, 56)}`,
        prompt: `Frente ${hive.name} no Plano Master: ${objective}`,
        hiveId: hive.id,
        dispatchToOpenBot: hive.id === targetHives[0].id, // dispara 1 execução real coordenada no Boss/executor principal sem duplicar turnos
      });
      createdChains.push(res.chain);
    }

    return {
      ok: true,
      objective,
      chains: createdChains,
      events: councilEvents,
      snapshot: await this.getSnapshot(),
    };
  }

  async triggerTaskCorrection(taskId: string, correctorId?: string, note?: string) {
    const tasks = this.readTasks();
    const task = tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('Tarefa não encontrada.');

    const agents = this.readAllAgents().filter((a) => a.originKind === task.originKind && !this.isSourceReadOnly(a.source));
    const orchestrator = agents.find((a) => a.isOrchestrator) || agents[0];
    const corrector =
      (correctorId ? agents.find((a) => a.id === correctorId) : null) ||
      (task.correctorId ? agents.find((a) => a.id === task.correctorId) : null) ||
      agents.find((a) => a.isCorrector && a.id !== task.executorId);
    if (!corrector) throw new Error('Nenhum agente de correção disponível em origem liberada.');

    const now = Date.now();
    const detail = `Correção solicitada para ${corrector.name}; aguardando confirmação do OpenBot.`;
    this.liveTasks.set(taskId, {
      ...task,
      status: 'em_correcao',
      deliveryState: 'aceito_colmeia',
      deliveryDetail: detail,
      correctorId: corrector.id,
      correctorName: corrector.name,
      updatedAt: now,
    });
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        "UPDATE tasks SET status = 'em_correcao', delivery_state = 'aceito_colmeia', delivery_detail = ?, corrector_id = ?, corrector_name = ?, updated_at = ? WHERE id = ?",
        detail,
        corrector.id,
        corrector.name,
        now,
        taskId
      );
    });

    await this.recordMessage({
      fromAgentId: orchestrator?.id || task.orchestratorId,
      toAgentId: corrector.id,
      kind: 'correcao',
      summary: note?.trim() || `Revisão e correção solicitada para "${task.cleanPrompt.slice(0, 72)}".`,
    });

    this.enqueueBridgeCommand(corrector.source, 'trigger_correction', generateId('idem'), {
      taskId,
      correctorId: corrector.id,
      executorId: task.executorId,
      note: note?.trim() || '',
    });

    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async completeTask(taskId: string) {
    const tasks = this.readTasks();
    const task = tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('Tarefa não encontrada.');
    const now = Date.now();
    this.liveTasks.set(taskId, {
      ...task,
      status: 'concluida',
      deliveryState: 'concluido',
      deliveryDetail: 'Concluído manualmente pelo operador.',
      updatedAt: now,
    });
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        "UPDATE tasks SET status = 'concluida', delivery_state = 'concluido', delivery_detail = 'Concluído manualmente pelo operador.', updated_at = ? WHERE id = ?",
        now,
        taskId
      );
    });
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async updateTaskDeliveryState(
    taskId: string,
    deliveryState: DeliveryState,
    deliveryDetail: string,
    openbotDeliveryId?: string | null
  ) {
    const now = Date.now();
    const statusMap: Record<DeliveryState, StoredTask['status']> = {
      rascunho: 'roteada',
      aceito_colmeia: 'roteada',
      recebido_openbot: 'em_execucao',
      em_execucao: 'em_execucao',
      concluido: 'concluida',
      falha: 'erro',
    };
    const existing = this.readTasks().find((t) => t.id === taskId);
    if (existing) {
      this.liveTasks.set(taskId, {
        ...existing,
        deliveryState,
        deliveryDetail: deliveryDetail.slice(0, 260),
        status: statusMap[deliveryState],
        openbotDeliveryId: openbotDeliveryId || existing.openbotDeliveryId,
        updatedAt: now,
      });
    }
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `UPDATE tasks SET delivery_state = ?, delivery_detail = ?, status = ?,
          openbot_delivery_id = COALESCE(?, openbot_delivery_id), updated_at = ?
         WHERE id = ?`,
        deliveryState,
        deliveryDetail.slice(0, 260),
        statusMap[deliveryState],
        openbotDeliveryId || null,
        now,
        taskId
      );
    });
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async recordMessage(input: {
    fromAgentId: string;
    toAgentId: string;
    kind: StoredHiveMessage['kind'];
    summary: string;
    routingMeta?: string;
    idempotencyKey?: string;
    attachments?: Array<{
      id?: string;
      name: string;
      mimeType: string;
      previewKind?: string;
      previewUrl?: string | null;
      sizeBytes?: number;
    }>;
  }) {
    const agents = this.readAllAgents();
    const toAg = input.toAgentId === 'ALL' ? null : agents.find((a) => a.id === input.toAgentId);
    const isOwnerSender = input.fromAgentId === 'user:owner';
    const fromAg = isOwnerSender
      ? {
          id: 'user:owner',
          name: 'Você',
          cellIndex: 0,
          originKind: (toAg?.originKind || 'real') as OriginKind,
        }
      : agents.find((a) => a.id === input.fromAgentId);
    if (!fromAg) throw new Error('Agente remetente não encontrado.');
    if (toAg) this.assertWritableSource(toAg.source, 'Envio de mensagem direta');

    const rawText = input.summary.trim().slice(0, 1200);
    if (!rawText) throw new Error('Mensagem vazia.');
    const stripped = stripRoutingPreamble(rawText);
    const cleanSummary = stripped.cleanText;
    const routingMeta = input.routingMeta || stripped.routingMeta;

    const { compactTokens, rawTokensEst } = compactMessageTokens(cleanSummary);
    const idemKey = (input.idempotencyKey || generateId('msgidem')).trim();
    const existingMsg = this.safeSqlRead<{ id: string; delivery_state: string; delivery_detail: string }>(
      'SELECT id, delivery_state, delivery_detail FROM hive_messages WHERE idempotency_key = ?',
      idemKey
    );
    if (existingMsg.length > 0) {
      return {
        id: existingMsg[0].id,
        idempotentReplay: true,
        deliveryState: existingMsg[0].delivery_state as DeliveryState,
        deliveryDetail: existingMsg[0].delivery_detail,
        compactTokens,
        rawTokensEst,
        toName: toAg?.name || 'Toda a Colmeia',
      };
    }

    let deliveryState: DeliveryState = 'aceito_colmeia';
    let deliveryDetail = 'Na fila da Colmeia Office; aguardando confirmação oficial do OpenBot.';
    if (toAg) {
      const targetBridge = this.readBridges().find((b) => b.nodeId === toAg.source);
      if (toAg.originKind === 'real' && targetBridge?.capabilities.localScriptsApi && !toAg.localScriptsAuthorized) {
        deliveryState = 'falha';
        deliveryDetail = `Agente "${toAg.name}" não possui permissão em Local scripts (allowAutomation=false no OpenBot).`;
      } else if (!targetBridge?.online) {
        deliveryDetail = 'Na fila da Colmeia Office; aguardando sincronização do Bridge para envio ao OpenBot.';
      }
    } else {
      deliveryDetail = 'Registro interno de broadcast na Colmeia Office.';
    }

    const id = generateId('msg');
    const now = Date.now();
    const safeAttachments = Array.isArray(input.attachments)
      ? input.attachments
          .slice(0, 3)
          .filter((a) => a && typeof a.name === 'string' && (!a.previewUrl || String(a.previewUrl).startsWith('data:image/')))
          .map((a, idx) => ({
            id: a.id || `${id}-att-${idx}`,
            name: String(a.name).slice(0, 120),
            mimeType: String(a.mimeType || 'image/png').slice(0, 60),
            previewKind: a.previewKind === 'image' || String(a.mimeType || '').startsWith('image/') ? 'image' : 'file',
            previewUrl: a.previewUrl && String(a.previewUrl).length <= 280_000 ? String(a.previewUrl) : null,
            sizeBytes: Number(a.sizeBytes || 0),
          }))
      : [];

    const msgObj: StoredHiveMessage = {
      id,
      fromAgentId: fromAg.id,
      fromName: fromAg.name,
      toAgentId: toAg ? toAg.id : 'ALL',
      toName: toAg ? toAg.name : 'Toda a Colmeia',
      kind: input.kind,
      summary: rawText,
      cleanSummary,
      routingMeta,
      compactTokens,
      rawTokensEst,
      deliveryState,
      deliveryDetail,
      openbotDeliveryId: null,
      originKind: fromAg.originKind,
      createdAt: now,
    };
    this.liveMessages.push(msgObj);
    if (this.liveMessages.length > 80) this.liveMessages.shift();

    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT INTO hive_messages (
          id, idempotency_key, from_agent_id, from_name, to_agent_id, to_name, kind,
          summary, clean_summary, routing_meta, compact_tokens, raw_tokens_est,
          delivery_state, delivery_detail, openbot_delivery_id, origin_kind, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        id,
        idemKey,
        fromAg.id,
        fromAg.name,
        toAg ? toAg.id : 'ALL',
        toAg ? toAg.name : 'Toda a Colmeia',
        input.kind,
        rawText,
        cleanSummary,
        routingMeta,
        compactTokens,
        rawTokensEst,
        deliveryState,
        deliveryDetail,
        fromAg.originKind,
        now
      );
    });

    // Se o proprietário enviou anexo/print ou mensagem direta pelo chat, registra no histórico da conversa com prévia segura
    if (isOwnerSender && toAg && deliveryState !== 'falha') {
      const convItem: AgentConversationItem = {
        id: `conv-${id}`,
        agentId: toAg.id,
        source: toAg.source,
        threadId: 'colmeia-direct',
        author: 'user',
        cleanText: cleanSummary,
        rawText,
        hasRoutingPreamble: false,
        attachments: safeAttachments,
        originKind: toAg.originKind,
        createdAt: now,
      };
      this.liveDirectConversations.push(convItem);
      if (this.liveDirectConversations.length > 100) this.liveDirectConversations.shift();
      for (const att of safeAttachments) {
        this.liveDirectMaterials.unshift({
          id: att.id,
          agentId: toAg.id,
          source: toAg.source,
          name: att.name,
          mimeType: att.mimeType,
          previewKind: att.previewKind,
          sizeBytes: att.sizeBytes,
          previewUrl: att.previewUrl,
          relativePath: `chat/${att.name}`,
          originKind: toAg.originKind,
          createdAt: now,
        });
      }
      if (this.liveDirectMaterials.length > 60) this.liveDirectMaterials.length = 60;
      if (safeAttachments.length > 0) {
        this.trySqlWrite(() => {
          this.ctx.storage.sql.exec(
            `INSERT OR REPLACE INTO agent_conversations (
              id, agent_id, source, thread_id, author, clean_text, raw_text,
              has_routing_preamble, attachments_json, origin_kind, created_at
            ) VALUES (?, ?, ?, 'colmeia-direct', 'user', ?, ?, 0, ?, ?, ?)`,
            `conv-${id}`,
            toAg.id,
            toAg.source,
            cleanSummary,
            rawText,
            JSON.stringify(safeAttachments),
            toAg.originKind,
            now
          );
          for (const att of safeAttachments) {
            this.ctx.storage.sql.exec(
              `INSERT OR REPLACE INTO agent_materials (
                id, agent_id, source, name, mime_type, preview_kind, size_bytes, preview_url, relative_path, origin_kind, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              att.id,
              toAg.id,
              toAg.source,
              att.name,
              att.mimeType,
              att.previewKind,
              att.sizeBytes,
              att.previewUrl,
              `chat/${att.name}`,
              toAg.originKind,
              now
            );
          }
        });
      }
    }

    if (toAg) {
      this.broadcastUi({
        type: 'beam',
        fromCell: fromAg.cellIndex,
        toCell: toAg.cellIndex,
        kind: input.kind,
        label: `${fromAg.name} → ${toAg.name}`,
      });
      if (deliveryState !== 'falha') {
        this.enqueueBridgeCommand(toAg.source, 'agent_message', idemKey, {
          messageId: id,
          idempotencyKey: idemKey,
          fromAgentId: fromAg.id,
          fromName: fromAg.name,
          toAgentId: toAg.id,
          toName: toAg.name,
          kind: input.kind,
          summary: cleanSummary,
        });
      }
    } else {
      for (const a of agents.filter((x) => x.originKind === fromAg.originKind).slice(0, 12)) {
        if (a.id !== fromAg.id) {
          this.broadcastUi({
            type: 'beam',
            fromCell: fromAg.cellIndex,
            toCell: a.cellIndex,
            kind: 'broadcast',
            label: `${fromAg.name} → ${a.name}`,
          });
        }
      }
    }

    await this.broadcastSnapshot();
    return {
      id,
      idempotencyKey: idemKey,
      deliveryState,
      deliveryDetail,
      compactTokens,
      rawTokensEst,
      toName: toAg?.name || 'Toda a Colmeia',
    };
  }

  private enqueueBridgeCommand(
    targetNode: 'local' | 'vps',
    kind: BridgeCommand['kind'],
    idempotencyKey: string,
    payload: Record<string, unknown>
  ) {
    if (this.isSourceReadOnly(targetNode)) return;
    const now = Date.now();
    const cmd: BridgeCommand = {
      id: generateId('cmd'),
      idempotencyKey,
      targetNode,
      kind,
      payload,
      status: 'pendente',
      createdAt: now,
      updatedAt: now,
    };
    this.liveCommands.set(cmd.id, cmd);
    if (this.liveCommands.size > 120) {
      const oldest = this.liveCommands.keys().next().value;
      if (oldest) this.liveCommands.delete(oldest);
    }
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT INTO bridge_commands (id, idempotency_key, target_node, kind, payload_json, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'pendente', ?, ?)`,
        cmd.id,
        cmd.idempotencyKey,
        cmd.targetNode,
        cmd.kind,
        JSON.stringify(cmd.payload),
        now,
        now
      );
    });
    this.pushCommandToBridge(cmd);
  }

  // ---------- Sincronização com Bridges (Local e VPS) — Espelho em RAM + SQLite apenas sob mudança real ----------
  async syncFromBridge(
    nodeId: 'local' | 'vps',
    body: {
      heartbeat?: boolean;
      stateHash?: string;
      hostName?: string;
      openbotActive?: boolean;
      version?: string;
      capabilities?: Partial<BridgeCapabilities>;
      agents?: Array<{
        id: string;
        externalId?: string;
        name: string;
        role?: string;
        provider?: string;
        model?: string;
        effort?: string;
        status?: string;
        activitySource?: string;
        task?: string;
        isCorrector?: boolean;
        localScriptsAuthorized?: boolean;
        configuredAccountId?: string | null;
        turnAccountId?: string | null;
        measuredTokensIn?: number;
        measuredTokensOut?: number;
        measuredCostUsd?: number;
      }>;
      accounts?: Array<{
        id: string;
        externalId?: string;
        label?: string;
        identityLabel?: string;
        identityEmail?: string | null;
        identitySource?: string;
        provider?: string;
        status?: string;
        quotaPct?: number;
      }>;
      conversations?: Array<{
        id: string;
        agentId: string;
        threadId?: string;
        author: string;
        text: string;
        attachments?: AgentConversationItem['attachments'];
        createdAt: number;
      }>;
      queueItems?: Array<{
        id: string;
        agentId: string;
        status: string;
        queueOrder?: number;
        summary: string;
        turnId?: string | null;
        error?: string | null;
        createdAt: number;
      }>;
      materials?: Array<{
        id: string;
        agentId: string;
        name: string;
        mimeType?: string;
        previewKind?: string;
        sizeBytes?: number;
        previewUrl?: string | null;
        relativePath?: string;
        createdAt: number;
      }>;
      agentComms?: Array<{
        id: string;
        fromAgentId: string;
        fromName?: string;
        toAgentId: string;
        toName?: string;
        kind?: string;
        summary?: string;
        replyToId?: string | null;
        confirmedByOpenBot?: boolean;
        createdAt: number;
      }>;
      finopsTelemetry?: Partial<Record<ProviderKind, ProviderQuotaTelemetry>>;
    }
  ) {
    const now = Date.now();
    const readPendingCmds = () => {
      if (this.isSourceReadOnly(nodeId)) return [];
      const byId = new Map<string, BridgeCommand>();
      for (const r of this.safeSqlRead<Record<string, SqlStorageValue>>(
        "SELECT * FROM bridge_commands WHERE target_node = ? AND status = 'pendente' ORDER BY created_at ASC LIMIT 20",
        nodeId
      )) {
        const id = String(r.id);
        byId.set(id, {
          id,
          idempotencyKey: String(r.idempotency_key || id),
          targetNode: nodeId,
          kind: String(r.kind) as BridgeCommand['kind'],
          payload: JSON.parse(String(r.payload_json)),
          status: 'entregue' as const,
          createdAt: Number(r.created_at),
          updatedAt: now,
        });
      }
      for (const cmd of this.liveCommands.values()) {
        if (cmd.targetNode === nodeId && cmd.status === 'pendente') {
          const delivered: BridgeCommand = { ...cmd, status: 'entregue', updatedAt: now };
          this.liveCommands.set(cmd.id, delivered);
          byId.set(cmd.id, delivered);
        }
      }
      const cmds = [...byId.values()].slice(0, 20);
      for (const cmd of cmds) {
        this.trySqlWrite(() => {
          this.ctx.storage.sql.exec("UPDATE bridge_commands SET status = 'entregue', updated_at = ? WHERE id = ?", now, cmd.id);
        });
      }
      return cmds;
    };

    // Heartbeat leve: 0 linhas escritas no SQLite! Se a RAM foi reciclada, pede full sync imediato ao Bridge.
    if (body.heartbeat) {
      const hasLiveForNode = [...this.liveAgents.values()].some((a) => a.originKind === 'real' && a.source === nodeId);
      if (!hasLiveForNode) {
        return { ok: true, heartbeat: true, needFullSync: true, synced: 0, commands: readPendingCmds() };
      }
      const prevBridge = this.readBridges().find((b) => b.nodeId === nodeId)!;
      this.liveBridges.set(nodeId, {
        ...prevBridge,
        online: true,
        openbotActive: body.openbotActive !== false,
        hostName: body.hostName?.trim() || prevBridge.hostName,
        lastSeenAt: now,
      });
      return { ok: true, heartbeat: true, needFullSync: false, synced: prevBridge.syncedAgents, commands: readPendingCmds() };
    }

    const incomingAgents = Array.isArray(body.agents) ? body.agents.slice(0, 80) : [];
    const existingAll = this.readAllAgents();
    const byId = new Map(existingAll.map((a) => [a.id, a]));
    const bySourceExt = new Map(
      existingAll.filter((a) => a.originKind === 'real').map((a) => [`${a.source}:${a.externalId}`, a])
    );

    const normalizeProvider = (p?: string): ProviderKind => {
      if (!p) return 'codex';
      if (/claude|anthropic/i.test(p)) return 'claude';
      if (/gemini|antigravity|google/i.test(p)) return 'gemini';
      return 'codex';
    };
    const normalizeEffort = (e?: string): EffortLevel =>
      e === 'low' || e === 'medium' || e === 'high' || e === 'max' ? e : 'medium';
    const normalizeStatus = (s?: string): AgentStatus =>
      s === 'trabalhando' ||
      s === 'em_andamento' ||
      s === 'pensando' ||
      s === 'preparando_resposta' ||
      s === 'respondeu' ||
      s === 'esperando' ||
      s === 'ocioso' ||
      s === 'terminou' ||
      s === 'corrigindo' ||
      s === 'offline'
        ? s
        : 'ocioso';

    const overrideMap = new Map<string, number>();
    for (const r of this.safeSqlRead<{ id: string; archive_override: number }>('SELECT id, archive_override FROM agents')) {
      overrideMap.set(r.id, Number(r.archive_override || 0));
    }

    // Atualiza espelho em RAM de agentes (sempre funciona mesmo se SQLite free tier atingiu cota diária!)
    const seenIds = new Set<string>();
    const hasJuniorIncoming = nodeId === 'local' && incomingAgents.some((a) => /^j[uú]nior\b/i.test(String(a?.name || '').trim()));
    const hasExistingRealOrch = this.manualOrchestratorSelected
      ? existingAll.some((a) => a.originKind === 'real' && a.isOrchestrator)
      : !hasJuniorIncoming && existingAll.some((a) => a.originKind === 'real' && a.isOrchestrator);
    let assignedOrch = hasExistingRealOrch;
    let nextActiveCell = 1;
    const usedCells = new Set<number>([0]);
    for (const a of existingAll) {
      if (a.originKind === 'real' && !a.archived && a.cellIndex > 0) usedCells.add(a.cellIndex);
    }
    const allocCell = () => {
      while (usedCells.has(nextActiveCell) && nextActiveCell < MAX_HIVE_CELLS - 1) nextActiveCell++;
      const c = nextActiveCell;
      usedCells.add(c);
      return c;
    };

    const syncedLiveAgents: StoredAgent[] = [];
    for (const ag of incomingAgents) {
      if (!ag?.id || !ag?.name) continue;
      const extId = ag.externalId || ag.id;
      const stableId = nodeId === 'local' ? ag.id : ag.id.startsWith('vps:') ? ag.id : `vps:${extId}`;
      seenIds.add(stableId);

      const prev = byId.get(stableId) || bySourceExt.get(`${nodeId}:${extId}`);
      const prov = normalizeProvider(ag.provider);
      const eff = normalizeEffort(ag.effort);
      const st = normalizeStatus(ag.status);
      const isCorr = Boolean(ag.isCorrector || /revis|qa|seguran|audit|corrig/i.test(`${ag.name} ${ag.role || ''}`));
      const cfgAcc = ag.configuredAccountId || `${prov}:default`;
      const turnAcc = ag.turnAccountId || null;
      const roleText = ag.role?.trim() || prev?.role || `Agente OpenBot (${nodeId.toUpperCase()})`;
      const cls = classifyAgentWorkspaceScope(ag.name.trim(), roleText);
      const learning = getRoleLearningProfile(ag.name.trim(), roleText);
      const activitySrc = ag.activitySource || `OpenBot ${nodeId.toUpperCase()}`;

      let isOrch = this.manualOrchestratorSelected ? Boolean(prev?.isOrchestrator) : hasJuniorIncoming ? false : Boolean(prev?.isOrchestrator);
      if (!assignedOrch && nodeId === 'local' && (/^j[uú]nior\b/i.test(ag.name.trim()) || (!hasJuniorIncoming && /orquestrador/i.test(`${ag.name} ${roleText}`)))) {
        isOrch = true;
        assignedOrch = true;
      }
      const hasOverride = prev ? (overrideMap.get(prev.id) || 0) === 1 : false;
      const archived = isOrch ? false : hasOverride ? Boolean(prev?.archived) : cls.archivedByDefault;
      const archiveReason = archived ? (hasOverride ? prev?.archiveReason || cls.archiveReason : cls.archiveReason) : null;
      const cellIndex = isOrch ? 0 : prev && prev.cellIndex > 0 ? prev.cellIndex : allocCell();

      const liveAg: StoredAgent = {
        id: prev?.id || stableId,
        externalId: extId,
        originKind: 'real',
        name: ag.name.trim(),
        role: roleText,
        source: nodeId,
        provider: prov,
        model: ag.model?.trim() || prev?.model || 'gpt-6-luna',
        effort: eff,
        accountId: cfgAcc,
        configuredAccountId: cfgAcc,
        turnAccountId: turnAcc,
        status: st,
        task: ag.task?.trim() || prev?.task || 'Sincronizado via OpenBot',
        cellIndex,
        emphasis: isOrch ? 'foco' : prev?.emphasis || 'normal',
        paletteIdx: prev ? prev.paletteIdx : cellIndex % 7,
        customAccent: isOrch ? '#f5b74f' : prev?.customAccent || null,
        isOrchestrator: isOrch,
        isCorrector: isCorr || Boolean(prev?.isCorrector),
        localScriptsAuthorized: Boolean(ag.localScriptsAuthorized),
        online: true,
        lastSeenAt: now,
        subagents: prev?.subagents || 0,
        tokensUsed: prev?.tokensUsed || 0,
        tokensSaved: prev?.tokensSaved || 0,
        measuredTokensIn: Number(ag.measuredTokensIn || 0),
        measuredTokensOut: Number(ag.measuredTokensOut || 0),
        measuredCostUsd: Number(ag.measuredCostUsd || 0),
        pinned: isOrch || Boolean(prev?.pinned),
        archived,
        archiveReason,
        mixedRole: cls.mixedRole,
        mixedRoleReason: cls.mixedRoleReason,
        mixedRoleDecision: prev?.mixedRoleDecision || 'pending',
        roleArea: learning.area,
        roleBaseSkills: learning.baseSkills,
        activitySource: activitySrc,
        installedUpgrades: prev?.installedUpgrades || [],
        updatedAt: now,
      };
      this.liveAgents.set(liveAg.id, liveAg);
      syncedLiveAgents.push(liveAg);
    }

    // Compacta cellIndex dos agentes ativos em RAM (mantendo orquestrador em 0 sem lacunas)
    const activeLocal = [...this.liveAgents.values()]
      .filter((a) => a.originKind === 'real' && !a.archived)
      .sort((a, b) => (a.isOrchestrator !== b.isOrchestrator ? (a.isOrchestrator ? -1 : 1) : a.cellIndex - b.cellIndex));
    let ci = 1;
    for (const a of activeLocal) {
      if (a.isOrchestrator) a.cellIndex = 0;
      else a.cellIndex = Math.min(MAX_HIVE_CELLS - 1, ci++);
    }

    // Marca agentes reais ausentes desta leitura como offline em RAM (preserva agentes gerenciados pela Colmeia Office enquanto o Bridge estiver ativo)
    for (const [id, prev] of this.liveAgents.entries()) {
      if (prev.originKind === 'real' && prev.source === nodeId && !seenIds.has(id)) {
        const isColmeiaManaged =
          prev.externalId === prev.id && /Colmeia Office/i.test(prev.activitySource || '');
        if (isColmeiaManaged) {
          prev.online = true;
          if (prev.status === 'offline') prev.status = 'ocioso';
          prev.lastSeenAt = now;
        } else {
          prev.online = false;
          prev.status = 'offline';
        }
      }
    }

    // Contas em RAM
    if (Array.isArray(body.accounts) && body.accounts.length > 0) {
      for (const acc of body.accounts) {
        if (!acc?.id) continue;
        const prov = normalizeProvider(acc.provider);
        const existing = this.liveAccounts.get(acc.id);
        this.liveAccounts.set(acc.id, {
          id: acc.id,
          label: existing?.label || acc.label?.trim() || `${prov.toUpperCase()} (${acc.externalId || acc.id})`,
          identityLabel: acc.identityLabel || acc.label || acc.id,
          identityEmail: acc.identityEmail ?? null,
          identitySource: acc.identitySource || `OpenBot ${nodeId.toUpperCase()}`,
          originKind: 'real',
          externalId: acc.externalId || acc.id,
          provider: prov,
          location: nodeId,
          status: 'ativa',
          activeTasks: 0,
          quotaPct: typeof acc.quotaPct === 'number' ? acc.quotaPct : 95,
        });
      }
    }

    // Espelhos de alta frequência (Conversas, Fila, Materiais, Comunicações) ficam 100% em RAM -> 0 escritas SQLite!
    if (Array.isArray(body.conversations)) {
      const list: AgentConversationItem[] = [];
      for (const c of body.conversations.slice(0, 140)) {
        if (!c?.id || !c?.agentId) continue;
        const stripped = stripRoutingPreamble(c.text || '');
        list.push({
          id: c.id,
          agentId: c.agentId,
          source: nodeId,
          threadId: c.threadId || '',
          author: (['user', 'assistant', 'agent', 'system'].includes(c.author) ? c.author : 'assistant') as AgentConversationItem['author'],
          cleanText: stripped.cleanText,
          rawText: String(c.text || ''),
          hasRoutingPreamble: stripped.hadPreamble,
          attachments: Array.isArray(c.attachments) ? c.attachments : [],
          originKind: 'real',
          createdAt: Number(c.createdAt || now),
        });
      }
      this.liveConversations.set(nodeId, list);
    }

    if (Array.isArray(body.queueItems)) {
      const list: AgentQueueItem[] = [];
      for (const q of body.queueItems.slice(0, 100)) {
        if (!q?.id || !q?.agentId) continue;
        list.push({
          id: q.id,
          agentId: q.agentId,
          source: nodeId,
          status: q.status || 'queued',
          queueOrder: Number(q.queueOrder || 0),
          summary: stripRoutingPreamble(q.summary || '').cleanText.slice(0, 200),
          turnId: q.turnId || null,
          error: q.error || null,
          originKind: 'real',
          createdAt: Number(q.createdAt || now),
        });
      }
      this.liveQueue.set(nodeId, list);
    }

    if (Array.isArray(body.materials)) {
      const list: AgentMaterialItem[] = [];
      for (const m of body.materials.slice(0, 120)) {
        if (!m?.id || !m?.agentId || !m?.name) continue;
        list.push({
          id: m.id,
          agentId: m.agentId,
          source: nodeId,
          name: m.name,
          mimeType: m.mimeType || 'application/octet-stream',
          previewKind: m.previewKind || 'file',
          sizeBytes: Number(m.sizeBytes || 0),
          previewUrl: m.previewUrl || null,
          relativePath: m.relativePath || '',
          originKind: 'real',
          createdAt: Number(m.createdAt || now),
        });
      }
      this.liveMaterials.set(nodeId, list);
    }

    if (Array.isArray(body.agentComms)) {
      const list: AgentCommEvent[] = [];
      for (const cm of body.agentComms.slice(0, 80)) {
        if (!cm?.id || !cm?.fromAgentId || !cm?.toAgentId || cm.fromAgentId === cm.toAgentId) continue;
        if (cm.confirmedByOpenBot === false) continue;
        const kind = cm.kind === 'delegacao' || cm.kind === 'resposta' ? cm.kind : 'consulta';
        list.push({
          id: cm.id,
          source: nodeId,
          fromAgentId: cm.fromAgentId,
          fromName: cm.fromName || cm.fromAgentId,
          toAgentId: cm.toAgentId,
          toName: cm.toName || cm.toAgentId,
          kind,
          summary: stripRoutingPreamble(cm.summary || '').cleanText.slice(0, 220),
          replyToId: cm.replyToId || null,
          confirmedByOpenBot: true,
          originKind: 'real',
          createdAt: Number(cm.createdAt || now),
        });
      }
      this.liveComms.set(nodeId, list);
    }

    const baseCaps = nodeId === 'vps' ? DEFAULT_CAPABILITIES_VPS : DEFAULT_CAPABILITIES_LOCAL;
    const mergedCaps: BridgeCapabilities = { ...baseCaps, ...(body.capabilities || {}) };
    const prevBridge = this.readBridges().find((b) => b.nodeId === nodeId);
    this.liveBridges.set(nodeId, {
      nodeId,
      label: prevBridge?.label || (nodeId === 'local' ? 'OpenBot Local (PC)' : 'OpenBot VPS (Acompanhamento)'),
      online: true,
      openbotActive: body.openbotActive !== false,
      readOnlyMonitor: nodeId === 'vps' ? (prevBridge ? prevBridge.readOnlyMonitor : true) : Boolean(prevBridge?.readOnlyMonitor),
      hostName: body.hostName?.trim() || (nodeId === 'local' ? 'PC Local' : 'OpenBot VPS'),
      syncedAgents: incomingAgents.length,
      lastSeenAt: now,
      version: body.version || '2.1.0',
      capabilities: mergedCaps,
    });

    // Espelho 100% em RAM no Durable Object (0 escritas SQLite por sync -> nunca estoura o free tier do Cloudflare!)
    // O openbot.db local/VPS é a fonte da verdade persistente e ressincroniza automaticamente via needFullSync.
    if (body.finopsTelemetry && typeof body.finopsTelemetry === 'object') {
      const org = this.readOrgState();
      org.finopsTelemetry = {
        ...(org.finopsTelemetry || {}),
        ...body.finopsTelemetry,
      };
    }
    this.lastBridgeHash.set(nodeId, body.stateHash || String(now));

    const pendingCommands = readPendingCmds();
    await this.broadcastSnapshot();
    return { ok: true, synced: incomingAgents.length, commands: pendingCommands };
  }

  // Recibo do Bridge: NUNCA promove para recebido_openbot sem confirmação oficial (openbotDeliveryId)!
  async ackBridgeCommand(
    commandId: string,
    status: 'executado' | 'erro' | 'spool',
    detail?: string,
    extra?: { taskId?: string; messageId?: string; deliveryState?: DeliveryState; openbotDeliveryId?: string | null }
  ) {
    const now = Date.now();
    const cmdStatus = status === 'erro' ? 'erro' : 'executado';
    const memCmd = this.liveCommands.get(commandId);
    if (memCmd) this.liveCommands.set(commandId, { ...memCmd, status: cmdStatus, updatedAt: now });
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec('UPDATE bridge_commands SET status = ?, updated_at = ? WHERE id = ?', cmdStatus, now, commandId);
    });

    const row = this.safeSqlRead<{ payload_json: string }>('SELECT payload_json FROM bridge_commands WHERE id = ?', commandId)[0];
    let taskId = extra?.taskId || (typeof memCmd?.payload?.taskId === 'string' ? memCmd.payload.taskId : undefined);
    let messageId = extra?.messageId || (typeof memCmd?.payload?.messageId === 'string' ? memCmd.payload.messageId : undefined);
    if (row) {
      try {
        const p = JSON.parse(row.payload_json);
        if (!taskId && typeof p.taskId === 'string') taskId = p.taskId;
        if (!messageId && typeof p.messageId === 'string') messageId = p.messageId;
      } catch {
        // ignora
      }
    }

    let nextDelivery: DeliveryState = 'aceito_colmeia';
    let nextDetail = detail || 'Recebido pelo Bridge.';

    if (status === 'erro' || extra?.deliveryState === 'falha') {
      nextDelivery = 'falha';
      nextDetail = detail || 'Falha reportada pelo conector ao tentar entregar no OpenBot.';
    } else if (extra?.openbotDeliveryId && extra.deliveryState) {
      nextDelivery = extra.deliveryState;
    } else if (status === 'spool') {
      // Regra explícita: recibo de spool/arquivo NÃO prova recebimento pelo OpenBot!
      nextDelivery = 'aceito_colmeia';
      nextDetail =
        detail ||
        'Gravado no spool local do Bridge; o OpenBot ainda não confirmou recebimento via API oficial (Local scripts).';
    }

    if (taskId) {
      await this.updateTaskDeliveryState(taskId, nextDelivery, nextDetail, extra?.openbotDeliveryId || null);
    }
    if (messageId) {
      const mIdx = this.liveMessages.findIndex((m) => m.id === messageId);
      if (mIdx >= 0) {
        this.liveMessages[mIdx] = {
          ...this.liveMessages[mIdx],
          deliveryState: nextDelivery,
          deliveryDetail: nextDetail,
          openbotDeliveryId: extra?.openbotDeliveryId || this.liveMessages[mIdx].openbotDeliveryId,
        };
      }
      this.trySqlWrite(() => {
        this.ctx.storage.sql.exec(
          'UPDATE hive_messages SET delivery_state = ?, delivery_detail = ?, openbot_delivery_id = COALESCE(?, openbot_delivery_id) WHERE id = ?',
          nextDelivery,
          nextDetail,
          extra?.openbotDeliveryId || null,
          messageId
        );
      });
      await this.broadcastSnapshot();
    }
    return { ok: true };
  }

  // ---------- Arquivamento e Decisão de Função Mista (preserva agentes e históricos no OpenBot) ----------
  async setAgentArchiveState(
    agentId: string,
    input: { archived: boolean; decision?: 'keep' | 'archive'; reason?: string }
  ) {
    const agents = this.readAllAgents();
    const target = agents.find((a) => a.id === agentId);
    if (!target) throw new Error('Agente não encontrado.');
    if (input.archived && target.isOrchestrator) {
      throw new Error('Transfira a coroa de Orquestrador para outro agente antes de arquivar o responsável atual.');
    }

    const now = Date.now();
    const archivedVal = input.archived ? 1 : 0;
    const decision = input.decision || (input.archived ? 'archive' : 'keep');
    const reason = input.archived
      ? input.reason?.trim() || target.archiveReason || 'Arquivado manualmente da vista principal (preservado no OpenBot)'
      : null;

    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `UPDATE agents SET
          archived = ?,
          archive_reason = ?,
          archive_override = 1,
          mixed_role_decision = ?,
          updated_at = ?
         WHERE id = ?`,
        archivedVal,
        reason,
        decision,
        now,
        target.id
      );
      this.compactActiveCells(target.originKind);
    });
    if (this.liveAgents.has(target.id)) {
      const la = this.liveAgents.get(target.id)!;
      la.archived = Boolean(input.archived);
      la.archiveReason = reason;
      la.mixedRoleDecision = decision;
    }
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  // ---------- Recompensa por Entregas Boas, Upgrades 3D do Quarto e Aprendizado Separado ----------
  async recordDeliveryReview(input: {
    deliveryId?: string;
    agentId: string;
    taskId?: string | null;
    title: string;
    qualityScore: number;
    speedVsDeadline?: 'adiantado' | 'no_prazo' | 'atrasado';
    reworkAvoided?: boolean;
    reworkNote?: string;
    firstPassApproved?: boolean;
    reviewerNote?: string;
    lessonSummary?: string;
    agentAutoChoiceItemId?: string | null;
  }) {
    const agents = this.readAllAgents();
    const target = agents.find((a) => a.id === input.agentId);
    if (!target) throw new Error('Agente não encontrado para registrar revisão.');

    const now = Date.now();
    const deliveryId = (input.deliveryId || generateId('deliv')).trim();
    const speed =
      input.speedVsDeadline === 'adiantado' || input.speedVsDeadline === 'atrasado' ? input.speedVsDeadline : 'no_prazo';
    const qualityScore = Math.max(0, Math.min(100, Math.round(Number(input.qualityScore || 0))));
    const reworkAvoided = Boolean(input.reworkAvoided);
    const firstPassApproved = Boolean(input.firstPassApproved);
    const evalRes = evaluateDeliveryReview({
      qualityScore,
      speedVsDeadline: speed,
      reworkAvoided,
      firstPassApproved,
    });

    // Idempotência por deliveryId (RAM + SQLite): nunca duplica revisão nem celebração para a mesma entrega!
    const existingReview = this.readDeliveryReviews().find((r) => r.id === deliveryId);
    if (existingReview) {
      const snap = await this.getSnapshot();
      return {
        review: existingReview,
        duplicate: true,
        celebrationEligible: evalRes.celebrationEligible && !existingReview.celebrated,
        upgradeOffer: snap.pendingUpgradeOffers.find((o) => o.deliveryId === deliveryId) || null,
        skillSuggestion: snap.skillSuggestions.find((s) => s.deliveryId === deliveryId) || null,
        snapshot: snap,
      };
    }

    const reviewObj: DeliveryReviewItem = {
      id: deliveryId,
      agentId: target.id,
      taskId: input.taskId || null,
      title: input.title.trim().slice(0, 140),
      qualityScore,
      speedVsDeadline: speed,
      reworkAvoided,
      reworkNote: (input.reworkNote || '').trim().slice(0, 220),
      firstPassApproved,
      reviewerNote: (input.reviewerNote || '').trim().slice(0, 240),
      celebrated: false,
      badgeLabel: evalRes.badgeLabel,
      createdAt: now,
    };
    this.liveReviews.set(deliveryId, reviewObj);

    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT INTO delivery_reviews (
          id, agent_id, task_id, title, quality_score, speed_vs_deadline,
          rework_avoided, rework_note, first_pass_approved, reviewer_note, celebrated, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        deliveryId,
        target.id,
        reviewObj.taskId,
        reviewObj.title,
        qualityScore,
        speed,
        reworkAvoided ? 1 : 0,
        reviewObj.reworkNote,
        firstPassApproved ? 1 : 0,
        reviewObj.reviewerNote,
        now
      );
    });

    // Registra evento no fluxo do agente
    this.pushFlowEvent({
      id: generateId('flow'),
      agentId: target.id,
      kind: 'entrega',
      stateBucket: 'concluido',
      title: `Entrega revisada: ${input.title.trim().slice(0, 90)}`,
      detail: `Qualidade ${qualityScore}/100 · Prazo: ${speed.replace('_', ' ')}${reworkAvoided ? ' · Reduziu retrabalho' : ''}${firstPassApproved ? ' · Aprovada de primeira' : ''}`,
      sourceLabel: 'Revisão de entrega · Colmeia Office',
      createdAt: now,
    });

    // 1. Decoração / Upgrade do quarto (3 opções do catálogo — NUNCA altera skills nem permissões no OpenBot!)
    let createdOfferId: string | null = null;
    if (evalRes.qualifiedForUpgrade) {
      const options = pickThreeUpgradeOptions(target.installedUpgrades);
      if (options.length > 0) {
        const offerId = generateId('upoffer');
        createdOfferId = offerId;
        const autoItem = input.agentAutoChoiceItemId
          ? options.find((o) => o.id === input.agentAutoChoiceItemId) || null
          : null;

        if (autoItem) {
          const offerObj: PendingUpgradeOffer = {
            id: offerId,
            agentId: target.id,
            deliveryId,
            deliveryTitle: input.title.trim().slice(0, 120),
            options,
            status: 'aplicado',
            chosenItemId: autoItem.id,
            chosenBy: 'agent',
            createdAt: now,
            resolvedAt: now,
          };
          this.livePendingOffers.set(offerId, offerObj);
          const upgObj: RoomUpgradeRecord = {
            id: generateId('upg'),
            agentId: target.id,
            itemId: autoItem.id,
            itemName: autoItem.name,
            category: autoItem.category,
            chosenBy: 'agent',
            deliveryId,
            installedAt: now,
          };
          this.liveRoomUpgrades.unshift(upgObj);
          this.trySqlWrite(() => {
            this.ctx.storage.sql.exec(
              `INSERT INTO pending_upgrade_offers (
                id, agent_id, delivery_id, delivery_title, options_json, status, chosen_item_id, chosen_by, created_at, resolved_at
              ) VALUES (?, ?, ?, ?, ?, 'aplicado', ?, 'agent', ?, ?)`,
              offerId,
              target.id,
              deliveryId,
              offerObj.deliveryTitle,
              JSON.stringify(options.map((o) => o.id)),
              autoItem.id,
              now,
              now
            );
            this.ctx.storage.sql.exec(
              `INSERT INTO agent_room_upgrades (id, agent_id, item_id, item_name, category, chosen_by, delivery_id, installed_at)
               VALUES (?, ?, ?, ?, ?, 'agent', ?, ?)`,
              upgObj.id,
              target.id,
              autoItem.id,
              autoItem.name,
              autoItem.category,
              deliveryId,
              now
            );
          });
        } else {
          const offerObj: PendingUpgradeOffer = {
            id: offerId,
            agentId: target.id,
            deliveryId,
            deliveryTitle: input.title.trim().slice(0, 120),
            options,
            status: 'pendente',
            chosenItemId: null,
            chosenBy: null,
            createdAt: now,
            resolvedAt: null,
          };
          this.livePendingOffers.set(offerId, offerObj);
          this.trySqlWrite(() => {
            this.ctx.storage.sql.exec(
              `INSERT INTO pending_upgrade_offers (
                id, agent_id, delivery_id, delivery_title, options_json, status, chosen_item_id, chosen_by, created_at, resolved_at
              ) VALUES (?, ?, ?, ?, ?, 'pendente', NULL, NULL, ?, NULL)`,
              offerId,
              target.id,
              deliveryId,
              offerObj.deliveryTitle,
              JSON.stringify(options.map((o) => o.id)),
              now
            );
          });
          this.pushFlowEvent({
            id: generateId('flow'),
            agentId: target.id,
            kind: 'acao_usuario',
            stateBucket: 'espera_acao',
            title: 'Upgrade do quarto aguardando sua escolha',
            detail: `Escolha 1 entre 3 opções (${options.map((o) => o.shortLabel).join(', ')}) na ficha ou em Evolução.`,
            sourceLabel: 'Recompensa visual · Colmeia Office',
            createdAt: now + 1,
          });
        }
      }
    }

    // 2. Aprendizado SEPARADO da decoração: lição pós-revisão + sugestão PENDENTE de próxima skill
    const lessonText =
      input.lessonSummary?.trim() ||
      (reworkAvoided && input.reworkNote?.trim()
        ? input.reworkNote.trim()
        : input.reviewerNote?.trim() ||
          `Entrega "${input.title.trim()}" avaliada com qualidade ${qualityScore}/100. Padrão consolidado para próximas tarefas.`);
    const lessonObj: AgentLessonItem = {
      id: generateId('les'),
      agentId: target.id,
      deliveryId,
      title: `Lição · ${input.title.trim().slice(0, 80)}`,
      summary: lessonText.slice(0, 320),
      sourceLabel: `Revisão da entrega (${evalRes.badgeLabel})`,
      createdAt: now,
    };
    this.liveLessons.unshift(lessonObj);
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT INTO agent_lessons (id, agent_id, delivery_id, title, summary, source_label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        lessonObj.id,
        target.id,
        deliveryId,
        lessonObj.title,
        lessonObj.summary,
        lessonObj.sourceLabel,
        now
      );
    });

    let createdSuggestionId: string | null = null;
    if (evalRes.qualifiedForUpgrade) {
      const profile = getRoleLearningProfile(target.name, target.role);
      const existingNames = new Set(
        this.readSkillSuggestions()
          .filter((s) => s.agentId === target.id)
          .map((s) => s.skillName.toLowerCase())
      );
      const nextSkill =
        profile.nextSkillPool.find((s) => !existingNames.has(s.skillName.toLowerCase())) || profile.nextSkillPool[0];
      if (nextSkill) {
        createdSuggestionId = generateId('sksug');
        const sugObj: SkillSuggestionItem = {
          id: createdSuggestionId,
          agentId: target.id,
          deliveryId,
          skillName: nextSkill.skillName,
          category: nextSkill.category,
          reason: `${nextSkill.reason} (Baseado em "${input.title.trim().slice(0, 60)}" · Qualidade ${qualityScore}/100)`,
          sourceLabel: nextSkill.sourceLabel,
          status: 'pendente',
          createdAt: now,
          decidedAt: null,
        };
        this.liveSkillSuggestions.set(createdSuggestionId, sugObj);
        this.trySqlWrite(() => {
          this.ctx.storage.sql.exec(
            `INSERT INTO agent_skill_suggestions (
              id, agent_id, delivery_id, skill_name, category, reason, source_label, status, created_at, decided_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pendente', ?, NULL)`,
            sugObj.id,
            target.id,
            deliveryId,
            sugObj.skillName,
            sugObj.category,
            sugObj.reason,
            sugObj.sourceLabel,
            now
          );
        });
      }
    }

    await this.broadcastSnapshot();
    const snap = await this.getSnapshot();
    return {
      review: snap.deliveryReviews.find((r) => r.id === deliveryId) || null,
      duplicate: false,
      celebrationEligible: evalRes.celebrationEligible,
      upgradeOffer: createdOfferId ? snap.pendingUpgradeOffers.find((o) => o.id === createdOfferId) || null : null,
      skillSuggestion: createdSuggestionId
        ? snap.skillSuggestions.find((s) => s.id === createdSuggestionId) || null
        : null,
      snapshot: snap,
    };
  }

  async markDeliveryCelebrated(deliveryId: string) {
    const existing = this.readDeliveryReviews().find((r) => r.id === deliveryId);
    if (existing) this.liveReviews.set(deliveryId, { ...existing, celebrated: true });
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec('UPDATE delivery_reviews SET celebrated = 1 WHERE id = ?', deliveryId);
    });
    await this.broadcastSnapshot();
    return { ok: true, deliveryId };
  }

  async chooseRoomUpgrade(agentId: string, offerId: string, itemId: string) {
    const offer = this.readPendingOffers().find((o) => o.id === offerId && o.agentId === agentId);
    if (!offer) throw new Error('Oferta de upgrade não encontrada para este agente.');
    if (offer.status === 'aplicado') {
      return { alreadyApplied: true, snapshot: await this.getSnapshot() };
    }
    const item = offer.options.find((it) => it.id === itemId);
    if (!item) throw new Error('Item selecionado não faz parte das 3 opções desta recompensa.');

    const now = Date.now();
    // Bonificação estritamente visual no quarto da Colmeia Office — nunca instala skill nem altera permissões no OpenBot!
    this.livePendingOffers.set(offer.id, {
      ...offer,
      status: 'aplicado',
      chosenItemId: item.id,
      chosenBy: 'owner',
      resolvedAt: now,
    });
    const upgObj: RoomUpgradeRecord = {
      id: generateId('upg'),
      agentId,
      itemId: item.id,
      itemName: item.name,
      category: item.category,
      chosenBy: 'owner',
      deliveryId: offer.deliveryId,
      installedAt: now,
    };
    this.liveRoomUpgrades.unshift(upgObj);
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        "UPDATE pending_upgrade_offers SET status = 'aplicado', chosen_item_id = ?, chosen_by = 'owner', resolved_at = ? WHERE id = ?",
        item.id,
        now,
        offer.id
      );
      this.ctx.storage.sql.exec(
        `INSERT INTO agent_room_upgrades (id, agent_id, item_id, item_name, category, chosen_by, delivery_id, installed_at)
         VALUES (?, ?, ?, ?, ?, 'owner', ?, ?)`,
        upgObj.id,
        agentId,
        item.id,
        item.name,
        item.category,
        offer.deliveryId,
        now
      );
    });
    this.pushFlowEvent({
      id: generateId('flow'),
      agentId,
      kind: 'sistema',
      stateBucket: 'concluido',
      title: `Upgrade aplicado no quarto: ${item.name}`,
      detail: 'Decoração aplicada apenas no favo 3D (não altera skills nem permissões no OpenBot).',
      sourceLabel: 'Upgrades de quarto · Colmeia Office',
      createdAt: now,
    });

    await this.broadcastSnapshot();
    return { alreadyApplied: false, item, snapshot: await this.getSnapshot() };
  }

  async decideSkillSuggestion(agentId: string, suggestionId: string, decision: 'aprovada' | 'dispensada') {
    const sug = this.readSkillSuggestions().find((s) => s.id === suggestionId && s.agentId === agentId);
    if (!sug) throw new Error('Sugestão de skill não encontrada.');
    const now = Date.now();
    this.liveSkillSuggestions.set(suggestionId, { ...sug, status: decision, decidedAt: now });
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        'UPDATE agent_skill_suggestions SET status = ?, decided_at = ? WHERE id = ?',
        decision,
        now,
        suggestionId
      );
    });
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async addAgentLesson(agentId: string, input: { title: string; summary: string; sourceLabel?: string; deliveryId?: string | null }) {
    const title = input.title?.trim();
    const summary = input.summary?.trim();
    if (!title || !summary) throw new Error('Informe título e resumo da lição aprendida.');
    const lessonObj: AgentLessonItem = {
      id: generateId('les'),
      agentId,
      deliveryId: input.deliveryId || null,
      title: title.slice(0, 120),
      summary: summary.slice(0, 360),
      sourceLabel: (input.sourceLabel || 'Revisão manual na Colmeia Office').slice(0, 120),
      createdAt: Date.now(),
    };
    this.liveLessons.unshift(lessonObj);
    this.trySqlWrite(() => {
      this.ctx.storage.sql.exec(
        `INSERT INTO agent_lessons (id, agent_id, delivery_id, title, summary, source_label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        lessonObj.id,
        agentId,
        lessonObj.deliveryId,
        lessonObj.title,
        lessonObj.summary,
        lessonObj.sourceLabel,
        lessonObj.createdAt
      );
    });
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async applyVisualLayout(positions: Record<string, number>) {
    // Altera SOMENTE posições visuais (cell_index) dos favos na Colmeia Office, sem tocar em configurações do OpenBot
    const now = Date.now();
    const agents = this.readAllAgents();
    const orch = agents.find((a) => a.originKind === 'real' && a.isOrchestrator);
    const used = new Set<number>();
    if (orch) {
      const lo = this.liveAgents.get(orch.id) || { ...orch };
      lo.cellIndex = 0;
      this.liveAgents.set(lo.id, lo);
      used.add(0);
    }
    const updates: Array<[string, number]> = [];
    for (const [agentId, rawCell] of Object.entries(positions || {})) {
      if (orch && agentId === orch.id) continue;
      let cell = Math.max(1, Math.min(MAX_HIVE_CELLS - 1, Math.floor(Number(rawCell))));
      while (used.has(cell) && cell < MAX_HIVE_CELLS - 1) cell++;
      used.add(cell);
      updates.push([agentId, cell]);
      const base = this.liveAgents.get(agentId) || agents.find((a) => a.id === agentId);
      if (base) {
        const copy = { ...base, cellIndex: cell, updatedAt: now };
        this.liveAgents.set(agentId, copy);
      }
    }
    this.trySqlWrite(() => {
      if (orch) this.ctx.storage.sql.exec('UPDATE agents SET cell_index = 0, updated_at = ? WHERE id = ?', now, orch.id);
      for (const [agentId, cell] of updates) {
        this.ctx.storage.sql.exec('UPDATE agents SET cell_index = ?, updated_at = ? WHERE id = ?', cell, now, agentId);
      }
    });
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  async resetLayout() {
    const agents = this.readAllAgents();
    const now = Date.now();
    const sqlUpdates: Array<[string, number]> = [];
    for (const kind of ['real', 'demo'] as OriginKind[]) {
      const group = agents.filter((a) => a.originKind === kind && !a.archived);
      const orch = group.find((a) => a.isOrchestrator) || group[0];
      const others = group
        .filter((a) => a.id !== orch?.id)
        .sort((a, b) => {
          const score = (x: StoredAgent) =>
            (x.emphasis === 'foco' ? 0 : x.emphasis === 'destaque' ? 1 : 2) * 10 + (x.source === 'local' ? 0 : 1);
          return score(a) - score(b);
        });
      if (orch) {
        sqlUpdates.push([orch.id, 0]);
        const lo = this.liveAgents.get(orch.id) || { ...orch };
        lo.cellIndex = 0;
        this.liveAgents.set(lo.id, lo);
      }
      others.forEach((ag, idx) => {
        const c = Math.min(MAX_HIVE_CELLS - 1, idx + 1);
        sqlUpdates.push([ag.id, c]);
        const la = this.liveAgents.get(ag.id) || { ...ag };
        la.cellIndex = c;
        this.liveAgents.set(la.id, la);
      });
    }
    this.trySqlWrite(() => {
      for (const [id, c] of sqlUpdates) {
        this.ctx.storage.sql.exec('UPDATE agents SET cell_index = ?, updated_at = ? WHERE id = ?', c, now, id);
      }
    });
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  // ---------- Ambiente de teste isolado (ativo SOMENTE quando DEV_OTP_PREVIEW === 'true') ----------
  async applyTestScenario(scenario: string) {
    const now = Date.now();
    if (scenario === 'bridge_drop_local') {
      this.trySqlWrite(() => {
        this.ctx.storage.sql.exec("UPDATE bridge_nodes SET online = 0, last_seen_at = ? WHERE node_id = 'local'", now - 180_000);
        this.ctx.storage.sql.exec("UPDATE agents SET online = 0 WHERE source = 'local' AND origin_kind = 'real'");
      });
      const lb = this.liveBridges.get('local');
      if (lb) this.liveBridges.set('local', { ...lb, online: false, lastSeenAt: now - 180_000 });
      for (const a of this.liveAgents.values()) {
        if (a.source === 'local' && a.originKind === 'real') a.online = false;
      }
    } else if (scenario === 'queue_empty') {
      this.trySqlWrite(() => this.ctx.storage.sql.exec('DELETE FROM agent_queue_items'));
      this.liveQueue.clear();
    } else if (scenario === 'queue_busy_with_media') {
      const firstReal =
        this.readAllAgents().find((a) => a.originKind === 'real' && a.source === 'local' && a.isOrchestrator) ||
        this.readAllAgents().find((a) => a.originKind === 'real' && a.source === 'local') ||
        this.readAllAgents()[0];
      if (firstReal) {
        const svgData =
          'data:image/svg+xml;utf8,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" rx="14" fill="#171133"/><rect x="18" y="18" width="284" height="144" rx="10" fill="#231a4b" stroke="#ffd166" stroke-width="2"/><text x="34" y="64" fill="#ffd166" font-family="sans-serif" font-size="18" font-weight="bold">Colmeia Office · Prévia Teste</text><text x="34" y="96" fill="#7dd3fc" font-family="monospace" font-size="13">anexo-validacao-openbot.svg</text><text x="34" y="126" fill="#86efac" font-family="sans-serif" font-size="12">Imagem anexada renderizada com segurança</text></svg>'
          );
        this.ctx.storage.sql.exec(
          `INSERT OR REPLACE INTO agent_queue_items (id, agent_id, source, status, queue_order, summary, turn_id, error, origin_kind, created_at)
           VALUES ('test-q-1', ?, ?, 'running', 1, 'Validar contratos da Colmeia Office (teste)', 'turn-test-1', NULL, 'real', ?),
                  ('test-q-2', ?, ?, 'queued', 2, 'Revisar responsividade mobile (teste)', NULL, NULL, 'real', ?)`,
          firstReal.id,
          firstReal.source,
          now - 4000,
          firstReal.id,
          firstReal.source,
          now - 1000
        );
        this.ctx.storage.sql.exec(
          `INSERT OR REPLACE INTO agent_conversations (id, agent_id, source, thread_id, author, clean_text, raw_text, has_routing_preamble, attachments_json, origin_kind, created_at)
           VALUES ('test-conv-1', ?, ?, 'thread-test', 'assistant', ?, ?, 1, ?, 'real', ?)`,
          firstReal.id,
          firstReal.source,
          'Diagnóstico pronto. Exemplo de verificação idempotente:\n```ts\nconst key = crypto.randomUUID();\nawait dispatch({ prompt, idempotencyKey: key });\n```\nPrévia da imagem anexada abaixo.',
          'Você recebeu uma tarefa pelo modo de orquestração.\n\nPedido do usuário:\nDiagnóstico pronto.',
          JSON.stringify([{ id: 'test-img-1', name: 'previa-colmeia-edy.svg', mimeType: 'image/svg+xml', previewKind: 'image', previewUrl: svgData, sizeBytes: 482 }]),
          now
        );
        this.ctx.storage.sql.exec(
          `INSERT OR REPLACE INTO agent_materials (id, agent_id, source, name, mime_type, preview_kind, size_bytes, preview_url, relative_path, origin_kind, created_at)
           VALUES ('test-mat-1', ?, ?, 'previa-colmeia-edy.svg', 'image/svg+xml', 'image', 482, ?, 'teste/previa-colmeia-edy.svg', 'real', ?)`,
          firstReal.id,
          firstReal.source,
          svgData,
          now
        );
      }
    } else if (scenario === 'vps_offline_sample') {
      this.ctx.storage.sql.exec(
        `INSERT OR REPLACE INTO agents (
          id, external_id, origin_kind, name, role, source, provider, model, effort,
          account_id, configured_account_id, turn_account_id, status, task, cell_index,
          emphasis, palette_idx, custom_accent, is_orchestrator, is_corrector,
          local_scripts_authorized, online, last_seen_at, subagents, tokens_used, tokens_saved,
          measured_tokens_in, measured_tokens_out, measured_cost_usd, pinned, updated_at
        ) VALUES ('vps:sentinel-monitor', 'sentinel-monitor', 'real', 'VPS · Sentinel', 'Acompanhamento remoto 24/7', 'vps', 'codex', 'gpt-6.2-sol', 'medium',
          'codex:default', 'codex:default', NULL, 'offline', 'Último contato preservado (somente leitura)', 33,
          'normal', 3, NULL, 0, 0, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, ?)`,
        now - 1000 * 60 * 14,
        now
      );
      this.ctx.storage.sql.exec(
        "UPDATE bridge_nodes SET online = 0, read_only_monitor = 1, synced_agents = 1, last_seen_at = ? WHERE node_id = 'vps'",
        now - 1000 * 60 * 14
      );
    } else if (scenario === 'office_states_demo') {
      // Mantém origem local fresca durante o cenário isolado de teste de estados (preservando VPS offline)
      this.trySqlWrite(() => {
        this.ctx.storage.sql.exec("UPDATE bridge_nodes SET online = 1, openbot_active = 1, last_seen_at = ? WHERE node_id = 'local'", now + 90_000);
      });
      const lb = this.liveBridges.get('local');
      if (lb) this.liveBridges.set('local', { ...lb, online: true, openbotActive: true, lastSeenAt: now + 90_000 });
      // Aplica estados reais variados em dados de teste sem disparar nada no OpenBot
      const reals = this.readAllAgents().filter((a) => a.originKind === 'real' && a.source === 'local' && !a.archived);
      const byName = (sub: string) => reals.find((a) => a.name.toLowerCase().includes(sub));
      const pairs: Array<[StoredAgent | undefined, AgentStatus, string, string]> = [
        [byName('júnior') || reals[0], 'em_andamento', 'Coordenando revisão da Colmeia Office', 'OpenBot (Em andamento — sem subetapas inventadas)'],
        [byName('caio') || reals[1], 'pensando', 'Analisando casos de borda na matriz responsiva', 'OpenBot (Pensando)'],
        [byName('rafael') || reals[2], 'preparando_resposta', 'Redigindo resumo técnico da integração', 'OpenBot (Preparando resposta)'],
        [byName('bruno') || reals[3], 'respondeu', 'Entrega de contratos de API concluída', 'OpenBot (Respondeu)'],
        [byName('beatriz') || reals[4], 'esperando', 'Aguardando confirmação do proprietário para avançar', 'OpenBot (Aguardando você)'],
        [byName('helena') || reals[5], 'ocioso', 'Em repouso entre ciclos', 'OpenBot (Em repouso)'],
      ];
      for (const [ag, st, taskTxt, src] of pairs) {
        if (!ag) continue;
        this.trySqlWrite(() => {
          this.ctx.storage.sql.exec(
            'UPDATE agents SET status = ?, task = ?, activity_source = ?, online = 1, updated_at = ? WHERE id = ?',
            st,
            taskTxt,
            src,
            now,
            ag.id
          );
        });
        if (this.liveAgents.has(ag.id)) {
          const la = this.liveAgents.get(ag.id)!;
          la.status = st;
          la.task = taskTxt;
          la.activitySource = src;
          la.online = true;
        }
      }
      const respondedAg = byName('bruno') || reals[3];
      if (respondedAg) {
        this.ctx.storage.sql.exec(
          `INSERT OR REPLACE INTO agent_conversations (id, agent_id, source, thread_id, author, clean_text, raw_text, has_routing_preamble, attachments_json, origin_kind, created_at)
           VALUES ('test-resp-bruno', ?, 'local', 'thread-test-resp', 'assistant', ?, ?, 0, '[]', 'real', ?)`,
          respondedAg.id,
          'Resposta entregue (teste): contrato de `/api/deliveries/review` validado com idempotência e separação estrita entre decoração visual e skills.',
          'Resposta entregue (teste): contrato validado.',
          now
        );
        this.ctx.storage.sql.exec(
          `INSERT OR REPLACE INTO agent_flow_events (id, agent_id, kind, state_bucket, title, detail, source_label, created_at)
           VALUES ('test-flow-1', ?, 'etapa', 'concluido', 'Validação de contratos concluída', 'Todos os endpoints locais responderam dentro do esquema esperado.', 'OpenBot (teste)', ?)`,
          respondedAg.id,
          now - 30_000
        );
      }
      const waitingAg = byName('beatriz') || reals[4];
      if (waitingAg) {
        this.ctx.storage.sql.exec(
          `INSERT OR REPLACE INTO agent_flow_events (id, agent_id, kind, state_bucket, title, detail, source_label, created_at)
           VALUES ('test-flow-wait', ?, 'acao_usuario', 'espera_acao', 'Aguardando sua confirmação de aceite', 'Confirme se podemos manter a validação de movimento reduzido neste ciclo.', 'OpenBot (teste)', ?)`,
          waitingAg.id,
          now - 10_000
        );
      }
    } else if (scenario === 'office_reward_demo') {
      const reals = this.readAllAgents().filter((a) => a.originKind === 'real' && a.source === 'local' && !a.archived);
      const target = reals.find((a) => a.name.toLowerCase().includes('caio')) || reals[0];
      if (target) {
        await this.recordDeliveryReview({
          deliveryId: 'test-deliv-first-pass-1',
          agentId: target.id,
          title: 'Matriz de QA e validação sem regressões',
          qualityScore: 96,
          speedVsDeadline: 'adiantado',
          reworkAvoided: true,
          reworkNote: 'Cobertura prévia de foco por teclado e movimento reduzido eliminou retrabalho na revisão.',
          firstPassApproved: true,
          reviewerNote: 'Aprovada de primeira com evidências reproduzíveis.',
          lessonSummary: 'Validar acessibilidade e reduced-motion junto com o primeiro ciclo evita rodadas extras.',
        });
      }
    } else if (scenario === 'office_comms_burst_demo') {
      // Rajada de comunicações confirmadas (delegações simultâneas de Júnior + respostas inversas + conversa entre outros agentes + agrupamento)
      const reals = this.readAllAgents().filter((a) => a.originKind === 'real' && a.source === 'local' && !a.archived);
      const byName = (sub: string) => reals.find((a) => a.name.toLowerCase().includes(sub));
      const jr = byName('júnior') || reals[0];
      const caio = byName('caio') || reals[1];
      const rafael = byName('rafael') || reals[2];
      const bruno = byName('bruno') || reals[3];
      const beatriz = byName('beatriz') || reals[4];
      const helena = byName('helena') || reals[5];

      const burst: Array<[string, StoredAgent | undefined, StoredAgent | undefined, 'delegacao' | 'resposta' | 'consulta', string, number]> = [
        ['test-comm-1', jr, caio, 'delegacao', 'Validar matriz responsiva e movimento reduzido da Colmeia Office.', now - 12000],
        ['test-comm-2', jr, rafael, 'delegacao', 'Revisar destaque do quarto selecionado e painel lateral de fluxo.', now - 11900],
        ['test-comm-3', jr, bruno, 'delegacao', 'Conferir ingestão de eventos reais de comunicação do OpenBot.', now - 11800],
        ['test-comm-4', jr, beatriz, 'delegacao', 'Executar aceite funcional dos estados dos robôs em desktop e celular.', now - 11700],
        ['test-comm-5', rafael, helena, 'consulta', 'Confirmando contrato de agentComms para agrupamento na linha do tempo.', now - 9000],
        ['test-comm-6', rafael, helena, 'consulta', 'Validando limite de efeitos simultâneos e pausa com aba oculta.', now - 8500],
        ['test-comm-7', caio, jr, 'resposta', 'QA concluído sem regressões: foco, reduced-motion e 390px aprovados.', now - 4000],
        ['test-comm-8', bruno, jr, 'resposta', 'Eventos confirmados do OpenBot integrados em projection_deliveries.', now - 3000],
      ];
      for (const [id, fromA, toA, kind, summary, ts] of burst) {
        if (!fromA || !toA || fromA.id === toA.id) continue;
        this.ctx.storage.sql.exec(
          `INSERT OR REPLACE INTO agent_comm_events (
            id, source, from_agent_id, from_name, to_agent_id, to_name, kind, summary, reply_to_id, confirmed_by_openbot, origin_kind, created_at
          ) VALUES (?, 'local', ?, ?, ?, ?, ?, ?, NULL, 1, 'real', ?)`,
          id,
          fromA.id,
          fromA.name,
          toA.id,
          toA.name,
          kind,
          summary,
          ts
        );
      }
    } else if (scenario === 'office_reset_demo') {
      this.ctx.storage.sql.exec("DELETE FROM delivery_reviews WHERE id LIKE 'test-%'");
      this.ctx.storage.sql.exec("DELETE FROM pending_upgrade_offers WHERE delivery_id LIKE 'test-%'");
      this.ctx.storage.sql.exec("DELETE FROM agent_room_upgrades WHERE delivery_id LIKE 'test-%'");
      this.ctx.storage.sql.exec("DELETE FROM agent_lessons WHERE delivery_id LIKE 'test-%'");
      this.ctx.storage.sql.exec("DELETE FROM agent_skill_suggestions WHERE delivery_id LIKE 'test-%'");
      this.ctx.storage.sql.exec("DELETE FROM agent_flow_events WHERE id LIKE 'test-%'");
      this.ctx.storage.sql.exec("DELETE FROM agent_conversations WHERE id LIKE 'test-%'");
      this.ctx.storage.sql.exec("DELETE FROM agent_comm_events WHERE id LIKE 'test-%'");
    }
    await this.broadcastSnapshot();
    return this.getSnapshot();
  }

  // ---------- WebSocket Hibernation ----------
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Esperado upgrade WebSocket.', { status: 426 });
    }
    const role = url.searchParams.get('role') || 'ui';
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const tag = role === 'bridge:local' || role === 'bridge:vps' ? role : 'ui';
    this.ctx.acceptWebSocket(server, [tag]);

    if (tag === 'ui') {
      const snapshot = await this.getSnapshot();
      server.send(JSON.stringify({ type: 'snapshot', data: snapshot }));
    } else {
      server.send(JSON.stringify({ type: 'bridge_connected', tag, serverTime: Date.now() }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    try {
      const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
      const data = JSON.parse(raw) as Record<string, unknown>;
      if (data.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', serverTime: Date.now() }));
        return;
      }
      const tags = this.ctx.getTags(ws);
      if (data.type === 'bridge_sync' && (tags.includes('bridge:local') || tags.includes('bridge:vps'))) {
        const nodeId = tags.includes('bridge:vps') ? 'vps' : 'local';
        const res = await this.syncFromBridge(nodeId, data.payload as Parameters<HiveHub['syncFromBridge']>[1]);
        ws.send(JSON.stringify({ type: 'bridge_sync_ack', ...res }));
        return;
      }
      if (data.type === 'bridge_ack' && (tags.includes('bridge:local') || tags.includes('bridge:vps'))) {
        const commandId = String(data.commandId || '');
        const status = data.status === 'erro' ? 'erro' : data.status === 'spool' ? 'spool' : 'executado';
        const detail = typeof data.detail === 'string' ? data.detail : undefined;
        if (commandId) {
          await this.ackBridgeCommand(commandId, status, detail, {
            taskId: typeof data.taskId === 'string' ? data.taskId : undefined,
            deliveryState: typeof data.deliveryState === 'string' ? (data.deliveryState as DeliveryState) : undefined,
            openbotDeliveryId: typeof data.openbotDeliveryId === 'string' ? data.openbotDeliveryId : null,
          });
        }
        ws.send(JSON.stringify({ type: 'bridge_ack_ok', commandId }));
        return;
      }
      if (data.type === 'bridge_chain_result' && (tags.includes('bridge:local') || tags.includes('bridge:vps'))) {
        const chainId = String(data.chainId || '');
        const responseText = String(data.responseText || '').trim();
        if (chainId && responseText) {
          const res = await this.reportChainStageResult({
            chainId,
            stage: typeof data.stage === 'string' ? data.stage : undefined,
            agentId: typeof data.agentId === 'string' ? data.agentId : undefined,
            responseText,
            decision: data.decision === 'aprovar' || data.decision === 'reprovar' ? data.decision : undefined,
            deliveryId: typeof data.deliveryId === 'string' ? data.deliveryId : null,
            mediaPreviews: Array.isArray(data.mediaPreviews) ? (data.mediaPreviews as ChainMediaPreview[]) : undefined,
          });
          ws.send(JSON.stringify({ type: 'bridge_chain_result_ok', ...res }));
        }
        return;
      }
      if (data.type === 'bridge_instagram_publish_result' && (tags.includes('bridge:local') || tags.includes('bridge:vps'))) {
        const chainId = String(data.chainId || '');
        if (chainId) {
          const res = await this.reportInstagramPublishResult({
            chainId,
            ok: data.ok !== false,
            publishedUrl: typeof data.publishedUrl === 'string' ? data.publishedUrl : null,
            detail: typeof data.detail === 'string' ? data.detail : '',
          });
          ws.send(JSON.stringify({ type: 'bridge_instagram_publish_result_ok', ...res }));
        }
        return;
      }
      if (data.type === 'bridge_org_sync_ack' && (tags.includes('bridge:local') || tags.includes('bridge:vps'))) {
        const hiveId = String(data.hiveId || '');
        if (hiveId) {
          await this.ackOrgHiveSync(
            hiveId,
            data.ok !== false,
            typeof data.localPath === 'string' ? data.localPath : null,
            typeof data.detail === 'string' ? data.detail : ''
          );
          ws.send(JSON.stringify({ type: 'bridge_org_sync_ack_ok', hiveId }));
        }
        return;
      }
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'Mensagem WebSocket inválida.' }));
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const tags = this.ctx.getTags(ws);
    if (tags.includes('bridge:local') || tags.includes('bridge:vps')) {
      const nodeId = tags.includes('bridge:vps') ? 'vps' : 'local';
      const cur = this.liveBridges.get(nodeId);
      if (cur) this.liveBridges.set(nodeId, { ...cur, online: false });
      this.trySqlWrite(() => {
        this.ctx.storage.sql.exec('UPDATE bridge_nodes SET online = 0 WHERE node_id = ?', nodeId);
      });
      await this.broadcastSnapshot();
    }
  }

  async webSocketError(): Promise<void> {}
}
