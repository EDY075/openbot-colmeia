// Bridge VPS da Colmeia Office -> Cloudflare Workers
// Leitura ESTRITAMENTE somente-leitura de openbot.db na VPS (sem abrir portas de entrada e sem ler credenciais).
// Sincroniza: agentes reais VPS, uso medido, conversas, fila nativa, materiais e comunicações confirmadas entre agentes.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

loadDotEnv(path.join(import.meta.dirname, '.env'));

const HIVE_URL = (process.env.HIVE_URL || 'https://sua-colmeia.workers.dev').replace(/\/$/, '');
const HIVE_BRIDGE_TOKEN = process.env.HIVE_BRIDGE_TOKEN || '';
const OPENBOT_DATA_DIR = process.env.OPENBOT_DATA_DIR || '/root/.config/OpenBot';
const OPENBOT_DB_PATH = process.env.OPENBOT_DB_PATH || path.join(OPENBOT_DATA_DIR, 'openbot.db');
const SYNC_INTERVAL_MS = Math.max(5000, Number(process.env.SYNC_INTERVAL_MS || 15000));
const INBOX_DIR = path.join(import.meta.dirname, 'inbox');

if (!HIVE_BRIDGE_TOKEN) {
  console.error('[bridge-vps] Defina HIVE_BRIDGE_TOKEN no .env ou ambiente antes de iniciar.');
  process.exit(1);
}

fs.mkdirSync(INBOX_DIR, { recursive: true });

let ws = null;
let wsReady = false;
let reconnectDelay = 1500;
let lastSentHash = '';
const processedCmds = new Set();

function mapProvider(rawProvider, model) {
  const s = `${rawProvider || ''} ${model || ''}`.toLowerCase();
  if (s.includes('claude') || s.includes('anthropic')) return 'claude';
  if (s.includes('gemini') || s.includes('antigravity') || s.includes('google')) return 'gemini';
  return 'codex';
}

function readVpsOpenBotState() {
  const localScriptsApi = fs.existsSync(path.join(OPENBOT_DATA_DIR, 'automation', 'url'));
  if (!fs.existsSync(OPENBOT_DB_PATH)) {
    return {
      openbotActive: false,
      agents: [],
      conversations: [],
      queueItems: [],
      materials: [],
      agentComms: [],
      capabilities: {
        chat: false,
        nativeQueue: false,
        attachments: false,
        imagePreviews: false,
        measuredUsage: false,
        localScriptsApi,
        accountIdentities: false,
        voiceLocal: false,
        notes: `openbot.db não encontrado em ${OPENBOT_DB_PATH}.`,
      },
    };
  }

  let db;
  try {
    db = new DatabaseSync(OPENBOT_DB_PATH, { readOnly: true });
    const rows = db
      .prepare('SELECT agent_id, thread_id, model, sort_order, agent_json FROM projection_agents ORDER BY sort_order ASC')
      .all();

    const activeThreads = new Map();
    const threadToAgent = new Map();
    try {
      const threads = db.prepare('SELECT thread_id, agent_id, title, active_turn_id FROM projection_threads').all();
      for (const t of threads) {
        threadToAgent.set(t.thread_id, `vps:${t.agent_id}`);
        if (t.active_turn_id) activeThreads.set(t.agent_id, { title: t.title, activeTurnId: t.active_turn_id });
      }
    } catch {}

    const usageByAgent = new Map();
    try {
      const uRows = db.prepare('SELECT agent_id, tokens_json, estimated_cost_usd FROM agent_usage_records').all();
      for (const r of uRows) {
        const cur = usageByAgent.get(r.agent_id) || { inTok: 0, outTok: 0, cost: 0 };
        try {
          const t = JSON.parse(r.tokens_json || '{}');
          cur.inTok += Number(t.uncachedInput || 0) + Number(t.cachedInput || 0) + Number(t.cacheCreation || 0);
          cur.outTok += Number(t.output || 0);
        } catch {}
        cur.cost += Number(r.estimated_cost_usd || 0);
        usageByAgent.set(r.agent_id, cur);
      }
    } catch {}

    const agents = rows.map((row) => {
      const j = JSON.parse(row.agent_json || '{}');
      const active = activeThreads.get(row.agent_id);
      const role = j.title || j.role || j.description || 'Agente OpenBot VPS';
      const prov = mapProvider(j.provider, row.model);
      const usage = usageByAgent.get(row.agent_id) || { inTok: 0, outTok: 0, cost: 0 };
      return {
        id: `vps:${row.agent_id}`,
        externalId: row.agent_id,
        name: j.name ? `VPS · ${j.name}` : `VPS · ${row.agent_id.slice(0, 8)}`,
        role: String(role).slice(0, 140),
        provider: prov,
        model: row.model || j.model || 'gpt-6-luna',
        effort: j.reasoningEffort || j.effort || 'medium',
        status: active ? 'em_andamento' : 'ocioso',
        activitySource: active ? 'openbot.db VPS (turno em andamento)' : 'openbot.db VPS (em repouso)',
        task: String(active?.title || j.preview || role).slice(0, 120),
        isCorrector: /revis|qa|seguran|audit/i.test(`${j.name || ''} ${role}`),
        localScriptsAuthorized: Boolean(j.allowAutomation),
        configuredAccountId: `${prov}:${j.providerAccountId || 'default'}`,
        measuredTokensIn: usage.inTok,
        measuredTokensOut: usage.outTok,
        measuredCostUsd: Number(usage.cost.toFixed(4)),
      };
    });

    const conversations = [];
    try {
      const msgRows = db
        .prepare(
          `SELECT thread_id, message_id, author, created_at, message_json
           FROM projection_thread_messages
           WHERE author IN ('user', 'assistant')
           ORDER BY created_at DESC LIMIT 60`
        )
        .all();
      for (const m of msgRows) {
        const agentId = threadToAgent.get(m.thread_id);
        if (!agentId) continue;
        let text = '';
        try {
          const j = JSON.parse(m.message_json || '{}');
          text = String(j.text || j.content || '').trim();
        } catch {}
        if (!text) continue;
        conversations.push({
          id: `vps:${m.thread_id}:${m.message_id}`,
          agentId,
          threadId: m.thread_id,
          author: m.author === 'user' ? 'user' : 'assistant',
          text: text.slice(0, 1800),
          attachments: [],
          createdAt: Date.parse(m.created_at) || Date.now(),
        });
      }
    } catch {}

    const queueItems = [];
    try {
      const dRows = db
        .prepare(
          `SELECT d.delivery_id, d.recipient_agent_id, d.status, d.turn_id, d.error, d.created_at, d.delivery_json, m.text
           FROM projection_deliveries d
           LEFT JOIN projection_mailbox_messages m ON m.message_id = d.message_id
           ORDER BY d.created_at DESC LIMIT 30`
        )
        .all();
      for (const d of dRows) {
        let queueOrder = 0;
        try {
          queueOrder = Number(JSON.parse(d.delivery_json || '{}').queueOrder || 0);
        } catch {}
        queueItems.push({
          id: `vps:${d.delivery_id}`,
          agentId: `vps:${d.recipient_agent_id}`,
          status: d.status,
          queueOrder,
          summary: String(d.text || '').slice(0, 200),
          turnId: d.turn_id || null,
          error: d.error || null,
          createdAt: Date.parse(d.created_at) || Date.now(),
        });
      }
    } catch {}

    const agentComms = [];
    try {
      const nameById = new Map(agents.map((a) => [a.externalId, a.name]));
      const commRows = db
        .prepare(
          `SELECT d.delivery_id, m.sender_agent_id, d.recipient_agent_id, m.reply_to_message_id, m.text, d.created_at
           FROM projection_deliveries d
           JOIN projection_mailbox_messages m ON m.message_id = d.message_id
           WHERE m.sender_kind = 'agent'
             AND m.sender_agent_id IS NOT NULL
             AND d.recipient_agent_id IS NOT NULL
             AND m.sender_agent_id <> d.recipient_agent_id
           ORDER BY d.created_at DESC LIMIT 40`
        )
        .all();
      for (const r of commRows) {
        const isReply = Boolean(r.reply_to_message_id);
        agentComms.push({
          id: `vps:${r.delivery_id}`,
          fromAgentId: `vps:${r.sender_agent_id}`,
          fromName: nameById.get(r.sender_agent_id) || `VPS · ${r.sender_agent_id}`,
          toAgentId: `vps:${r.recipient_agent_id}`,
          toName: nameById.get(r.recipient_agent_id) || `VPS · ${r.recipient_agent_id}`,
          kind: isReply ? 'resposta' : 'consulta',
          summary: String(r.text || '').trim().slice(0, 220),
          replyToId: r.reply_to_message_id || null,
          confirmedByOpenBot: true,
          createdAt: Date.parse(r.created_at) || Date.now(),
        });
      }
    } catch {}

    const lockExists = fs.existsSync(path.join(OPENBOT_DATA_DIR, 'lockfile'));
    return {
      openbotActive: lockExists || agents.length > 0,
      agents,
      conversations,
      queueItems,
      materials: [],
      agentComms,
      capabilities: {
        chat: true,
        nativeQueue: true,
        attachments: false,
        imagePreviews: false,
        measuredUsage: true,
        localScriptsApi,
        accountIdentities: false,
        voiceLocal: false,
        notes: `Leitura somente-leitura da VPS (${agents.length} agentes em openbot.db). Modo acompanhamento ativo.`,
      },
    };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

async function sendAck(commandId, status, detail) {
  if (wsReady && ws) {
    try {
      ws.send(JSON.stringify({ type: 'bridge_ack', commandId, status, detail }));
      return;
    } catch {}
  }
  await fetch(`${HIVE_URL}/api/bridge/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${HIVE_BRIDGE_TOKEN}` },
    body: JSON.stringify({ commandId, status, detail }),
  }).catch(() => {});
}

async function handleCommands(commands) {
  for (const cmd of commands) {
    if (!cmd?.id || processedCmds.has(cmd.id)) continue;
    processedCmds.add(cmd.id);
    if (processedCmds.size > 500) processedCmds.clear();
    const file = path.join(INBOX_DIR, `${Date.now()}-${cmd.id}.json`);
    fs.writeFileSync(file, JSON.stringify(cmd, null, 2), 'utf8');
    await sendAck(cmd.id, 'spool', 'Gravado no spool local da VPS (modo acompanhamento somente leitura).');
  }
}

function buildPayload() {
  const vps = readVpsOpenBotState();
  const body = {
    nodeId: 'vps',
    hostName: os.hostname(),
    openbotActive: vps.openbotActive,
    version: '2.1.0',
    agents: vps.agents,
    conversations: vps.conversations,
    queueItems: vps.queueItems,
    materials: vps.materials,
    agentComms: vps.agentComms,
    capabilities: vps.capabilities,
  };
  const hash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 24);
  return { ...body, stateHash: hash };
}

async function syncOnce(forceFull = false) {
  const full = buildPayload();
  const unchanged = !forceFull && lastSentHash && lastSentHash === full.stateHash;
  const payload = unchanged
    ? { nodeId: 'vps', heartbeat: true, hostName: full.hostName, openbotActive: full.openbotActive }
    : full;

  if (wsReady && ws) {
    try {
      ws.send(JSON.stringify({ type: 'bridge_sync', payload }));
      if (!unchanged) lastSentHash = full.stateHash;
      return;
    } catch {
      wsReady = false;
    }
  }
  try {
    const res = await fetch(`${HIVE_URL}/api/bridge/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${HIVE_BRIDGE_TOKEN}` },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error(`[bridge-vps] Erro HTTP ${res.status}:`, data);
      return;
    }
    if (data.needFullSync) {
      lastSentHash = '';
      await syncOnce(true);
      return;
    }
    if (!unchanged) {
      lastSentHash = full.stateHash;
      console.log(`[bridge-vps] HTTP OK · ${data.synced} agentes VPS sincronizados.`);
    }
    if (Array.isArray(data.commands) && data.commands.length > 0) {
      await handleCommands(data.commands);
    }
  } catch (err) {
    console.error('[bridge-vps] Falha de conexão:', err.message);
  }
}

function connectWs() {
  const wsBase = HIVE_URL.replace(/^http/, 'ws');
  const url = `${wsBase}/ws/bridge?node=vps&token=${encodeURIComponent(HIVE_BRIDGE_TOKEN)}`;
  try {
    const socket = new WebSocket(url);
    ws = socket;
    socket.addEventListener('open', () => {
      wsReady = true;
      reconnectDelay = 1500;
      console.log(`[bridge-vps] WebSocket conectado em ${HIVE_URL}`);
      syncOnce(true);
    });
    socket.addEventListener('message', async (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'bridge_command' && msg.command) {
          await handleCommands([msg.command]);
        } else if (msg.type === 'bridge_sync_ack') {
          if (msg.needFullSync) {
            lastSentHash = '';
            await syncOnce(true);
          } else if (Array.isArray(msg.commands) && msg.commands.length > 0) {
            await handleCommands(msg.commands);
          }
        }
      } catch {}
    });
    socket.addEventListener('close', () => {
      wsReady = false;
      ws = null;
      setTimeout(connectWs, reconnectDelay);
      reconnectDelay = Math.min(15_000, Math.round(reconnectDelay * 1.5));
    });
    socket.addEventListener('error', () => {
      wsReady = false;
    });
  } catch {
    setTimeout(connectWs, reconnectDelay);
  }
}

console.log(`[bridge-vps] Colmeia Office Bridge VPS -> ${HIVE_URL} (somente leitura em ${OPENBOT_DB_PATH})`);
connectWs();
await syncOnce();
setInterval(syncOnce, SYNC_INTERVAL_MS);
