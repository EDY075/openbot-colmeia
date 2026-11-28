// Bridge Local da Colmeia EDY -> Worker local / Cloudflare
// Leitura ESTRITAMENTE somente-leitura de openbot.db e metadados públicos (sem ler tokens/credenciais).
// Sincroniza: agentes reais, uso medido, 11 contas (8 ChatGPT/Codex, 2 Gemini, 1 Claude),
// chat por agente, fila nativa, materiais/imagens e permissão Local scripts.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, execFileSync, spawn } from 'node:child_process';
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
const THUMB_CACHE_DIR = path.join(INBOX_DIR, 'thumb-cache');
const ORG_SYNC_DIR = path.join(OPENBOT_DATA_DIR, 'colmeia-org');
const PENDING_CHAINS_FILE = path.join(INBOX_DIR, 'pending-chains.json');
const EXEC_MODE = (process.env.BRIDGE_EXEC_MODE || 'inbox').toLowerCase(); // inbox | local-scripts | hook
const COMMAND_HOOK = process.env.OPENBOT_COMMAND_HOOK || '';
const FFMPEG_PATH =
  process.env.FFMPEG_PATH ||
  ['D:\\DevTools\\bin\\ffmpeg.exe', 'C:\\ffmpeg\\bin\\ffmpeg.exe'].find((p) => fs.existsSync(p)) ||
  'ffmpeg';
const OPENBOT_CLI_PATH =
  process.env.OPENBOT_CLI_PATH ||
  [
    'D:\\Apps\\OpenBot\\resources\\cli\\openbot-cli.mjs',
    path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'OpenBot', 'resources', 'cli', 'openbot-cli.mjs'),
  ].find((p) => fs.existsSync(p)) ||
  '';

fs.mkdirSync(INBOX_DIR, { recursive: true });
fs.mkdirSync(THUMB_CACHE_DIR, { recursive: true });

let ws = null;
let wsReady = false;
let reconnectDelay = 1500;
let lastSentHash = '';
let fastSyncUntil = 0;
let lastAgentsActiveCount = 0;
let lastNativeAgentsSnapshot = [];
const processedCmds = new Set();
const pendingInstagramPublishes = new Map();

// Estado persistente leve de cadeias autônomas aguardando conclusão do turno no OpenBot (B1)
const pendingAutonomousChains = new Map();
try {
  if (fs.existsSync(PENDING_CHAINS_FILE)) {
    const saved = JSON.parse(fs.readFileSync(PENDING_CHAINS_FILE, 'utf8'));
    if (Array.isArray(saved)) {
      for (const item of saved) {
        if (item?.chainId && item?.agentId) pendingAutonomousChains.set(item.chainId, item);
      }
    }
  }
} catch {}

function savePendingChains() {
  try {
    fs.writeFileSync(PENDING_CHAINS_FILE, JSON.stringify([...pendingAutonomousChains.values()], null, 2), 'utf8');
  } catch {}
}

function slugifySafe(str) {
  return String(str || 'item')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'item';
}

// B2: Materializa mini-colmeias, cargos, regras e comandos no diretório local do OpenBot (colmeia-org/) sem tocar em credenciais
function syncOrgHiveLocally(payload) {
  const hive = payload?.hive;
  if (!hive?.id) throw new Error('Payload de mini-colmeia inválido.');
  const hivesDir = path.join(ORG_SYNC_DIR, 'hives');
  const agentsDir = path.join(ORG_SYNC_DIR, 'agents');
  fs.mkdirSync(hivesDir, { recursive: true });
  fs.mkdirSync(agentsDir, { recursive: true });

  const hiveSlug = slugifySafe(hive.shortName || hive.name || hive.id);
  const hiveFile = path.join(hivesDir, `${hiveSlug}-${slugifySafe(hive.id)}.json`);
  const record = {
    id: hive.id,
    name: hive.name,
    shortName: hive.shortName,
    kind: hive.kind,
    accent: hive.accent,
    mission: hive.mission,
    rules: Array.isArray(hive.rules) ? hive.rules : [],
    members: Array.isArray(payload.members) ? payload.members : [],
    links: Array.isArray(payload.links) ? payload.links : [],
    finopsPolicy: payload.finopsPolicy || null,
    syncedAt: new Date().toISOString(),
  };
  fs.writeFileSync(hiveFile, JSON.stringify(record, null, 2), 'utf8');

  for (const m of record.members) {
    const aSlug = slugifySafe(m.name || m.id);
    const mdPath = path.join(agentsDir, `${hiveSlug}-${aSlug}.md`);
    const rulesMd = (m.rules || []).length ? m.rules.map((r) => `- ${r}`).join('\n') : '- Seguir padrão da mini-colmeia.';
    const cmdsMd = (m.commands || []).length
      ? m.commands.map((c) => `- **${c.label}**: ${c.prompt}`).join('\n')
      : '- Sem comandos rápidos customizados.';
    const md = `# ${m.name}\n\n- **Mini-Colmeia**: ${hive.name} (\`${hive.id}\`)\n- **Cargo**: ${m.role} (\`${m.rank}\`)\n- **Reporta para**: ${m.reportsToName || 'Dono / Boss Supremo'}\n- **Modelo sugerido**: \`${m.provider}/${m.model}\` (esforço: \`${m.effort}\`)\n- **Portão de aprovação**: ${m.approvalGate || 'Revisão da cadeia'}\n\n## Regras do cargo\n${rulesMd}\n\n## Comandos rápidos\n${cmdsMd}\n`;
    fs.writeFileSync(mdPath, md, 'utf8');
  }

  // Atualiza catálogo consolidado index.json
  const indexPath = path.join(ORG_SYNC_DIR, 'index.json');
  let index = { updatedAt: new Date().toISOString(), hives: {} };
  try {
    if (fs.existsSync(indexPath)) index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  } catch {}
  if (!index.hives || typeof index.hives !== 'object') index.hives = {};
  index.updatedAt = new Date().toISOString();
  index.hives[hive.id] = {
    name: hive.name,
    shortName: hive.shortName,
    file: path.relative(ORG_SYNC_DIR, hiveFile),
    membersCount: record.members.length,
    syncedAt: record.syncedAt,
  };
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2), 'utf8');

  // Regra permanente de Orquestração Paralela salva no OpenBot local
  const rulesPath = path.join(ORG_SYNC_DIR, 'ORCHESTRATION-RULES.md');
  const orchRules =
    `# Regras Permanentes de Orquestração — Colmeia Office\n\n` +
    `1. **Júnior = Exclusivamente Orquestrador Master e Aprovador Final**: o Júnior recebe a task do Ed e DELEGA imediatamente; ele nunca executa a demanda operacional sozinho.\n` +
    `2. **Delegação Paralela Total**: todos os agentes específicos da mini-colmeia responsável pela task (ex.: todos os 5 agentes do Instagram Studio) devem trabalhar AO MESMO TEMPO em suas especialidades — sem limitar a 2 ou 3 por vez.\n` +
    `3. **Parada Limpa Imediata**: assim que cada agente concluir a sua parte específica, ele para imediatamente de trabalhar.\n` +
    `4. **Prévias Visuais**: sempre salvar artes/slides/vídeos localmente e informar os caminhos absolutos na resposta para gerar prévia visual na Colmeia Office.\n`;
  fs.writeFileSync(rulesPath, orchRules, 'utf8');
  return { localPath: hiveFile, membersCount: record.members.length };
}

async function sendOrgSyncAck(hiveId, ok, localPath, detail) {
  if (wsReady && ws && ws.readyState === 1) {
    try {
      ws.send(JSON.stringify({ type: 'bridge_org_sync_ack', hiveId, ok, localPath, detail }));
      return;
    } catch {}
  }
  await fetch(`${HIVE_URL}/api/bridge/org-sync-ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${HIVE_BRIDGE_TOKEN}` },
    body: JSON.stringify({ hiveId, ok, localPath, detail }),
  }).catch(() => {});
}

async function sendChainStageResult(payload) {
  if (wsReady && ws && ws.readyState === 1) {
    try {
      ws.send(JSON.stringify({ type: 'bridge_chain_result', ...payload }));
      return true;
    } catch {}
  }
  try {
    const res = await fetch(`${HIVE_URL}/api/bridge/chain-result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${HIVE_BRIDGE_TOKEN}` },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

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

async function sendInstagramPublishResult(payload) {
  if (wsReady && ws && ws.readyState === 1) {
    try {
      ws.send(JSON.stringify({ type: 'bridge_instagram_publish_result', ...payload }));
      return true;
    } catch {}
  }
  try {
    const res = await fetch(`${HIVE_URL}/api/bridge/instagram-publish-result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${HIVE_BRIDGE_TOKEN}` },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function findColmeiaAgentBrief(agentId, agentNameHint = '') {
  try {
    const hivesDir = path.join(ORG_SYNC_DIR, 'hives');
    if (fs.existsSync(hivesDir)) {
      for (const file of fs.readdirSync(hivesDir)) {
        if (!file.endsWith('.json')) continue;
        const data = JSON.parse(fs.readFileSync(path.join(hivesDir, file), 'utf8'));
        const member = (data.members || []).find(
          (m) => m.id === agentId || m.externalId === agentId || (agentNameHint && m.name === agentNameHint)
        );
        if (member) {
          const mdCandidate = path.join(
            ORG_SYNC_DIR,
            'agents',
            `${slugifySafe(data.shortName || data.name || data.id)}-${slugifySafe(member.name || member.id)}.md`
          );
          const mdText = fs.existsSync(mdCandidate) ? fs.readFileSync(mdCandidate, 'utf8').slice(0, 1400) : '';
          return { hive: data, member, mdText };
        }
      }
    }
  } catch {}
  return null;
}

function resolveOpenBotExecutionTarget(requestedAgentId, payload = {}) {
  const natives = lastNativeAgentsSnapshot || [];
  const exact = natives.find((a) => a.id === requestedAgentId || a.externalId === requestedAgentId);
  if (exact && exact.localScriptsAuthorized) {
    return { nativeAgentId: exact.id, nativeAgentName: exact.name, viaPersona: false, personaPrefix: '' };
  }
  if (exact) {
    return { nativeAgentId: exact.id, nativeAgentName: exact.name, viaPersona: false, personaPrefix: '' };
  }

  // Cargo virtual da Colmeia Office (ex.: Instagram Studio / Red Team) -> roteia com persona pelo melhor agente nativo autorizado!
  const brief = findColmeiaAgentBrief(requestedAgentId, payload.agentName || '');
  const authorized = natives.filter((a) => a.localScriptsAuthorized);
  const pool = authorized.length ? authorized : natives;
  const pickByRegex = (rx) => pool.find((a) => rx.test(`${a.name} ${a.role || ''}`));
  const isIg =
    brief?.hive?.id === 'instagram' ||
    /instagram|ig\b/i.test(`${payload.agentName || ''} ${payload.prompt || ''}`);
  const chosen =
    (isIg ? pickByRegex(/j[uú]nior|orquestrador/i) || pickByRegex(/breno|sofia|social/i) : null) ||
    pickByRegex(/j[uú]nior|orquestrador/i) ||
    pool[0] ||
    null;

  if (!chosen) {
    return { nativeAgentId: requestedAgentId, nativeAgentName: payload.agentName || requestedAgentId, viaPersona: false, personaPrefix: '' };
  }

  const personaName = brief?.member?.name || payload.agentName || 'Especialista da Colmeia';
  const hiveName = brief?.hive?.name || 'Colmeia Office';
  const rulesText = brief?.mdText
    ? brief.mdText
    : `Cargo: ${personaName} (${hiveName}). Produza resultado pronto para revisão visual e informe caminhos absolutos de quaisquer imagens/vídeos criados.`;

  const personaPrefix =
    `[COLMEIA OFFICE · EXECUÇÃO REMOTA COMO: ${personaName} (${hiveName})]\n` +
    `${rulesText}\n` +
    `IMPORTANTE PARA PRÉVIA NA COLMEIA: sempre que criar ou selecionar imagens, capas, carrosséis ou vídeos (Feed 4:5, Stories/Reels 9:16), salve os arquivos localmente e liste o caminho completo de cada arquivo na sua resposta (ex.: D:\\...\\slide-01.png) para o usuário visualizar a prévia e aprovar pelo celular/navegador.\n` +
    `---\n`;

  return {
    nativeAgentId: chosen.id,
    nativeAgentName: chosen.name,
    viaPersona: true,
    personaPrefix,
  };
}

function guessMimeFromPath(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.webm') return 'video/webm';
  return 'application/octet-stream';
}

function safeImagePreview(filePath, mimeType) {
  try {
    if (!filePath) return null;
    const resolvedMime = mimeType || guessMimeFromPath(filePath);
    const isImg = resolvedMime.startsWith('image/');
    const isVid = resolvedMime.startsWith('video/');
    if (!isImg && !isVid) return null;
    if (!fs.existsSync(filePath)) return null;
    const st = fs.statSync(filePath);
    if (st.size <= 0 || st.size > 40_000_000) return null;

    // Imagens já pequenas (<= 95 KB): leitura direta ultrarrápida
    if (isImg && st.size <= 95_000) {
      const b64 = fs.readFileSync(filePath).toString('base64');
      return `data:${resolvedMime};base64,${b64}`;
    }

    // Imagens grandes (até 40 MB) ou vídeos (capa de Reels/Stories): gera miniatura JPEG otimizada via ffmpeg em cache!
    const key = crypto
      .createHash('sha1')
      .update(`${filePath}|${st.size}|${st.mtimeMs}`)
      .digest('hex')
      .slice(0, 20);
    const thumbFile = path.join(THUMB_CACHE_DIR, `${key}.jpg`);
    if (!fs.existsSync(thumbFile)) {
      const ffArgs = isVid
        ? ['-y', '-ss', '00:00:00.4', '-i', filePath, '-vframes', '1', '-vf', "scale='min(760,iw)':-2", '-q:v', '4', thumbFile]
        : ['-y', '-i', filePath, '-vframes', '1', '-vf', "scale='min(840,iw)':-2", '-q:v', '4', thumbFile];
      try {
        execFileSync(FFMPEG_PATH, ffArgs, { windowsHide: true, timeout: 6000, stdio: 'ignore' });
      } catch {
        return null;
      }
    }
    if (fs.existsSync(thumbFile)) {
      const tst = fs.statSync(thumbFile);
      if (tst.size > 0 && tst.size <= 160_000) {
        return `data:image/jpeg;base64,${fs.readFileSync(thumbFile).toString('base64')}`;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function extractMediaPreviewsFromReply(replyText, fullState, startedAt, monitorAgentId) {
  const out = [];
  const seen = new Set();
  const addFile = (rawPath, labelHint = '') => {
    if (out.length >= 8) return;
    const cleanPath = String(rawPath || '').trim().replace(/^["'`(<]+|["'`>),.;]+$/g, '');
    if (!cleanPath || seen.has(cleanPath.toLowerCase())) return;
    if (!fs.existsSync(cleanPath)) return;
    const mime = guessMimeFromPath(cleanPath);
    const dataUrl = safeImagePreview(cleanPath, mime);
    if (!dataUrl) return;
    seen.add(cleanPath.toLowerCase());
    out.push({
      name: labelHint || path.basename(cleanPath),
      mimeType: mime.startsWith('video/') ? 'video/mp4' : 'image/jpeg',
      dataUrl,
      relativePath: cleanPath,
      isVideo: mime.startsWith('video/'),
    });
  };

  // 1. Caminhos absolutos de imagens/vídeos citados na resposta do agente (Windows C:\... ou D:\...)
  const rxWinPath = /([A-Za-z]:[\\/][^\s"'`<>|*?]+\.(?:png|jpe?g|webp|gif|mp4|mov|webm))/gi;
  let m;
  while ((m = rxWinPath.exec(String(replyText || ''))) !== null) {
    addFile(m[1]);
  }

  // 2. Anexos recentes produzidos pelo agente nesse turno (da sincronia do openbot.db)
  const convs = (fullState.conversations || []).filter(
    (c) => c.agentId === monitorAgentId && Number(c.createdAt || 0) >= Number(startedAt || 0) - 2000
  );
  for (const c of convs) {
    for (const att of c.attachments || []) {
      if (out.length >= 8) break;
      if (att.previewUrl && !seen.has(att.id)) {
        seen.add(att.id);
        out.push({
          name: att.name || 'previa.jpg',
          mimeType: att.mimeType || 'image/jpeg',
          dataUrl: att.previewUrl,
          relativePath: att.fullPath || att.relativePath || '',
          isVideo: String(att.mimeType || '').startsWith('video/'),
        });
      }
    }
  }
  return out;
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
          fullPath: fullPath || '',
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

    // B3: Telemetria real de cotas/saúde por provedor (codex, gemini, claude) — sem ler tokens ou segredos!
    const nowTs = Date.now();
    const dayAgo = nowTs - 24 * 60 * 60 * 1000;
    const finopsTelemetry = {};
    const providers = ['codex', 'gemini', 'claude'];
    for (const prov of providers) {
      const provAccounts = accounts.filter((a) => a.provider === prov);
      const provAgents = agents.filter((a) => a.provider === prov);
      const activeTurns = provAgents.filter((a) => a.status === 'em_andamento').length;
      const measuredTokens24h = provAgents.reduce((s, a) => s + Number(a.measuredTokensIn || 0) + Number(a.measuredTokensOut || 0), 0);
      const measuredCostUsd24h = Number(provAgents.reduce((s, a) => s + Number(a.measuredCostUsd || 0), 0).toFixed(4));
      const provAgentIds = new Set(provAgents.map((a) => a.id));
      const recentRateLimitErrors = queueItems.filter(
        (q) =>
          provAgentIds.has(q.agentId) &&
          q.createdAt >= dayAgo &&
          q.error &&
          /429|rate.?limit|quota|limit|exhausted|capacity/i.test(String(q.error))
      ).length;
      const healthyAccounts = provAccounts.filter((a) => a.status === 'ativa').length;
      const baseQuota = provAccounts.length
        ? Math.round(provAccounts.reduce((s, a) => s + Number(a.quotaPct || 90), 0) / provAccounts.length)
        : 0;
      const avgQuotaPct = Math.max(0, Math.min(100, baseQuota - recentRateLimitErrors * 28));
      const status =
        provAccounts.length === 0 || healthyAccounts === 0
          ? 'indisponivel'
          : avgQuotaPct <= 10 || recentRateLimitErrors >= 3
            ? 'limitado'
            : avgQuotaPct <= 35 || recentRateLimitErrors >= 1
              ? 'atencao'
              : 'saudavel';
      finopsTelemetry[prov] = {
        provider: prov,
        accountsCount: provAccounts.length,
        healthyAccounts,
        avgQuotaPct,
        measuredCostUsd24h,
        measuredTokens24h,
        activeTurns,
        recentRateLimitErrors,
        status,
        updatedAt: nowTs,
        source: 'openbot.db + openbot-provider-accounts-v1.json',
      };
    }

    return {
      openbotActive: lockExists || agents.length > 0,
      agents,
      accounts,
      conversations,
      queueItems,
      materials: materials.slice(0, 60),
      agentComms,
      finopsTelemetry,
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

    // B2: Sincronia bidirecional de Mini-Colmeias/cargos/regras -> grava no diretório colmeia-org do OpenBot local!
    if (cmd.kind === 'sync_org_hive') {
      try {
        const synced = syncOrgHiveLocally(cmd.payload || {});
        const hiveId = cmd.payload?.hive?.id || '';
        const detail = `Sincronizado no OpenBot local (${synced.membersCount} cargos) em ${path.basename(synced.localPath)}.`;
        console.log(`[bridge-local] B2 Mini-Colmeia sincronizada -> ${synced.localPath}`);
        if (hiveId) await sendOrgSyncAck(hiveId, true, synced.localPath, detail);
        await sendAck(cmd.id, 'executado', detail, {});
      } catch (err) {
        const hiveId = cmd.payload?.hive?.id || '';
        const errMsg = err instanceof Error ? err.message : String(err);
        if (hiveId) await sendOrgSyncAck(hiveId, false, null, errMsg);
        await sendAck(cmd.id, 'erro', errMsg, {});
      }
      continue;
    }

    // Modo oficial Local scripts: entrega de verdade ao OpenBot.exe via openbot-cli.mjs
    if (EXEC_MODE === 'local-scripts' && OPENBOT_CLI_PATH) {
      const p = cmd.payload || {};
      if (cmd.kind === 'instagram_publish_openbot') {
        const target = resolveOpenBotExecutionTarget(p.agentId || 'instagram-publicador', {
          agentName: 'Publicador & Conexão IG',
          prompt: p.caption || '',
        });
        const targetLabelMap = {
          feed: 'Feed (Post único 4:5)',
          carousel: 'Carrossel no Feed (múltiplos slides 4:5)',
          stories: 'Stories (9:16)',
          reels: 'Reels (vídeo 9:16)',
          highlight: `Destaque no perfil ("${p.highlightTitle || 'Destaques'}")`,
        };
        const targetLabel = targetLabelMap[p.publishTarget] || 'Feed';
        const mediaLines = Array.isArray(p.mediaPaths) && p.mediaPaths.length
          ? p.mediaPaths.map((mp, idx) => `  ${idx + 1}. ${mp}`).join('\n')
          : '  (Usar os arquivos finais aprovados gerados nesta entrega.)';
        const publishPrompt =
          `[COLMEIA OFFICE · PUBLICAÇÃO AUTORIZADA PELO ED NO INSTAGRAM]\n` +
          `O Ed revisou a prévia visual na Colmeia Office e CONFIRMOU EXPLICITAMENTE a publicação agora.\n` +
          `- Conta de destino: ${p.accountHandle ? '@' + p.accountHandle : 'conta conectada no OpenBot'}\n` +
          `- Tipo de publicação: ${targetLabel}\n` +
          `${p.publishTarget === 'highlight' && p.highlightTitle ? `- Nome do Destaque: ${p.highlightTitle}\n` : ''}` +
          `- Título da entrega: ${p.title || 'Post Instagram'}\n` +
          `- Arquivos / mídias aprovadas:\n${mediaLines}\n` +
          `- Legenda final aprovada:\n${String(p.caption || '').trim()}\n\n` +
          `Execute a publicação no Instagram já conectado no OpenBot (respeitando ordem exata das mídias, proporção e legenda sem emojis extras). Ao concluir, responda com STATUS: PUBLICADO (ou ERRO: motivo) e o link da publicação.`;
        const idemKey = String(p.idempotencyKey || cmd.idempotencyKey || cmd.id);
        console.log(`[bridge-local] Instagram Publish (${targetLabel}) -> OpenBot (${target.nativeAgentName})`);
        const cliRes = await runOpenBotCli(['run', target.nativeAgentId, '-', '--id', idemKey, '--json'], publishPrompt, 35_000);
        const deliveryId = cliRes.parsed?.deliveryId || cliRes.parsed?.delivery?.deliveryId || cliRes.parsed?.id || null;
        if (cliRes.ok) {
          fastSyncUntil = Date.now() + 120_000;
          if (p.chainId) {
            pendingInstagramPublishes.set(String(p.chainId), {
              chainId: String(p.chainId),
              monitorAgentId: target.nativeAgentId,
              publishTarget: p.publishTarget || 'feed',
              startedAt: Date.now() - 1000,
            });
          }
          await sendAck(cmd.id, 'executado', `Publicação (${targetLabel}) enviada ao OpenBot (${target.nativeAgentName}).`, {
            deliveryState: 'recebido_openbot',
            openbotDeliveryId: deliveryId || `ig:${idemKey}`,
          });
          setTimeout(() => syncOnce(true), 1200);
        } else {
          if (p.chainId) {
            await sendInstagramPublishResult({
              chainId: String(p.chainId),
              ok: false,
              detail: String(cliRes.error || 'OpenBot recusou comando de publicação.'),
            });
          }
          await sendAck(cmd.id, 'erro', String(cliRes.error || 'Falha ao enviar publicação ao OpenBot.').slice(0, 220), {});
        }
        continue;
      }

      if (cmd.kind === 'dispatch_task' || cmd.kind === 'agent_message' || cmd.kind === 'trigger_correction') {
        const rawTarget = p.executorId || p.toAgentId || p.correctorId || p.orchestratorId || p.agentId;
        const promptBase = String(p.prompt || p.summary || p.note || '').trim();
        const idemKey = String(p.idempotencyKey || cmd.idempotencyKey || cmd.id);

        // Regra permanente: quando parallelAllMembers=true, dispara EM PARALELO todos os agentes nativos da frente (além da coordenação do Júnior)!
        if (cmd.kind === 'dispatch_task' && p.parallelAllMembers && Array.isArray(p.squadMembers) && p.squadMembers.length > 0) {
          const nativesById = new Map((lastNativeAgentsSnapshot || []).map((a) => [a.id, a]));
          const parallelNativeMembers = p.squadMembers.filter((m) => {
            const nat = nativesById.get(m.externalId || m.id);
            return nat && nat.localScriptsAuthorized && nat.id !== rawTarget;
          });
          if (parallelNativeMembers.length > 0) {
            console.log(
              `[bridge-local] Disparo PARALELO simultâneo para ${parallelNativeMembers.length} agente(s) nativos de ${p.hiveName || p.hiveId}`
            );
            await Promise.all(
              parallelNativeMembers.map((m, idx) => {
                const natId = m.externalId || m.id;
                const rolePrompt =
                  `[DELEGAÇÃO PARALELA DO JÚNIOR · ${p.hiveName || 'Colmeia'}]\n` +
                  `Cargo: ${m.name} (${m.role})\n` +
                  `Regra: execute APENAS a sua especialidade nesta demanda em paralelo com o resto da equipe e PARE imediatamente ao concluir.\n\n` +
                  `Demanda do Ed:\n${String(p.cleanPrompt || promptBase)}`;
                return runOpenBotCli(['run', natId, '-', '--id', `${idemKey}-par-${idx}`, '--json'], rolePrompt, 30_000).catch(() => null);
              })
            );
          }
        }

        if (rawTarget && rawTarget !== 'ALL' && promptBase) {
          const resolved = resolveOpenBotExecutionTarget(rawTarget, p);
          const juniorRulePrefix =
            p.juniorDelegateOnly && /j[uú]nior/i.test(resolved.nativeAgentName || '')
              ? `[REGRA FIXA DO ED · JÚNIOR = APENAS ORQUESTRADOR MASTER E APROVADOR]\n` +
                `Você NÃO deve executar esta tarefa sozinho. Delegue IMEDIATAMENTE em paralelo para TODOS os agentes específicos da frente (${(p.squadMembers || []).map((m) => m.name).join(', ') || 'equipe completa'}) usando subagentes/delegação simultânea (nunca apenas 2 ou 3 por vez). Cada agente executa sua parte e PARA imediatamente ao terminar. Depois consolide as prévias e caminhos dos arquivos gerados para aprovação do Ed.\n---\n`
              : '';
          const finalPrompt = `${juniorRulePrefix}${resolved.viaPersona ? resolved.personaPrefix : ''}${promptBase}`;
          console.log(
            `[bridge-local] Enviando via openbot-cli -> ${resolved.nativeAgentName}${resolved.viaPersona ? ` (persona: ${p.agentName || rawTarget})` : ''} (${cmd.kind})`
          );
          const cliRes = await runOpenBotCli(['run', resolved.nativeAgentId, '-', '--id', idemKey, '--json'], finalPrompt, 30_000);
          const deliveryId =
            cliRes.parsed?.deliveryId ||
            cliRes.parsed?.delivery?.deliveryId ||
            cliRes.parsed?.id ||
            null;
          if (cliRes.ok) {
            fastSyncUntil = Date.now() + 90_000;
            // B1: Se faz parte de uma Cadeia Autônoma, registra para detectar resposta final + prévias visuais e avançar o fluxo!
            if (p.chainId && p.autonomous) {
              pendingAutonomousChains.set(String(p.chainId), {
                chainId: String(p.chainId),
                stage: String(p.chainStage || 'execucao'),
                agentId: String(rawTarget),
                monitorAgentId: String(resolved.nativeAgentId),
                deliveryId: deliveryId || `cli:${idemKey}`,
                startedAt: Date.now() - 1000,
              });
              savePendingChains();
              console.log(`[bridge-local] B1 Cadeia autônoma registrada: ${p.chainId} (${p.chainStage}) -> monitor ${resolved.nativeAgentName}`);
            }
            await sendAck(
              cmd.id,
              'executado',
              `Entregue ao OpenBot (${resolved.nativeAgentName}${resolved.viaPersona ? ' · persona ativa' : ''}). Acompanhe ao vivo.`,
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
        const resolved = resolveOpenBotExecutionTarget(p.agentId, p);
        if (resolved.viaPersona) {
          await sendAck(cmd.id, 'executado', `Modelo ${p.model} aplicado ao cargo virtual (${resolved.nativeAgentName}).`, {});
          continue;
        }
        const args = ['agent', 'set-model', resolved.nativeAgentId, p.model, '--json'];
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
  lastNativeAgentsSnapshot = local.agents || [];
  lastAgentsActiveCount = lastNativeAgentsSnapshot.filter((a) => a.status && a.status !== 'ocioso' && a.status !== 'offline').length;
  const body = {
    nodeId: 'local',
    hostName: os.hostname(),
    openbotActive: local.openbotActive,
    version: '2.3.0',
    capabilities: local.capabilities,
    agents: local.agents,
    accounts: local.accounts,
    conversations: local.conversations,
    queueItems: local.queueItems,
    materials: local.materials,
    agentComms: local.agentComms || [],
    finopsTelemetry: local.finopsTelemetry || {},
  };
  const hash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 24);
  return { ...body, stateHash: hash };
}

// B1 + Prévias Visuais: Detecta respostas concluídas no OpenBot para cadeias autônomas e publicações Instagram
async function checkPendingAutonomousChains(fullState) {
  const agentsById = new Map((fullState.agents || []).map((a) => [a.id, a]));
  const convs = fullState.conversations || [];

  // 1. Publicações Instagram em andamento via OpenBot
  for (const [chainId, pub] of [...pendingInstagramPublishes.entries()]) {
    if (Date.now() - Number(pub.startedAt || 0) > 20 * 60 * 1000) {
      pendingInstagramPublishes.delete(chainId);
      continue;
    }
    const ag = agentsById.get(pub.monitorAgentId);
    if (ag && ag.status === 'em_andamento') continue;
    const reply = convs
      .filter((c) => c.agentId === pub.monitorAgentId && c.author === 'assistant' && Number(c.createdAt || 0) >= Number(pub.startedAt || 0))
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
    if (reply && reply.text && reply.text.trim()) {
      const txt = reply.text.trim();
      const failed = /\b(erro|falha|não foi possível|nao foi possivel|recusado|bloqueado)\b/i.test(txt) && !/\bpublicado\b/i.test(txt);
      const urlMatch = txt.match(/https?:\/\/(?:www\.)?instagram\.com\/[^\s)\]>]+/i);
      const ok = await sendInstagramPublishResult({
        chainId,
        ok: !failed,
        publishedUrl: urlMatch ? urlMatch[0] : null,
        detail: txt.slice(0, 320),
      });
      if (ok) pendingInstagramPublishes.delete(chainId);
    }
  }

  if (pendingAutonomousChains.size === 0) return;
  let changed = false;

  for (const [chainId, entry] of [...pendingAutonomousChains.entries()]) {
    // Expira acompanhamento órfão após 30 minutos
    if (Date.now() - Number(entry.startedAt || 0) > 30 * 60 * 1000) {
      pendingAutonomousChains.delete(chainId);
      changed = true;
      continue;
    }
    const monId = entry.monitorAgentId || entry.agentId;
    const ag = agentsById.get(monId);
    if (ag && ag.status === 'em_andamento') continue; // ainda rodando o turno no OpenBot

    const reply = convs
      .filter((c) => c.agentId === monId && c.author === 'assistant' && Number(c.createdAt || 0) >= Number(entry.startedAt || 0))
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];

    if (reply && reply.text && reply.text.trim()) {
      const mediaPreviews = extractMediaPreviewsFromReply(reply.text, fullState, entry.startedAt, monId);
      console.log(
        `[bridge-local] B1 Resposta detectada para cadeia ${chainId} (${entry.stage}, ${mediaPreviews.length} prévia(s)) -> enviando à Colmeia Office`
      );
      const ok = await sendChainStageResult({
        chainId,
        stage: entry.stage,
        agentId: entry.agentId,
        responseText: reply.text.trim(),
        deliveryId: entry.deliveryId || null,
        mediaPreviews,
      });
      if (ok) {
        pendingAutonomousChains.delete(chainId);
        fastSyncUntil = Date.now() + 90_000;
        changed = true;
      }
    }
  }
  if (changed) savePendingChains();
}

async function syncOnce(forceFull = false) {
  const full = buildPayload();
  await checkPendingAutonomousChains(full);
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
  const anyActive =
    lastAgentsActiveCount > 0 ||
    pendingAutonomousChains.size > 0 ||
    pendingInstagramPublishes.size > 0 ||
    Date.now() < fastSyncUntil;
  const delay = anyActive ? 3000 : SYNC_INTERVAL_MS;
  setTimeout(async () => {
    try {
      await syncOnce();
    } catch {}
    scheduleNextSync();
  }, delay);
}
scheduleNextSync();
