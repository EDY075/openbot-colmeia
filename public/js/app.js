// Controlador principal da Colmeia EDY
// Mapa 3D horizontal com robôs interativos, coroa transferível, estados reais,
// Arquivados/Função mista, Recompensas + Upgrades 3D, Aprendizado separado, Fluxo ao vivo e Chat real.

import { Colmeia3D, PALETA, nomeCurtoMapa } from './colmeia3d.js?v=20261128d';
import { RobotPreview3D } from './robot-preview.js';
import { BackgroundEngine, BG_THEMES } from './bg-engine.js';
import { createOrgController } from './org-ui.js?v=20261128d';
import { createDemoSandboxSnapshot } from './demo-sandbox.js?v=20261128d';

const $ = (id) => document.getElementById(id);
const PREFS_KEY = 'colmeia_office_visual_prefs_v2';
const LEGACY_PREFS_KEY = 'colmeia_office_visual_prefs_v1';

const STATUS_PT = {
  trabalhando: 'Trabalhando',
  em_andamento: 'Em andamento',
  pensando: 'Pensando',
  preparando_resposta: 'Preparando resposta',
  respondeu: 'Respondeu',
  esperando: 'Aguardando você',
  corrigindo: 'Revisando (QA)',
  ocioso: 'Em repouso (Zz)',
  terminou: 'Respondeu',
  offline: 'Desconectado',
};

const DELIVERY_PT = {
  rascunho: { label: 'Rascunho', cls: 'warn' },
  aceito_colmeia: { label: 'Na fila da Colmeia', cls: 'warn' },
  recebido_openbot: { label: 'Recebido pelo OpenBot', cls: 'ok' },
  em_execucao: { label: 'Em execução', cls: 'ok' },
  concluido: { label: 'Concluído', cls: 'ok' },
  falha: { label: 'Falha na entrega', cls: 'err' },
};

function taskDeliveryBadge(deliveryState, receiptId) {
  const status = deliveryState === 'recebido_openbot' && !receiptId ? 'aceito_colmeia' : deliveryState;
  return { status, ...(DELIVERY_PT[status] || { label: 'Status indisponível', cls: 'warn' }) };
}

const SPEED_PT = {
  adiantado: 'Adiantado',
  no_prazo: 'No prazo',
  atrasado: 'Fora do prazo',
};

const state = {
  snapshot: null,
  selectedAgentId: null,
  chatTargetId: null,
  showDemoCatalog: false,
  demoSandbox: false,
  drawerOpen: false,
  activeTab: 'flow',
  composerMode: 'chat',
  missionFeedback: null,
  missionRequest: null,
  missionDraftKey: null,
  recentOpen: false,
  popoverOpen: false,
  popoverTrigger: null,
  customizeOpen: false,
  pendingOpen: false,
  reviewTargetAgentId: null,
  chatAttachment: null, // { name, mimeType, previewKind: 'image', previewUrl, sizeBytes }
  moreMenuOpen: false,
  modoMover: false,
  ws: null,
  wsConnected: false,
  authChallenge: null,
  resendCooldownTimer: null,
  selectedPaletteIdx: 0,
  renderedCount: 0,
  hiddenOverflowCount: 0,
  filters: { source: 'all', provider: 'all', search: '' },
  mobileView: 'map',
  sendingChat: false,
  lastDraftIdemKey: null,
  lastDraftText: '',
  layoutUndoStack: [],
  celebratedDeliveryIds: new Set(),
  showHiveActivity: true,
  seenCommIds: new Set(),
  commInitialized: false,
  taskFilter: 'all',
  delegateTaskId: null,
  studioTab: 'visual',
  // Preservação de rolagem do leitor no Fluxo
  flowLastAgentId: null,
  flowLastItemCount: 0,
  flowHasUnread: false,
  focusedResponseId: null,
  dictation: { active: false, recognition: null, targetInputId: null },
  visualPrefs: loadVisualPrefs(),
};

let colmeia = null;
let bgEngine = null;
let robotPreview = null;
let orgUi = null;
let toastTimer = null;
let studioSaveTimer = null;

function defaultVisualPrefs() {
  return {
    theme: 'grafite',
    bgMode: 'hexgrid',
    bgSpeed: 0.65,
    bgIntensity: 0.24,
    bgParallax: false,
    ambientMotion: true,
    glassOpacity: 0.94,
    glassBlur: 12,
    drawerSize: 'default',
    uiAccent: '#f4cc7a',
    perfProfile: 'balanceado',
    showFps: false,
    shadowsEnabled: true,
    lightIntensity: 1.0,
    beamSpeed: 1.0,
    labelScale: 1.0,
    showZz: true,
    showStatusBubbles: true,
    showHiveActivity: true,
    celebrationFx: true,
    followAction: false,
    roomColors: {},
    savedLayouts: [],
  };
}

function loadVisualPrefs() {
  const base = defaultVisualPrefs();
  try {
    const raw = localStorage.getItem(PREFS_KEY) || localStorage.getItem(LEGACY_PREFS_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      ...base,
      theme: BG_THEMES[parsed.theme] ? parsed.theme : base.theme,
      bgMode: ['aurora', 'hexgrid', 'starfield', 'cybergrid', 'waves', 'mesh', 'static'].includes(parsed.bgMode)
        ? parsed.bgMode
        : base.bgMode,
      bgSpeed: typeof parsed.bgSpeed === 'number' ? parsed.bgSpeed : base.bgSpeed,
      bgIntensity: typeof parsed.bgIntensity === 'number' ? parsed.bgIntensity : base.bgIntensity,
      bgParallax: parsed.bgParallax !== false,
      ambientMotion: parsed.ambientMotion !== false,
      glassOpacity: typeof parsed.glassOpacity === 'number' ? parsed.glassOpacity : base.glassOpacity,
      glassBlur: typeof parsed.glassBlur === 'number' ? parsed.glassBlur : base.glassBlur,
      drawerSize: ['compact', 'default', 'wide'].includes(parsed.drawerSize) ? parsed.drawerSize : base.drawerSize,
      uiAccent: /^#[0-9a-f]{6}$/i.test(parsed.uiAccent || '') ? parsed.uiAccent : base.uiAccent,
      perfProfile: ['ultra', 'balanceado', 'max_fps', 'eco'].includes(parsed.perfProfile) ? parsed.perfProfile : base.perfProfile,
      showFps: Boolean(parsed.showFps),
      shadowsEnabled: parsed.shadowsEnabled !== false,
      lightIntensity: typeof parsed.lightIntensity === 'number' ? parsed.lightIntensity : base.lightIntensity,
      beamSpeed: typeof parsed.beamSpeed === 'number' ? parsed.beamSpeed : base.beamSpeed,
      labelScale: typeof parsed.labelScale === 'number' ? parsed.labelScale : base.labelScale,
      showZz: parsed.showZz !== false,
      showStatusBubbles: parsed.showStatusBubbles !== false,
      showHiveActivity: parsed.showHiveActivity !== false,
      celebrationFx: parsed.celebrationFx !== false,
      followAction: Boolean(parsed.followAction),
      roomColors: parsed.roomColors && typeof parsed.roomColors === 'object' ? parsed.roomColors : {},
      savedLayouts: Array.isArray(parsed.savedLayouts) ? parsed.savedLayouts.slice(0, 16) : [],
    };
  } catch {
    return base;
  }
}

function saveVisualPrefs({ syncRemote = true } = {}) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(state.visualPrefs));
  } catch {}
  if (syncRemote && state.snapshot) {
    clearTimeout(studioSaveTimer);
    studioSaveTimer = setTimeout(() => {
      api('/api/studio-prefs', { method: 'PUT', body: JSON.stringify(state.visualPrefs) }).catch(() => {});
    }, 900);
  }
}

let toastRemainingMs = 0;
let toastStartedAt = 0;

function hideToast() {
  const el = $('toast');
  if (el) el.classList.remove('on');
  clearTimeout(toastTimer);
  toastTimer = null;
  toastRemainingMs = 0;
}

function scheduleToastTimer(ms) {
  clearTimeout(toastTimer);
  toastRemainingMs = Math.max(0, ms);
  toastStartedAt = performance.now();
  if (document.hidden || toastRemainingMs <= 0) return;
  toastTimer = setTimeout(hideToast, toastRemainingMs);
}

function showToast(msg, ms = 3200) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('on');
  scheduleToastTimer(ms);
}

// Regra Sonner / emil-design-eng: pausa o timer do toast quando a aba fica oculta
document.addEventListener('visibilitychange', () => {
  if (!toastRemainingMs) return;
  if (document.hidden) {
    const elapsed = performance.now() - toastStartedAt;
    toastRemainingMs = Math.max(250, toastRemainingMs - elapsed);
    clearTimeout(toastTimer);
    toastTimer = null;
  } else {
    scheduleToastTimer(toastRemainingMs);
  }
});

// Helper GPU-only: indicador deslizante nas abas (.tabs e .mode-switch)
function syncTabIndicator(containerSelector, activeSelector) {
  const box = document.querySelector(containerSelector);
  if (!box) return;
  const active = box.querySelector(activeSelector);
  if (!active || !box.offsetWidth) return;
  let pill = box.querySelector('.tab-pill-bg');
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'tab-pill-bg';
    pill.setAttribute('aria-hidden', 'true');
    box.prepend(pill);
    box.classList.add('has-pill');
  }
  const boxRect = box.getBoundingClientRect();
  const actRect = active.getBoundingClientRect();
  if (!boxRect.width || !actRect.width) return;
  const x = actRect.left - boxRect.left;
  const scaleX = actRect.width / boxRect.width;
  pill.style.width = `${boxRect.width}px`;
  pill.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0) scaleX(${scaleX.toFixed(4)})`;
}

// Helper crossfade com blur(2px) sutil para troca de estado de botões (Enviar -> Enviando -> Enviado)
function morphButtonLabel(btn, nextText) {
  if (!btn) return;
  let span = btn.querySelector('.btn-label-morph') || btn.querySelector('span');
  if (!span) return;
  span.classList.add('btn-label-morph');
  if (span.textContent === nextText) return;
  span.classList.add('morphing');
  setTimeout(() => {
    span.textContent = nextText;
    span.classList.remove('morphing');
  }, 85);
}

// Helper stagger curto e não-uniforme (sem bloquear cliques)
function applyStaggerEntrance(container, itemSelector) {
  if (!container) return;
  const items = container.querySelectorAll(itemSelector);
  for (let i = 0; i < Math.min(5, items.length); i++) {
    items[i].classList.remove('stagger-enter');
    void items[i].offsetWidth;
    items[i].classList.add('stagger-enter');
  }
}

// Helper Hold-to-confirm (clip-path 1.4s linear ao segurar, 200ms ease-out ao soltar)
function bindHoldToConfirm(btn, { durationMs = 1400, hint = 'Segure por 1,4s para confirmar.', onConfirm }) {
  if (!btn) return;
  btn.classList.add('hold-confirm');
  if (!btn.querySelector('.hold-fill')) {
    const fill = document.createElement('span');
    fill.className = 'hold-fill';
    fill.setAttribute('aria-hidden', 'true');
    btn.prepend(fill);
  }
  let timer = null;
  let pointerId = null;
  let confirmed = false;

  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    btn.classList.remove('holding');
    if (pointerId !== null) {
      try { btn.releasePointerCapture(pointerId); } catch {}
      pointerId = null;
    }
  };

  btn.addEventListener('pointerdown', (e) => {
    if (btn.disabled || pointerId !== null) return;
    confirmed = false;
    pointerId = e.pointerId;
    try { btn.setPointerCapture(pointerId); } catch {}
    btn.classList.add('holding');
    timer = setTimeout(() => {
      confirmed = true;
      cancel();
      onConfirm?.();
    }, durationMs);
  });
  btn.addEventListener('pointerup', () => {
    const wasHolding = Boolean(timer);
    cancel();
    if (wasHolding && !confirmed) showToast(hint, 2200);
  });
  btn.addEventListener('pointercancel', cancel);
  btn.addEventListener('click', (e) => {
    if (e.detail === 0) {
      // Acesso via teclado (Enter/Espaço) continua funcionando com confirmação acessível
      onConfirm?.();
    } else {
      e.preventDefault();
    }
  });
}

// Helper: ações por teclado instantâneas (0ms — estilo Raycast)
function runKeyboardInstant(fn) {
  document.body.classList.add('kb-instant');
  try {
    fn();
  } finally {
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('kb-instant')));
  }
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTokens(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  return String(v);
}

function fmtRelativeTime(ts) {
  if (!ts) return 'Sem contato';
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 10) return 'agora';
  if (diff < 60) return `há ${diff}s`;
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)}h`;
  return new Date(ts).toLocaleDateString('pt-BR');
}

function fmtClock(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatInlineMd(escapedLine) {
  const codeTokens = [];
  let s = escapedLine.replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code class="md-inline-code">${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])\*([^*\n]+?)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => codeTokens[Number(i)] || '');
  return s;
}

function renderMarkdownPlain(plain) {
  const lines = String(plain || '').replace(/\r\n/g, '\n').split('\n');
  let out = '';
  let listTag = null;
  const closeList = () => {
    if (listTag) {
      out += `</${listTag}>`;
      listTag = null;
    }
  };
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }
    const hMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (hMatch) {
      closeList();
      out += `<div class="md-h">${formatInlineMd(esc(hMatch[1]))}</div>`;
      continue;
    }
    const ulMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
    if (ulMatch) {
      if (listTag !== 'ul') {
        closeList();
        listTag = 'ul';
        out += '<ul class="md-list">';
      }
      out += `<li>${formatInlineMd(esc(ulMatch[1]))}</li>`;
      continue;
    }
    const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (listTag !== 'ol') {
        closeList();
        listTag = 'ol';
        out += '<ol class="md-list md-ol">';
      }
      out += `<li>${formatInlineMd(esc(olMatch[1]))}</li>`;
      continue;
    }
    closeList();
    out += `<p class="md-p">${formatInlineMd(esc(rawLine))}</p>`;
  }
  closeList();
  return out;
}

function renderRichText(text) {
  const raw = String(text || '');
  const parts = raw.split(/```(\w*)\n?([\s\S]*?)```/g);
  let html = '';
  for (let i = 0; i < parts.length; i += 3) {
    const plain = parts[i];
    if (plain && plain.trim()) html += renderMarkdownPlain(plain);
    if (i + 2 < parts.length) {
      const lang = parts[i + 1] || 'código';
      const code = parts[i + 2].replace(/\n$/, '');
      html += `
        <div class="code-block">
          <div class="code-head">
            <span>${esc(lang)}</span>
            <button type="button" class="btn sm btn-copy-code">Copiar</button>
          </div>
          <pre><code>${esc(code)}</code></pre>
        </div>
      `;
    }
  }
  return html || '<p class="md-p">(sem texto)</p>';
}

function handleDemoSandboxApi(path, opts = {}) {
  const snap = state.snapshot;
  const method = String(opts.method || 'GET').toUpperCase();
  if (path === '/api/studio-prefs') return { ok: true, prefs: state.visualPrefs };
  if (path === '/api/org/layout-mode' && method === 'POST' && snap?.org) {
    const body = JSON.parse(opts.body || '{}');
    snap.org.layoutMode = body.layoutMode === 'unica' ? 'unica' : 'constelacao';
    return { ok: true, layoutMode: snap.org.layoutMode, snapshot: snap };
  }
  const revMatch = path.match(/^\/api\/org\/chains\/([^/]+)\/review$/);
  if (revMatch && method === 'POST' && snap?.org) {
    const body = JSON.parse(opts.body || '{}');
    const c = (snap.org.chains || []).find((x) => x.id === decodeURIComponent(revMatch[1]));
    if (c) {
      if (body.decision === 'reprovar') {
        c.reworkCount = (c.reworkCount || 0) + 1;
        c.stage = 'execucao';
        c.status = 'retrabalho';
      } else {
        const order = ['execucao', 'revisao_squad', 'revisao_cto', 'revisao_boss', 'aprovado_final'];
        const nextIdx = Math.min(order.length - 1, order.indexOf(c.stage) + 1);
        c.stage = order[nextIdx];
        c.status = c.stage === 'aprovado_final' ? 'aprovado_final' : 'aguardando_revisao';
      }
      c.history.push({ at: Date.now(), stage: c.stage, actorId: c.ctoId, actorName: body.decision === 'reprovar' ? 'Revisor (Demo)' : 'Aprovador (Demo)', action: body.decision === 'reprovar' ? 'reprovado' : 'aprovado', note: body.note || 'Simulado no modo demonstração.' });
      colmeia?.disparaLoteComunicacao([{ fromAgentId: c.ctoId || 'demo-boss', toAgentId: body.decision === 'reprovar' ? c.executorId : 'demo-boss', kind: body.decision === 'reprovar' ? 'correcao' : 'resposta' }]);
      return { ok: true, chain: c, snapshot: snap };
    }
  }
  const confMatch = path.match(/^\/api\/org\/chains\/([^/]+)\/confirm-owner$/);
  if (confMatch && method === 'POST' && snap?.org) {
    const c = (snap.org.chains || []).find((x) => x.id === decodeURIComponent(confMatch[1]));
    if (c) c.ownerConfirmed = true;
    return { ok: true, chain: c, snapshot: snap };
  }
  if (path === '/api/org/finops' && snap?.org) {
    const body = JSON.parse(opts.body || '{}');
    snap.org.finops = { ...snap.org.finops, ...body };
    return { ok: true, finops: snap.org.finops, snapshot: snap };
  }
  throw new Error('Modo demonstração (somente leitura) — clique em "Modo Demo · Entrar" no topo para usar sua conta real.');
}

async function api(path, opts = {}) {
  if (state.demoSandbox) {
    return handleDemoSandboxApi(path, opts);
  }
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro HTTP ${res.status}`);
  return data;
}

function isVpsReadOnly() {
  const b = state.snapshot?.bridges?.find((x) => x.nodeId === 'vps');
  return b ? Boolean(b.readOnlyMonitor) : true;
}

function getAllKindAgents() {
  const all = state.snapshot?.agents || [];
  const reals = all.filter((a) => a.originKind === 'real');
  const demos = all.filter((a) => a.originKind === 'demo');
  if (state.showDemoCatalog) return demos.length ? demos : reals;
  return reals.length ? reals : demos;
}

// Vista principal do mapa: apenas agentes NÃO arquivados (preservando tudo no OpenBot!)
function getActiveAgentsPool() {
  return getAllKindAgents().filter((a) => !a.archived);
}

function getArchivedAgentsPool() {
  return getAllKindAgents().filter((a) => a.archived);
}

function normalizeSearch(value) {
  return value.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase();
}

function matchesAgentSearch(agent, query) {
  return !query || normalizeSearch(
    [agent.name, agent.role, agent.model, agent.task, agent.source, agent.provider].join(' ')
  ).includes(query);
}

function getFilteredActiveAgents() {
  const { source, provider, search } = state.filters;
  const query = search.toLowerCase();
  return getActiveAgentsPool().filter((agent) =>
    (source === 'all' || agent.source === source) &&
    (provider === 'all' || agent.provider === provider) &&
    (!query || [agent.name, agent.role, agent.model, agent.task, agent.source, agent.provider].join(' ').toLowerCase().includes(query))
  );
}

function getAgentById(id) {
  return (state.snapshot?.agents || []).find((a) => a.id === id) || null;
}

function getOrchestratorAgent() {
  const pool = getActiveAgentsPool();
  return (
    pool.find((a) => a.id === state.snapshot?.orchestratorId) ||
    pool.find((a) => a.isOrchestrator && !(a.source === 'vps' && isVpsReadOnly())) ||
    pool[0] ||
    null
  );
}

function getAccountLabel(accountId) {
  if (!accountId) return 'Não informada';
  const acc = (state.snapshot?.accounts || []).find((a) => a.id === accountId);
  return acc ? `${acc.label} (${acc.identityLabel})` : accountId;
}

function applyRoomColorOverrides(agents) {
  const map = state.visualPrefs.roomColors || {};
  return agents.map((a) => {
    const customPal = map[a.id];
    if (typeof customPal === 'number' && customPal >= 0 && customPal < PALETA.length) {
      return { ...a, paletteIdx: customPal };
    }
    return a;
  });
}

function applyVisualPrefsToScene() {
  const p = state.visualPrefs;
  document.body.dataset.uiTheme = p.theme || 'grafite';
  const root = document.documentElement.style;
  root.setProperty('--panel-alpha', String(p.glassOpacity ?? 0.94));
  root.setProperty('--glass-blur', `${p.glassBlur ?? 12}px`);
  root.setProperty('--gold', p.uiAccent || '#f4cc7a');
  const drawerWidths = { compact: '330px', default: '396px', wide: '470px' };
  root.setProperty('--drawer-w', drawerWidths[p.drawerSize] || '396px');

  state.showHiveActivity = p.showHiveActivity !== false;

  if (bgEngine) {
    bgEngine.setConfig({
      theme: p.theme,
      mode: p.ambientMotion === false ? 'static' : p.bgMode,
      speed: p.bgSpeed,
      intensity: p.bgIntensity,
      mouseParallax: p.bgParallax,
      perfProfile: p.perfProfile,
    });
  }

  if (colmeia) {
    colmeia.setVisualPrefs({
      theme: p.theme,
      ambientMotion: p.ambientMotion,
    });
    colmeia.setStudioConfig({
      perfProfile: p.perfProfile,
      shadowsEnabled: p.shadowsEnabled,
      lightIntensity: p.lightIntensity,
      beamSpeed: p.beamSpeed,
      labelScale: p.labelScale,
      showZz: p.showZz,
      showStatusBubbles: p.showStatusBubbles,
    });
  }

  // Sincroniza controles do Estúdio
  document.querySelectorAll('.theme-opt').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === p.theme);
  });
  document.querySelectorAll('.bg-mode-opt').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bgMode === p.bgMode);
  });
  document.querySelectorAll('.perf-opt').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.perf === p.perfProfile);
  });
  if ($('rng-bg-speed')) $('rng-bg-speed').value = String(p.bgSpeed);
  if ($('val-bg-speed')) $('val-bg-speed').textContent = `${Number(p.bgSpeed).toFixed(1)}x`;
  if ($('rng-bg-intensity')) $('rng-bg-intensity').value = String(Math.round(p.bgIntensity * 100));
  if ($('val-bg-intensity')) $('val-bg-intensity').textContent = `${Math.round(p.bgIntensity * 100)}%`;
  if ($('chk-bg-parallax')) $('chk-bg-parallax').checked = p.bgParallax !== false;
  if ($('chk-ambient-motion')) $('chk-ambient-motion').checked = p.ambientMotion !== false;
  if ($('rng-glass-opacity')) $('rng-glass-opacity').value = String(Math.round(p.glassOpacity * 100));
  if ($('val-glass-opacity')) $('val-glass-opacity').textContent = `${Math.round(p.glassOpacity * 100)}%`;
  if ($('rng-glass-blur')) $('rng-glass-blur').value = String(p.glassBlur);
  if ($('val-glass-blur')) $('val-glass-blur').textContent = `${p.glassBlur}px`;
  if ($('sel-drawer-size')) $('sel-drawer-size').value = p.drawerSize;
  if ($('inp-ui-accent')) $('inp-ui-accent').value = p.uiAccent;
  if ($('chk-show-fps')) $('chk-show-fps').checked = Boolean(p.showFps);
  if ($('fps-badge')) $('fps-badge').classList.toggle('hidden', !p.showFps || !state.snapshot);
  if ($('chk-shadows')) $('chk-shadows').checked = p.shadowsEnabled !== false;
  if ($('rng-light-intensity')) $('rng-light-intensity').value = String(Math.round(p.lightIntensity * 100));
  if ($('val-light-intensity')) $('val-light-intensity').textContent = `${Math.round(p.lightIntensity * 100)}%`;
  if ($('rng-beam-speed')) $('rng-beam-speed').value = String(p.beamSpeed);
  if ($('val-beam-speed')) $('val-beam-speed').textContent = `${Number(p.beamSpeed).toFixed(1)}x`;
  if ($('rng-label-scale')) $('rng-label-scale').value = String(Math.round(p.labelScale * 100));
  if ($('val-label-scale')) $('val-label-scale').textContent = `${Math.round(p.labelScale * 100)}%`;
  if ($('chk-show-zz')) $('chk-show-zz').checked = p.showZz !== false;
  if ($('chk-show-bubbles')) $('chk-show-bubbles').checked = p.showStatusBubbles !== false;
  if ($('chk-hive-activity-always')) $('chk-hive-activity-always').checked = state.showHiveActivity;
  if ($('chk-show-hive-activity')) $('chk-show-hive-activity').checked = state.showHiveActivity;
  if ($('chk-celebration-fx')) $('chk-celebration-fx').checked = p.celebrationFx !== false;
  if ($('btn-follow-action')) {
    const on = Boolean(p.followAction);
    $('btn-follow-action').classList.toggle('active', on);
    $('btn-follow-action').setAttribute('aria-pressed', String(on));
  }
  setTimeout(updateViewportInsets, 40);
}

// Inicializa Background Engine imediatamente (inclusive atrás da tela de login!)
if ($('bg-canvas')) {
  bgEngine = new BackgroundEngine($('bg-canvas'));
  applyVisualPrefsToScene();
  bgEngine.start();
}

// Monitor leve de FPS (a cada 650ms somente quando ativo)
setInterval(() => {
  if (!colmeia) return;
  const stats = colmeia.getPerfStats();
  const label = `${stats.fps} FPS · ${stats.profile} · ${stats.drawCalls} calls`;
  if ($('studio-fps-live')) $('studio-fps-live').textContent = `${stats.fps} FPS`;
  if (state.visualPrefs.showFps && $('fps-badge') && state.snapshot) {
    $('fps-badge').classList.remove('hidden');
    $('fps-badge').textContent = label;
  }
}, 650);

// ---------- Enquadramento dinâmico (mantém mapa visível ao lado do painel lateral) ----------
function updateViewportInsets() {
  const topbar = $('hud-top').getBoundingClientRect();
  if (!topbar.height) return;
  const drawer = $('drawer').getBoundingClientRect();
  const dock = $('dock-wrap').getBoundingClientRect();
  const stage = $('map-stage');
  const root = document.documentElement.style;
  const isLandscapeMobile = innerWidth <= 1050 && innerHeight <= 540 && innerWidth > innerHeight;
  const mobile = innerWidth <= 780 && !isLandscapeMobile;
  const workspaceGap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--workspace-gap')) || 8;

  root.setProperty('--topbar-h', `${Math.ceil(topbar.bottom)}px`);
  root.setProperty('--drawer-shift', `${!mobile && !isLandscapeMobile && state.drawerOpen ? Math.ceil(drawer.width + workspaceGap) : 0}px`);
  if (!mobile && !isLandscapeMobile && dock.height) {
    root.setProperty('--desktop-stage-bottom', `${Math.ceil(innerHeight - dock.top + workspaceGap)}px`);
  }
  if (!stage.getClientRects().length) return;

  const frame = stage.getBoundingClientRect();
  const header = stage.querySelector('.map-head').getBoundingClientRect();
  const hiveBar = $('hive-constellation-bar')?.getBoundingClientRect();
  const topBound = Math.ceil(Math.max(header.bottom, hiveBar?.height ? hiveBar.bottom : 0));
  const footer = stage.querySelector('.map-foot').getBoundingClientRect();
  const bottomInset = footer.height > 0 ? Math.ceil(innerHeight - footer.top) : Math.ceil(innerHeight - frame.bottom + 4);
  root.setProperty('--map-head-bottom', `${topBound}px`);
  root.setProperty('--map-foot-inset', `${bottomInset}px`);
  colmeia?.setViewportInsets({
    top: topBound,
    bottom: bottomInset,
    left: Math.ceil(frame.left + 8),
    right: Math.ceil(innerWidth - frame.right + 8),
  });
}

// ---------- Autenticação ----------
async function checkAuth() {
  const params = new URLSearchParams(location.search);
  if (params.get('demo') === '1' || params.get('demo') === 'true') {
    enterDemoSandbox();
    return;
  }
  try {
    const health = await api('/api/health').catch(() => null);
    if (health?.twoFactorRequired) {
      $('auth-subtitle').textContent = 'Entre com sua senha e confirme o código enviado por e-mail.';
      $('btn-login-submit').textContent = 'Continuar';
    }
    const me = await api('/api/auth/me');
    if (me.authenticated) {
      enterHive();
    } else {
      $('auth-overlay').classList.remove('hidden');
    }
  } catch {
    $('auth-overlay').classList.remove('hidden');
  }
}

$('form-login-step1').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('auth-error').textContent = '';
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  try {
    const res = await api('/api/auth/login-start', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.directLogin) {
      enterHive();
      return;
    }
    state.authChallenge = { challengeId: res.challengeId, email };
    $('otp-email-mask').textContent = res.maskedEmail || email;
    $('form-login-step1').classList.add('hidden');
    $('form-login-step2').classList.remove('hidden');
    if (res.devPreviewCode) {
      $('dev-otp-box').classList.remove('hidden');
      $('dev-otp-box').innerHTML = `<strong>Modo Dev Local:</strong> código 2FA de teste: <strong>${esc(res.devPreviewCode)}</strong>`;
    } else {
      $('dev-otp-box').classList.add('hidden');
    }
    $('login-otp').focus();
    startResendCooldown(45);
  } catch (err) {
    $('auth-error').textContent = err.message;
  }
});

$('btn-back-login').addEventListener('click', () => {
  $('form-login-step2').classList.add('hidden');
  $('form-login-step1').classList.remove('hidden');
  $('auth-error').textContent = '';
});

function startResendCooldown(sec) {
  const btn = $('btn-resend-otp');
  clearInterval(state.resendCooldownTimer);
  let left = sec;
  btn.disabled = true;
  btn.textContent = `Reenviar código (${left}s)`;
  state.resendCooldownTimer = setInterval(() => {
    left--;
    if (left <= 0) {
      clearInterval(state.resendCooldownTimer);
      btn.disabled = false;
      btn.textContent = 'Reenviar código por e-mail';
    } else {
      btn.textContent = `Reenviar código (${left}s)`;
    }
  }, 1000);
}

$('btn-resend-otp').addEventListener('click', async () => {
  if (!state.authChallenge) return;
  $('auth-error').textContent = '';
  try {
    const res = await api('/api/auth/resend-2fa', {
      method: 'POST',
      body: JSON.stringify({ challengeId: state.authChallenge.challengeId, email: state.authChallenge.email }),
    });
    if (res.devPreviewCode) {
      $('dev-otp-box').classList.remove('hidden');
      $('dev-otp-box').innerHTML = `<strong>Modo Dev Local:</strong> novo código 2FA: <strong>${esc(res.devPreviewCode)}</strong>`;
    }
    showToast('Novo código 2FA enviado por e-mail.');
    startResendCooldown(45);
  } catch (err) {
    $('auth-error').textContent = err.message;
  }
});

$('form-login-step2').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('auth-error').textContent = '';
  if (!state.authChallenge) return;
  const code = $('login-otp').value.trim();
  try {
    await api('/api/auth/verify-2fa', {
      method: 'POST',
      body: JSON.stringify({ challengeId: state.authChallenge.challengeId, email: state.authChallenge.email, code }),
    });
    enterHive();
  } catch (err) {
    $('auth-error').textContent = err.message;
  }
});

$('btn-logout').addEventListener('click', async () => {
  closeMoreMenu();
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  location.reload();
});

bindHoldToConfirm($('btn-revoke-all'), {
  hint: 'Segure "Desconectar todos" por 1,4s para confirmar.',
  onConfirm: async () => {
    closeMoreMenu();
    await api('/api/auth/revoke-all', { method: 'POST' }).catch(() => {});
    location.reload();
  },
});

// ---------- Entrada no Modo Demonstração Interativa (100% isolado, zero dados reais) ----------
let demoBeamTimer = null;
async function enterDemoSandbox() {
  state.demoSandbox = true;
  document.body.classList.add('is-demo-mode');
  $('btn-exit-demo')?.classList.remove('hidden');
  $('auth-overlay').classList.add('hidden');
  $('hud-top').classList.remove('hidden');
  $('map-stage').classList.remove('hidden');
  $('drawer').classList.remove('hidden');
  $('dock-wrap').classList.remove('hidden');
  $('mobile-nav').classList.remove('hidden');
  updateViewportInsets();

  if (!robotPreview) robotPreview = new RobotPreview3D();
  if (!colmeia) {
    colmeia = new Colmeia3D($('c'), $('camada'), {
      onSelectAgent: (id, pt) => selectAgent(id, { openPopover: true, point: pt }),
      onSelectHive: (hiveId) => orgUi?.selectHiveFocus(hiveId),
      onOpenFlowResponse: (id) => openAgentFlow(id, { focusLatestResponse: true }),
      onClickEmpty: () => {
        state.selectedAgentId = null;
        colmeia?.setSelecionado(null);
        closePopover();
        renderQuickAgentsList();
      },
      onMoveAgent: () => showToast('Modo demonstração — entre com sua conta para mover e salvar quartos reais.'),
      onZoomChange: renderMapZoom,
      onToast: (m) => showToast(m),
    });
    applyVisualPrefsToScene();
    await colmeia.iniciar();
    $('c').tabIndex = 0;
  }

  state.wsConnected = true;
  const demoSnap = createDemoSandboxSnapshot();
  applySnapshot(demoSnap);
  updateViewportInsets();
  showToast('Modo demonstração ativo — explore a Constelação 3D, a Cadeia de Aprovação e a Equipe de Professora!', 4200);

  clearInterval(demoBeamTimer);
  const demoPairs = [
    ['demo-boss', 'demo-dev-cto', 'delegacao'],
    ['demo-dev-qa', 'demo-dev-cto', 'resposta'],
    ['demo-boss', 'demo-fin-cto', 'consulta'],
    ['demo-red-cto', 'demo-blue-cto', 'correcao'],
    ['demo-edit-cto', 'demo-soc-cto', 'delegacao'],
    ['demo-edu-cto', 'demo-boss', 'resposta'],
  ];
  let idx = 0;
  demoBeamTimer = setInterval(() => {
    if (!state.demoSandbox || document.hidden || !colmeia) return;
    const [f, t, k] = demoPairs[idx++ % demoPairs.length];
    colmeia.enfileirarTrajeto(f, t, k);
  }, 4500);
}

$('btn-enter-demo')?.addEventListener('click', () => enterDemoSandbox());
$('btn-exit-demo')?.addEventListener('click', () => {
  clearInterval(demoBeamTimer);
  const url = new URL(location.href);
  url.searchParams.delete('demo');
  location.href = url.toString();
});

// ---------- Entrada na Colmeia EDY ----------
async function enterHive() {
  state.demoSandbox = false;
  document.body.classList.remove('is-demo-mode');
  $('btn-exit-demo')?.classList.add('hidden');
  $('auth-overlay').classList.add('hidden');
  $('hud-top').classList.remove('hidden');
  $('map-stage').classList.remove('hidden');
  $('drawer').classList.remove('hidden');
  $('dock-wrap').classList.remove('hidden');
  $('mobile-nav').classList.remove('hidden');
  updateViewportInsets();

  if (!robotPreview) {
    robotPreview = new RobotPreview3D();
  }

  if (!colmeia) {
    colmeia = new Colmeia3D($('c'), $('camada'), {
      onSelectAgent: (id, pt) => selectAgent(id, { openPopover: true, point: pt }),
      onSelectHive: (hiveId) => orgUi?.selectHiveFocus(hiveId),
      onOpenFlowResponse: (id) => openAgentFlow(id, { focusLatestResponse: true }),
      onClickEmpty: () => {
        state.selectedAgentId = null;
        colmeia?.setSelecionado(null);
        closePopover();
        renderQuickAgentsList();
      },
      onMoveAgent: (agentId, targetCell) => handleMoveAgent(agentId, targetCell),
      onZoomChange: renderMapZoom,
      onToast: (m) => showToast(m),
    });
    applyVisualPrefsToScene();
    await colmeia.iniciar();
    $('c').tabIndex = 0;

    let resizeRaf = 0;
    const scheduleInsets = () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        updateViewportInsets();
      });
    };
    const ro = new ResizeObserver(scheduleInsets);
    ro.observe($('hud-top'));
    ro.observe($('dock-wrap'));
    ro.observe($('drawer'));
    ro.observe($('map-stage'));
    ro.observe(document.querySelector('.map-head'));
    ro.observe(document.querySelector('.map-foot'));
  }

  updateViewportInsets();
  requestAnimationFrame(() => {
    syncTabIndicator('.tabs', '.tab-btn.active');
    syncTabIndicator('.mode-switch', '.mode-btn.active');
  });
  const snap = await api('/api/state');
  applySnapshot(snap);
  connectWebSocket();
}

const materialPreviewCache = new Map();
const LAZY_IMG_PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="100%" height="100%" fill="#11162a"/><text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="11">Carregando imagem...</text></svg>');

function hydrateLazyMaterialPreviews(container) {
  if (!container || state.demoMode) return;
  container.querySelectorAll('img.lazy-mat-img[data-mat-id]').forEach(async (img) => {
    const id = img.dataset.matId;
    if (!id || img.dataset.loaded === '1') return;
    img.dataset.loaded = '1';
    if (materialPreviewCache.has(id)) {
      const cached = materialPreviewCache.get(id);
      if (cached) img.src = cached;
      return;
    }
    try {
      const res = await fetch(`/api/materials/${encodeURIComponent(id)}/preview`, { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.previewUrl) {
        materialPreviewCache.set(id, data.previewUrl);
        img.src = data.previewUrl;
      }
    } catch {}
  });
}

function playDeliveryChime() {
  if (localStorage.getItem('colmeia_notify_deliveries') === '0') return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [587.33, 880.0, 1174.66]; // D5 -> A5 -> D6 (acorde suave e limpo)
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + idx * 0.08;
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.48);
    });
  } catch {}
}

function notifyFinalDelivery(title, hiveName) {
  playDeliveryChime();
  showToast(`Entrega final aprovada (${hiveName || 'Colmeia'}): ${title}`);
  if (localStorage.getItem('colmeia_notify_deliveries') === '0') return;
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Colmeia Office · Entrega Final Aprovada', {
        body: `${hiveName ? `[${hiveName}] ` : ''}${title}`,
        icon: '/icons/icon-192.png',
      });
    }
  } catch {}
}

function connectWebSocket() {
  if (state.ws && state.ws.readyState <= 1) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws/hive`);
  state.ws = ws;

  ws.addEventListener('open', () => {
    state.wsConnected = true;
    renderTopStatus();
  });
  ws.addEventListener('message', (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'snapshot') applySnapshot(msg.data);
      else if (msg.type === 'beam' && colmeia) colmeia.disparaFeixe(msg.fromCell, msg.toCell, msg.kind);
      else if (msg.type === 'chain_final_delivered') {
        notifyFinalDelivery(msg.title || 'Nova entrega pronta', msg.hiveName || '');
      }
      else if (msg.type === 'comm_burst' && colmeia && Array.isArray(msg.events)) {
        colmeia.disparaLoteComunicacao(msg.events);
        const first = msg.events[0];
        if (first) {
          const fAg = getAgentById(first.fromAgentId);
          showLiveCommTicker(
            `${nomeCurtoMapa(fAg?.name || 'Orquestrador')} coordenou ${msg.events.length} agente(s): ${String(first.summary || '').slice(0, 72)}`,
            first.fromAgentId,
            first.toAgentId
          );
          maybeFollowAction(first.fromAgentId, first.toAgentId, first.kind || 'delegacao');
        }
      }
    } catch {}
  });
  ws.addEventListener('close', () => {
    state.wsConnected = false;
    renderTopStatus();
    setTimeout(connectWebSocket, 3000);
  });
}

setInterval(() => {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify({ type: 'ping' }));
  }
}, 25_000);

// ---------- Aplicação de Snapshot ----------
function applySnapshot(snap) {
  state.snapshot = snap;
  const activePool = getActiveAgentsPool();

  if (!state.chatTargetId || !getAgentById(state.chatTargetId)) {
    state.chatTargetId = getOrchestratorAgent()?.id || activePool[0]?.id || null;
  }

  if (colmeia) {
    colmeia.setAdaptiveFps?.(localStorage.getItem('colmeia_adaptive_fps') !== '0');
    colmeia.setAutoFpsGuard?.(localStorage.getItem('colmeia_auto_fps_guard') !== '0');
    colmeia.setShowOrgLinks?.(localStorage.getItem('colmeia_show_org_links') !== '0');
    const decorated = applyRoomColorOverrides(activePool);
    const res = colmeia.sync(decorated, snap.org || null);
    state.renderedCount = res.rendered;
    state.hiddenOverflowCount = res.hiddenOverflowCount;
    colmeia.setFiltro(state.filters);
    colmeia.setSelecionado(state.selectedAgentId);
  }

  // Checa entregas aprovadas de primeira ainda não celebradas (estritamente 1 vez por entrega!)
  checkPendingCelebrations(snap);
  // Processa trajetos de comunicação confirmados pelo OpenBot (respeita filtro de seleção / Mostrar atividade da colmeia)
  processConfirmedComms(snap);

  renderTopStatus();
  renderPendingPanel();
  renderOrchestratorSelect();
  renderQuickAgentsList();
  renderArchivedList();
  renderAccounts();
  renderOverviewCard();
  renderLiveOrchHub();
  renderFlowPanel();
  renderTasksBoard();
  orgUi?.renderAll();
  renderLiveCommTickerFromSnapshot();
  renderEvolutionPanel();
  renderEditForm();
  renderComposerDestination();
  renderMissionFeedback();
  renderRecentDrawer();
  renderSavedLayoutsList();
  if ($('fps-badge')) $('fps-badge').classList.toggle('hidden', !state.visualPrefs.showFps);
  if (state.popoverOpen && state.selectedAgentId) {
    renderPopover(state.selectedAgentId);
  }
  syncRobotPreviewHost();
  updateViewportInsets();
}

function checkPendingCelebrations(snap) {
  if (!colmeia || !snap?.deliveryReviews) return;
  for (const rev of snap.deliveryReviews) {
    if (!rev.firstPassApproved || rev.qualityScore < 85 || rev.celebrated) continue;
    if (state.celebratedDeliveryIds.has(rev.id)) continue;
    state.celebratedDeliveryIds.add(rev.id);

    const ag = getAgentById(rev.agentId);
    if (ag && !ag.archived) {
      colmeia.celebrarEntrega(rev.agentId, 'Aprovada de 1ª!', { enabled: state.visualPrefs.celebrationFx !== false });
      showToast(`${ag.name}: entrega aprovada de primeira (${rev.qualityScore}/100)!`, 3600);
    }
    // Marca no backend para jamais repetir após recarregar
    api(`/api/deliveries/${encodeURIComponent(rev.id)}/celebrated`, { method: 'POST', body: '{}' }).catch(() => {});
  }
}

let lastFollowCameraAt = 0;
function maybeFollowAction(fromAgentId, toAgentId, kind = 'consulta') {
  if (!state.visualPrefs.followAction || !colmeia || document.hidden || state.modoMover) return;
  const now = Date.now();
  if (now - lastFollowCameraAt < 3500) return;
  const targetId = toAgentId || fromAgentId;
  if (!targetId) return;
  lastFollowCameraAt = now;
  if (fromAgentId && toAgentId) {
    colmeia.destacarParComunicacao(fromAgentId, toAgentId, kind);
  }
  colmeia.focarAgente(targetId);
}

function processConfirmedComms(snap) {
  if (!colmeia || !Array.isArray(snap?.agentComms)) return;
  const confirmed = snap.agentComms.filter((c) => c.confirmedByOpenBot);

  if (!state.commInitialized) {
    state.commInitialized = true;
    const now = Date.now();
    for (const c of confirmed) {
      // Na primeira carga, ignora histórico antigo; só anima se for muito recente (< 15s)
      if (now - (c.createdAt || 0) > 15_000) state.seenCommIds.add(c.id);
    }
  }

  const focusAgentId = state.selectedAgentId || getOrchestratorAgent()?.id || null;
  const fresh = [];
  for (const c of confirmed) {
    if (state.seenCommIds.has(c.id)) continue;
    state.seenCommIds.add(c.id);
    if (state.showHiveActivity || (focusAgentId && (c.fromAgentId === focusAgentId || c.toAgentId === focusAgentId))) {
      fresh.push(c);
    }
  }

  // Escalona apenas as animações (sem atrasar a entrega real) e pausa se a aba estiver oculta
  if (document.hidden || !fresh.length) return;
  fresh.forEach((c, idx) => {
    colmeia.enfileirarTrajeto(c.fromAgentId, c.toAgentId, c.kind || 'consulta', { staggerIndex: idx });
  });
  const latest = fresh[fresh.length - 1];
  if (latest) maybeFollowAction(latest.fromAgentId, latest.toAgentId, latest.kind || 'consulta');
}

// ---------- HUD Superior ----------
function renderTopStatus() {
  const s = state.snapshot;
  if (!s) return;
  const activePool = getActiveAgentsPool();
  const archivedPool = getArchivedAgentsPool();
  const localNode = s.bridges.find((b) => b.nodeId === 'local');
  const vpsNode = s.bridges.find((b) => b.nodeId === 'vps');

  const wsPill = $('pill-ws');
  wsPill.classList.toggle('on', state.wsConnected);
  wsPill.querySelector('span').textContent = state.wsConnected ? 'Online' : 'Reconectando';

  const locPill = $('pill-local');
  locPill.classList.toggle('on', Boolean(localNode?.online));
  locPill.querySelector('span').textContent = localNode?.online ? 'Local' : 'Local off';
  locPill.title = localNode?.online
    ? `Local conectado (${localNode.syncedAgents} agentes · último contato ${fmtRelativeTime(localNode.lastSeenAt)})`
    : `Local desconectado (último contato ${fmtRelativeTime(localNode?.lastSeenAt)})`;

  const vpsPill = $('pill-vps');
  vpsPill.classList.toggle('on', Boolean(vpsNode?.online));
  vpsPill.querySelector('span').textContent = vpsNode?.online ? 'VPS (leitura)' : 'VPS off';
  vpsPill.title = `VPS em modo acompanhamento · último contato ${fmtRelativeTime(vpsNode?.lastSeenAt)}`;

  const ativosAgora = activePool.filter((a) =>
    a.online && ['trabalhando', 'em_andamento', 'pensando', 'preparando_resposta', 'corrigindo'].includes(a.status)
  ).length;
  $('metrics-summary').textContent = state.showDemoCatalog
    ? `Catálogo demo · ${activePool.length} ilustrativos`
    : `${activePool.length} na vista · ${ativosAgora} em atividade · ${archivedPool.length} arquivados`;

  $('archived-count-top').textContent = String(archivedPool.length);
  const activeTasksCount = (s.tasks || []).filter((t) => t.status !== 'concluida').length;
  if ($('tasks-count-top')) $('tasks-count-top').textContent = String((s.tasks || []).length);
  if ($('btn-open-tasks')) $('btn-open-tasks').classList.toggle('has-pending', activeTasksCount > 0);

  const ovPill = $('pill-overflow');
  if (state.hiddenOverflowCount > 0) {
    ovPill.classList.remove('hidden');
    ovPill.textContent = `+${state.hiddenOverflowCount} ocultos`;
  } else {
    ovPill.classList.add('hidden');
  }

  $('pill-measured').textContent = `Medido: ${fmtTokens(s.metrics.measuredTokensTotal)} tk · US$ ${Number(s.metrics.measuredCostUsd || 0).toFixed(2)}`;
  $('pill-tokens').textContent = `Estimativa: ${s.metrics.savingsPct}%`;
  $('tokens-explain-card').textContent = s.metrics.estimationDetail;
  $('lbl-toggle-demo').textContent = state.showDemoCatalog ? 'Catálogo demo: ligado' : 'Catálogo demo: desligado';
}

function renderOrchestratorSelect() {
  const pool = getActiveAgentsPool();
  const orch = getOrchestratorAgent();
  const sel = $('select-orchestrator');
  sel.innerHTML = pool
    .map((a) => {
      const ro = a.source === 'vps' && isVpsReadOnly();
      return `<option value="${esc(a.id)}" ${ro ? 'disabled' : ''}>${esc(nomeCurtoMapa(a.name))}${ro ? ' (VPS)' : ''}</option>`;
    })
    .join('');
  if (orch) sel.value = orch.id;

  const targetSel = $('task-target-agent');
  if (targetSel) {
    const prev = targetSel.value;
    targetSel.innerHTML =
      `<option value="auto">Automático (pelo Orquestrador)</option>` +
      pool
        .map((a) => {
          const ro = a.source === 'vps' && isVpsReadOnly();
          return `<option value="${esc(a.id)}" ${ro ? 'disabled' : ''}>${esc(a.name)}${ro ? ' (VPS leitura)' : ''}</option>`;
        })
        .join('');
    if (prev && [...targetSel.options].some((option) => option.value === prev && !option.disabled)) {
      targetSel.value = prev;
    }
  }

  const corrSel = $('task-corrector');
  if (corrSel) {
    const prev = corrSel.value;
    corrSel.innerHTML =
      `<option value="auto">Automático</option>` +
      pool
        .filter((a) => !(a.source === 'vps' && isVpsReadOnly()))
        .map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`)
        .join('');
    if (prev && [...corrSel.options].some((option) => option.value === prev)) corrSel.value = prev;
  }
}

// ---------- Prévia 3D Interativa do Robô ----------
function syncRobotPreviewHost() {
  if (!robotPreview) return;
  const ag = getAgentById(state.selectedAgentId) || getOrchestratorAgent();
  if (!ag) {
    robotPreview.detach();
    return;
  }
  if (state.popoverOpen && !$('agent-popover').classList.contains('hidden')) {
    robotPreview.attach($('pop-preview-stage'), ag);
  } else if (state.drawerOpen && state.activeTab === 'overview' && !$('ov-preview-wrap').classList.contains('hidden')) {
    robotPreview.attach($('ov-preview-stage'), ag);
  } else {
    robotPreview.detach();
  }
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-preview-action]');
  if (!btn || !robotPreview) return;
  const action = btn.dataset.previewAction;
  if (action === 'spin') robotPreview.spinStep(Math.PI / 2);
  else robotPreview.animate(action);
});

// ---------- Ficha Compacta Contextual ----------
function openPopover(agentId, point) {
  const ag = getAgentById(agentId);
  if (!ag) return;
  state.popoverOpen = true;
  state.popoverTrigger = point?.trigger || $('c');
  renderPopover(agentId);

  const pop = $('agent-popover');
  pop.classList.remove('hidden');

  const frame = $('map-stage').getBoundingClientRect();
  const bounds = frame.width ? frame : { left: 0, right: innerWidth, top: 62, bottom: innerHeight - 60 };
  const margin = 8;
  const minLeft = bounds.left + margin;
  const maxRight = bounds.right - margin;
  const minTop = bounds.top + margin;
  const maxBottom = bounds.bottom - margin;
  pop.style.maxWidth = `${maxRight - minLeft}px`;
  pop.style.maxHeight = `${maxBottom - minTop}px`;

  const rect = pop.getBoundingClientRect();
  const basePt = point && typeof point.x === 'number' ? point : colmeia?.getAgentScreenPoint(agentId);
  let left = (minLeft + maxRight - rect.width) / 2;
  let top = (minTop + maxBottom - rect.height) / 2;
  if (basePt) {
    const gap = point?.target === 'robot' ? 54 : 36;
    const fitsRight = basePt.x + gap + rect.width <= maxRight;
    const fitsLeft = basePt.x - gap - rect.width >= minLeft;
    if (fitsRight && (basePt.x <= (minLeft + maxRight) / 2 || !fitsLeft)) {
      left = basePt.x + gap;
    } else if (fitsLeft) {
      left = basePt.x - gap - rect.width;
    } else {
      left = maxRight - rect.width;
    }
    top = basePt.y - rect.height * 0.45;
  }
  left = Math.max(minLeft, Math.min(left, maxRight - rect.width));
  top = Math.max(minTop, Math.min(top, maxBottom - rect.height));
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;

  // Origin-aware popover (emil-design-eng): escala a partir do quarto clicado!
  if (basePt) {
    const ox = Math.max(12, Math.min(rect.width - 12, basePt.x - left));
    const oy = Math.max(12, Math.min(rect.height - 12, basePt.y - top));
    pop.style.setProperty('--pop-origin-x', `${Math.round(ox)}px`);
    pop.style.setProperty('--pop-origin-y', `${Math.round(oy)}px`);
  }

  syncRobotPreviewHost();
  if (point?.keyboard) $('pop-name').focus({ preventScroll: true });
}

function renderPopover(agentId) {
  const ag = getAgentById(agentId);
  if (!ag) return;
  const ro = ag.source === 'vps' && isVpsReadOnly();

  $('pop-crown-icon').classList.toggle('hidden', !ag.isOrchestrator);
  $('pop-name').textContent = ag.name;
  $('pop-role').textContent = ag.role;

  const stLabel = STATUS_PT[ag.status] || ag.status;
  const stCls =
    ag.status === 'offline'
      ? 'err'
      : ['trabalhando', 'em_andamento', 'pensando', 'preparando_resposta', 'corrigindo', 'respondeu', 'terminou'].includes(ag.status)
        ? 'ok'
        : 'warn';

  $('pop-meta').innerHTML = `
    <span class="badge ${stCls}">${esc(stLabel)}</span>
    <span class="badge ${ag.online ? 'ok' : 'warn'}">${ag.online ? 'Online' : `Último contato ${esc(fmtRelativeTime(ag.lastSeenAt))}`}</span>
    ${ag.installedUpgrades?.length ? `<span class="badge ok">${ag.installedUpgrades.length} upgrade(s)</span>` : ''}
  `;
  orgUi?.renderPopoverOrgExtras(ag.id);

  // Oferta pendente de upgrade do quarto (3 opções) direto na ficha!
  const pendingOffer = (state.snapshot?.pendingUpgradeOffers || []).find(
    (o) => o.agentId === ag.id && o.status === 'pendente' && o.options.length > 0
  );
  const upgBox = $('pop-upgrade-box');
  if (pendingOffer) {
    upgBox.classList.remove('hidden');
    upgBox.innerHTML = `
      <div style="font-weight:700; color:var(--gold); margin-bottom:2px;">Recompensa do quarto disponível</div>
      <div style="color:var(--muted); font-size:10.5px;">Escolha 1 item visual para o favo de ${esc(ag.name)}:</div>
      <div class="upgrade-options-grid">
        ${pendingOffer.options
          .map(
            (opt) =>
              `<button type="button" class="upgrade-opt-btn" data-choose-upgrade="${esc(pendingOffer.id)}" data-item-id="${esc(opt.id)}" data-agent-id="${esc(ag.id)}" title="${esc(opt.description)}">${esc(opt.shortLabel)}</button>`
          )
          .join('')}
      </div>
    `;
  } else {
    upgBox.classList.add('hidden');
    upgBox.innerHTML = '';
  }

  // Decisão de função mista direto na ficha
  const mixBox = $('pop-mixed-box');
  if (ag.mixedRole && ag.mixedRoleDecision === 'pending') {
    mixBox.classList.remove('hidden');
    mixBox.innerHTML = `
      <div style="font-weight:700; color:var(--cyan);">Função mista — sua decisão</div>
      <div style="color:var(--muted); font-size:10.5px; margin:2px 0 6px;">${esc(ag.mixedRoleReason || 'Decida manter na vista principal ou arquivar.')}</div>
      <div style="display:flex; gap:5px;">
        <button type="button" class="btn sm cyan" data-mixed-decision="keep" data-agent-id="${esc(ag.id)}">Manter na vista</button>
        <button type="button" class="btn sm" data-mixed-decision="archive" data-agent-id="${esc(ag.id)}">Arquivar</button>
      </div>
    `;
  } else {
    mixBox.classList.add('hidden');
    mixBox.innerHTML = '';
  }

  $('pop-readonly-note').classList.toggle('hidden', !ro);
  $('pop-chat-btn').disabled = ro;
  if ($('pop-make-orch-btn')) {
    $('pop-make-orch-btn').classList.toggle('hidden', Boolean(ag.isOrchestrator));
    $('pop-make-orch-btn').disabled = ro;
  }
}

async function promoteToOrchestrator(agentId) {
  if (!agentId) return;
  try {
    const snap = await api('/api/orchestrator', {
      method: 'POST',
      body: JSON.stringify({ agentId }),
    });
    applySnapshot(snap);
    const ag = getAgentById(agentId);
    showToast(`${nomeCurtoMapa(ag?.name || 'Agente')} agora é o Orquestrador central [0,0] com a coroa!`);
  } catch (err) {
    showToast(err.message);
  }
}

function closePopover({ restoreFocus = true } = {}) {
  if (!state.popoverOpen) return;
  const popover = $('agent-popover');
  const focusInside = popover.contains(document.activeElement);
  const trigger = state.popoverTrigger;
  state.popoverOpen = false;
  state.popoverTrigger = null;
  popover.classList.add('hidden');
  syncRobotPreviewHost();
  if (!restoreFocus || !focusInside) return;

  const stage = $('map-stage');
  if (!stage.getClientRects().length) {
    document.querySelector('#mobile-nav [data-mob="map"]')?.focus({ preventScroll: true });
    return;
  }

  let focusTarget = trigger?.isConnected && trigger.getClientRects().length ? trigger : $('c');
  if (focusTarget.closest('#camada')) {
    const element = focusTarget.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    const x = element.left + element.width / 2;
    const y = element.top + element.height / 2;
    if (x < frame.left || x > frame.right || y < frame.top || y > frame.bottom) focusTarget = $('c');
  }
  focusTarget.focus({ preventScroll: true });
  if (document.activeElement !== focusTarget) $('c').focus({ preventScroll: true });
}

$('pop-close').addEventListener('click', () => closePopover());
$('pop-chat-btn').addEventListener('click', () => {
  if (!state.selectedAgentId) return;
  setChatTarget(state.selectedAgentId);
  closePopover({ restoreFocus: false });
  if (innerWidth <= 780) setMobileView('composer');
  $('chat-input').focus();
});
$('pop-flow-btn').addEventListener('click', () => {
  if (!state.selectedAgentId) return;
  openAgentFlow(state.selectedAgentId);
  $('conv-agent-select').focus({ preventScroll: true });
});
$('pop-zoom-btn').addEventListener('click', (e) => {
  if (!state.selectedAgentId) return;
  closePopover({ restoreFocus: false });
  $('c').focus({ preventScroll: true });
  colmeia?.focarAgente(state.selectedAgentId, { immediate: e.detail === 0 });
  showToast('Aproximando câmera no quarto selecionado (tecla 0 enquadra o mapa).');
});
$('pop-make-orch-btn')?.addEventListener('click', async () => {
  if (!state.selectedAgentId) return;
  await promoteToOrchestrator(state.selectedAgentId);
  closePopover();
});
$('pop-inspector-btn').addEventListener('click', () => {
  closePopover({ restoreFocus: false });
  setDrawerOpen(true, 'overview');
  document.querySelector('[data-tab="overview"]').focus({ preventScroll: true });
});

// Delegação de clique para escolher upgrade e decisão de função mista (na ficha ou no inspetor)
document.addEventListener('click', async (e) => {
  const upgBtn = e.target.closest('[data-choose-upgrade]');
  if (upgBtn) {
    const offerId = upgBtn.dataset.chooseUpgrade;
    const itemId = upgBtn.dataset.itemId;
    const agentId = upgBtn.dataset.agentId;
    upgBtn.disabled = true;
    try {
      const res = await api(`/api/agents/${encodeURIComponent(agentId)}/upgrades/choose`, {
        method: 'POST',
        body: JSON.stringify({ offerId, itemId }),
      });
      if (res.snapshot) applySnapshot(res.snapshot);
      showToast(`Upgrade "${res.item?.name || itemId}" aplicado no quarto!`);
    } catch (err) {
      showToast(err.message);
      upgBtn.disabled = false;
    }
    return;
  }

  const mixBtn = e.target.closest('[data-mixed-decision]');
  if (mixBtn) {
    const decision = mixBtn.dataset.mixedDecision;
    const agentId = mixBtn.dataset.agentId;
    await toggleArchiveAgent(agentId, decision === 'archive', decision);
    return;
  }

  const archBtn = e.target.closest('[data-restore-agent]');
  if (archBtn) {
    await toggleArchiveAgent(archBtn.dataset.restoreAgent, false, 'keep');
    return;
  }

  const skBtn = e.target.closest('[data-skill-decision]');
  if (skBtn) {
    const agentId = skBtn.dataset.agentId;
    const suggestionId = skBtn.dataset.suggestionId;
    const decision = skBtn.dataset.skillDecision;
    try {
      const snap = await api(`/api/agents/${encodeURIComponent(agentId)}/skills/decision`, {
        method: 'POST',
        body: JSON.stringify({ suggestionId, decision }),
      });
      applySnapshot(snap);
      showToast(decision === 'aprovada' ? 'Skill aprovada no plano de aprendizado.' : 'Sugestão de skill dispensada.');
    } catch (err) {
      showToast(err.message);
    }
  }
});

async function toggleArchiveAgent(agentId, archived, decision) {
  try {
    const snap = await api(`/api/agents/${encodeURIComponent(agentId)}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archived, decision }),
    });
    if (archived && state.selectedAgentId === agentId) {
      closePopover();
    }
    applySnapshot(snap);
    showToast(
      archived
        ? 'Agente movido para Arquivados (preservado no OpenBot).'
        : 'Agente restaurado para a vista principal!'
    );
  } catch (err) {
    showToast(err.message);
  }
}

// ---------- Busca no mapa ----------
const mapSearchDialog = $('map-search-dialog');
const mapSearchInput = $('map-search-input');
const mapSearchResults = $('map-search-results');

function renderMapSearch() {
  const query = normalizeSearch(mapSearchInput.value.trim());
  const agents = getActiveAgentsPool().filter((agent) => matchesAgentSearch(agent, query));
  mapSearchResults.innerHTML = agents.map((agent) => {
    const status = !agent.online && agent.originKind === 'real' ? 'offline' : agent.status;
    return `
      <button class="map-search-result" type="button" data-search-agent="${esc(agent.id)}">
        <svg class="ico" aria-hidden="true"><use href="#${agent.isOrchestrator ? 'i-crown' : 'i-hex'}"/></svg>
        <span><strong>${esc(agent.name)}</strong><small>${esc(agent.role || agent.model)}</small></span>
        <span class="map-search-result-state">${esc(STATUS_PT[status] || status || '')}</span>
      </button>
    `;
  }).join('');
  $('map-search-status').textContent = agents.length === 0
    ? 'Nenhum agente encontrado.'
    : `${agents.length} ${agents.length === 1 ? 'agente' : 'agentes'}`;
  mapSearchResults.scrollTop = 0;
}

function openMapSearch() {
  if (!state.snapshot || document.querySelector('.modal-backdrop:not(.hidden), #img-lightbox:not(.hidden)')) return;
  if (!mapSearchDialog.open) {
    mapSearchInput.value = '';
    renderMapSearch();
    mapSearchDialog.showModal();
  }
  mapSearchInput.focus();
}

function chooseMapSearchAgent(id) {
  const agent = getActiveAgentsPool().find((candidate) => candidate.id === id);
  if (!agent) {
    renderMapSearch();
    mapSearchInput.focus();
    return;
  }

  mapSearchDialog.close();
  if (innerWidth <= 780) setMobileView('map');
  if (!getFilteredActiveAgents().some((candidate) => candidate.id === id)) {
    state.filters = { search: '', source: 'all', provider: 'all' };
    $('search-agents').value = '';
    $('filter-source').value = 'all';
    $('filter-provider').value = 'all';
    colmeia?.setFiltro(state.filters);
  }

  if (colmeia?.focarAgente(id, { immediate: true })) {
    selectAgent(id, { openPopover: true, point: { trigger: $('btn-map-search'), keyboard: true } });
  } else {
    selectAgent(id);
    setDrawerOpen(true, 'overview');
    $('btn-close-drawer').focus({ preventScroll: true });
    showToast('Agente localizado no Inspetor, fora da área exibida no mapa.');
  }
}

$('btn-map-search').addEventListener('click', openMapSearch);
$('btn-close-map-search').addEventListener('click', () => mapSearchDialog.close());
mapSearchInput.addEventListener('input', renderMapSearch);
$('map-search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const first = mapSearchResults.querySelector('[data-search-agent]');
  if (first) chooseMapSearchAgent(first.dataset.searchAgent);
});
mapSearchResults.addEventListener('click', (e) => {
  const result = e.target.closest('[data-search-agent]');
  if (result) chooseMapSearchAgent(result.dataset.searchAgent);
});
mapSearchDialog.addEventListener('keydown', (e) => {
  if (!['ArrowDown', 'ArrowUp'].includes(e.key) || e.isComposing) return;
  const results = [...mapSearchResults.querySelectorAll('[data-search-agent]')];
  if (!results.length) return;
  const index = results.indexOf(document.activeElement);
  if (index < 0 && document.activeElement !== mapSearchInput) return;
  e.preventDefault();
  if (e.key === 'ArrowUp' && index === 0) mapSearchInput.focus();
  else if (index < 0) (e.key === 'ArrowDown' ? results[0] : results.at(-1)).focus();
  else results[Math.min(index + (e.key === 'ArrowDown' ? 1 : -1), results.length - 1)].focus();
});

// ---------- Seleção & Navegação ----------
function selectAgent(agentId, { openPopover: shouldPop = false, point = null } = {}) {
  state.selectedAgentId = agentId;
  if (colmeia) colmeia.setSelecionado(agentId);
  renderOverviewCard();
  renderFlowPanel();
  renderEvolutionPanel();
  renderEditForm();
  renderCustomizeRoomPalette();
  renderQuickAgentsList();
  if (shouldPop && agentId) openPopover(agentId, point);
  else syncRobotPreviewHost();
}

function openAgentFlow(agentId, { focusLatestResponse = false } = {}) {
  state.selectedAgentId = agentId;
  if (colmeia) colmeia.setSelecionado(agentId);
  closePopover({ restoreFocus: false });
  state.focusedResponseId = focusLatestResponse ? '__latest__' : null;
  setDrawerOpen(true, 'flow');
  renderFlowPanel({ forceScrollToLatest: focusLatestResponse });
  renderOverviewCard();
  renderEvolutionPanel();
  renderEditForm();
}

function syncDrawerVisibility(open) {
  const drawer = $('drawer');
  const returnFocus = !open && drawer.contains(document.activeElement);
  state.drawerOpen = open;
  drawer.classList.toggle('collapsed', !open);
  drawer.inert = !open;
  $('btn-toggle-drawer').setAttribute('aria-expanded', String(open));
  if (returnFocus) {
    const trigger = innerWidth <= 780
      ? document.querySelector('#mobile-nav [data-mob="map"]')
      : $('btn-toggle-drawer');
    trigger?.focus();
  }
}

function setDrawerOpen(open, tab = null) {
  if (tab) switchTab(tab);
  if (innerWidth <= 780) {
    setMobileView(open ? 'inspector' : 'map');
    return;
  }
  syncDrawerVisibility(Boolean(open));
  syncRobotPreviewHost();
  updateViewportInsets();
}

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((b) => {
    const active = b.dataset.tab === tab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
  const targetPanel = $(`tab-${tab}`);
  targetPanel?.classList.remove('hidden');
  syncTabIndicator('.tabs', '.tab-btn.active');
  if (tab === 'tasks') applyStaggerEntrance($('harness-tasks-list'), '.harness-task-card');
  else if (tab === 'flow') applyStaggerEntrance($('flow-timeline'), '.flow-item');
  syncRobotPreviewHost();
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

$('btn-toggle-drawer').addEventListener('click', () => setDrawerOpen(!state.drawerOpen));
$('btn-close-drawer').addEventListener('click', () => setDrawerOpen(false));
$('btn-open-tasks')?.addEventListener('click', () => {
  closePopover();
  setDrawerOpen(true, 'tasks');
});
$('btn-open-archived').addEventListener('click', () => {
  closePopover();
  setDrawerOpen(true, 'overview');
  setTimeout(() => $('archived-agents-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 90);
});

// ---------- Central de Pendências (Aguardando você · Upgrades · Função mista · Skills) ----------
function collectPendingItems() {
  const s = state.snapshot;
  if (!s) return [];
  const activePool = getActiveAgentsPool();
  const items = [];

  for (const a of activePool) {
    if (a.status === 'esperando' && a.online) {
      items.push({
        type: 'waiting',
        agentId: a.id,
        title: `${a.name} aguarda você`,
        detail: a.task || 'Ação solicitada pelo agente',
        badge: 'Aguardando você',
      });
    }
  }
  for (const o of s.pendingUpgradeOffers || []) {
    if (o.status !== 'pendente' || !o.options?.length) continue;
    const a = getAgentById(o.agentId);
    if (!a) continue;
    items.push({
      type: 'upgrade',
      agentId: a.id,
      title: `Upgrade de quarto · ${a.name}`,
      detail: `Escolha 1 de ${o.options.length} itens (${o.options.map((x) => x.shortLabel).join(', ')})`,
      badge: 'Upgrade',
    });
  }
  for (const sk of s.skillSuggestions || []) {
    if (sk.status !== 'pendente') continue;
    const a = getAgentById(sk.agentId);
    if (!a) continue;
    items.push({
      type: 'skill',
      agentId: a.id,
      title: `Skill sugerida · ${a.name}`,
      detail: sk.skillName,
      badge: 'Aprovar skill',
    });
  }
  for (const a of activePool) {
    if (a.mixedRole && a.mixedRoleDecision === 'pending') {
      items.push({
        type: 'mixed',
        agentId: a.id,
        title: `Função mista · ${a.name}`,
        detail: 'Decida manter na vista principal ou arquivar',
        badge: 'Decisão',
      });
    }
  }
  return items;
}

function setPendingOpen(open) {
  state.pendingOpen = Boolean(open);
  $('pending-panel').classList.toggle('hidden', !state.pendingOpen);
  $('btn-open-pending').setAttribute('aria-expanded', String(state.pendingOpen));
  if (state.pendingOpen) renderPendingPanel();
}

function renderPendingPanel() {
  const items = collectPendingItems();
  $('pending-count-top').textContent = String(items.length);
  $('btn-open-pending').classList.toggle('has-pending', items.length > 0);
  const host = $('pending-items-list');
  if (!items.length) {
    host.innerHTML = `<div style="font-size:11.5px; color:var(--muted); padding:6px;">Tudo em dia — nenhuma pendência aguardando sua ação.</div>`;
    return;
  }
  host.innerHTML = items
    .map(
      (it, idx) => `
      <button type="button" class="pending-item" data-pending-idx="${idx}">
        <div style="min-width:0;">
          <div style="font-weight:700;">${esc(it.title)}</div>
          <div style="font-size:10.5px; color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(it.detail)}</div>
        </div>
        <span class="badge warn">${esc(it.badge)}</span>
      </button>`
    )
    .join('');

  host.querySelectorAll('[data-pending-idx]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const it = items[Number(btn.dataset.pendingIdx)];
      if (!it) return;
      setPendingOpen(false);
      if (it.type === 'waiting') {
        openAgentFlow(it.agentId);
      } else if (it.type === 'upgrade' || it.type === 'skill') {
        selectAgent(it.agentId);
        setDrawerOpen(true, 'evolution');
      } else {
        if (innerWidth <= 780) setMobileView('map');
        selectAgent(it.agentId, {
          openPopover: true,
          point: { trigger: $('btn-open-pending'), keyboard: e.detail === 0 },
        });
      }
      colmeia?.focarAgente(it.agentId);
    });
  });
}

$('btn-open-pending').addEventListener('click', (e) => {
  e.stopPropagation();
  closeMoreMenu();
  setCustomizeOpen(false);
  setPendingOpen(!state.pendingOpen);
});
$('btn-close-pending').addEventListener('click', () => setPendingOpen(false));

// ---------- Modal Rápido: Avaliar Entrega ----------
function openReviewModal(agentId, defaultTitle = '') {
  const ag = getAgentById(agentId) || getAgentById(state.selectedAgentId) || getOrchestratorAgent();
  if (!ag) return;
  state.reviewTargetAgentId = ag.id;
  $('rev-agent-name').textContent = ag.name;
  $('rev-title').value = defaultTitle || ag.task || `Entrega de ${ag.name}`;
  $('rev-quality').value = '95';
  $('rev-quality-val').textContent = '95';
  $('rev-speed').value = 'no_prazo';
  $('rev-first-pass').checked = true;
  $('rev-rework').checked = true;
  $('rev-note').value = '';
  $('review-modal').classList.remove('hidden');
  $('rev-title').focus();
}

function closeReviewModal() {
  $('review-modal').classList.add('hidden');
}

$('btn-flow-review').addEventListener('click', () => {
  const agId = $('conv-agent-select').value || state.selectedAgentId || getOrchestratorAgent()?.id;
  openReviewModal(agId);
});
$('rev-quality').addEventListener('input', (e) => {
  $('rev-quality-val').textContent = e.target.value;
});
$('btn-close-review').addEventListener('click', closeReviewModal);
$('btn-cancel-review').addEventListener('click', closeReviewModal);
$('review-modal').addEventListener('click', (e) => {
  if (e.target === $('review-modal')) closeReviewModal();
});

$('form-delivery-review').addEventListener('submit', async (e) => {
  e.preventDefault();
  const agentId = state.reviewTargetAgentId;
  const title = $('rev-title').value.trim();
  if (!agentId || !title) return;
  const btn = $('btn-submit-review');
  btn.disabled = true;
  try {
    const res = await api('/api/deliveries/review', {
      method: 'POST',
      body: JSON.stringify({
        agentId,
        title,
        qualityScore: Number($('rev-quality').value),
        speedVsDeadline: $('rev-speed').value,
        firstPassApproved: $('rev-first-pass').checked,
        reworkAvoided: $('rev-rework').checked,
        reworkNote: $('rev-note').value.trim(),
        reviewerNote: $('rev-note').value.trim(),
      }),
    });
    closeReviewModal();
    if (res.snapshot) applySnapshot(res.snapshot);
    showToast(
      res.upgradeOffer
        ? 'Avaliação registrada! 3 opções de upgrade do quarto e sugestão pendente de skill disponíveis.'
        : 'Avaliação registrada no histórico de entregas e lições.'
    );
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
  }
});

// ---------- Menu Mais & Modo Mover ----------
function closeMoreMenu() {
  state.moreMenuOpen = false;
  $('more-menu').classList.add('hidden');
  $('btn-more-menu').setAttribute('aria-expanded', 'false');
}

$('btn-more-menu').addEventListener('click', (e) => {
  e.stopPropagation();
  state.moreMenuOpen = !state.moreMenuOpen;
  $('more-menu').classList.toggle('hidden', !state.moreMenuOpen);
  $('btn-more-menu').setAttribute('aria-expanded', String(state.moreMenuOpen));
});

function setModoMover(ativo) {
  state.modoMover = Boolean(ativo);
  if (colmeia) colmeia.setModoMover(state.modoMover);
  $('btn-mode-move').classList.toggle('active', state.modoMover);
  $('btn-mode-move').setAttribute('aria-pressed', String(state.modoMover));
  $('btn-cust-move')?.classList.toggle('active', state.modoMover);
  $('move-mode-banner').classList.toggle('hidden', !state.modoMover);
}

$('btn-mode-move').addEventListener('click', () => setModoMover(!state.modoMover));
$('btn-exit-move').addEventListener('click', () => setModoMover(false));
$('btn-cust-move').addEventListener('click', () => setModoMover(!state.modoMover));

// ---------- Estúdio Completo de Personalização & Performance ----------
function switchStudioTab(tab) {
  state.studioTab = tab;
  document.querySelectorAll('.studio-tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.studioTab === tab);
  });
  document.querySelectorAll('.studio-pane').forEach((p) => p.classList.add('hidden'));
  $(`studio-pane-${tab}`)?.classList.remove('hidden');
}

document.querySelectorAll('.studio-tab-btn').forEach((b) => {
  b.addEventListener('click', () => switchStudioTab(b.dataset.studioTab));
});

function setCustomizeOpen(open) {
  state.customizeOpen = Boolean(open);
  $('customize-panel').classList.toggle('hidden', !state.customizeOpen);
  $('btn-open-customize').setAttribute('aria-expanded', String(state.customizeOpen));
  $('btn-open-customize').classList.toggle('active', state.customizeOpen);
  if (state.customizeOpen) {
    applyVisualPrefsToScene();
    renderCustomizeRoomPalette();
    renderSavedLayoutsList();
  }
}

$('btn-open-customize').addEventListener('click', (e) => {
  e.stopPropagation();
  closeMoreMenu();
  setCustomizeOpen(!state.customizeOpen);
});
$('btn-close-customize').addEventListener('click', () => setCustomizeOpen(false));

document.querySelectorAll('.theme-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.visualPrefs.theme = btn.dataset.theme;
    saveVisualPrefs();
    applyVisualPrefsToScene();
    showToast(`Tema alterado para ${btn.textContent}.`);
  });
});

document.querySelectorAll('.bg-mode-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.visualPrefs.bgMode = btn.dataset.bgMode;
    if (btn.dataset.bgMode !== 'static') state.visualPrefs.ambientMotion = true;
    saveVisualPrefs();
    applyVisualPrefsToScene();
    showToast(`Background alterado para ${btn.textContent}.`);
  });
});

document.querySelectorAll('.perf-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.visualPrefs.perfProfile = btn.dataset.perf;
    saveVisualPrefs();
    applyVisualPrefsToScene();
    showToast(`Perfil de performance: ${btn.textContent}.`);
  });
});

$('rng-bg-speed')?.addEventListener('input', (e) => {
  state.visualPrefs.bgSpeed = Number(e.target.value);
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('rng-bg-intensity')?.addEventListener('input', (e) => {
  state.visualPrefs.bgIntensity = Number(e.target.value) / 100;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('chk-bg-parallax')?.addEventListener('change', (e) => {
  state.visualPrefs.bgParallax = e.target.checked;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('rng-glass-opacity')?.addEventListener('input', (e) => {
  state.visualPrefs.glassOpacity = Number(e.target.value) / 100;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('rng-glass-blur')?.addEventListener('input', (e) => {
  state.visualPrefs.glassBlur = Number(e.target.value);
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('sel-drawer-size')?.addEventListener('change', (e) => {
  state.visualPrefs.drawerSize = e.target.value;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('inp-ui-accent')?.addEventListener('input', (e) => {
  state.visualPrefs.uiAccent = e.target.value;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('chk-show-fps')?.addEventListener('change', (e) => {
  state.visualPrefs.showFps = e.target.checked;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('chk-shadows')?.addEventListener('change', (e) => {
  state.visualPrefs.shadowsEnabled = e.target.checked;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('rng-light-intensity')?.addEventListener('input', (e) => {
  state.visualPrefs.lightIntensity = Number(e.target.value) / 100;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('rng-beam-speed')?.addEventListener('input', (e) => {
  state.visualPrefs.beamSpeed = Number(e.target.value);
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('rng-label-scale')?.addEventListener('input', (e) => {
  state.visualPrefs.labelScale = Number(e.target.value) / 100;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('chk-show-zz')?.addEventListener('change', (e) => {
  state.visualPrefs.showZz = e.target.checked;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('chk-show-bubbles')?.addEventListener('change', (e) => {
  state.visualPrefs.showStatusBubbles = e.target.checked;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});
$('chk-hive-activity-always')?.addEventListener('change', (e) => {
  state.visualPrefs.showHiveActivity = e.target.checked;
  state.showHiveActivity = e.target.checked;
  saveVisualPrefs();
  applyVisualPrefsToScene();
  renderFlowPanel();
});

$('chk-ambient-motion').addEventListener('change', (e) => {
  state.visualPrefs.ambientMotion = e.target.checked;
  saveVisualPrefs();
  applyVisualPrefsToScene();
});

$('chk-celebration-fx').addEventListener('change', (e) => {
  state.visualPrefs.celebrationFx = e.target.checked;
  saveVisualPrefs();
  showToast(e.target.checked ? 'Comemorações no quarto ativadas.' : 'Comemorações no quarto desligadas.');
});

// Exportar / Importar / Resetar Estúdio
$('btn-export-studio')?.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state.visualPrefs, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `colmeia-office-studio-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Configurações exportadas em JSON.');
});
$('btn-import-studio')?.addEventListener('click', () => $('input-import-studio')?.click());
$('input-import-studio')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    state.visualPrefs = { ...defaultVisualPrefs(), ...parsed };
    saveVisualPrefs();
    applyVisualPrefsToScene();
    if (state.snapshot) applySnapshot(state.snapshot);
    showToast('Configurações do Estúdio importadas com sucesso!');
  } catch {
    showToast('Arquivo JSON inválido.');
  }
});
$('btn-reset-studio')?.addEventListener('click', () => {
  state.visualPrefs = defaultVisualPrefs();
  saveVisualPrefs();
  applyVisualPrefsToScene();
  if (state.snapshot) applySnapshot(state.snapshot);
  showToast('Personalização restaurada para o padrão de fábrica.');
});

function renderCustomizeRoomPalette() {
  const ag = getAgentById(state.selectedAgentId) || getOrchestratorAgent();
  $('cust-room-name').textContent = ag ? ag.name : 'Nenhum';
  const curIdx = ag ? (state.visualPrefs.roomColors[ag.id] ?? ag.paletteIdx ?? 0) : 0;
  const host = $('cust-palettes');
  host.innerHTML = PALETA.map(
    (p, idx) =>
      `<button type="button" class="swatch ${idx === curIdx ? 'sel' : ''}" data-cust-pal="${idx}" title="${esc(p.nome)}" style="background:#${p.par.toString(16).padStart(6, '0')}; border-color:${p.neon};"></button>`
  ).join('');
  host.querySelectorAll('[data-cust-pal]').forEach((b) => {
    b.addEventListener('click', () => {
      if (!ag) return;
      const idx = Number(b.dataset.custPal);
      state.visualPrefs.roomColors[ag.id] = idx;
      saveVisualPrefs();
      applySnapshot(state.snapshot);
      showToast(`Cor visual do quarto de ${ag.name} salva.`);
    });
  });
}

function captureCurrentLayoutPositions() {
  const pos = {};
  for (const a of getActiveAgentsPool()) pos[a.id] = a.cellIndex;
  return pos;
}

function pushUndoLayout() {
  state.layoutUndoStack.push(captureCurrentLayoutPositions());
  if (state.layoutUndoStack.length > 15) state.layoutUndoStack.shift();
  $('btn-undo-layout').disabled = state.layoutUndoStack.length === 0;
}

function classifyTeam(a) {
  const txt = `${a.name} ${a.role}`.toLowerCase();
  if (/orquestra|j[uú]nior/.test(txt)) return 0;
  if (/engenh|dev|arquitet|c[óo]digo/.test(txt)) return 1;
  if (/qa|qualid|seguran|revis/.test(txt)) return 2;
  if (/design|ux|v[íi]deo|audiovisual|[áa]udio/.test(txt)) return 3;
  if (/produto|pesquisa|social/.test(txt)) return 4;
  return 5;
}

$('btn-group-teams').addEventListener('click', async () => {
  const pool = getActiveAgentsPool();
  const orch = getOrchestratorAgent();
  pushUndoLayout();
  const others = pool
    .filter((a) => !orch || a.id !== orch.id)
    .sort((a, b) => classifyTeam(a) - classifyTeam(b) || a.name.localeCompare(b.name, 'pt-BR'));
  const positions = {};
  if (orch) positions[orch.id] = 0;
  others.forEach((a, i) => {
    positions[a.id] = i + 1;
  });
  try {
    const snap = await api('/api/layout/apply', { method: 'POST', body: JSON.stringify({ positions }) });
    applySnapshot(snap);
    colmeia?.resetCamera();
    showToast('Quartos agrupados por equipe.');
  } catch (err) {
    showToast(err.message);
  }
});

$('btn-undo-layout').addEventListener('click', async () => {
  const prev = state.layoutUndoStack.pop();
  $('btn-undo-layout').disabled = state.layoutUndoStack.length === 0;
  if (!prev) return;
  try {
    const snap = await api('/api/layout/apply', { method: 'POST', body: JSON.stringify({ positions: prev }) });
    applySnapshot(snap);
    showToast('Disposição anterior restaurada.');
  } catch (err) {
    showToast(err.message);
  }
});

async function restoreDefaultLayout() {
  pushUndoLayout();
  try {
    const snap = await api('/api/layout/reset', { method: 'POST', body: '{}' });
    applySnapshot(snap);
    colmeia?.resetCamera();
    showToast('Disposição padrão restaurada.');
  } catch (err) {
    showToast(err.message);
  }
}

$('btn-restore-layout').addEventListener('click', restoreDefaultLayout);
$('btn-menu-reset-layout').addEventListener('click', () => {
  closeMoreMenu();
  restoreDefaultLayout();
});

$('btn-save-layout').addEventListener('click', () => {
  const name = $('input-layout-name').value.trim();
  if (!name) {
    showToast('Digite um nome para salvar a disposição.');
    return;
  }
  const positions = captureCurrentLayoutPositions();
  state.visualPrefs.savedLayouts = [
    { id: `lay-${Date.now()}`, name, positions, savedAt: Date.now() },
    ...state.visualPrefs.savedLayouts.filter((l) => l.name.toLowerCase() !== name.toLowerCase()),
  ].slice(0, 10);
  saveVisualPrefs();
  $('input-layout-name').value = '';
  renderSavedLayoutsList();
  showToast(`Disposição "${name}" salva.`);
});

function renderSavedLayoutsList() {
  const list = $('saved-layouts-list');
  const items = state.visualPrefs.savedLayouts || [];
  if (!items.length) {
    list.innerHTML = `<div style="font-size:11px; color:var(--muted);">Nenhuma disposição salva ainda.</div>`;
    return;
  }
  list.innerHTML = items
    .map(
      (l) => `
      <div class="quick-item" style="justify-content:space-between;">
        <span class="qn">${esc(l.name)}</span>
        <span style="display:flex; gap:4px;">
          <button type="button" class="btn sm cyan" data-apply-layout="${esc(l.id)}">Aplicar</button>
          <button type="button" class="btn sm danger" data-del-layout="${esc(l.id)}" aria-label="Excluir disposição">×</button>
        </span>
      </div>`
    )
    .join('');

  list.querySelectorAll('[data-apply-layout]').forEach((b) => {
    b.addEventListener('click', async () => {
      const found = items.find((x) => x.id === b.dataset.applyLayout);
      if (!found) return;
      pushUndoLayout();
      try {
        const snap = await api('/api/layout/apply', { method: 'POST', body: JSON.stringify({ positions: found.positions }) });
        applySnapshot(snap);
        showToast(`Disposição "${found.name}" aplicada.`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  list.querySelectorAll('[data-del-layout]').forEach((b) => {
    b.addEventListener('click', () => {
      state.visualPrefs.savedLayouts = items.filter((x) => x.id !== b.dataset.delLayout);
      saveVisualPrefs();
      renderSavedLayoutsList();
    });
  });
}

// ---------- Aba Visão Geral + Arquivados ----------
function renderOverviewCard() {
  const ag = getAgentById(state.selectedAgentId) || getOrchestratorAgent();
  if (!ag) {
    $('ov-agent-name').textContent = 'Selecione um quarto';
    $('ov-preview-wrap').classList.add('hidden');
    $('ov-actions').classList.add('hidden');
    return;
  }
  const ro = ag.source === 'vps' && isVpsReadOnly();
  $('ov-agent-name').textContent = `${ag.name}${ag.isOrchestrator ? ' (Orquestrador · Coroa)' : ''}`;
  $('ov-agent-state').textContent = STATUS_PT[ag.status] || ag.status;
  $('ov-agent-state').className = `badge ${ag.status === 'offline' ? 'err' : ag.online ? 'ok' : 'warn'}`;
  $('ov-preview-wrap').classList.remove('hidden');

  const cfgAcc = getAccountLabel(ag.configuredAccountId || ag.accountId);
  const turnAcc = ag.turnAccountId ? getAccountLabel(ag.turnAccountId) : 'Mesma da configurada';
  $('agent-meta-summary').innerHTML = `
    <div><strong>Função:</strong> ${esc(ag.role)}</div>
    <div><strong>Provedor / Modelo:</strong> ${esc(ag.provider.toUpperCase())} · <code>${esc(ag.model)}</code></div>
    <div><strong>Conta configurada:</strong> ${esc(cfgAcc)}</div>
    <div><strong>Conta no último turno:</strong> ${esc(turnAcc)}</div>
    <div><strong>Local scripts:</strong> ${ag.localScriptsAuthorized ? '<span style="color:var(--green);">Autorizado</span>' : '<span style="color:var(--muted);">Somente leitura</span>'}</div>
    <div><strong>Uso medido:</strong> ${fmtTokens(ag.measuredTokensIn)} in / ${fmtTokens(ag.measuredTokensOut)} out · US$ ${Number(ag.measuredCostUsd || 0).toFixed(4)}</div>
    <div><strong>Fonte do estado:</strong> ${esc(ag.activitySource || 'OpenBot')}</div>
  `;

  const ovMix = $('ov-mixed-box');
  if (ag.mixedRole && ag.mixedRoleDecision === 'pending') {
    ovMix.classList.remove('hidden');
    ovMix.innerHTML = `
      <div style="font-weight:700; color:var(--cyan);">Função mista — decisão pendente</div>
      <div style="color:var(--muted); margin:2px 0 6px;">${esc(ag.mixedRoleReason || '')}</div>
      <div style="display:flex; gap:6px;">
        <button type="button" class="btn sm cyan" data-mixed-decision="keep" data-agent-id="${esc(ag.id)}">Manter na vista</button>
        <button type="button" class="btn sm" data-mixed-decision="archive" data-agent-id="${esc(ag.id)}">Arquivar</button>
      </div>
    `;
  } else {
    ovMix.classList.add('hidden');
    ovMix.innerHTML = '';
  }

  $('ov-actions').classList.remove('hidden');
  $('btn-ov-chat').disabled = ro;
  if ($('btn-ov-make-orch')) {
    $('btn-ov-make-orch').classList.toggle('hidden', Boolean(ag.isOrchestrator));
    $('btn-ov-make-orch').disabled = ro;
  }
  const archBtn = $('btn-ov-archive');
  archBtn.disabled = ag.isOrchestrator;
  archBtn.innerHTML = ag.archived
    ? `<svg class="ico"><use href="#i-refresh"/></svg> Restaurar`
    : `<svg class="ico"><use href="#i-archive"/></svg> Arquivar`;
}

$('btn-ov-chat').addEventListener('click', () => {
  const ag = getAgentById(state.selectedAgentId) || getOrchestratorAgent();
  if (!ag) return;
  setChatTarget(ag.id);
  if (innerWidth <= 780) setMobileView('composer');
  $('chat-input').focus();
});
$('btn-ov-flow').addEventListener('click', () => {
  const ag = getAgentById(state.selectedAgentId) || getOrchestratorAgent();
  if (ag) openAgentFlow(ag.id);
});
$('btn-ov-make-orch')?.addEventListener('click', async () => {
  const ag = getAgentById(state.selectedAgentId);
  if (ag && !ag.isOrchestrator) await promoteToOrchestrator(ag.id);
});
$('btn-ov-zoom').addEventListener('click', () => {
  const ag = getAgentById(state.selectedAgentId) || getOrchestratorAgent();
  if (!ag) return;
  if (innerWidth <= 780) setMobileView('map');
  colmeia?.focarAgente(ag.id);
});
$('btn-ov-archive').addEventListener('click', async () => {
  const ag = getAgentById(state.selectedAgentId) || getOrchestratorAgent();
  if (!ag) return;
  await toggleArchiveAgent(ag.id, !ag.archived, ag.archived ? 'keep' : 'archive');
});

function renderQuickAgentsList() {
  const list = $('quick-agents-list');
  const filtered = getFilteredActiveAgents();
  $('quick-list-count').textContent = String(filtered.length);
  if (!filtered.length) {
    list.innerHTML = `<div style="font-size:11.5px; color:var(--muted); padding:6px;">Nenhum agente corresponde aos filtros.</div>`;
    return;
  }
  list.innerHTML = filtered
    .map((a) => {
      const sel = a.id === state.selectedAgentId;
      const mixedTag = a.mixedRole && a.mixedRoleDecision === 'pending' ? ' · Mista' : '';
      const ro = a.source === 'vps' && isVpsReadOnly();
      return `
        <div class="quick-row ${sel ? 'active' : ''}" data-q-id="${esc(a.id)}">
          <div style="min-width:0; flex:1;">
            <div class="qn" style="font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${a.isOrchestrator ? '★ ' : ''}${esc(nomeCurtoMapa(a.name))}</div>
            <div style="font-size:10px; color:var(--muted);">${esc(STATUS_PT[a.status] || a.status)}${mixedTag}</div>
          </div>
          <span class="quick-row-actions">
            ${
              !a.isOrchestrator && !ro
                ? `<button type="button" class="mini-crown-btn" data-promote-orch="${esc(a.id)}" title="Promover ${esc(nomeCurtoMapa(a.name))} a Orquestrador central">♛</button>`
                : ''
            }
          </span>
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('[data-q-id]').forEach((row) => {
    row.addEventListener('click', (e) => {
      const crownBtn = e.target.closest('[data-promote-orch]');
      if (crownBtn) {
        e.stopPropagation();
        promoteToOrchestrator(crownBtn.dataset.promoteOrch);
        return;
      }
      const id = row.dataset.qId;
      selectAgent(id);
      colmeia?.focarAgente(id);
    });
  });
}

function renderArchivedList() {
  const archived = getArchivedAgentsPool();
  $('archived-list-count').textContent = String(archived.length);
  const host = $('archived-agents-list');
  if (!archived.length) {
    host.innerHTML = `<div style="font-size:11.5px; color:var(--muted); padding:6px;">Nenhum agente arquivado.</div>`;
    return;
  }
  host.innerHTML = archived
    .map(
      (a) => `
      <div class="quick-item" style="justify-content:space-between; gap:8px;">
        <div style="min-width:0;">
          <div class="qn" style="font-size:11.5px;">${esc(a.name)}</div>
          <div class="qm" style="white-space:normal; font-size:10px;">${esc(a.archiveReason || a.role)}</div>
        </div>
        <button type="button" class="btn sm cyan" data-restore-agent="${esc(a.id)}">Restaurar</button>
      </div>`
    )
    .join('');
}

// ---------- Aba Fluxo (Item 7: Tarefa atual + Linha do tempo ao vivo sem roubar rolagem!) ----------
function renderFlowPanel({ forceScrollToLatest = false } = {}) {
  const s = state.snapshot;
  if (!s) return;

  const allPool = getAllKindAgents();
  const sel = $('conv-agent-select');
  const currentId = state.selectedAgentId || getOrchestratorAgent()?.id || allPool[0]?.id || '';
  sel.innerHTML = allPool
    .map((a) => `<option value="${esc(a.id)}">${esc(a.name)}${a.archived ? ' (Arquivado)' : ''}${a.source === 'vps' ? ' · VPS' : ''}</option>`)
    .join('');
  if (currentId) sel.value = currentId;

  const ag = getAgentById(currentId);
  if (!ag) return;

  $('drawer-title').textContent = `Fluxo · ${ag.name}`;
  $('flow-agent-title').textContent = ag.name;
  $('flow-agent-badge').textContent = STATUS_PT[ag.status] || ag.status;
  $('flow-agent-badge').className = `badge ${ag.status === 'offline' ? 'err' : ag.online ? 'ok' : 'warn'}`;

  const ro = ag.source === 'vps' && isVpsReadOnly();
  $('flow-current-task').innerHTML = `
    <div style="font-size:10.5px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; margin-bottom:2px;">Tarefa atual</div>
    <div style="font-weight:700;">${formatInlineMd(esc(ag.task || 'Sem tarefa em andamento no momento.'))}</div>
    <div style="font-size:10.5px; color:var(--muted); margin-top:4px;">
      Fonte real: ${esc(ag.activitySource || 'OpenBot')} · ${ag.online ? 'Conectado' : `Último contato ${esc(fmtRelativeTime(ag.lastSeenAt))}`}
      ${ro ? ' · <strong style="color:#fda4af;">VPS em acompanhamento (somente leitura)</strong>' : ''}
    </div>
  `;

  // Monta linha do tempo unificada somente com eventos reais disponibilizados pelo OpenBot / revisões da Colmeia EDY
  const timeline = [];

  // 1. Conversas / mensagens / respostas do OpenBot
  const convs = (s.conversations || []).filter((c) => c.agentId === ag.id);
  for (const c of convs) {
    const isResp = c.author === 'assistant' || c.author === 'agent';
    timeline.push({
      id: `conv-${c.id}`,
      kind: isResp ? 'resposta' : 'mensagem',
      bucket: isResp ? 'concluido' : 'em_andamento',
      badge: isResp ? 'Resposta' : 'Mensagem',
      title: isResp ? `Resposta de ${ag.name}` : 'Você escreveu',
      bodyHtml: renderRichText(c.cleanText),
      attachments: c.attachments || [],
      sourceLabel: c.threadId === 'colmeia-direct' ? 'Chat · Colmeia EDY' : 'Conversa · OpenBot',
      ts: c.createdAt || 0,
      isResponse: isResp,
    });
  }

  // 2. Mensagens diretas registradas na Colmeia (mostrando estado real de entrega)
  const msgs = (s.messages || []).filter((m) => m.toAgentId === ag.id || m.fromAgentId === ag.id);
  for (const m of msgs.slice(-15)) {
    const dMeta = DELIVERY_PT[m.deliveryState] || DELIVERY_PT.aceito_colmeia;
    const bucket = m.deliveryState === 'concluido' || m.deliveryState === 'recebido_openbot' ? 'concluido' : m.deliveryState === 'falha' ? 'espera_acao' : 'em_andamento';
    timeline.push({
      id: `msg-${m.id}`,
      kind: 'mensagem',
      bucket,
      badge: dMeta.label,
      title: `${m.fromName} → ${m.toName}`,
      bodyHtml: renderRichText(m.cleanSummary || m.summary),
      attachments: [],
      sourceLabel: m.deliveryDetail || 'Fila da Colmeia EDY',
      ts: m.createdAt || 0,
      isResponse: false,
    });
  }

  // 3. Comunicações confirmadas entre agentes pelo OpenBot (agrupadas por origem e destino quando houver várias juntas!)
  const rawComms = (s.agentComms || []).filter((c) => {
    if (!c.confirmedByOpenBot) return false;
    if (state.showHiveActivity) return true;
    return c.fromAgentId === ag.id || c.toAgentId === ag.id;
  });
  // Agrupa mensagens com mesma origem -> destino em janela próxima (<= 2 min)
  const groupedComms = [];
  for (const c of rawComms) {
    const prev = groupedComms[groupedComms.length - 1];
    if (
      prev &&
      prev.fromAgentId === c.fromAgentId &&
      prev.toAgentId === c.toAgentId &&
      prev.kind === c.kind &&
      Math.abs((c.createdAt || 0) - prev.lastTs) <= 120_000
    ) {
      prev.items.push(c);
      prev.lastTs = Math.max(prev.lastTs, c.createdAt || 0);
    } else {
      groupedComms.push({
        id: c.id,
        fromAgentId: c.fromAgentId,
        fromName: c.fromName,
        toAgentId: c.toAgentId,
        toName: c.toName,
        kind: c.kind,
        items: [c],
        lastTs: c.createdAt || 0,
      });
    }
  }
  for (const grp of groupedComms) {
    const count = grp.items.length;
    const isReply = grp.kind === 'resposta';
    const isDeleg = grp.kind === 'delegacao';
    const badge = isReply ? 'Resposta entre agentes' : isDeleg ? 'Delegação' : 'Troca entre agentes';
    const bucket = isReply ? 'concluido' : 'em_andamento';
    const bodyHtml =
      count === 1
        ? `<div>${formatInlineMd(esc(grp.items[0].summary))}</div><div style="font-size:10px; color:var(--cyan); margin-top:4px;">Clique para destacar remetente e destinatário no mapa</div>`
        : `<div><strong>${count} mensagens agrupadas</strong> entre ${esc(grp.fromName)} e ${esc(grp.toName)}</div>
           <ul class="comm-group-list">${grp.items.map((it) => `<li>${formatInlineMd(esc(it.summary))}</li>`).join('')}</ul>
           <div style="font-size:10px; color:var(--cyan); margin-top:4px;">Clique para destacar remetente e destinatário no mapa</div>`;
    timeline.push({
      id: `comm-${grp.id}`,
      kind: 'comm',
      bucket,
      badge: count > 1 ? `${badge} (${count})` : badge,
      title: `${grp.fromName} → ${grp.toName}`,
      bodyHtml,
      attachments: [],
      sourceLabel: 'Confirmado pelo OpenBot',
      ts: grp.lastTs,
      isResponse: isReply,
      commPair: { from: grp.fromAgentId, to: grp.toAgentId, kind: grp.kind },
    });
  }

  // 4. Etapas registradas e eventos de fluxo
  const flows = (s.flowEvents || []).filter((f) => f.agentId === ag.id);
  for (const f of flows) {
    timeline.push({
      id: `flow-${f.id}`,
      kind: f.kind,
      bucket: f.stateBucket,
      badge: f.stateBucket === 'espera_acao' ? 'Espera sua ação' : f.stateBucket === 'concluido' ? 'Concluído' : 'Em andamento',
      title: f.title,
      bodyHtml: `<div>${esc(f.detail)}</div>`,
      attachments: [],
      sourceLabel: f.sourceLabel,
      ts: f.createdAt || 0,
      isResponse: false,
    });
  }

  // 4. Fila nativa ativa do OpenBot
  const qItems = (s.queueItems || []).filter((q) => q.agentId === ag.id);
  for (const q of qItems) {
    const isRunning = /run|active|progress/i.test(q.status);
    const isDone = /done|complete|ok/i.test(q.status);
    timeline.push({
      id: `q-${q.id}`,
      kind: 'fila',
      bucket: isDone ? 'concluido' : isRunning ? 'em_andamento' : 'espera_acao',
      badge: isRunning ? 'Em andamento' : isDone ? 'Concluído' : `Fila (${q.status})`,
      title: 'Item da fila nativa',
      bodyHtml: `<div>${esc(q.summary)}${q.error ? `<div style="color:var(--danger);">${esc(q.error)}</div>` : ''}</div>`,
      attachments: [],
      sourceLabel: 'Fila nativa · OpenBot',
      ts: q.createdAt || 0,
      isResponse: false,
    });
  }

  // 5. Entregas revisadas
  const revs = (s.deliveryReviews || []).filter((r) => r.agentId === ag.id);
  for (const r of revs) {
    timeline.push({
      id: `rev-${r.id}`,
      kind: 'entrega',
      bucket: 'concluido',
      badge: r.badgeLabel,
      title: `Entrega: ${r.title}`,
      bodyHtml: `<div>Qualidade <strong>${r.qualityScore}/100</strong> · Prazo: ${esc(SPEED_PT[r.speedVsDeadline] || r.speedVsDeadline)}${r.reworkAvoided ? ' · Reduziu retrabalho' : ''}</div>${r.reviewerNote ? `<div style="color:var(--muted); margin-top:3px;">${esc(r.reviewerNote)}</div>` : ''}`,
      attachments: [],
      sourceLabel: 'Revisão de entrega · Colmeia EDY',
      ts: r.createdAt || 0,
      isResponse: false,
    });
  }

  // 6. Arquivos / materiais recentes
  const mats = (s.materials || []).filter((m) => m.agentId === ag.id);
  for (const m of mats.slice(0, 6)) {
    timeline.push({
      id: `mat-${m.id}`,
      kind: 'arquivo',
      bucket: 'concluido',
      badge: 'Arquivo',
      title: m.name,
      bodyHtml: `<div style="color:var(--muted); font-size:11px;">${esc(m.mimeType)} · ${Math.max(1, Math.round(m.sizeBytes / 1024))} KB</div>`,
      attachments: m.previewKind === 'image' && m.previewUrl ? [m] : [],
      sourceLabel: 'Anexos · OpenBot',
      ts: m.createdAt || 0,
      isResponse: false,
    });
  }

  // 7. Pendências que esperam ação do proprietário (estado aguardando, upgrade pendente, skill pendente)
  const pendingOffer = (s.pendingUpgradeOffers || []).find((o) => o.agentId === ag.id && o.status === 'pendente');
  const pendingSkills = (s.skillSuggestions || []).filter((sk) => sk.agentId === ag.id && sk.status === 'pendente');

  timeline.sort((a, b) => a.ts - b.ts);

  const countInProg = timeline.filter((x) => x.bucket === 'em_andamento').length + (['trabalhando', 'em_andamento', 'pensando', 'preparando_resposta'].includes(ag.status) ? 1 : 0);
  const countDone = timeline.filter((x) => x.bucket === 'concluido').length;
  const countWait =
    timeline.filter((x) => x.bucket === 'espera_acao').length +
    (ag.status === 'esperando' ? 1 : 0) +
    (pendingOffer ? 1 : 0) +
    pendingSkills.length;

  $('flow-highlights').innerHTML = `
    <span class="flow-pill em_andamento">Em andamento: ${countInProg}</span>
    <span class="flow-pill concluido">Concluído: ${countDone}</span>
    <span class="flow-pill espera_acao">Espera sua ação: ${countWait}</span>
  `;

  // Capacidades do conector
  const localCaps = s.bridges.find((b) => b.nodeId === 'local')?.capabilities;
  $('connector-caps').innerHTML = localCaps
    ? [
        ['Chat OpenBot', localCaps.chat],
        ['Fila nativa', localCaps.nativeQueue],
        ['Arquivos', localCaps.attachments],
        ['Local scripts', localCaps.localScriptsApi],
      ]
        .map(([lbl, ok]) => `<span class="cap-pill ${ok ? 'ok' : ''}">${ok ? '✓ ' : ''}${lbl}</span>`)
        .join('')
    : '';

  // Preservação da posição de rolagem quando o leitor está consultando mensagens antigas!
  const scrollBox = $('drawer-body');
  const sameAgent = state.flowLastAgentId === ag.id;
  const prevScrollTop = scrollBox.scrollTop;
  const distanceFromBottom = scrollBox.scrollHeight - scrollBox.clientHeight - scrollBox.scrollTop;
  const isReadingOlder = sameAgent && distanceFromBottom > 80;
  const hasNewItems = sameAgent && timeline.length > state.flowLastItemCount;

  // Renderiza a linha do tempo
  const listEl = $('flow-timeline');
  const latestResp = [...timeline].reverse().find((x) => x.isResponse);
  const targetRespId = state.focusedResponseId === '__latest__' ? latestResp?.id : state.focusedResponseId;

  if (!timeline.length) {
    listEl.innerHTML = `<div class="card" style="font-size:11.5px; color:var(--muted);">Nenhuma atividade registrada para ${esc(ag.name)} pelo OpenBot ainda.</div>`;
  } else {
    listEl.innerHTML = timeline
      .map((item) => {
        const imgs = (item.attachments || [])
          .filter((att) => att.previewKind === 'image' && (att.previewUrl || att.hasPreview))
          .map((att) => {
            const src = att.previewUrl || materialPreviewCache.get(att.id) || LAZY_IMG_PLACEHOLDER;
            const lazyCls = !att.previewUrl && !materialPreviewCache.has(att.id) ? ' lazy-mat-img' : '';
            return `<img class="msg-img-preview${lazyCls}" data-mat-id="${esc(att.id || '')}" src="${esc(src)}" alt="${esc(att.name)}" data-full-caption="${esc(att.name)}">`;
          })
          .join('');
        const focused = targetRespId && item.id === targetRespId ? ' focused-resp' : '';
        const commAttrs = item.commPair
          ? ` data-comm-from="${esc(item.commPair.from)}" data-comm-to="${esc(item.commPair.to)}" data-comm-kind="${esc(item.commPair.kind)}" tabindex="0" role="button"`
          : '';
        const commCls = item.commPair ? ' clickable-comm' : '';
        const reviewBtn =
          item.isResponse && item.kind === 'resposta'
            ? `<button type="button" class="btn sm active" data-quick-review-agent="${esc(ag.id)}" data-quick-review-title="${esc(ag.task || item.title)}" style="margin-top:5px;">Avaliar entrega</button>`
            : '';
        return `
          <article class="flow-item bucket-${esc(item.bucket)}${focused}${commCls}" data-flow-id="${esc(item.id)}"${commAttrs}>
            <div class="flow-item-head">
              <strong>${esc(item.title)}</strong>
              <span class="flow-pill ${esc(item.bucket)}">${esc(item.badge)}</span>
            </div>
            <div>${item.bodyHtml}</div>
            ${imgs}
            ${reviewBtn}
            <div style="font-size:10px; color:var(--muted); margin-top:5px; display:flex; justify-content:space-between;">
              <span>${esc(item.sourceLabel)}</span>
              <span>${esc(fmtClock(item.ts))}</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  bindCopyAndImageEvents(listEl);
  hydrateLazyMaterialPreviews(listEl);

  // Atualiza subseções auxiliares (Fila nativa, Materiais e Missões)
  $('flow-extra-counts').textContent = `${qItems.length} fila · ${mats.length} arq`;
  $('queue-list').innerHTML = qItems.length
    ? qItems
        .map(
          (q) => `
          <div class="msg-item">
            <div class="msg-head"><strong>#${q.queueOrder}</strong><span class="badge ${/run/i.test(q.status) ? 'ok' : 'warn'}">${esc(q.status)}</span></div>
            <div style="font-size:11.5px;">${esc(q.summary)}</div>
          </div>`
        )
        .join('')
    : `<div style="font-size:11px; color:var(--muted);">Fila nativa vazia para este agente.</div>`;

  $('materials-list').innerHTML = mats.length
    ? mats
        .map((m) => {
          const hasImg = m.previewKind === 'image' && (m.previewUrl || m.hasPreview);
          const src = m.previewUrl || materialPreviewCache.get(m.id) || LAZY_IMG_PLACEHOLDER;
          const lazyCls = !m.previewUrl && !materialPreviewCache.has(m.id) ? ' lazy-mat-img' : '';
          return `
          <div class="msg-item">
            <div class="msg-head"><strong>${esc(m.name)}</strong><span class="badge ok">${esc(m.previewKind)}</span></div>
            ${hasImg ? `<img class="msg-img-preview${lazyCls}" data-mat-id="${esc(m.id || '')}" src="${esc(src)}" alt="${esc(m.name)}" data-full-caption="${esc(m.name)}">` : ''}
          </div>`;
        })
        .join('')
    : `<div style="font-size:11px; color:var(--muted);">Nenhum arquivo anexado registrado pelo OpenBot.</div>`;
  bindCopyAndImageEvents($('materials-list'));
  hydrateLazyMaterialPreviews($('materials-list'));

  const tasks = (s.tasks || []).filter((t) => (state.showDemoCatalog ? t.originKind === 'demo' : t.originKind === 'real')).slice(0, 8);
  $('tasks-list').innerHTML = tasks.length
    ? tasks
        .map((t) => {
          const dm = taskDeliveryBadge(t.deliveryState, t.openbotDeliveryId);
          return `
            <div class="task-item">
              <div class="task-head"><strong>${esc(t.executorName)}</strong><span class="badge ${dm.cls}">${esc(dm.label)}</span></div>
              <div style="font-size:11.5px;">${esc(t.cleanPrompt || t.prompt)}</div>
            </div>`;
        })
        .join('')
    : `<div style="font-size:11px; color:var(--muted);">Nenhuma missão registrada.</div>`;

  // Controle de rolagem inteligente (não tira o leitor de uma mensagem antiga!)
  if (forceScrollToLatest || !sameAgent) {
    state.flowHasUnread = false;
    $('flow-new-events-btn').classList.add('hidden');
    if (targetRespId) {
      const el = listEl.querySelector(`[data-flow-id="${CSS.escape(targetRespId)}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      state.focusedResponseId = null;
    } else if (forceScrollToLatest) {
      scrollBox.scrollTop = scrollBox.scrollHeight;
    }
  } else if (isReadingOlder) {
    // Mantém exatamente onde o usuário estava lendo!
    scrollBox.scrollTop = prevScrollTop;
    if (hasNewItems) {
      state.flowHasUnread = true;
      $('flow-new-events-btn').classList.remove('hidden');
    }
  } else if (hasNewItems) {
    scrollBox.scrollTop = scrollBox.scrollHeight;
    state.flowHasUnread = false;
    $('flow-new-events-btn').classList.add('hidden');
  }

  state.flowLastAgentId = ag.id;
  state.flowLastItemCount = timeline.length;
}

$('flow-new-events-btn').addEventListener('click', () => {
  state.flowHasUnread = false;
  $('flow-new-events-btn').classList.add('hidden');
  const box = $('drawer-body');
  box.scrollTop = box.scrollHeight;
});

$('conv-agent-select').addEventListener('change', (e) => {
  selectAgent(e.target.value);
});

$('chk-show-hive-activity').addEventListener('change', (e) => {
  state.showHiveActivity = e.target.checked;
  state.visualPrefs.showHiveActivity = e.target.checked;
  if ($('chk-hive-activity-always')) $('chk-hive-activity-always').checked = e.target.checked;
  saveVisualPrefs();
  renderFlowPanel();
  if (state.showHiveActivity && state.snapshot?.agentComms?.length) {
    // Reanima trajetos confirmados recentes da colmeia ao ativar o modo amplo
    const recent = state.snapshot.agentComms.filter((c) => c.confirmedByOpenBot).slice(-8);
    recent.forEach((c, idx) => {
      colmeia?.enfileirarTrajeto(c.fromAgentId, c.toAgentId, c.kind || 'consulta', { staggerIndex: idx });
    });
  }
  showToast(
    state.showHiveActivity
      ? 'Mostrando atividade confirmada de toda a colmeia.'
      : 'Mostrando apenas trajetos do agente selecionado.'
  );
});

$('flow-timeline').addEventListener('click', (e) => {
  const revBtn = e.target.closest('[data-quick-review-agent]');
  if (revBtn) {
    e.stopPropagation();
    openReviewModal(revBtn.dataset.quickReviewAgent, revBtn.dataset.quickReviewTitle || '');
    return;
  }
  const card = e.target.closest('[data-comm-from]');
  if (!card || !colmeia) return;
  const fromId = card.dataset.commFrom;
  const toId = card.dataset.commTo;
  const kind = card.dataset.commKind || 'consulta';
  if (innerWidth <= 780) setMobileView('map');
  colmeia.destacarParComunicacao(fromId, toId, kind);
  const fAg = getAgentById(fromId);
  const tAg = getAgentById(toId);
  showToast(`Destacando ${fAg?.name || fromId} → ${tAg?.name || toId} no mapa.`);
});

// ---------- Aba Evolução (Decoração/Upgrades SEPARADOS de Aprendizado/Skills) ----------
function renderEvolutionPanel() {
  const s = state.snapshot;
  if (!s) return;
  const ag = getAgentById(state.selectedAgentId) || getOrchestratorAgent();
  if (!ag) return;

  // 1. DECORAÇÃO & UPGRADES DO QUARTO
  const pendingOffers = (s.pendingUpgradeOffers || []).filter((o) => o.agentId === ag.id && o.status === 'pendente');
  const installed = (s.roomUpgrades || []).filter((u) => u.agentId === ag.id);
  const reviews = (s.deliveryReviews || []).filter((r) => r.agentId === ag.id);

  $('evo-upgrades-count').textContent = `${installed.length} item(ns)`;

  $('evo-pending-offers').innerHTML = pendingOffers.length
    ? pendingOffers
        .map(
          (offer) => `
          <div class="popover-subcard">
            <div style="font-weight:700; color:var(--gold);">Recompensa pendente · ${esc(offer.deliveryTitle)}</div>
            <div style="font-size:10.5px; color:var(--muted); margin-top:2px;">Escolha 1 entre 3 itens do catálogo para aplicar no quarto de ${esc(ag.name)}:</div>
            <div class="upgrade-options-grid">
              ${offer.options
                .map(
                  (opt) =>
                    `<button type="button" class="upgrade-opt-btn" data-choose-upgrade="${esc(offer.id)}" data-item-id="${esc(opt.id)}" data-agent-id="${esc(ag.id)}" title="${esc(opt.description)}">${esc(opt.name)}</button>`
                )
                .join('')}
            </div>
          </div>`
        )
        .join('')
    : `<div style="font-size:11px; color:var(--muted);">Nenhum upgrade pendente de escolha para ${esc(ag.name)}.</div>`;

  $('evo-installed-upgrades').innerHTML = installed.length
    ? `<div style="font-size:11px; font-weight:700; color:var(--gold);">Histórico de upgrades aplicados</div>` +
      installed
        .map(
          (u) => `
          <div class="msg-item">
            <div class="msg-head">
              <strong>${esc(u.itemName)}</strong>
              <span class="badge ok">${u.chosenBy === 'agent' ? 'Escolhido pelo agente' : 'Escolhido por você'}</span>
            </div>
            <div style="font-size:10.5px; color:var(--muted);">Categoria: ${esc(u.category)} · Instalado ${esc(fmtRelativeTime(u.installedAt))}</div>
          </div>`
        )
        .join('')
    : `<div style="font-size:11px; color:var(--muted);">Quarto na configuração padrão (sem upgrades aplicados ainda).</div>`;

  $('evo-reviews-list').innerHTML = reviews.length
    ? `<div style="font-size:11px; font-weight:700; color:var(--gold); margin-top:4px;">Entregas avaliadas (Qualidade primeiro)</div>` +
      reviews
        .map(
          (r) => `
          <div class="msg-item">
            <div class="msg-head">
              <strong>${esc(r.title)}</strong>
              <span class="badge ${r.firstPassApproved ? 'ok' : 'warn'}">${esc(r.badgeLabel)}</span>
            </div>
            <div style="font-size:11px;">
              Qualidade: <strong>${r.qualityScore}/100</strong> · Prazo: ${esc(SPEED_PT[r.speedVsDeadline] || r.speedVsDeadline)} · Retrabalho: ${r.reworkAvoided ? 'Reduzido' : 'Normal'}
            </div>
            ${r.reworkNote ? `<div style="font-size:10.5px; color:var(--muted); margin-top:2px;">${esc(r.reworkNote)}</div>` : ''}
          </div>`
        )
        .join('')
    : '';

  // 2. APRENDIZADO & SKILLS (SEPARADO DA DECORAÇÃO!)
  const suggestions = (s.skillSuggestions || []).filter((sk) => sk.agentId === ag.id);
  const pendingCount = suggestions.filter((sk) => sk.status === 'pendente').length;
  const lessons = (s.agentLessons || []).filter((l) => l.agentId === ag.id);

  $('evo-pending-skills-count').textContent = `${pendingCount} pendente(s)`;
  $('evo-base-skills').innerHTML = (ag.roleBaseSkills || [])
    .map((sk) => `<span class="cap-pill ok">${esc(sk)}</span>`)
    .join('');

  $('evo-skill-suggestions').innerHTML = suggestions.length
    ? suggestions
        .map(
          (sk) => `
          <div class="msg-item">
            <div class="msg-head">
              <strong>${esc(sk.skillName)}</strong>
              <span class="badge ${sk.status === 'aprovada' ? 'ok' : sk.status === 'dispensada' ? 'err' : 'warn'}">${esc(sk.status)}</span>
            </div>
            <div style="font-size:11px; margin-bottom:3px;"><strong>Motivo:</strong> ${esc(sk.reason)}</div>
            <div style="font-size:10.5px; color:var(--muted); margin-bottom:6px;"><strong>Fonte:</strong> ${esc(sk.sourceLabel)}</div>
            ${
              sk.status === 'pendente'
                ? `<div style="display:flex; gap:6px;">
                     <button type="button" class="btn sm cyan" data-skill-decision="aprovada" data-suggestion-id="${esc(sk.id)}" data-agent-id="${esc(ag.id)}">Aprovar sugestão</button>
                     <button type="button" class="btn sm" data-skill-decision="dispensada" data-suggestion-id="${esc(sk.id)}" data-agent-id="${esc(ag.id)}">Dispensar</button>
                   </div>`
                : ''
            }
          </div>`
        )
        .join('')
    : `<div style="font-size:11px; color:var(--muted);">Nenhuma sugestão pendente de próxima skill para ${esc(ag.name)}.</div>`;

  $('evo-lessons-list').innerHTML = lessons.length
    ? lessons
        .map(
          (l) => `
          <div class="msg-item">
            <div class="msg-head"><strong>${esc(l.title)}</strong><span style="font-size:10px; color:var(--muted);">${esc(fmtRelativeTime(l.createdAt))}</span></div>
            <div style="font-size:11.5px;">${esc(l.summary)}</div>
            <div style="font-size:10px; color:var(--muted); margin-top:3px;">Fonte: ${esc(l.sourceLabel)}</div>
          </div>`
        )
        .join('')
    : `<div style="font-size:11px; color:var(--muted);">Nenhuma lição registrada após revisão ainda.</div>`;
}

// ---------- Aba Editar ----------
function renderEditForm() {
  const ag = getAgentById(state.selectedAgentId);
  if (!ag) {
    $('agent-empty').classList.remove('hidden');
    $('form-agent-edit').classList.add('hidden');
    orgUi?.renderAgentOrgEditCard();
    return;
  }
  $('agent-empty').classList.add('hidden');
  $('form-agent-edit').classList.remove('hidden');
  orgUi?.renderAgentOrgEditCard();

  const ro = ag.source === 'vps' && isVpsReadOnly();
  $('agent-readonly-banner').classList.toggle('hidden', !ro);
  $('edit-agent-header').textContent = ag.name;
  $('edit-agent-cell').textContent = ag.isOrchestrator ? 'Coroa · Centro [0,0]' : `Favo #${ag.cellIndex}`;

  $('ed-name').value = ag.name;
  $('ed-role').value = ag.role;
  $('ed-source').value = ag.source;
  $('ed-status').value = ag.status;
  $('ed-provider').value = ag.provider;
  $('ed-effort').value = ag.effort;
  $('ed-model').value = ag.model;
  $('ed-emphasis').value = ag.emphasis;
  $('ed-cell').value = String(ag.cellIndex);
  $('ed-task').value = ag.task;
  $('ed-corrector').checked = Boolean(ag.isCorrector);
  if ($('ed-accent')) $('ed-accent').value = ag.customAccent || '#38bdf8';
  state.selectedPaletteIdx = ag.paletteIdx;

  const accSel = $('ed-account');
  accSel.innerHTML = (state.snapshot?.accounts || [])
    .map((acc) => `<option value="${esc(acc.id)}">${esc(acc.label)}</option>`)
    .join('');
  if (ag.configuredAccountId || ag.accountId) accSel.value = ag.configuredAccountId || ag.accountId;

  const palHost = $('ed-palettes');
  palHost.innerHTML = PALETA.map(
    (p, idx) =>
      `<button type="button" class="swatch ${idx === ag.paletteIdx ? 'sel' : ''}" data-pal="${idx}" title="${esc(p.nome)}" style="background:#${p.par.toString(16).padStart(6, '0')}; border-color:${p.neon};"></button>`
  ).join('');
  palHost.querySelectorAll('.swatch').forEach((b) => {
    b.addEventListener('click', () => {
      if (ro) return;
      state.selectedPaletteIdx = Number(b.dataset.pal);
      palHost.querySelectorAll('.swatch').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel');
    });
  });

  $('form-agent-edit')
    .querySelectorAll('input, select, button')
    .forEach((el) => {
      el.disabled = ro;
    });
  $('btn-del-agent').disabled = ro || ag.isOrchestrator;
}

$('form-agent-edit').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.selectedAgentId) return;
  try {
    const snap = await api(`/api/agents/${encodeURIComponent(state.selectedAgentId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: $('ed-name').value.trim(),
        role: $('ed-role').value.trim(),
        source: $('ed-source').value,
        status: $('ed-status').value,
        provider: $('ed-provider').value,
        effort: $('ed-effort').value,
        model: $('ed-model').value.trim(),
        accountId: $('ed-account').value,
        emphasis: $('ed-emphasis').value,
        cellIndex: Number($('ed-cell').value),
        paletteIdx: state.selectedPaletteIdx,
        customAccent: $('ed-accent')?.value || null,
        task: $('ed-task').value.trim(),
        isCorrector: $('ed-corrector').checked,
      }),
    });
    applySnapshot(snap);
    showToast('Alterações do agente salvas.');
  } catch (err) {
    showToast(err.message);
  }
});

$('btn-make-orch').addEventListener('click', async () => {
  if (!state.selectedAgentId) return;
  try {
    const snap = await api('/api/orchestrator', {
      method: 'POST',
      body: JSON.stringify({ agentId: state.selectedAgentId }),
    });
    applySnapshot(snap);
    showToast('Coroa dourada transferida para o novo Orquestrador!');
  } catch (err) {
    showToast(err.message);
  }
});

bindHoldToConfirm($('btn-del-agent'), {
  hint: 'Segure "Remover" por 1,4s para confirmar (não exclui no OpenBot).',
  onConfirm: async () => {
    if (!state.selectedAgentId) return;
    try {
      const snap = await api(`/api/agents/${encodeURIComponent(state.selectedAgentId)}`, { method: 'DELETE' });
      state.selectedAgentId = null;
      applySnapshot(snap);
      showToast('Agente removido da lista local.');
    } catch (err) {
      showToast(err.message);
    }
  },
});

function renderAccounts() {
  const s = state.snapshot;
  if (!s) return;
  const accs = (s.accounts || []).filter((a) => a.originKind === 'real');
  $('accounts-count').textContent = String(accs.length);
  $('accounts-summary-text').textContent = `Referência PC validada: ${s.accountsSummary.codex} ChatGPT/Codex · ${s.accountsSummary.gemini} Gemini · ${s.accountsSummary.claude} Claude (credenciais permanecem dentro do OpenBot).`;
  const host = $('accounts-list');
  host.innerHTML = accs
    .map(
      (a) => `
      <div class="account-item">
        <div class="account-head">
          <strong>${esc(a.label)}</strong>
          <span style="display:flex; gap:5px; align-items:center;">
            <span class="badge ${a.status === 'ativa' ? 'ok' : 'warn'}">${esc(a.status)}</span>
            <button type="button" class="btn sm" data-rename-acc="${esc(a.id)}" data-cur-label="${esc(a.label)}" title="Definir apelido visual nesta interface">
              <svg class="ico"><use href="#i-edit"/></svg>
            </button>
          </span>
        </div>
        <div style="font-size:11px; color:var(--muted);">${esc(a.identityLabel)}</div>
        <div style="font-size:10px; color:var(--muted); margin-top:2px;">Fonte: ${esc(a.identitySource)}</div>
      </div>`
    )
    .join('');

  host.querySelectorAll('[data-rename-acc]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const accId = btn.dataset.renameAcc;
      const cur = btn.dataset.curLabel || '';
      const next = prompt('Apelido visual para esta conta na Colmeia EDY (não altera credenciais no OpenBot):', cur);
      if (!next || !next.trim() || next.trim() === cur) return;
      try {
        const snap = await api(`/api/accounts/${encodeURIComponent(accId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ label: next.trim() }),
        });
        applySnapshot(snap);
        showToast(`Conta renomeada para "${next.trim()}".`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });
}

function bindCopyAndImageEvents(root) {
  root.querySelectorAll('.btn-copy-code').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const code = btn.closest('.code-block')?.querySelector('code')?.textContent || '';
      try {
        await navigator.clipboard.writeText(code);
        btn.textContent = 'Copiado';
        setTimeout(() => (btn.textContent = 'Copiar'), 1400);
      } catch {
        showToast('Não foi possível copiar.');
      }
    });
  });
  root.querySelectorAll('.msg-img-preview').forEach((img) => {
    img.addEventListener('click', () => {
      $('img-lightbox-src').src = img.src;
      $('img-lightbox-caption').textContent = img.dataset.fullCaption || img.alt || 'Anexo';
      $('img-lightbox').classList.remove('hidden');
    });
  });
}

// ---------- Compositor Central Inferior: Chat Real + Modo Missão ----------
function setChatTarget(agentId) {
  stopDictation();
  state.chatTargetId = agentId;
  state.lastDraftIdemKey = null;
  renderComposerDestination();
  renderRecentDrawer();
}

function renderComposerDestination() {
  const orch = getOrchestratorAgent();
  const target = getAgentById(state.chatTargetId) || orch;
  const isOrch = target && orch && target.id === orch.id;
  const ro = target && target.source === 'vps' && isVpsReadOnly();

  $('composer-dest-label').textContent = target ? `${target.name}${isOrch ? ' (Orquestrador)' : ''}` : 'Orquestrador';
  $('btn-reset-dest-orch').classList.toggle('hidden', Boolean(isOrch));
  $('composer-dest-inline').classList.toggle('readonly', Boolean(ro));
  $('chat-input').disabled = Boolean(ro);
  $('btn-send-chat').disabled = Boolean(ro) || state.sendingChat;
  $('chat-input').placeholder = ro
    ? 'VPS em modo acompanhamento (somente leitura) — envio bloqueado.'
    : `Escreva para ${target?.name || 'o Orquestrador'}… (Enter envia · Shift+Enter nova linha)`;
}

function setComposerMode(mode) {
  stopDictation();
  state.composerMode = mode;
  const isChat = mode === 'chat';
  const isMission = mode === 'mission';
  const isBroadcast = mode === 'broadcast';
  $('btn-mode-chat').classList.toggle('active', isChat);
  $('btn-mode-chat').setAttribute('aria-selected', String(isChat));
  $('btn-mode-mission').classList.toggle('active', isMission);
  $('btn-mode-mission').setAttribute('aria-selected', String(isMission));
  $('btn-mode-broadcast')?.classList.toggle('active', isBroadcast);
  $('btn-mode-broadcast')?.setAttribute('aria-selected', String(isBroadcast));
  $('form-chat-direct').classList.toggle('hidden', !isChat);
  $('composer-dest-inline').classList.toggle('hidden', !isChat);
  $('btn-toggle-recent').classList.toggle('hidden', !isChat);
  renderRecentDrawer();
  $('panel-mission-mode').classList.toggle('hidden', !isMission);
  $('panel-broadcast-mode')?.classList.toggle('hidden', !isBroadcast);
  renderMissionFeedback();
  syncTabIndicator('.mode-switch', '.mode-btn.active');
  setTimeout(updateViewportInsets, 30);
}

$('btn-mode-chat').addEventListener('click', () => setComposerMode('chat'));
$('btn-mode-mission').addEventListener('click', () => setComposerMode('mission'));
$('btn-mode-broadcast')?.addEventListener('click', () => setComposerMode('broadcast'));
$('btn-reset-dest-orch').addEventListener('click', () => {
  const orch = getOrchestratorAgent();
  if (orch) setChatTarget(orch.id);
});

function renderChatQuickBar() {
  const bar = $('chat-quick-bar');
  const s = state.snapshot;
  if (!bar || !s) return;
  const active = getActiveAgentsPool();
  const findByRx = (rx) => active.find((a) => rx.test(a.name));
  const orch = getOrchestratorAgent();
  const igDir = findByRx(/diretor instagram/i);
  const igEdit = findByRx(/editor.*designer ig/i);
  const igQa = findByRx(/revisor visual qa ig/i);

  const items = [
    orch ? { label: '@Júnior', agentId: orch.id, hiveId: 'conselho', accent: '#ffd166' } : null,
    igDir ? { label: '@Instagram', agentId: igDir.id, hiveId: 'instagram', accent: '#e1306c' } : null,
    igEdit ? { label: '@Editor IG', agentId: igEdit.id, hiveId: 'instagram', accent: '#f472b6' } : null,
    igQa ? { label: '@QA Visual', agentId: igQa.id, hiveId: 'instagram', accent: '#38bdf8' } : null,
  ].filter(Boolean);

  bar.innerHTML =
    items
      .map(
        (it) =>
          `<button type="button" class="chat-quick-pill ${state.chatTargetId === it.agentId ? 'active' : ''}" data-quick-agent="${esc(it.agentId)}" data-quick-hive="${esc(it.hiveId)}" style="--pill-c:${esc(it.accent)}">${esc(it.label)}</button>`
      )
      .join('') +
    `<button type="button" class="chat-quick-pill is-cta" id="btn-quick-ig-chain">+ Esteira Instagram (Feed/Stories/Reels)</button>`;

  bar.querySelectorAll('[data-quick-agent]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setChatTarget(btn.dataset.quickAgent);
      if (btn.dataset.quickHive && colmeia) colmeia.focarMiniColmeia(btn.dataset.quickHive);
      state.recentOpen = true;
      $('btn-toggle-recent')?.setAttribute('aria-expanded', 'true');
      renderRecentDrawer();
      $('chat-input')?.focus();
    });
  });
  $('btn-quick-ig-chain')?.addEventListener('click', () => {
    orgUi?.openNewChainModal?.();
    const sel = $('chain-hive-select');
    if (sel) {
      const opt = [...sel.options].find((o) => o.value === 'instagram');
      if (opt) sel.value = 'instagram';
    }
    document.querySelector('[data-apply-playbook="pb-instagram-completo"]')?.click();
  });
}

function renderRecentDrawer() {
  renderChatQuickBar();
  const s = state.snapshot;
  const target = getAgentById(state.chatTargetId) || getOrchestratorAgent();
  const box = $('recent-drawer');
  if (!s || !target) {
    $('recent-count').textContent = '0';
    return;
  }
  const convs = (s.conversations || [])
    .filter((c) => c.agentId === target.id)
    .map((c) => ({
      author: c.author === 'user' ? 'Você' : target.name,
      isUser: c.author === 'user',
      text: c.cleanText,
      attachments: Array.isArray(c.attachments) ? c.attachments : [],
      deliveryState: null,
      deliveryDetail: '',
      ts: c.createdAt,
    }));
  const directMsgs = (s.messages || [])
    .filter((m) => m.toAgentId === target.id && m.fromAgentId === 'user:owner')
    .map((m) => ({
      author: 'Você',
      isUser: true,
      text: m.cleanSummary || m.summary,
      attachments: [],
      deliveryState: m.deliveryState || 'aceito_colmeia',
      deliveryDetail: m.deliveryDetail || '',
      ts: m.createdAt,
    }));

  const merged = [...convs, ...directMsgs].sort((a, b) => a.ts - b.ts).slice(-14);
  const readyFinals = (s.org?.chains || []).filter((c) => c.stage === 'aprovado_final' && c.publishStatus !== 'publicado').slice(0, 2);
  $('recent-count').textContent = String(merged.length + readyFinals.length);

  if (!state.recentOpen || state.composerMode !== 'chat') {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');

  const readyCardsHtml = readyFinals
    .map((c) => {
      const thumb = c.mediaPreviews?.[0]?.dataUrl || '';
      return `
      <div class="chat-delivery-card">
        ${thumb ? `<img class="chat-delivery-thumb" src="${esc(thumb)}" alt="${esc(c.title)}" data-open-lb-title="${esc(c.title)}">` : ''}
        <div style="flex:1; min-width:0;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
            <strong style="font-size:11.5px; color:var(--ok);">Prévia pronta: ${esc(c.title)}</strong>
            <span class="badge ok">${esc(c.hiveName)}</span>
          </div>
          <div style="font-size:10.5px; color:var(--muted); margin-top:2px;">Aprovado no QA Visual · clique para revisar e publicar no Instagram</div>
          <div style="display:flex; gap:5px; margin-top:6px; flex-wrap:wrap;">
            <button type="button" class="btn primary sm" data-open-deliveries-inline>Ver Prévia &amp; Publicar</button>
          </div>
        </div>
      </div>`;
    })
    .join('');

  box.innerHTML =
    `<div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px; color:var(--gold); font-weight:700;">
       <span>Chat ao vivo · ${esc(target.name)}</span>
       <div style="display:flex; gap:5px;">
         <button id="btn-focus-chat-agent" type="button" class="btn sm" title="Dar zoom neste agente no 3D">Zoom 3D</button>
         <button id="btn-close-recent" type="button" class="btn sm">Fechar</button>
       </div>
     </div>` +
    readyCardsHtml +
    (merged.length
      ? merged
          .map((m) => {
            const dm = m.deliveryState ? DELIVERY_PT[m.deliveryState] || DELIVERY_PT.aceito_colmeia : null;
            const attImgs = (m.attachments || [])
              .filter((a) => a.previewUrl)
              .map(
                (a) =>
                  `<img class="chat-inline-img" src="${esc(a.previewUrl)}" alt="${esc(a.name || 'Imagem')}" data-open-lb-title="${esc(a.name || 'Prévia')}">`
              )
              .join('');
            return `
            <div class="chat-bubble ${m.isUser ? 'user' : 'agent'}">
              <div class="cb-meta">
                <span>${esc(m.author)}</span>
                <span>${dm ? `<span class="badge ${dm.cls}">${esc(dm.label)}</span>` : ''} ${esc(fmtClock(m.ts))}</span>
              </div>
              <div>${renderRichText(m.text)}</div>
              ${attImgs ? `<div class="chat-inline-gallery">${attImgs}</div>` : ''}
              ${m.deliveryDetail && m.deliveryState === 'falha' ? `<div style="font-size:10.5px; color:#fca5a5; margin-top:4px;">${esc(m.deliveryDetail)}</div>` : ''}
            </div>`;
          })
          .join('')
      : `<div style="font-size:11.5px; color:var(--muted);">Sem mensagens recentes com ${esc(target.name)}. Dica: digite <strong>@instagram cria um carrossel sobre…</strong> para disparar a esteira autônoma direto daqui!</div>`);

  $('btn-focus-chat-agent')?.addEventListener('click', () => {
    colmeia?.focarAgente(target.id);
  });
  $('btn-close-recent')?.addEventListener('click', () => {
    state.recentOpen = false;
    $('btn-toggle-recent').setAttribute('aria-expanded', 'false');
    renderRecentDrawer();
  });
  box.querySelectorAll('[data-open-deliveries-inline]').forEach((b) => {
    b.addEventListener('click', () => orgUi?.openDeliveriesModal?.());
  });
  box.querySelectorAll('.chat-inline-img, .chat-delivery-thumb').forEach((img) => {
    img.addEventListener('click', () => {
      window.__openColmeiaLightbox?.(img.src, img.dataset.openLbTitle || 'Prévia');
    });
  });
  bindCopyAndImageEvents(box);
  box.scrollTop = box.scrollHeight;
}

$('btn-toggle-recent').addEventListener('click', () => {
  state.recentOpen = !state.recentOpen;
  $('btn-toggle-recent').setAttribute('aria-expanded', String(state.recentOpen));
  renderRecentDrawer();
});

// Anexo de imagem / colar print (Ctrl+V) no compositor do Chat
function renderChatAttachmentPreview() {
  const bar = $('chat-attachment-preview');
  const att = state.chatAttachment;
  if (!att) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }
  bar.classList.remove('hidden');
  bar.innerHTML = `
    <img src="${esc(att.previewUrl)}" alt="${esc(att.name)}">
    <div style="flex:1; min-width:0;">
      <div style="font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(att.name)}</div>
      <div style="font-size:10px; color:var(--muted);">Anexo pronto para enviar junto com a mensagem</div>
    </div>
    <button id="btn-remove-chat-att" type="button" class="btn sm danger" aria-label="Remover anexo">Remover</button>
  `;
  $('btn-remove-chat-att')?.addEventListener('click', () => {
    state.chatAttachment = null;
    renderChatAttachmentPreview();
  });
}

function attachImageFile(file) {
  if (!file || !file.type?.startsWith('image/')) {
    showToast('Selecione ou cole uma imagem (PNG, JPG ou WebP).');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const rawUrl = String(reader.result || '');
    if (rawUrl.length <= 220_000) {
      state.chatAttachment = {
        name: file.name || `print-${Date.now()}.png`,
        mimeType: file.type || 'image/png',
        previewKind: 'image',
        previewUrl: rawUrl,
        sizeBytes: file.size || rawUrl.length,
      };
      renderChatAttachmentPreview();
      showToast('Imagem anexada ao rascunho.');
      return;
    }
    // Redimensiona suavemente se a imagem colada for grande
    const img = new Image();
    img.onload = () => {
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.width * scale));
      cv.height = Math.max(1, Math.round(img.height * scale));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      const compact = cv.toDataURL('image/jpeg', 0.8);
      state.chatAttachment = {
        name: file.name || `print-${Date.now()}.jpg`,
        mimeType: 'image/jpeg',
        previewKind: 'image',
        previewUrl: compact,
        sizeBytes: compact.length,
      };
      renderChatAttachmentPreview();
      showToast('Imagem otimizada e anexada ao rascunho.');
    };
    img.src = rawUrl;
  };
  reader.readAsDataURL(file);
}

$('btn-attach-chat').addEventListener('click', () => $('chat-file-input').click());
$('chat-file-input').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (f) attachImageFile(f);
  e.target.value = '';
});

// Enter envia uma vez; Shift+Enter insere quebra de linha; respeita IME; preserva rascunho em falha
const chatInput = $('chat-input');
chatInput.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const it of items) {
    if (it.type && it.type.startsWith('image/')) {
      const f = it.getAsFile();
      if (f) {
        e.preventDefault();
        attachImageFile(f);
        break;
      }
    }
  }
});
chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = `${Math.min(110, Math.max(38, chatInput.scrollHeight))}px`;
  if (chatInput.value.trim() !== state.lastDraftText) state.lastDraftIdemKey = null;
});
chatInput.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendDirectChatMessage();
  }
});
$('form-chat-direct').addEventListener('submit', (e) => {
  e.preventDefault();
  sendDirectChatMessage();
});

async function sendDirectChatMessage() {
  stopDictation();
  if (state.sendingChat) return;
  const raw = chatInput.value;
  let text = raw.trim() || (state.chatAttachment ? `[Imagem anexada: ${state.chatAttachment.name}]` : '');
  if (!text) return;

  // Atalho dinâmico por @menção no chat: "@instagram ..." dispara direto a esteira autônoma do Instagram Studio!
  const igMention = text.match(/^@(?:instagram|ig)\b[\s,:;-]*(.*)$/i);
  if (igMention && igMention[1].trim()) {
    const igPrompt = igMention[1].trim();
    state.sendingChat = true;
    const sendBtn = $('btn-send-chat');
    sendBtn.disabled = true;
    morphButtonLabel(sendBtn, 'Iniciando…');
    try {
      const res = await api('/api/org/chains', {
        method: 'POST',
        body: JSON.stringify({
          hiveId: 'instagram',
          title: `Instagram: ${igPrompt.slice(0, 44)}`,
          prompt: igPrompt,
          dispatchToOpenBot: true,
          autonomous: true,
        }),
      });
      if (res.snapshot) applySnapshot(res.snapshot);
      chatInput.value = '';
      chatInput.style.height = '38px';
      colmeia?.focarMiniColmeia('instagram');
      state.recentOpen = true;
      $('btn-toggle-recent')?.setAttribute('aria-expanded', 'true');
      renderRecentDrawer();
      showToast('Esteira autônoma do Instagram iniciada! A prévia aparecerá em Entregas e no Chat assim que o QA aprovar.', 4800);
      morphButtonLabel(sendBtn, 'Iniciada');
      setTimeout(() => morphButtonLabel(sendBtn, 'Enviar'), 1200);
    } catch (err) {
      showToast(`Erro ao iniciar esteira Instagram: ${err.message}`);
      morphButtonLabel(sendBtn, 'Enviar');
    } finally {
      state.sendingChat = false;
      sendBtn.disabled = false;
    }
    return;
  }

  // @menção a cargo/agente específico no chat (@editor, @qa, @diretor, @pesquisador, @publicador, @junior, @dev, @red, @blue)
  const agentMention = text.match(/^@([a-zA-ZÀ-ÿ0-9_-]{2,20})\b[\s,:;-]*(.*)$/);
  if (agentMention && agentMention[2].trim()) {
    const tag = agentMention[1].toLowerCase();
    const active = getActiveAgentsPool();
    const matched = active.find((a) => {
      const n = a.name.toLowerCase();
      if (tag === 'editor') return /editor.*ig|editor/i.test(n);
      if (tag === 'qa' || tag === 'revisor') return /revisor visual qa ig|qa/i.test(n);
      if (tag === 'diretor') return /diretor instagram/i.test(n);
      if (tag === 'pesquisador') return /pesquisador ig/i.test(n);
      if (tag === 'publicador') return /publicador.*ig/i.test(n);
      if (tag === 'junior' || tag === 'júnior') return /j[uú]nior/i.test(n);
      if (tag === 'red') return /cto red/i.test(n);
      if (tag === 'blue') return /davi|guardi/i.test(n);
      return n.includes(tag);
    });
    if (matched) {
      setChatTarget(matched.id);
      text = agentMention[2].trim();
    }
  }

  const target = getAgentById(state.chatTargetId) || getOrchestratorAgent();
  if (!target) return;
  if (target.source === 'vps' && isVpsReadOnly()) {
    showToast('Envio bloqueado: VPS em modo acompanhamento.');
    return;
  }

  state.sendingChat = true;
  const sendBtn = $('btn-send-chat');
  sendBtn.disabled = true;
  morphButtonLabel(sendBtn, 'Enviando…');

  if (!state.lastDraftIdemKey || state.lastDraftText !== text) {
    state.lastDraftIdemKey = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    state.lastDraftText = text;
  }

  try {
    const res = await api('/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        fromAgentId: 'user:owner',
        toAgentId: target.id,
        kind: 'consulta',
        summary: text,
        idempotencyKey: state.lastDraftIdemKey,
        attachments: state.chatAttachment ? [state.chatAttachment] : undefined,
      }),
    });

    const snap = await api('/api/state');
    applySnapshot(snap);
    state.recentOpen = true;
    $('btn-toggle-recent').setAttribute('aria-expanded', 'true');
    renderRecentDrawer();

    if (res.deliveryState === 'falha') {
      // Preserva o rascunho e o anexo quando a entrega falha!
      showToast(`Falha na entrega para ${target.name}: rascunho preservado.`, 4200);
      morphButtonLabel($('btn-send-chat'), 'Enviar');
    } else {
      chatInput.value = '';
      chatInput.style.height = '38px';
      state.chatAttachment = null;
      renderChatAttachmentPreview();
      state.lastDraftIdemKey = null;
      state.lastDraftText = '';
      showToast(
        res.deliveryState === 'recebido_openbot'
          ? `Recebido pelo OpenBot (${target.name}).`
          : `Enviado para ${target.name} — aguardando confirmação do OpenBot.`
      );
      morphButtonLabel($('btn-send-chat'), 'Enviado');
      setTimeout(() => morphButtonLabel($('btn-send-chat'), 'Enviar'), 1200);
    }
  } catch (err) {
    showToast(`Falha ao enviar (${err.message}). Rascunho preservado.`);
    morphButtonLabel($('btn-send-chat'), 'Enviar');
  } finally {
    state.sendingChat = false;
    renderComposerDestination();
  }
}

// ---------- Modo Missão ----------
function readMissionDraft() {
  const selectedAgent = (id) => {
    const value = $(id).value;
    return value && value !== 'auto' ? value : undefined;
  };
  return {
    prompt: $('mission-input').value.trim(),
    effort: $('task-effort').value,
    provider: $('task-provider').value,
    executorId: selectedAgent('task-target-agent'),
    correctorId: selectedAgent('task-corrector'),
  };
}

function renderMissionFeedback() {
  const box = $('route-preview');
  const feedback = state.missionFeedback;
  const outdatedDraft = feedback?.kind === 'draft' && feedback.signature !== JSON.stringify(readMissionDraft());
  const visible = state.composerMode === 'mission' && feedback && !outdatedDraft;
  box.classList.toggle('hidden', !visible);
  if (!visible) return;

  const draft = feedback.kind === 'draft';
  const task = draft ? null : state.snapshot?.tasks?.find((item) => item.id === feedback.taskId);
  const plan = task || feedback.plan;
  const deliveryState = draft ? 'rascunho' : (task?.deliveryState || feedback.deliveryState);
  const confirmed = Boolean(task?.openbotDeliveryId);
  const badge = $('mission-feedback-state');
  const { status, label } = taskDeliveryBadge(deliveryState, task?.openbotDeliveryId);
  if (badge.textContent !== label) badge.textContent = label;
  badge.className = `delivery-badge ${status || ''}`;

  $('mission-feedback-label').textContent = draft ? 'Destinatário sugerido' : 'Destinatário';
  $('mission-feedback-agent').textContent = plan?.executorName || 'Executor a definir';
  $('mission-plan-fields').classList.toggle('hidden', !draft);
  $('mission-delivery-fields').classList.toggle('hidden', draft);
  if (draft) {
    $('mission-plan-model').textContent = plan.model || 'A definir';
    $('mission-plan-effort').textContent = plan.effortLabelPt || plan.effort || 'Automático';
    $('mission-plan-corrector').textContent = plan.correctorName || 'Sem corretor designado';
    $('mission-plan-savings').textContent = Number.isFinite(plan.savingsPct) ? `${plan.savingsPct}%` : 'Indisponível';
    return;
  }

  const initiallyRejected = feedback.deliveryState === 'falha' && !confirmed;
  $('mission-queue-state').textContent = initiallyRejected ? 'Envio bloqueado' : 'Aceita pela Colmeia';
  $('mission-openbot-state').textContent = confirmed
    ? 'Confirmado pelo OpenBot'
    : deliveryState === 'falha' ? 'Sem confirmação' : 'Aguardando confirmação';
  const detail = task?.deliveryDetail || feedback.detail || '';
  $('mission-delivery-detail').textContent = detail.replaceAll('Colmeia Office', 'Colmeia EDY');
  $('mission-delivery-detail').classList.toggle('hidden', !detail);
}

function setMissionRequest(request) {
  state.missionRequest = request;
  for (const id of ['btn-preview-route', 'btn-orchestrate']) {
    $(id).setAttribute('aria-disabled', String(Boolean(request)));
  }
  $('btn-preview-route').textContent = request === 'preview' ? 'Analisando…' : 'Analisar';
  $('btn-orchestrate').textContent = request === 'send' ? 'Enviando…' : 'Orquestrar';
}

function dismissMissionPreview() {
  if (state.missionFeedback?.kind === 'draft') state.missionFeedback = null;
  renderMissionFeedback();
}

$('mission-input').addEventListener('input', dismissMissionPreview);
for (const id of ['task-target-agent', 'task-effort', 'task-provider', 'task-corrector']) {
  $(id).addEventListener('change', dismissMissionPreview);
}
$('btn-close-preview').addEventListener('click', () => {
  const sent = state.missionFeedback?.kind === 'delivery';
  state.missionFeedback = null;
  renderMissionFeedback();
  $(sent ? 'mission-input' : 'btn-preview-route').focus({ preventScroll: true });
});

$('btn-preview-route').addEventListener('click', async () => {
  if (state.missionRequest) return;
  stopDictation();
  const payload = readMissionDraft();
  if (!payload.prompt) {
    showToast('Descreva a missão para analisar.');
    return;
  }

  const signature = JSON.stringify(payload);
  setMissionRequest('preview');
  try {
    const plan = await api('/api/tasks/preview', { method: 'POST', body: signature });
    if (state.composerMode === 'mission' && signature === JSON.stringify(readMissionDraft())) {
      state.missionFeedback = { kind: 'draft', plan, signature };
      renderMissionFeedback();
      if (document.activeElement === $('btn-preview-route')) $('mission-feedback-agent').focus();
    }
  } catch (err) {
    showToast(err.message);
  } finally {
    setMissionRequest(null);
  }
});

$('btn-orchestrate').addEventListener('click', async () => {
  if (state.missionRequest) return;
  stopDictation();
  const payload = readMissionDraft();
  if (!payload.prompt) {
    showToast('Descreva a missão antes de orquestrar.');
    return;
  }

  const signature = JSON.stringify(payload);
  if (state.missionDraftKey?.signature !== signature) {
    state.missionDraftKey = { signature, key: `mission-${crypto.randomUUID()}` };
  }

  setMissionRequest('send');
  try {
    const res = await api('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({ ...payload, idempotencyKey: state.missionDraftKey.key }),
    });
    state.missionFeedback = {
      kind: 'delivery',
      taskId: res.taskId,
      plan: res.plan,
      deliveryState: res.deliveryState,
      detail: res.deliveryDetail,
    };
    state.missionDraftKey = null;
    if (res.deliveryState === 'falha') {
      showToast('Falha na entrega. O rascunho foi preservado.');
    } else if (signature === JSON.stringify(readMissionDraft())) {
      $('mission-input').value = '';
    }
    if (res.snapshot) {
      // Um snapshot recebido pelo WebSocket pode já trazer o recibo oficial.
      const current = state.snapshot?.tasks?.find((task) => task.id === res.taskId);
      const initial = res.snapshot.tasks?.find((task) => task.id === res.taskId);
      const currentIsNewer = current && (!initial || current.updatedAt > initial.updatedAt ||
        (current.updatedAt === initial.updatedAt && current.openbotDeliveryId && !initial.openbotDeliveryId));
      if (currentIsNewer) renderMissionFeedback();
      else applySnapshot(res.snapshot);
    } else {
      renderMissionFeedback();
    }
    if (state.composerMode === 'mission' && document.activeElement === $('btn-orchestrate')) {
      $('mission-feedback-agent').focus();
    }
  } catch (err) {
    showToast(`Falha ao enviar (${err.message}). Rascunho preservado.`);
  } finally {
    setMissionRequest(null);
  }
});

// ---------- Ditado em Português (rascunho editável, exige clique separado para enviar) ----------
function stopDictation() {
  if (!state.dictation.active) return;
  try {
    state.dictation.recognition?.stop();
  } catch {}
  state.dictation.active = false;
  state.dictation.recognition = null;
  state.dictation.targetInputId = null;
  $('btn-dictate-chat').classList.remove('recording');
  $('btn-dictate-mission').classList.remove('recording');
  $('dictation-status').classList.add('hidden');
}

function toggleDictation(targetInputId, btnEl) {
  if (state.dictation.active) {
    stopDictation();
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    showToast('Ditado indisponível neste navegador. Digite normalmente no campo.');
    return;
  }
  const rec = new SR();
  rec.lang = 'pt-BR';
  rec.interimResults = true;
  rec.continuous = false;
  state.dictation = { active: true, recognition: rec, targetInputId };
  btnEl.classList.add('recording');
  const st = $('dictation-status');
  st.classList.remove('hidden');
  st.textContent = 'Gravando ditado (pt-BR)… fale normalmente. O texto vira rascunho editável.';

  const inp = $(targetInputId);
  const baseText = inp.value ? `${inp.value.trim()} ` : '';
  rec.onresult = (ev) => {
    let transcript = '';
    for (let i = 0; i < ev.results.length; i++) transcript += ev.results[i][0].transcript;
    inp.value = `${baseText}${transcript}`.trim();
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    st.textContent = 'Transcrevendo rascunho (pt-BR)… clique em Enviar quando revisar.';
  };
  rec.onerror = () => {
    st.textContent = 'Não foi possível transcrever o áudio. Rascunho preservado.';
    setTimeout(stopDictation, 1500);
  };
  rec.onend = () => stopDictation();
  try {
    rec.start();
  } catch {
    stopDictation();
  }
}

$('btn-dictate-chat').addEventListener('click', () => toggleDictation('chat-input', $('btn-dictate-chat')));
$('btn-dictate-mission').addEventListener('click', () => toggleDictation('mission-input', $('btn-dictate-mission')));

// ---------- Controles da Barra Superior, Filtros, Arrastar e Teclado ----------
$('select-orchestrator').addEventListener('change', async (e) => {
  const nextId = e.target.value;
  if (!nextId) return;
  try {
    const snap = await api('/api/orchestrator', { method: 'POST', body: JSON.stringify({ agentId: nextId }) });
    applySnapshot(snap);
    showToast('Coroa dourada transferida para o novo Orquestrador!');
  } catch (err) {
    showToast(err.message);
    renderOrchestratorSelect();
  }
});

function renderMapZoom({ percent, canZoomIn, canZoomOut }) {
  $('map-zoom-level').textContent = `${percent}%`;
  $('btn-map-zoom-in').setAttribute('aria-disabled', String(!canZoomIn));
  $('btn-map-zoom-out').setAttribute('aria-disabled', String(!canZoomOut));
}

for (const [id, direction] of [['btn-map-zoom-in', 1], ['btn-map-zoom-out', -1]]) {
  $(id).addEventListener('click', () => {
    if ($(id).getAttribute('aria-disabled') === 'true') return;
    closePopover();
    colmeia?.stepZoom(direction);
  });
}

$('btn-reset-cam').addEventListener('click', (e) => {
  closePopover();
  colmeia?.resetCamera({ immediate: e.detail === 0 });
});

const MAP_PAN_STEP = 44;
const MAP_PAN_KEYS = {
  ArrowLeft: [MAP_PAN_STEP, 0],
  ArrowRight: [-MAP_PAN_STEP, 0],
  ArrowUp: [0, MAP_PAN_STEP],
  ArrowDown: [0, -MAP_PAN_STEP],
};

$('c').addEventListener('keydown', (e) => {
  if (!colmeia || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  if (Object.hasOwn(MAP_PAN_KEYS, e.key)) {
    e.preventDefault();
    closePopover();
    colmeia.panBy(...MAP_PAN_KEYS[e.key]);
  } else if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '−') {
    e.preventDefault();
    closePopover();
    colmeia.stepZoom(e.key === '+' || e.key === '=' ? 1 : -1);
  }
});

$('btn-toggle-demo').addEventListener('click', () => {
  closeMoreMenu();
  state.showDemoCatalog = !state.showDemoCatalog;
  if (state.snapshot) applySnapshot(state.snapshot);
  showToast(state.showDemoCatalog ? 'Catálogo demo exibido (fora dos totais reais).' : 'Exibindo agentes reais.');
});

async function handleMoveAgent(agentId, targetCell) {
  pushUndoLayout();
  try {
    const snap = await api('/api/layout/move', {
      method: 'POST',
      body: JSON.stringify({ agentId, targetCell }),
    });
    applySnapshot(snap);
    showToast(targetCell === 0 ? 'Coroa transferida no centro [0,0]!' : `Quarto movido para o Favo #${targetCell}.`);
  } catch (err) {
    showToast(err.message);
  }
}

$('search-agents').addEventListener('input', (e) => {
  state.filters.search = e.target.value.trim();
  colmeia?.setFiltro(state.filters);
  renderQuickAgentsList();
});
$('filter-source').addEventListener('change', (e) => {
  state.filters.source = e.target.value;
  colmeia?.setFiltro(state.filters);
  renderQuickAgentsList();
});
$('filter-provider').addEventListener('change', (e) => {
  state.filters.provider = e.target.value;
  colmeia?.setFiltro(state.filters);
  renderQuickAgentsList();
});

$('img-lightbox-close').addEventListener('click', () => $('img-lightbox').classList.add('hidden'));
$('img-lightbox').addEventListener('click', (e) => {
  if (e.target === $('img-lightbox')) $('img-lightbox').classList.add('hidden');
});

document.addEventListener('click', (e) => {
  if (state.moreMenuOpen && !e.target.closest('.menu-wrap')) closeMoreMenu();
  if (state.customizeOpen && !e.target.closest('#customize-panel') && !e.target.closest('#btn-open-customize')) {
    setCustomizeOpen(false);
  }
  if (state.pendingOpen && !e.target.closest('#pending-panel') && !e.target.closest('#btn-open-pending')) {
    setPendingOpen(false);
  }
});

// Atalhos de teclado (0ms instantâneos — filosofia Raycast / emil-design-eng)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && mapSearchDialog.open) return;
  if (e.key === 'Escape') {
    runKeyboardInstant(() => {
      if (!$('img-lightbox').classList.contains('hidden')) $('img-lightbox').classList.add('hidden');
      else if ($('new-agent-modal') && !$('new-agent-modal').classList.contains('hidden')) closeNewAgentModal();
      else if ($('delegate-modal') && !$('delegate-modal').classList.contains('hidden')) closeDelegateModal();
      else if (!$('review-modal').classList.contains('hidden')) closeReviewModal();
      else if (state.pendingOpen) setPendingOpen(false);
      else if (state.popoverOpen) closePopover();
      else if (state.moreMenuOpen) closeMoreMenu();
      else if (state.customizeOpen) setCustomizeOpen(false);
      else if (state.modoMover) setModoMover(false);
      else if (state.recentOpen) {
        state.recentOpen = false;
        $('btn-toggle-recent').setAttribute('aria-expanded', 'false');
        renderRecentDrawer();
      } else if (state.drawerOpen) setDrawerOpen(false);
    });
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && state.snapshot) {
    e.preventDefault();
    runKeyboardInstant(() => openMapSearch());
  }
  const inMap = e.target.closest?.('#c, #map-stage, #camada, #agent-popover');
  const editable = e.target.closest?.('input, textarea, select, [contenteditable]');
  if (e.key === '0' && inMap && !editable && !e.defaultPrevented && !e.isComposing &&
      !e.altKey && !e.ctrlKey && !e.metaKey) {
    runKeyboardInstant(() => {
      closePopover();
      colmeia?.resetCamera({ immediate: true });
    });
  }
  if ((e.key === 'c' || e.key === 'C') && !editable && !e.defaultPrevented && !e.isComposing &&
      !e.altKey && !e.ctrlKey && !e.metaKey && state.snapshot) {
    state.recentOpen = !state.recentOpen;
    $('btn-toggle-recent')?.setAttribute('aria-expanded', String(state.recentOpen));
    renderRecentDrawer();
    return;
  }
  if (/^[1-9]$/.test(e.key) && !editable && !e.defaultPrevented && !e.isComposing &&
      !e.altKey && !e.ctrlKey && !e.metaKey && state.snapshot && typeof orgCtrl !== 'undefined' && orgCtrl?.selectHiveByShortcutIndex) {
    runKeyboardInstant(() => {
      closePopover();
      orgCtrl.selectHiveByShortcutIndex(Number(e.key));
    });
  }
});

// Lightbox global para ampliar qualquer prévia de imagem (Chat ou Caixa de Entregas)
window.__openColmeiaLightbox = (src, title = 'Prévia') => {
  const lb = $('media-lightbox');
  const img = $('media-lightbox-img');
  const ttl = $('media-lightbox-title');
  if (!lb || !img || !src) return;
  img.src = src;
  if (ttl) ttl.textContent = title || 'Prévia';
  lb.classList.remove('hidden');
};
$('btn-close-lightbox')?.addEventListener('click', () => $('media-lightbox')?.classList.add('hidden'));
$('media-lightbox')?.addEventListener('click', (e) => {
  if (e.target === $('media-lightbox')) $('media-lightbox')?.classList.add('hidden');
});

// Preferências extras persistentes (Adaptive FPS, Auto-Guard 60 FPS, fios 3D e som/notificação)
(function initStudioPowerPrefs() {
  const chkAdaptive = $('chk-adaptive-fps');
  const chkAutoGuard = $('chk-auto-fps-guard');
  const chkOrgLinks = $('chk-show-org-links');
  const chkNotify = $('chk-notify-deliveries');
  if (chkAutoGuard) {
    const saved = localStorage.getItem('colmeia_auto_fps_guard');
    chkAutoGuard.checked = saved !== '0';
    chkAutoGuard.addEventListener('change', () => {
      localStorage.setItem('colmeia_auto_fps_guard', chkAutoGuard.checked ? '1' : '0');
      colmeia?.setAutoFpsGuard?.(chkAutoGuard.checked);
      showToast(chkAutoGuard.checked ? 'Auto-proteção 60 FPS ativada para PCs simples e celulares.' : 'Auto-proteção 60 FPS desativada.');
    });
  }
  if (chkAdaptive) {
    const saved = localStorage.getItem('colmeia_adaptive_fps');
    chkAdaptive.checked = saved !== '0';
    chkAdaptive.addEventListener('change', () => {
      localStorage.setItem('colmeia_adaptive_fps', chkAdaptive.checked ? '1' : '0');
      colmeia?.setAdaptiveFps?.(chkAdaptive.checked);
      showToast(chkAdaptive.checked ? 'Adaptive FPS ativado (economia de GPU/bateria em repouso).' : 'FPS constante mantido em repouso.');
    });
  }
  if (chkOrgLinks) {
    const saved = localStorage.getItem('colmeia_show_org_links');
    chkOrgLinks.checked = saved !== '0';
    chkOrgLinks.addEventListener('change', () => {
      localStorage.setItem('colmeia_show_org_links', chkOrgLinks.checked ? '1' : '0');
      colmeia?.setShowOrgLinks?.(chkOrgLinks.checked);
    });
  }
  if (chkNotify) {
    const saved = localStorage.getItem('colmeia_notify_deliveries');
    chkNotify.checked = saved !== '0';
    chkNotify.addEventListener('change', () => {
      localStorage.setItem('colmeia_notify_deliveries', chkNotify.checked ? '1' : '0');
      if (chkNotify.checked && 'Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      if (chkNotify.checked) playDeliveryChime();
    });
  }
})();

// Swipe-to-dismiss no drawer no celular em pé (velocidade > 0.11, damping no topo, setPointerCapture e proteção multi-touch)
(function initDrawerSwipeDismiss() {
  const drawer = $('drawer');
  const handles = [drawer?.querySelector('.drawer-grab-bar'), drawer?.querySelector('.drawer-header')].filter(Boolean);
  if (!drawer || !handles.length) return;
  let activePid = null;
  let startY = 0;
  let startTime = 0;
  let lastDy = 0;

  const isMobilePortrait = () => innerWidth <= 780 && innerHeight > innerWidth;

  for (const h of handles) {
    h.addEventListener('pointerdown', (e) => {
      if (!isMobilePortrait() || activePid !== null) return;
      if (e.target.closest('button, input, select')) return;
      activePid = e.pointerId;
      startY = e.clientY;
      startTime = performance.now();
      lastDy = 0;
      drawer.classList.add('dragging');
      try { h.setPointerCapture(activePid); } catch {}
    });

    h.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePid) return;
      const dy = e.clientY - startY;
      lastDy = dy;
      // Fricção suave acima do limite superior; 1:1 ao arrastar para baixo
      const visualDy = dy >= 0 ? dy : -Math.pow(Math.abs(dy), 0.72);
      drawer.style.transform = `translate3d(0, ${visualDy.toFixed(1)}px, 0)`;
    });

    const finish = (e) => {
      if (e.pointerId !== activePid) return;
      try { h.releasePointerCapture(activePid); } catch {}
      activePid = null;
      drawer.classList.remove('dragging');
      const elapsed = Math.max(1, performance.now() - startTime);
      const velocity = lastDy > 0 ? lastDy / elapsed : 0;
      drawer.style.transform = '';
      if (lastDy >= 88 || velocity > 0.11) {
        setMobileView('map');
      }
    };
    h.addEventListener('pointerup', finish);
    h.addEventListener('pointercancel', finish);
  }
})();

// Mantém indicadores deslizantes alinhados em resize
addEventListener('resize', () => {
  syncTabIndicator('.tabs', '.tab-btn.active');
  syncTabIndicator('.mode-switch', '.mode-btn.active');
});

// Navegação Mobile (em pé com 4 abas + mapa vivo no Conversar; deitado com split-screen nativo)
function setMobileView(view) {
  state.mobileView = view;
  document.body.classList.remove('mob-view-map', 'mob-view-inspector', 'mob-view-composer', 'mob-view-tasks');
  document.body.classList.add(`mob-view-${view}`);
  document.querySelectorAll('#mobile-nav [data-mob]').forEach((b) => {
    const active = b.dataset.mob === view;
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (view === 'inspector') {
    switchTab('flow');
    syncDrawerVisibility(true);
  } else if (view === 'tasks') {
    switchTab('tasks');
    syncDrawerVisibility(true);
  } else {
    syncDrawerVisibility(false);
  }
  if (view === 'composer') {
    state.recentOpen = true;
    $('btn-toggle-recent')?.setAttribute('aria-expanded', 'true');
    renderRecentDrawer();
  }
  if (view !== 'map') closePopover({ restoreFocus: false });
  syncRobotPreviewHost();
  setTimeout(() => {
    updateViewportInsets();
    colmeia?.resetCamera?.({ immediate: false });
  }, 50);
}

document.querySelectorAll('#mobile-nav [data-mob]').forEach((btn) => {
  btn.addEventListener('click', () => setMobileView(btn.dataset.mob));
});

$('btn-landscape-split')?.addEventListener('click', () => {
  const full = document.body.classList.toggle('landscape-full-map');
  if ($('lbl-landscape-split')) $('lbl-landscape-split').textContent = full ? 'Dividir tela' : 'Mapa inteiro';
  setTimeout(updateViewportInsets, 50);
});

addEventListener('orientationchange', () => {
  setTimeout(() => {
    updateViewportInsets();
    colmeia?.resetCamera?.({ immediate: false });
  }, 180);
});

// ---------- Bloco humano "Júnior & Equipe trabalhando juntos" no topo da aba Ao vivo ----------
function renderLiveOrchHub() {
  const host = $('live-orch-hub');
  if (!host || !state.snapshot) return;
  const orch = getOrchestratorAgent();
  const orchName = nomeCurtoMapa(orch?.name || 'Júnior');
  const activePool = getActiveAgentsPool();
  const workingNow = activePool.filter(
    (a) => a.online && ['trabalhando', 'em_andamento', 'pensando', 'preparando_resposta', 'corrigindo'].includes(a.status)
  );
  const recentComms = (state.snapshot.agentComms || [])
    .filter((c) => c.confirmedByOpenBot)
    .slice(-5)
    .reverse();

  const workingHtml = workingNow.length
    ? `<div class="live-working-chips">${workingNow
        .map(
          (a) =>
            `<button type="button" class="live-work-chip" data-live-focus="${esc(a.id)}"><i></i>${esc(nomeCurtoMapa(a.name))} · ${esc(STATUS_PT[a.status] || a.status)}</button>`
        )
        .join('')}</div>`
    : `<div style="font-size:11.5px; color:var(--muted); line-height:1.45;">
         Ninguém executando agora. Escreva para <strong>${esc(orchName)}</strong> na barra abaixo — ele distribui o trabalho e os quartos acendem aqui juntos.
       </div>`;

  const pairsHtml = recentComms.length
    ? `<div style="display:flex; flex-direction:column; gap:5px;">
         ${recentComms
           .map(
             (c) => `
           <button type="button" class="live-pair-row" data-live-pair-from="${esc(c.fromAgentId)}" data-live-pair-to="${esc(c.toAgentId)}" data-live-pair-kind="${esc(c.kind || 'delegacao')}">
             <div style="min-width:0; flex:1;">
               <div style="font-weight:700; color:var(--gold); font-size:11px;">${esc(nomeCurtoMapa(c.fromName))} → ${esc(nomeCurtoMapa(c.toName))} <span style="color:var(--muted); font-weight:500;">· ${fmtRelativeTime(c.createdAt)}</span></div>
               <div style="color:var(--text); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(c.summary || 'Comunicação entre agentes')}</div>
             </div>
             <span style="font-size:10px; color:var(--cyan); font-weight:700; flex:none;">Ver</span>
           </button>`
           )
           .join('')}
       </div>`
    : '';

  host.innerHTML = `
    <h4 style="margin-bottom:2px;">
      <span>${esc(orchName)} e equipe ao vivo</span>
      <span class="badge ${workingNow.length ? 'ok' : 'warn'}">${workingNow.length ? `${workingNow.length} trabalhando` : 'Pronto'}</span>
    </h4>
    ${workingHtml}
    ${pairsHtml}
  `;

  host.querySelectorAll('[data-live-focus]').forEach((b) => {
    b.addEventListener('click', () => {
      selectAgent(b.dataset.liveFocus);
      colmeia?.focarAgente(b.dataset.liveFocus);
    });
  });
  host.querySelectorAll('[data-live-pair-from]').forEach((b) => {
    b.addEventListener('click', () => {
      colmeia?.destacarParComunicacao(b.dataset.livePairFrom, b.dataset.livePairTo, b.dataset.livePairKind);
      selectAgent(b.dataset.livePairTo);
    });
  });
}

// ---------- Quadro de Tarefas / Harness OpenBot & Codex + Modais + Ticker Ao Vivo ----------
let liveTickerTimer = null;
function showLiveCommTicker(text, fromAgentId = null, toAgentId = null) {
  const el = $('live-comm-ticker');
  if (!el) return;
  el.classList.remove('hidden');
  el.innerHTML = `
    <span style="display:flex; align-items:center; gap:7px; min-width:0;">
      <span class="live-comm-dot"></span>
      <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(text)}</span>
    </span>
    <span style="font-size:10px; color:var(--cyan); font-weight:700; flex:none;">Ver no mapa</span>
  `;
  el.onclick = () => {
    if (fromAgentId && toAgentId) {
      colmeia?.destacarParComunicacao(fromAgentId, toAgentId, 'delegacao');
      selectAgent(toAgentId);
    }
    setDrawerOpen(true, 'flow');
  };
  clearTimeout(liveTickerTimer);
  liveTickerTimer = setTimeout(() => el.classList.add('hidden'), 11_000);
}

function renderLiveCommTickerFromSnapshot() {
  const comms = state.snapshot?.agentComms || [];
  if (!comms.length) return;
  const latest = comms[comms.length - 1];
  if (Date.now() - (latest.createdAt || 0) < 25_000) {
    showLiveCommTicker(
      `${nomeCurtoMapa(latest.fromName)} → ${nomeCurtoMapa(latest.toName)}: ${String(latest.summary || '').slice(0, 74)}`,
      latest.fromAgentId,
      latest.toAgentId
    );
  }
}

function renderTasksBoard() {
  const host = $('harness-tasks-list');
  if (!host || !state.snapshot) return;
  const all = (state.snapshot.tasks || []).filter((t) => state.showDemoCatalog || t.originKind === 'real');
  const filtered = all.filter((t) => {
    if (state.taskFilter === 'active') return t.status === 'roteada' || t.status === 'em_execucao';
    if (state.taskFilter === 'done') return t.status === 'concluida';
    if (state.taskFilter === 'review') return t.status === 'em_correcao' || t.status === 'erro' || t.deliveryState === 'falha';
    return true;
  });

  if (!filtered.length) {
    host.innerHTML = `
      <div class="card" style="text-align:center; padding:18px 12px;">
        <div style="font-size:12.5px; font-weight:700; margin-bottom:4px;">Nenhuma tarefa neste filtro</div>
        <div style="font-size:11.5px; color:var(--muted); margin-bottom:10px;">
          Use <strong>Pedir tarefa</strong> ou o compositor inferior para o Orquestrador rotear, delegar e acompanhar no mapa 3D.
        </div>
        <button type="button" class="btn primary sm" data-open-task-composer="1">Criar primeira tarefa</button>
      </div>
    `;
    host.querySelector('[data-open-task-composer]')?.addEventListener('click', () => {
      setComposerMode('mission');
      if (innerWidth <= 780) setMobileView('composer');
      $('mission-input')?.focus();
    });
    return;
  }

  host.innerHTML = filtered
    .map((t) => {
      const deliv = taskDeliveryBadge(t.deliveryState, t.openbotDeliveryId);
      const stDone = t.status === 'concluida';
      const stErr = t.status === 'erro' || t.deliveryState === 'falha';
      const stExec = t.status === 'em_execucao' || t.status === 'em_correcao';
      const stepsHtml = `
        <div class="harness-steps">
          <span class="harness-step done">1. Na Colmeia</span>
          <span class="harness-step ${stErr ? 'err' : 'done'}">2. Roteada</span>
          <span class="harness-step ${stErr ? 'err' : stDone ? 'done' : stExec ? 'active' : ''}">3. Execução</span>
          <span class="harness-step ${stErr ? 'err' : stDone ? 'done' : ''}">4. Entrega</span>
        </div>
      `;
      return `
        <article class="harness-task-card" data-task-id="${esc(t.id)}">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
            <strong style="font-size:12px; line-height:1.35;">${esc(t.cleanPrompt || t.prompt)}</strong>
            <span class="delivery-badge ${esc(deliv.status)}">${esc(deliv.label)}</span>
          </div>
          <div style="font-size:11px; color:var(--muted); display:flex; flex-wrap:wrap; gap:6px;">
            <span>♛ ${esc(nomeCurtoMapa(t.orchestratorName))}</span>
            <span>→ <strong>${esc(nomeCurtoMapa(t.executorName))}</strong></span>
            <span>· ${esc(t.model)} (${esc(t.effort)})</span>
            <span>· ${fmtRelativeTime(t.createdAt)}</span>
          </div>
          ${stepsHtml}
          <div style="font-size:10.5px; color:var(--muted);">${esc(t.deliveryDetail || t.rationale || '')}</div>
          <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:2px;">
            <button type="button" class="btn sm cyan" data-task-map="${esc(t.id)}">Ver no mapa</button>
            <button type="button" class="btn sm" data-task-delegate="${esc(t.id)}">Delegar</button>
            ${!stDone ? `<button type="button" class="btn sm" data-task-qa="${esc(t.id)}">Revisar QA</button>` : ''}
            ${!stDone ? `<button type="button" class="btn sm active" data-task-complete="${esc(t.id)}">Concluir</button>` : ''}
            ${t.executorId ? `<button type="button" class="btn sm" data-task-review="${esc(t.executorId)}" data-task-title="${esc((t.cleanPrompt || t.prompt).slice(0, 80))}">Avaliar</button>` : ''}
          </div>
        </article>
      `;
    })
    .join('');

  host.querySelectorAll('[data-task-map]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = filtered.find((x) => x.id === btn.dataset.taskMap);
      if (!t) return;
      if (innerWidth <= 780) setMobileView('map');
      if (t.orchestratorId && t.executorId) {
        colmeia?.destacarParComunicacao(t.orchestratorId, t.executorId, 'delegacao');
        selectAgent(t.executorId);
        colmeia?.focarAgente(t.executorId);
      }
      showToast(`Destacando ${nomeCurtoMapa(t.orchestratorName)} → ${nomeCurtoMapa(t.executorName)} no mapa.`);
    });
  });

  host.querySelectorAll('[data-task-delegate]').forEach((btn) => {
    btn.addEventListener('click', () => openDelegateModal(btn.dataset.taskDelegate));
  });

  host.querySelectorAll('[data-task-qa]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const snap = await api(`/api/tasks/${encodeURIComponent(btn.dataset.taskQa)}/correct`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        applySnapshot(snap);
        showToast('Revisão QA solicitada pelo Orquestrador!');
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  host.querySelectorAll('[data-task-complete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const snap = await api(`/api/tasks/${encodeURIComponent(btn.dataset.taskComplete)}/complete`, {
          method: 'POST',
          body: '{}',
        });
        applySnapshot(snap);
        showToast('Tarefa concluída no Harness!');
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  host.querySelectorAll('[data-task-review]').forEach((btn) => {
    btn.addEventListener('click', () => openReviewModal(btn.dataset.taskReview, btn.dataset.taskTitle || ''));
  });
}

document.querySelectorAll('.task-filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.taskFilter = btn.dataset.taskFilter;
    document.querySelectorAll('.task-filter-btn').forEach((b) => b.classList.toggle('active', b === btn));
    renderTasksBoard();
  });
});

$('btn-new-task-quick')?.addEventListener('click', () => {
  setComposerMode('mission');
  if (innerWidth <= 780) setMobileView('composer');
  $('mission-input')?.focus();
});

$('btn-flow-broadcast')?.addEventListener('click', () => {
  setComposerMode('broadcast');
  if (innerWidth <= 780) setMobileView('composer');
  $('broadcast-input')?.focus();
});

$('btn-flow-replay-comms')?.addEventListener('click', () => {
  const comms = (state.snapshot?.agentComms || []).slice(-10);
  if (!comms.length) {
    showToast('Ainda não há comunicações registradas. Use "Alinhar equipe" para disparar uma rodada!');
    return;
  }
  const n = colmeia?.disparaLoteComunicacao(comms) || 0;
  showToast(`Reproduzindo ${n} trajeto(s) de comunicação no mapa 3D.`);
});

// Envio do modo "Alinhar equipe" (Orquestrador conversa com vários agentes ao mesmo tempo!)
$('btn-send-broadcast')?.addEventListener('click', async () => {
  const inputEl = $('broadcast-input');
  const promptText = inputEl?.value.trim();
  if (!promptText) {
    showToast('Digite a diretriz para o Orquestrador distribuir à equipe.');
    inputEl?.focus();
    return;
  }
  const scope = $('broadcast-scope')?.value || 'align';
  const btn = $('btn-send-broadcast');
  btn.disabled = true;
  try {
    const res = await api('/api/harness/orchestrate', {
      method: 'POST',
      body: JSON.stringify({ prompt: promptText, mode: scope }),
    });
    inputEl.value = '';
    if (res.snapshot) applySnapshot(res.snapshot);
    if (Array.isArray(res.events) && res.events.length) {
      colmeia?.disparaLoteComunicacao(res.events);
    }
    const orchName = nomeCurtoMapa(getOrchestratorAgent()?.name || 'Orquestrador');
    showToast(`${orchName} alinhou ${res.targets?.length || 0} agente(s) no mapa!`);
    showLiveCommTicker(`${orchName} → ${res.targets?.length || 0} agentes: ${promptText.slice(0, 72)}`, getOrchestratorAgent()?.id, res.targets?.[0]?.id);
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
  }
});

// Modal: Adicionar Novo Agente / Orquestrador
function openNewAgentModal(defaultOrch = false) {
  $('na-name').value = '';
  $('na-role').value = defaultOrch ? 'Orquestrador central da colmeia' : '';
  $('na-make-orch').checked = Boolean(defaultOrch);
  $('na-corrector').checked = false;
  $('new-agent-modal')?.classList.remove('hidden');
  setTimeout(() => $('na-name')?.focus(), 40);
}
function closeNewAgentModal() {
  $('new-agent-modal')?.classList.add('hidden');
}
$('btn-top-new-agent')?.addEventListener('click', () => openNewAgentModal(true));
$('btn-ov-new-agent')?.addEventListener('click', () => openNewAgentModal(false));
$('btn-close-new-agent')?.addEventListener('click', closeNewAgentModal);
$('btn-cancel-new-agent')?.addEventListener('click', closeNewAgentModal);
$('new-agent-modal')?.addEventListener('click', (e) => {
  if (e.target === $('new-agent-modal')) closeNewAgentModal();
});
$('form-new-agent')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('na-name').value.trim();
  if (!name) return;
  const btn = $('btn-submit-new-agent');
  btn.disabled = true;
  try {
    const snap = await api('/api/agents', {
      method: 'POST',
      body: JSON.stringify({
        name,
        role: $('na-role').value.trim() || undefined,
        provider: $('na-provider').value,
        effort: $('na-effort').value,
        model: $('na-model').value.trim() || 'gpt-6-luna',
        paletteIdx: Number($('na-palette').value),
        makeOrchestrator: $('na-make-orch').checked,
        isCorrector: $('na-corrector').checked,
        source: 'local',
      }),
    });
    applySnapshot(snap);
    closeNewAgentModal();
    showToast($('na-make-orch').checked ? `${name} criado como novo Orquestrador central [0,0]!` : `${name} adicionado à Colmeia EDY!`);
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
  }
});

// Modal: Delegar Tarefa via Orquestrador
function openDelegateModal(taskId) {
  const task = (state.snapshot?.tasks || []).find((t) => t.id === taskId);
  if (!task) return;
  state.delegateTaskId = taskId;
  $('del-task-summary').textContent = task.cleanPrompt || task.prompt;
  $('del-instruction').value = '';
  const orch = getOrchestratorAgent();
  const candidates = getActiveAgentsPool().filter(
    (a) => (!orch || a.id !== orch.id) && !(a.source === 'vps' && isVpsReadOnly())
  );
  $('del-agents-checklist').innerHTML = candidates
    .map(
      (a) => `
      <label class="delegate-item">
        <input type="checkbox" value="${esc(a.id)}" ${a.id === task.executorId ? 'checked' : ''}>
        <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(nomeCurtoMapa(a.name))}</span>
      </label>`
    )
    .join('');
  $('delegate-modal')?.classList.remove('hidden');
}
function closeDelegateModal() {
  state.delegateTaskId = null;
  $('delegate-modal')?.classList.add('hidden');
}
$('btn-close-delegate')?.addEventListener('click', closeDelegateModal);
$('btn-cancel-delegate')?.addEventListener('click', closeDelegateModal);
$('delegate-modal')?.addEventListener('click', (e) => {
  if (e.target === $('delegate-modal')) closeDelegateModal();
});
$('form-delegate-task')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.delegateTaskId) return;
  const checked = [...$('del-agents-checklist').querySelectorAll('input:checked')].map((el) => el.value);
  if (!checked.length) {
    showToast('Selecione ao menos um agente para receber a delegação.');
    return;
  }
  const btn = $('btn-submit-delegate');
  btn.disabled = true;
  try {
    const res = await api(`/api/tasks/${encodeURIComponent(state.delegateTaskId)}/delegate`, {
      method: 'POST',
      body: JSON.stringify({ targetAgentIds: checked, instruction: $('del-instruction').value.trim() }),
    });
    if (res.snapshot) applySnapshot(res.snapshot);
    const orch = getOrchestratorAgent();
    if (orch) {
      colmeia?.disparaLoteComunicacao(checked.map((id) => ({ fromAgentId: orch.id, toAgentId: id, kind: 'delegacao' })));
    }
    closeDelegateModal();
    showToast(`Orquestrador delegou para ${checked.length} agente(s)!`);
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
  }
});

// Expõe gancho leve de diagnóstico local (apenas leitura de métricas/estados de cena para QA)
window.__colmeiaOfficeDebug = {
  getState: () => ({
    productName: state.snapshot?.productName,
    selectedAgentId: state.selectedAgentId,
    orchestratorId: state.snapshot?.orchestratorId,
    activeCount: getActiveAgentsPool().length,
    archivedCount: getArchivedAgentsPool().length,
    tasksCount: (state.snapshot?.tasks || []).length,
    celebrationFx: state.visualPrefs.celebrationFx,
    celebratedCount: state.celebratedDeliveryIds.size,
    showHiveActivity: state.showHiveActivity,
    reducedMotion: colmeia?.reducedMotion || false,
    perf: colmeia?.getPerfStats() || null,
    bgMode: state.visualPrefs.bgMode,
    theme: state.visualPrefs.theme,
    effects: colmeia?.getEffectsStats() || null,
  }),
  triggerRobotClick: (agentId) => {
    if (!colmeia) return false;
    const id = agentId || getOrchestratorAgent()?.id;
    if (!id) return false;
    const pt = colmeia.getAgentScreenPoint(id);
    colmeia.setSelecionado(id);
    colmeia.reagirRobo(id);
    selectAgent(id, { openPopover: true, point: { ...(pt || { x: 640, y: 360 }), target: 'robot' } });
    return true;
  },
};

// Toggle "Acompanhar ação" (câmera desliza suavemente quando agentes se comunicam)
$('btn-follow-action')?.addEventListener('click', () => {
  state.visualPrefs.followAction = !state.visualPrefs.followAction;
  applyVisualPrefsToScene();
  saveVisualPrefs();
  showToast(
    state.visualPrefs.followAction
      ? 'Acompanhar ação ligado — a câmera segue os agentes quando conversam.'
      : 'Acompanhar ação desligado.'
  );
});

// PWA: registra Service Worker leve e expõe botão de instalação quando disponível
let deferredPwaPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPwaPrompt = e;
  $('btn-install-pwa')?.classList.remove('hidden');
});
window.addEventListener('appinstalled', () => {
  deferredPwaPrompt = null;
  $('btn-install-pwa')?.classList.add('hidden');
  showToast('Colmeia Office instalado na tela inicial!');
});
$('btn-install-pwa')?.addEventListener('click', async () => {
  if (!deferredPwaPrompt) return;
  const ev = deferredPwaPrompt;
  deferredPwaPrompt = null;
  ev.prompt();
  try {
    await ev.userChoice;
  } catch {}
  $('btn-install-pwa')?.classList.add('hidden');
});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || sessionStorage.getItem('colmeia_sw_reloaded_v20261127k')) return;
      reloaded = true;
      sessionStorage.setItem('colmeia_sw_reloaded_v20261127k', '1');
      location.reload();
    });
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}

// Inicializa controlador da Rede Multi-Colmeia, Organograma, Diretor FinOps & Cadeia de Aprovação
orgUi = createOrgController({
  $,
  api,
  esc,
  renderRichText,
  nomeCurtoMapa,
  showToast,
  applySnapshot,
  getColmeia: () => colmeia,
  getState: () => state,
  openChatForAgent: (agentId, prefillPrompt = '') => {
    state.chatTargetId = agentId;
    setComposerMode('chat');
    renderComposerDestination();
    closePopover();
    if (innerWidth <= 780) setMobileView('composer');
    const inp = $('chat-input');
    if (inp) {
      if (prefillPrompt) inp.value = prefillPrompt;
      inp.focus();
    }
  },
});

checkAuth();
