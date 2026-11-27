// Bridge Local da Colmeia EDY -> Worker local / Cloudflare
// Leitura ESTRITAMENTE somente-leitura de openbot.db e metadados públicos (sem ler tokens/credenciais).
// Sincroniza: agentes reais, uso medido, 11 contas (8 ChatGPT/Codex, 2 Gemini, 1 Claude),
// chat por agente, fila nativa, materiais/imagens e permissão Local scripts.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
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

const HIVE_URL = (process.env.HIVE_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');
const HIVE_BRIDGE_TOKEN = process.env.HIVE_BRIDGE_TOKEN || 'dev-bridge-token';
const OPENBOT_DATA_DIR = process.env.OPENBOT_DATA_DIR || path.join(os.homedir(), 'AppData', 'Roaming', 'OpenBot');
const OPENBOT_DB_PATH = process.env.OPENBOT_DB_PATH || path.join(OPENBOT_DATA_DIR, 'openbot.db');
const SYNC_INTERVAL_MS = Math.max(5000, Number(process.env.SYNC_INTERVAL_MS || 15000));
const INBOX_DIR = path.join(import.meta.dirname, 'inbox');
const EXEC_MODE = (process.env.BRIDGE_EXEC_MODE || 'inbox').toLowerCase(); // inbox | local-scripts | hook
const COMMAND_HOOK = process.env.OPENBOT_COMMAND_HOOK || '';
const OPENBOT_CLI_PATH =
  process.env.OPENBOT_CLI_PATH ||
  [
    'D:\\Apps\\OpenBot\\resources\\cli\\openbot-cli.mjs',
    path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'OpenBot', 'resources', 'cli', 'openbot-cli.mjs'),
  ].find((p) => fs.existsSync(p)) ||
  '';

fs.mkdirSync(INBOX_DIR, { recursive: true });

let ws = null;
let wsReady = false;
let reconnectDelay = 1500;
let lastSentHash = '';
let fastSyncUntil = 0;
let lastAgentsActiveCount = 0;
const processedCmds = new Set();

function runOpenBotCli(args, stdinText = null, timeoutMs = 45_000) {
  return new Promise((resolve) => {
    if (!OPENBOT_CLI_PATH || !fs.existsSync(OPENBOT_CLI_PATH)) {
      return resolve({ ok: false, error: 'openbot-cli.mjs não encontrado neste PC.' });
    }
    const child = spawn(process.execPath, [OPENBOT_CLI_PATH, ...args], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      resolve({ ok: false, timedOut: true, error: 'Tempo esgotado aguardando confirmação do OpenBot CLI.' });
    }, timeoutMs);
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, error: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      let parsed = null;
      try {
        const trimmed = stdout.trim();
        const jsonStart = trimmed.indexOf('{');
        if (jsonStart >= 0) parsed = JSON.parse(trimmed.slice(jsonStart));
      } catch {}
      resolve({
        ok: code === 0 && (parsed ? parsed.ok !== false : true),
        code,
        parsed,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        error: parsed?.error || stderr.trim() || (code !== 0 ? `OpenBot CLI saiu com código ${code}` : ''),
      });
    });
    if (typeof stdinText === 'string') {
      child.stdin.end(stdinText, 'utf8');
    } else {
      child.stdin.end();
    }
  });
}

function mapProvider(rawProvider, model) {
  const s = `${rawProvider || ''} ${model || ''}`.toLowerCase();
  if (s.includes('claude') || s.includes('anthropic')) return 'claude';
  if (s.includes('gemini') || s.includes('antigravity') || s.includes('google')) return 'gemini';
  return 'codex';
}

function safeImagePreview(filePath, mimeType) {
  try {
    if (!filePath || !mimeType || !mimeType.startsWith('image/')) return null;
    if (!fs.existsSync(filePath)) return null;
    const st = fs.statSync(filePath);
    if (st.size <= 0 || st.size > 90_000) return null; // limite leve para prévia segura
    const b64 = fs.readFileSync(filePath).toString('base64');
    return `data:${mimeType};base64,${b64}`;
  } catch {
    return null;
  }
}

function readPublicAccounts(db) {
  const accounts = [];
  const added = new Set();
  const pushAcc = (acc) => {
    if (added.has(acc.id)) return;
    added.add(acc.id);
    accounts.push(acc);
  };

  // Conta padrão (default) para cada provedor ativo no OpenBot local
  pushAcc({
    id: 'codex:default',
    externalId: 'default',
    label: 'ChatGPT/Codex · Padrão (default)',
    identityLabel: 'Conta padrão Codex no OpenBot (credencial local)',
    identityEmail: null,
    identitySource: 'OpenBot Local (default)',
    provider: 'codex',
    status: 'ativa',
    quotaPct: 95,
  });
  pushAcc({
    id: 'gemini:default',
    externalId: 'default',
    label: 'Gemini · Padrão (default)',
    identityLabel: 'Conta padrão Gemini/Antigravity no OpenBot',
    identityEmail: null,
    identitySource: 'OpenBot Local (default)',
    provider: 'gemini',
    status: 'ativa',
    quotaPct: 95,
  });

  // Confirma Claude nas sessões do OpenBot (sem ler credenciais)
  let hasClaude = false;
  try {
    const c = db.prepare("SELECT COUNT(*) AS c FROM projection_provider_sessions WHERE provider = 'claude'").get()?.c || 0;
    hasClaude = c > 0;
  } catch {
    hasClaude = true;
  }
  if (hasClaude) {
    pushAcc({
      id: 'claude:default',
      externalId: 'default',
      label: 'Claude · Padrão (default)',
      identityLabel: 'Conta padrão Claude no OpenBot',
      identityEmail: null,
      identitySource: 'projection_provider_sessions',
      provider: 'claude',
      status: 'ativa',
      quotaPct: 95,
    });
  }

  // Contas adicionais registradas em openbot-provider-accounts-v1.json (somente id/provider/label)
  const accFile = path.join(OPENBOT_DATA_DIR, 'openbot-provider-accounts-v1.json');
  if (fs.existsSync(accFile)) {
    try {
      const raw = JSON.parse(fs.readFileSync(accFile, 'utf8'));
      const list = Array.isArray(raw.accounts) ? raw.accounts : [];
      const counters = { codex: 1, gemini: 1, claude: 1 };
      for (const a of list) {
        const prov = mapProvider(a.provider, '');
        counters[prov] = (counters[prov] || 1) + 1;
        const shortId = String(a.id || '').slice(0, 6);
        const provTitle = prov === 'codex' ? 'ChatGPT/Codex' : prov === 'gemini' ? 'Gemini' : 'Claude';
        pushAcc({
          id: `${prov}:${a.id}`,
          externalId: a.id,
          label: a.label || `${provTitle} #${counters[prov]} (${shortId})`,
          identityLabel: a.label || `ID ${a.id} (credencial protegida no OpenBot)`,
          identityEmail: null,
          identitySource: 'openbot-provider-accounts-v1.json',
          provider: prov,
          status: 'ativa',
          quotaPct: 95,
        });
      }
    } catch {
      // ignora se arquivo estiver em atualização
    }
  }

  return accounts;
}

function readOpenBotLocalState() {
  const localScriptsApi = fs.existsSync(path.join(OPENBOT_DATA_DIR, 'automation', 'url'));
  const voiceLocal = fs.existsSync(path.join(OPENBOT_DATA_DIR, 'speech-preference.json'));

  if (!fs.existsSync(OPENBOT_DB_PATH)) {
    return {
      openbotActive: false,
      agents: [],
      accounts: [],
      conversations: [],
      queueItems: [],
      materials: [],
      capabilities: {
        chat: false,
        nativeQueue: false,
        attachments: false,
        imagePreviews: false,
        measuredUsage: false,
        localScriptsApi,
        accountIdentities: false,
        voiceLocal,
        notes: 'Banco openbot.db não encontrado no caminho configurado.',
      },
    };
  }

  let db;
  try {
    db = new DatabaseSync(OPENBOT_DB_PATH, { readOnly: true });
    const agentRows = db
      .prepare('SELECT agent_id, thread_id, model, sort_order, agent_json FROM projection_agents ORDER BY sort_order ASC')
      .all();

    // Turnos ativos por agente
    const activeThreads = new Map();
    const threadToAgent = new Map();
    try {
      const threads = db.prepare('SELECT thread_id, agent_id, title, active_turn_id FROM projection_threads').all();
      for (const t of threads) {
        threadToAgent.set(t.thread_id, t.agent_id);
        if (t.active_turn_id) activeThreads.set(t.agent_id, { title: t.title, activeTurnId: t.active_turn_id });
      }
    } catch {}

    // Uso medido pelo provedor por agente (agent_usage_records)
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

    // Último provedor/modelo usado em turno por agente (para diferenciar conta configurada vs usada no turno)
    const lastSessionByAgent = new Map();
    try {
      const sRows = db
        .prepare(
          `SELECT t.agent_id, s.provider, s.model, s.effort
           FROM projection_provider_sessions s
           JOIN projection_threads t ON t.thread_id = s.thread_id
           ORDER BY s.updated_at DESC`
        )
        .all();
      for (const s of sRows) {
        if (!lastSessionByAgent.has(s.agent_id)) lastSessionByAgent.set(s.agent_id, s);
      }
    } catch {}

    const agents = agentRows.map((row) => {
      const j = JSON.parse(row.agent_json || '{}');
      const active = activeThreads.get(row.agent_id);
      const role = j.title || j.role || j.description || 'Agente OpenBot Local';
      const prov = mapProvider(j.provider, row.model);
      const cfgAcc = `${prov}:${j.providerAccountId || 'default'}`;
      const lastSess = lastSessionByAgent.get(row.agent_id);
      const lastSessProv = lastSess ? mapProvider(lastSess.provider, lastSess.model) : prov;
      const turnAcc = lastSessProv !== prov ? `${lastSessProv}:default` : cfgAcc;
      const usage = usageByAgent.get(row.agent_id) || { inTok: 0, outTok: 0, cost: 0 };

      return {
        id: row.agent_id,
        externalId: row.agent_id,
        name: j.name || row.agent_id,
        role: String(role).slice(0, 140),
        provider: prov,
        model: row.model || j.model || 'gpt-6-luna',
        effort: j.reasoningEffort || j.effort || 'medium',
        status: active ? 'em_andamento' : 'ocioso',
        activitySource: active ? 'openbot.db (turno em andamento)' : 'openbot.db (em repouso)',
        task: String(active?.title || j.preview || role).slice(0, 120),
        isCorrector: /revis|qa|seguran|audit|evid[eê]nc/i.test(`${j.name || ''} ${role}`),
        localScriptsAuthorized: Boolean(j.allowAutomation),
        configuredAccountId: cfgAcc,
        turnAccountId: turnAcc,
        measuredTokensIn: usage.inTok,
        measuredTokensOut: usage.outTok,
        measuredCostUsd: Number(usage.cost.toFixed(4)),
      };
    });

    const accounts = readPublicAccounts(db);

    // Materiais e anexos recentes (associando ao agente destinatário real via projection_deliveries)
    const materials = [];
    const attachmentsByOwner = new Map();
    try {
      const attRows = db
        .prepare(
          `SELECT a.attachment_id, a.owner_kind, a.owner_id, a.name, a.path, a.metadata_json, a.created_at,
                  d.recipient_agent_id
           FROM projection_attachments a
           LEFT JOIN projection_deliveries d ON a.owner_kind = 'mailbox-message' AND d.message_id = a.owner_id
           ORDER BY a.created_at DESC LIMIT 80`
        )
        .all();
      for (const a of attRows) {
        let meta = {};
        try {
          meta = JSON.parse(a.metadata_json || '{}');
        } catch {}
        const mimeType = meta.mimeType || 'application/octet-stream';
        const previewKind = meta.previewKind || (mimeType.startsWith('image/') ? 'image' : 'file');
        const fullPath = a.path || meta.path || '';
        const previewUrl = previewKind === 'image' ? safeImagePreview(fullPath, mimeType) : null;
        let agentId = a.recipient_agent_id || '';
        if (!agentId) {
          const mAgent = String(a.owner_id || '').match(/openbot-thread-(agent-[a-f0-9-]+)/);
          if (mAgent) agentId = mAgent[1];
        }
        if (!agentId && agents[0]) agentId = agents[0].id;

        const item = {
          id: a.attachment_id,
          agentId,
          name: a.name || meta.name || 'anexo',
          mimeType,
          previewKind,
          sizeBytes: Number(meta.size || 0),
          previewUrl,
          relativePath: fullPath ? path.basename(fullPath) : '',
          createdAt: Date.parse(a.created_at) || Date.now(),
        };
        if (a.owner_kind === 'mailbox-message' || previewUrl) materials.push(item);
        const list = attachmentsByOwner.get(a.owner_id) || [];
        list.push(item);
        attachmentsByOwner.set(a.owner_id, list);
      }
    } catch {}

    // Conversas recentes (projection_thread_messages)
    const conversations = [];
    try {
      const msgRows = db
        .prepare(
          `SELECT thread_id, message_id, author, created_at, message_json
           FROM projection_thread_messages
           WHERE author IN ('user', 'assistant')
           ORDER BY created_at DESC LIMIT 90`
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
        const ownerKey = `${m.thread_id}:${m.message_id}`;
        conversations.push({
          id: ownerKey,
          agentId,
          threadId: m.thread_id,
          author: m.author === 'user' ? 'user' : 'assistant',
          text: text.slice(0, 1800),
          attachments: (attachmentsByOwner.get(ownerKey) || []).slice(0, 4),
          createdAt: Date.parse(m.created_at) || Date.now(),
        });
      }
    } catch {}

    // Fila nativa recente (projection_deliveries + projection_mailbox_messages)
    const queueItems = [];
    try {
      const dRows = db
        .prepare(
          `SELECT d.delivery_id, d.recipient_agent_id, d.status, d.turn_id, d.error, d.created_at, d.delivery_json, m.text
           FROM projection_deliveries d
           LEFT JOIN projection_mailbox_messages m ON m.message_id = d.message_id
           ORDER BY d.created_at DESC LIMIT 45`
        )
        .all();
      for (const d of dRows) {
        let queueOrder = 0;
        try {
          queueOrder = Number(JSON.parse(d.delivery_json || '{}').queueOrder || 0);
        } catch {}
        queueItems.push({
          id: d.delivery_id,
          agentId: d.recipient_agent_id,
          status: d.status,
          queueOrder,
          summary: String(d.text || '').slice(0, 200),
          turnId: d.turn_id || null,
          error: d.error || null,
          createdAt: Date.parse(d.created_at) || Date.now(),
        });
      }
    } catch {}

    // Comunicações reais entre agentes confirmadas no OpenBot (projection_mailbox_messages + projection_deliveries)
    const agentComms = [];
    try {
      const nameById = new Map(agents.map((a) => [a.id, a.name]));
      const orchId = agents.find((a) => /j[uú]nior|orquestrador/i.test(`${a.name} ${a.role}`))?.id || null;
      const commRows = db
        .prepare(
          `SELECT d.delivery_id, m.message_id, m.sender_agent_id, d.recipient_agent_id, m.reply_to_message_id, m.text, d.created_at
           FROM projection_deliveries d
           JOIN projection_mailbox_messages m ON m.message_id = d.message_id
           WHERE m.sender_kind = 'agent'
             AND m.sender_agent_id IS NOT NULL
             AND d.recipient_agent_id IS NOT NULL
             AND m.sender_agent_id <> d.recipient_agent_id
           ORDER BY d.created_at DESC LIMIT 60`
        )
        .all();
      for (const r of commRows) {
        const isReply = Boolean(r.reply_to_message_id) || /^resposta|^conclu[íi]do|^pronto/i.test(String(r.text || '').trim());
        const kind = isReply ? 'resposta' : r.sender_agent_id === orchId ? 'delegacao' : 'consulta';
        agentComms.push({
          id: r.delivery_id,
          fromAgentId: r.sender_agent_id,
          fromName: nameById.get(r.sender_agent_id) || r.sender_agent_id,
          toAgentId: r.recipient_agent_id,
          toName: nameById.get(r.recipient_agent_id) || r.recipient_agent_id,
          kind,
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
      accounts,
      conversations,
      queueItems,
      materials: materials.slice(0, 60),
      agentComms,
      capabilities: {
        chat: true,
        nativeQueue: true,
        attachments: true,
        imagePreviews: true,
        measuredUsage: true,
        localScriptsApi,
        accountIdentities: true,
        voiceLocal,
        notes: `Leitura direta de openbot.db (${agents.length} agentes, ${accounts.length} contas). Envio real exige modo local-scripts e permissão allowAutomation no agente.`,
      },
    };
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

async function sendAck(commandId, status, detail, extra = {}) {
  if (wsReady && ws) {
    try {
      ws.send(JSON.stringify({ type: 'bridge_ack', commandId, status, detail, ...extra }));
      return;
    } catch {}
  }
  await fetch(`${HIVE_URL}/api/bridge/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${HIVE_BRIDGE_TOKEN}` },
    body: JSON.stringify({ commandId, status, detail, ...extra }),
  }).catch(() => {});
}

async function handleCommands(commands) {
  for (const cmd of commands) {
    if (!cmd?.id || processedCmds.has(cmd.id)) continue;
    processedCmds.add(cmd.id);
    if (processedCmds.size > 500) processedCmds.clear();

    const file = path.join(INBOX_DIR, `${Date.now()}-${cmd.id}.json`);
    fs.writeFileSync(file, JSON.stringify(cmd, null, 2), 'utf8');
    console.log(`[bridge-local] Comando (${cmd.kind}) gravado no spool -> ${path.basename(file)}`);

    // Modo oficial Local scripts: entrega de verdade ao OpenBot.exe via openbot-cli.mjs
    if (EXEC_MODE === 'local-scripts' && OPENBOT_CLI_PATH) {
      const p = cmd.payload || {};
      if (cmd.kind === 'dispatch_task' || cmd.kind === 'agent_message' || cmd.kind === 'trigger_correction') {
        const targetAgent = p.executorId || p.toAgentId || p.correctorId || p.orchestratorId;
        const promptText = String(p.prompt || p.summary || p.note || '').trim();
        const idemKey = String(p.idempotencyKey || cmd.idempotencyKey || cmd.id);
        if (targetAgent && targetAgent !== 'ALL' && promptText) {
          console.log(`[bridge-local] Enviando via openbot-cli -> agente ${targetAgent} (${cmd.kind})`);
          const cliRes = await runOpenBotCli(['run', targetAgent, '-', '--id', idemKey, '--json'], promptText, 30_000);
          const deliveryId =
            cliRes.parsed?.deliveryId ||
            cliRes.parsed?.delivery?.deliveryId ||
            cliRes.parsed?.id ||
            null;
          if (cliRes.ok) {
            fastSyncUntil = Date.now() + 90_000;
            await sendAck(
              cmd.id,
              'executado',
              `Entregue ao OpenBot (${deliveryId || 'turno iniciado'}). Acompanhe a resposta ao vivo.`,
              {
                taskId: p.taskId,
                messageId: p.messageId,
                deliveryState: 'recebido_openbot',
                openbotDeliveryId: deliveryId || `cli:${idemKey}`,
              }
            );
            setTimeout(() => syncOnce(true), 1200);
          } else {
            await sendAck(
              cmd.id,
              'erro',
              String(cliRes.error || 'OpenBot recusou ou agente não tem Local scripts ligado.').slice(0, 220),
              {
                taskId: p.taskId,
                messageId: p.messageId,
                deliveryState: 'falha',
                openbotDeliveryId: null,
              }
            );
          }
          continue;
        }
      } else if (cmd.kind === 'set_effort' && p.agentId && p.model) {
        const args = ['agent', 'set-model', p.agentId, p.model, '--json'];
        if (p.effort) args.push('--effort', p.effort);
        if (p.provider) args.push('--provider', p.provider);
        const cliRes = await runOpenBotCli(args, null, 20_000);
        await sendAck(
          cmd.id,
          cliRes.ok ? 'executado' : 'erro',
          cliRes.ok ? `Modelo atualizado no OpenBot (${p.model}).` : String(cliRes.error || 'Falha ao atualizar modelo.').slice(0, 200),
          {}
        );
        if (cliRes.ok) setTimeout(() => syncOnce(true), 1200);
        continue;
      } else if (cmd.kind === 'set_orchestrator') {
        await sendAck(cmd.id, 'executado', 'Orquestrador atualizado na Colmeia Office.', {});
        continue;
      }
    }

    if (EXEC_MODE === 'hook' && COMMAND_HOOK) {
      let status = 'spool';
      let detail = `Hook executado (${path.basename(file)}).`;
      await new Promise((resolve) => {
        execFile(COMMAND_HOOK, [file], { timeout: 60_000 }, (err, stdout) => {
          if (err) {
            status = 'erro';
            detail = `Hook falhou: ${err.message}`;
          } else if (stdout?.trim()) {
            detail = stdout.trim().slice(0, 220);
          }
          resolve();
        });
      });
      await sendAck(cmd.id, status, detail, { taskId: cmd.payload?.taskId });
      continue;
    }

    // Modo padrão (inbox): NUNCA afirma que o OpenBot recebeu! Reporta status 'spool' honesto.
    await sendAck(
      cmd.id,
      'spool',
      `Gravado apenas no spool local (${path.basename(file)}). O OpenBot não confirmou recebimento via Local scripts.`,
      { taskId: cmd.payload?.taskId, deliveryState: 'aceito_colmeia', openbotDeliveryId: null }
    );
  }
}

function buildPayload() {
  const local = readOpenBotLocalState();
  lastAgentsActiveCount = (local.agents || []).filter((a) => a.status && a.status !== 'ocioso' && a.status !== 'offline').length;
  const body = {
    nodeId: 'local',
    hostName: os.hostname(),
    openbotActive: local.openbotActive,
    version: '2.1.0',
    capabilities: local.capabilities,
    agents: local.agents,
    accounts: local.accounts,
    conversations: local.conversations,
    queueItems: local.queueItems,
    materials: local.materials,
    agentComms: local.agentComms || [],
  };
  const hash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 24);
  return { ...body, stateHash: hash };
}

async function syncOnce(forceFull = false) {
  const full = buildPayload();
  const unchanged = !forceFull && lastSentHash && lastSentHash === full.stateHash;
  const payload = unchanged
    ? { nodeId: 'local', heartbeat: true, hostName: full.hostName, openbotActive: full.openbotActive }
    : full;

  if (wsReady && ws && ws.readyState === 1) {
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
      console.error(`[bridge-local] Erro HTTP ${res.status}:`, data.error || data);
      return;
    }
    if (data.needFullSync) {
      lastSentHash = '';
      await syncOnce(true);
      return;
    }
    if (!unchanged) {
      lastSentHash = full.stateHash;
      console.log(`[bridge-local] HTTP OK · ${data.synced} agentes reais sincronizados (${full.accounts.length} contas).`);
    }
    if (Array.isArray(data.commands) && data.commands.length > 0) {
      await handleCommands(data.commands);
    }
  } catch (err) {
    console.error(`[bridge-local] Falha de conexão com ${HIVE_URL}:`, err.message);
  }
}

function connectWs() {
  const wsBase = HIVE_URL.replace(/^http/, 'ws');
  const url = `${wsBase}/ws/bridge?node=local&token=${encodeURIComponent(HIVE_BRIDGE_TOKEN)}`;
  try {
    const socket = new WebSocket(url);
    ws = socket;
    socket.addEventListener('open', () => {
      wsReady = true;
      reconnectDelay = 1500;
      lastSentHash = '';
      console.log(`[bridge-local] WebSocket conectado em ${HIVE_URL}`);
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

console.log(
  `[bridge-local] Colmeia Office Bridge Local -> ${HIVE_URL} (modo: ${EXEC_MODE}${OPENBOT_CLI_PATH ? ', CLI oficial detectado' : ''})`
);
connectWs();
await syncOnce();

// Loop adaptativo: 3s quando há turno ativo ou comando recente; SYNC_INTERVAL_MS (15s) em repouso
async function scheduleNextSync() {
  const anyActive = lastAgentsActiveCount > 0 || Date.now() < fastSyncUntil;
  const delay = anyActive ? 3000 : SYNC_INTERVAL_MS;
  setTimeout(async () => {
    try {
      await syncOnce();
    } catch {}
    scheduleNextSync();
  }, delay);
}
scheduleNextSync();
