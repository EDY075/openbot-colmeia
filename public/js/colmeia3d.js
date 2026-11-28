// OpenBot Colmeia 3D — Adaptada do projeto Kc1t/isometric-office (hive.js)
// Expansão para até 61 favos, Trono Central do Orquestrador [0,0], Drag & Drop entre favos,
// Ênfase visual por agente e Feixes 3D de comunicação entre agentes.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as Mv from './engine/moveis.js';
import { Robo } from './engine/robo.js';
import { fundeEstatico, Lotes } from './engine/malhas.js';
import { DECORACOES, PAREDE, LETREIRO, TAMANHO_SALA } from './engine/decoracao.js';
import { anim, tween, passoAnims, E, clamp, amort, amortAng, semente, tela, texCanvas, mat } from './engine/util.js';

const S = TAMANHO_SALA;
const T = 0.1;
const FOLGA = 0.28; // folga visual explícita para espessura das paredes, tween e contorno de seleção
export const PASSO = S + T + FOLGA; // passo único usado em render, hitbox, etiquetas, câmera, animações e drag-and-drop
const MESA = 0.74;
const ASSENTO = 0.47;
const DX = -1.5;
const MAX = 61;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2;
const ZOOM_STEP = 1.25;

// ---------- Grade axial elíptica (mais larga que alta em desktop, mantendo [0,0] no centro) ----------
function gerarCelasLargas(max) {
  const candidatas = [];
  for (let r = -5; r <= 5; r++) {
    for (let q = -9; q <= 9; q++) {
      if (Math.abs(q + r) > 9) continue;
      // Projeção isométrica exata: ux proporcional a (2q + r)/sqrt(2), uy proporcional a 3r/sqrt(6)
      const ux = (2 * q + r) / Math.SQRT2;
      const uy = (3 * r) / Math.sqrt(6);
      const distElip = (ux / 1.78) ** 2 + uy ** 2;
      const ang = Math.atan2(uy, ux);
      candidatas.push({ q, r, distElip, ang });
    }
  }
  candidatas.sort((a, b) => a.distElip - b.distElip || a.ang - b.ang);
  return candidatas.slice(0, max).map((c) => [c.q, c.r]);
}
export const CELAS = gerarCelasLargas(MAX);

export function posAxial(q, r) {
  return new THREE.Vector3(q * PASSO, r * PASSO, -(q + r) * PASSO);
}

export function posCela(i) {
  const idx = clamp(i, 0, CELAS.length - 1);
  return posAxial(CELAS[idx][0], CELAS[idx][1]);
}

export function centroCela(i) {
  return posCela(i).add(new THREE.Vector3(-S / 2, S * 0.45, S / 2));
}

const LOCAL_CLUSTER_OFFSETS = [
  [0, 0],
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
  [2, 0],
  [-2, 1],
  [1, 1],
  [-1, -1],
  [0, 2],
  [2, -1],
  [-2, 0],
  [0, -2],
  [1, -2],
];

const RANK_SORT_ORDER = { boss: 0, cto: 1, finops: 2, lead: 3, specialist: 4 };
const PREFERRED_HIVE_ANCHORS = {
  conselho: [0, 0],
  dev: [-8, 3],
  'blue-team': [8, -2],
  'red-team': [5, 3],
  edicao: [-5, -3],
  social: [-2, 5],
  finops: [0, -5],
  instagram: [6, -5],
};

export const PALETA = [
  { nome: 'Trono Dourado', par: 0xf4e8d4, piso: 0xc98a52, neon: '#ffd166', borda: '#5b4320' },
  { nome: 'Coral Terracota', par: 0xf2a08e, piso: 0x7a4a3a, neon: '#ff4f7a', borda: '#2b6f8a' },
  { nome: 'Lavanda Cyber', par: 0xcfc4f2, piso: 0x39508f, neon: '#ff86d6', borda: '#7a2f6a' },
  { nome: 'Sálvia Tech', par: 0xbfe0b4, piso: 0xb9a58c, neon: '#3d6bff', borda: '#1e3a6e' },
  { nome: 'Rosa Neon', par: 0xf3b3d6, piso: 0xa85a3c, neon: '#a57bff', borda: '#3a2a7a' },
  { nome: 'Âmbar Quente', par: 0xf6c9a4, piso: 0x5a3a34, neon: '#38bdf8', borda: '#123e5a' },
  { nome: 'Azul Cobalto', par: 0xbcd9f2, piso: 0x4b627d, neon: '#ffb347', borda: '#473110' },
];

const EFFORT_SHORT = { low: 'BAIXO', medium: 'MÉDIO', high: 'ALTO', max: 'MAX' };
const STATUS_LABELS = {
  trabalhando: 'Trabalhando',
  em_andamento: 'Em andamento',
  pensando: 'Pensando',
  preparando_resposta: 'Preparando resposta',
  respondeu: 'Respondeu',
  esperando: 'Aguardando você',
  corrigindo: 'Revisando',
  ocioso: 'Em repouso',
  terminou: 'Respondeu',
  offline: 'Desconectado',
};

const STATUS_BALAO_SVG = {
  ocioso:
    '<span class="zz-mark" aria-hidden="true"><span>Z</span><span>z</span></span>',
  trabalhando:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="14" height="10" rx="2"/><path d="M7 17h6M10 14v3M7 8l2 2-2 2M11 11h2.5"/></svg>',
  em_andamento:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h2.5l2-4.5 3 9 2-4.5H16"/></svg>',
  corrigindo:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l5 5-8.5 8.5H3.5v-5L12 3z"/></svg>',
  pensando:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13a4 4 0 0 1-.4-7.9A5 5 0 0 1 14.3 6a3.5 3.5 0 0 1 .7 7H5z"/><circle cx="6.5" cy="16.2" r="1"/><circle cx="4.2" cy="18" r="0.6"/></svg>',
  preparando_resposta:
    '<span class="typing-dots" aria-hidden="true"><em></em><em></em><em></em></span>',
  respondeu:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h7A2.5 2.5 0 0 1 16 5.5v6A2.5 2.5 0 0 1 13.5 14H8l-3.5 3v-3.2A2.5 2.5 0 0 1 4 11.5v-6z"/><path d="M7.3 8.8l1.9 1.9 3.6-3.7"/></svg>',
  terminou:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h7A2.5 2.5 0 0 1 16 5.5v6A2.5 2.5 0 0 1 13.5 14H8l-3.5 3v-3.2A2.5 2.5 0 0 1 4 11.5v-6z"/><path d="M7.3 8.8l1.9 1.9 3.6-3.7"/></svg>',
  esperando:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.5a5 5 0 0 1 5 5v3.2l1.2 1.8H3.8L5 11.7V8.5a5 5 0 0 1 5-5z"/><path d="M8.5 16a1.5 1.5 0 0 0 3 0"/></svg>',
  offline:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l14 14"/><path d="M7.5 14.5H5.5a3.5 3.5 0 0 1-.4-7"/><path d="M10.2 5.2A4.5 4.5 0 0 1 15 8.5a3 3 0 0 1 1.6 5.2"/></svg>',
};
const BEAM_COLORS = {
  delegacao: 0xffcf5c,
  correcao: 0x38bdf8,
  consulta: 0xc084fc,
  resposta: 0x4ade80,
  broadcast: 0xf472b6,
};
const MAX_CONCURRENT_BEAMS = 12;
const BEAM_STAGGER_SEC = 0.11;
const FEIXE_BOLA_GEO = new THREE.SphereGeometry(0.11, 10, 8);
const FEIXE_HALO_GEO = new THREE.SphereGeometry(0.19, 10, 8);
const FOGOS_GEO = new THREE.SphereGeometry(0.042, 6, 6);

export function corEquipeArea(roleArea, isOrchestrator = false) {
  if (isOrchestrator) return 0xe09f3e; // Dourado âmbar
  switch (roleArea) {
    case 'engenharia':
      return 0x3b82f6; // Azul engenharia
    case 'qa':
      return 0x22c55e; // Verde QA
    case 'design':
      return 0xc084fc; // Lilás design
    case 'video':
      return 0xf97316; // Coral vídeo
    case 'audio':
      return 0x818cf8; // Índigo áudio
    case 'seguranca':
      return 0xf43f5e; // Rubi segurança
    case 'produto':
      return 0x14b8a6; // Turquesa produto
    case 'social':
      return 0xec4899; // Rosa editorial
    default:
      return 0xd97757; // Terracota clássico
  }
}

export function nomeCurtoMapa(name = '') {
  let s = String(name || '').trim();
  // Remove sufixo após " / " ou " — " ou " | " (mantendo nome principal limpo no mapa)
  if (s.includes(' / ')) s = s.split(' / ')[0].trim();
  else if (s.includes(' — ')) s = s.split(' — ')[0].trim();
  if (/^ponte\s+whatsapp/i.test(s)) return 'WhatsApp';
  if (/^dev\s+desktop/i.test(s)) return 'Desktop';
  if (/^dev\s+integra/i.test(s)) return 'Integrações';
  if (/^recon\s+ofensiva/i.test(s)) return 'Recon';
  if (/^guardi[aã]o\s+blue/i.test(s)) return 'Guardião';
  if (/^cto\s+red\s+team/i.test(s)) return 'CTO Red';
  return s;
}

const CAIXA = new THREE.BoxGeometry(1, 1, 1);
const GEO_HITBOX_SALA = new THREE.BoxGeometry(S, S, S);
const MAT_HITBOX_SALA = new THREE.MeshBasicMaterial({ visible: false });
const GEO_RING_AURA = new THREE.EdgesGeometry(new THREE.BoxGeometry(S + T + 0.06, 0.14, S + T + 0.06));
const GEO_RING_SEL = new THREE.EdgesGeometry(new THREE.BoxGeometry(S + T + 0.12, 0.05, S + T + 0.12));
const GEO_RING_PULSE = new THREE.EdgesGeometry(new THREE.BoxGeometry(S + T + 0.18, 0.12, S + T + 0.18));
const GEO_LETREIRO = new THREE.PlaneGeometry(LETREIRO.largura, LETREIRO.altura);
const GEO_PAREDES_SALA = (() => {
  const m4 = new THREE.Matrix4();
  const g1 = CAIXA.index ? CAIXA.toNonIndexed() : CAIXA.clone();
  m4.compose(new THREE.Vector3(-(S + T) / 2, S / 2, -T / 2), new THREE.Quaternion(), new THREE.Vector3(S + T, S, T));
  g1.applyMatrix4(m4);
  g1.clearGroups();
  const g2 = CAIXA.index ? CAIXA.toNonIndexed() : CAIXA.clone();
  m4.compose(new THREE.Vector3(-S - T / 2, S / 2, S / 2), new THREE.Quaternion(), new THREE.Vector3(T, S, S));
  g2.applyMatrix4(m4);
  g2.clearGroups();
  const merged = mergeGeometries([g1, g2]);
  g1.dispose();
  g2.dispose();
  return merged;
})();

function dprCapParaPerfil(perfProfile) {
  const mobile = typeof innerWidth === 'number' && innerWidth <= 780;
  if (perfProfile === 'ultra') return mobile ? 1.5 : 2.0;
  if (perfProfile === 'balanceado') return mobile ? 1.25 : 1.5;
  if (perfProfile === 'eco') return mobile ? 1.0 : 1.15;
  return 1.0;
}

export class Colmeia3D {
  constructor(canvas, camadaEl, callbacks = {}) {
    this.canvas = canvas;
    this.camada = camadaEl;
    this.cb = callbacks;
    this.alta = new URLSearchParams(location.search).get('q') === 'alta';
    this.reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.modoMover = false;
    this.selectedId = null;
    this.hiddenOverflowCount = 0;
    this.filtro = { source: 'all', provider: 'all', status: 'all', search: '' };

    this.salas = new Map(); // cellIndex -> Sala
    this.agentes = new Map(); // agentId -> AgenteVisual
    this.feixes = [];
    this.beamQueue = []; // fila escalonada processada em _loop (pausa automaticamente com aba oculta!)
    this.fogos = []; // partículas de comemoração contidas em cada quarto
    this.dropSlots = new Map(); // cellIndex -> Mesh
    this.dragState = null;
    this.orgData = null;
    this.layoutMode = 'constelacao';
    this.activeHiveFilter = 'all';
    this.orgFios = []; // fios luminosos 3D conectando mini-colmeias
    this.hiveCenters = new Map(); // hiveId -> Vector3
    this.hiveRooms = new Map(); // hiveId -> SalaColmeia[]
    this.hiveBadges = new Map(); // hiveId -> { el, hive, count }
    this._orgVisualSig = '';

    if (typeof matchMedia === 'function') {
      const mq = matchMedia('(prefers-reduced-motion: reduce)');
      mq.addEventListener?.('change', (ev) => this.setReducedMotion(ev.matches));
    }

    this.meta = { cx: 0, cy: 0, hx: 2, hy: 2, centro: new THREE.Vector3(), raio: PASSO * 2 };
    this.cameraAnim = null;
    this.rig = { cx: 0, cy: 0, hh: 4.5, panX: 0, panY: 0, zoom: 1 };
    this.insets = { top: 68, bottom: 130, left: 16, right: 16 };
    this.alvoCam = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this.theme = 'roxo';
    this.ambientMotion = false;
    this._bgPhase = 0;
    this.perfProfile = this.alta ? 'ultra' : 'balanceado';
    this.shadowsEnabled = true;
    this.lightIntensity = 1.0;
    this.beamSpeed = 1.0;
    this.labelScale = 1.0;
    this.showZz = true;
    this.showStatusBubbles = true;
    this.adaptiveFpsEnabled = true;
    this.autoFpsGuard = true;
    this._lowFpsStrikes = 0;
    this._autoBoosted = false;
    this._targetZoom = null;
    this.showOrgLinks = true;
    this._lastInteractionAt = performance.now();
    this._idleAccum = 0;
    this.fps = 60;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this.sujo = true;
    this.sombraSuja = true;
    this.quadros = 0;
    this.parado = false;

    this._initRenderer();
    this._initEvents();
    this._notificarZoom();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCapParaPerfil(this.perfProfile)));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.alta ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.cena = new THREE.Scene();
    this.cena.matrixWorldAutoUpdate = false;
    this.cena.background = null;
    this.lotes = new Lotes(this.cena, MAX * 14);
    this.lotesDinamicos = new Lotes(this.cena, MAX * 4);

    const pm = new THREE.PMREMGenerator(this.renderer);
    this._envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.cena.environment = this._envTex;
    this.cena.environmentIntensity = 0.34;
    this.hemi = new THREE.HemisphereLight(0xd8d0ff, 0x453161, 0.98);
    this.cena.add(this.hemi);

    this.DIR_LUZ = new THREE.Vector3(1, 1.7, 0.72).normalize();
    this.sol = new THREE.DirectionalLight(0xffe6cc, 2.35);
    this.sol.castShadow = true;
    const isMobInit = typeof innerWidth === 'number' && innerWidth <= 780;
    this.sol.shadow.mapSize.setScalar(this.alta ? (isMobInit ? 2048 : 4096) : (isMobInit ? 1024 : 2048));
    this.sol.shadow.bias = -0.0004;
    this.sol.shadow.normalBias = 0.02;
    this.cena.add(this.sol, this.sol.target);

    this.luzAcento = new THREE.DirectionalLight(0xff5fa8, 0.55);
    this.luzAcento.position.set(-6, 3, 8);
    this.cena.add(this.luzAcento);

    this.DIR_CAM = new THREE.Vector3(1, 1, 1).normalize();
    this.DIREITA = new THREE.Vector3(1, 0, -1).normalize();
    this.CIMA = new THREE.Vector3(-1, 2, -1).normalize();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 240);

    // Grupo para fios 3D entre mini-colmeias, feixes, fogos discretos e alvos de drag-and-drop
    this.grupoFiosOrg = new THREE.Group();
    this.grupoFeixes = new THREE.Group();
    this.grupoFogos = new THREE.Group();
    this.grupoSlots = new THREE.Group();
    this.grupoSlots.visible = false;
    this.cena.add(this.grupoFiosOrg, this.grupoFeixes, this.grupoFogos, this.grupoSlots);

    this._criarSlotsDrop();
  }

  _criarSlotsDrop() {
    const geo = new THREE.PlaneGeometry(S * 0.9, S * 0.9);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX; i++) {
      const matSlot = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xffcf5c : 0x38bdf8,
        transparent: true,
        opacity: i === 0 ? 0.36 : 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, matSlot);
      const p = posCela(i);
      mesh.position.set(p.x - S / 2, p.y + 0.06, p.z + S / 2);
      mesh.userData = { dropCell: i };
      this.grupoSlots.add(mesh);
      this.dropSlots.set(i, mesh);
    }
  }

  async iniciar() {
    await Mv.carregaAcervo();
    this._redimensiona();
    this._medeColmeia();
    this._atualizaCam(0, true);
    this.relogio = new THREE.Clock();
    this._acum = 0;
    this._pedido = 0;
    this._loop();
  }

  setViewportInsets(insets) {
    this.insets = { ...this.insets, ...insets };
  }

  setVisualPrefs({ theme, ambientMotion } = {}) {
    if (theme) this.theme = theme;
    if (typeof ambientMotion === 'boolean') this.ambientMotion = ambientMotion;
  }

  setStudioConfig(cfg = {}) {
    if (cfg.perfProfile && ['ultra', 'balanceado', 'max_fps', 'eco'].includes(cfg.perfProfile)) {
      this.perfProfile = cfg.perfProfile;
      this._autoBoosted = false;
      this._lowFpsStrikes = 0;
      const dprCap = dprCapParaPerfil(cfg.perfProfile);
      this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
      this.renderer.setSize(innerWidth, innerHeight, false);
      // Em Máx FPS ou Eco, remove RoomEnvironment pesado para dobrar FPS em celulares e PCs simples
      const useEnv = cfg.perfProfile === 'ultra' || cfg.perfProfile === 'balanceado';
      this.cena.environment = useEnv ? this._envTex : null;
    }
    if (typeof cfg.shadowsEnabled === 'boolean') {
      this.shadowsEnabled = cfg.shadowsEnabled;
    }
    const wantShadows = this.shadowsEnabled && this.perfProfile !== 'max_fps' && this.perfProfile !== 'eco' && !this._autoBoosted;
    if (this.renderer.shadowMap.enabled !== wantShadows) {
      this.renderer.shadowMap.enabled = wantShadows;
      this.sol.castShadow = wantShadows;
      this.sombraSuja = true;
    }
    if (typeof cfg.lightIntensity === 'number') {
      this.lightIntensity = clamp(cfg.lightIntensity, 0.55, 1.65);
      this.sol.intensity = 2.35 * this.lightIntensity;
      if (this.hemi) this.hemi.intensity = 0.98 * this.lightIntensity;
      this.renderer.toneMappingExposure = 1.02 + (this.lightIntensity - 1) * 0.25;
    }
    if (typeof cfg.beamSpeed === 'number') {
      this.beamSpeed = clamp(cfg.beamSpeed, 0.5, 2.2);
    }
    if (typeof cfg.labelScale === 'number') {
      this.labelScale = clamp(cfg.labelScale, 0.85, 1.25);
      this.camada.style.setProperty('--etq-scale', String(this.labelScale));
    }
    if (typeof cfg.showZz === 'boolean') {
      this.showZz = cfg.showZz;
      this.camada.classList.toggle('hide-zz', !this.showZz);
    }
    if (typeof cfg.showStatusBubbles === 'boolean') {
      this.showStatusBubbles = cfg.showStatusBubbles;
      this.camada.classList.toggle('hide-bubbles', !this.showStatusBubbles);
    }
    this.sombraSuja = true;
  }

  getPerfStats() {
    return {
      fps: Math.round(this.fps || 60),
      profile: this.perfProfile,
      autoBoosted: Boolean(this._autoBoosted),
      drawCalls: this.renderer?.info?.render?.calls || 0,
      triangles: this.renderer?.info?.render?.triangles || 0,
      agents: this.agentes.size,
      rooms: this.salas.size,
      activeBeams: this.feixes.length,
    };
  }

  disparaLoteComunicacao(events = []) {
    let idx = 0;
    for (const ev of events) {
      if (!ev?.fromAgentId || !ev?.toAgentId) continue;
      this.enfileirarTrajeto(ev.fromAgentId, ev.toAgentId, ev.kind || 'delegacao', { staggerIndex: idx++ });
    }
    return idx;
  }

  setReducedMotion(sim) {
    this.reducedMotion = Boolean(sim);
    for (const ag of this.agentes.values()) {
      ag.robo.reducedMotion = this.reducedMotion;
    }
    this._pintarFundo(this._bgPhase);
  }

  reagirRobo(agentId) {
    const ag = this.agentes.get(agentId);
    if (!ag) return false;
    const st = !ag.data.online && ag.data.originKind === 'real' ? 'offline' : ag.data.status || 'ocioso';
    if (ag.sala) ag.sala.virarParaCameraPor(this.reducedMotion ? 1.1 : 2.2);
    ag.robo.reagir(st, this.reducedMotion);
    return true;
  }

  celebrarEntrega(agentId, textoCurto = 'Aprovada de 1ª!', { enabled = true } = {}) {
    if (!enabled) return false;
    const ag = this.agentes.get(agentId);
    if (!ag || !ag.sala) return false;

    // Balão curto de comemoração sobre o quarto do agente
    if (ag.balaoFesta) {
      ag.balaoFesta.textContent = textoCurto;
      ag.balaoFesta.classList.add('on');
      clearTimeout(ag._festaTimer);
      ag._festaTimer = setTimeout(() => {
        ag.balaoFesta?.classList.remove('on');
      }, 3400);
    }

    // Reação alegre do robô
    ag.robo.reagir('celebrar', this.reducedMotion);
    ag.sala.virarParaCameraPor(this.reducedMotion ? 1.0 : 2.6);

    // Fogos discretos confinados estritamente dentro do favo daquele agente (respeitando reduced-motion)
    if (this.reducedMotion) return true;
    const base = ag.sala.basePos;
    const cores = [0xffd166, 0xf472b6, 0x38bdf8, 0x4ade80, 0xc084fc];
    const origem = new THREE.Vector3(base.x - S * 0.5, base.y + 1.55, base.z + S * 0.52);
    const total = 22;
    const geo = FOGOS_GEO;

    for (let i = 0; i < total; i++) {
      const ang = (i / total) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const elev = 0.25 + Math.random() * 0.9;
      const velMag = 0.65 + Math.random() * 0.65;
      const vx = Math.cos(ang) * velMag * 0.68;
      const vy = elev * velMag;
      const vz = Math.sin(ang) * velMag * 0.68;
      const m = new THREE.MeshBasicMaterial({
        color: cores[i % cores.length],
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.copy(origem);
      this.grupoFogos.add(mesh);
      this.fogos.push({
        mesh,
        mat: m,
        vx,
        vy,
        vz,
        t: 0,
        dur: 1.15 + Math.random() * 0.55,
        bounds: {
          minX: base.x - S + 0.24,
          maxX: base.x - 0.24,
          minY: base.y + 0.32,
          maxY: base.y + S - 0.18,
          minZ: base.z + 0.24,
          maxZ: base.z + S - 0.24,
        },
      });
    }
    return true;
  }

  getAgentScreenPoint(agentId) {
    const ag = this.agentes.get(agentId);
    if (!ag || !ag.sala) return null;
    const wp = new THREE.Vector3();
    if (ag.robo.g.parent) ag.robo.pesc.getWorldPosition(wp);
    else wp.copy(ag.sala.basePos).add(new THREE.Vector3(-S / 2, S * 0.45, S / 2));
    wp.project(this.cam);
    return {
      x: (wp.x * 0.5 + 0.5) * innerWidth,
      y: (-wp.y * 0.5 + 0.5) * innerHeight,
    };
  }

  _pintarFundo(fase = 0) {
    if (!this._bgCanvas || !this._bgTex) return;
    const g = this._bgCanvas.getContext('2d');
    const shift = this.ambientMotion && !this.reducedMotion ? Math.sin(fase) * 0.08 : 0;
    const gr = g.createLinearGradient(0, 0, 0, 256);
    if (this.theme === 'roxo-suave') {
      gr.addColorStop(0, '#161136');
      gr.addColorStop(clamp(0.54 + shift, 0.35, 0.72), '#241a52');
      gr.addColorStop(1, '#3a236b');
    } else if (this.theme === 'noite') {
      gr.addColorStop(0, '#090817');
      gr.addColorStop(clamp(0.56 + shift, 0.35, 0.72), '#120f2c');
      gr.addColorStop(1, '#1e1644');
    } else {
      // Roxo padrão aprovado
      gr.addColorStop(0, '#0d0a22');
      gr.addColorStop(clamp(0.55 + shift, 0.35, 0.72), '#171036');
      gr.addColorStop(1, '#2b1652');
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, 8, 256);
    this._bgTex.needsUpdate = true;
  }

  setModoMover(ativo) {
    this.modoMover = !!ativo;
    this.canvas.classList.toggle('modo-mover', this.modoMover);
    if (!this.modoMover) this._encerrarDrag(false);
  }

  setFiltro(filtro) {
    this.filtro = { ...this.filtro, ...filtro };
    for (const ag of this.agentes.values()) this._aplicaFiltroVisual(ag);
  }

  setSelecionado(agentId) {
    this.selectedId = agentId;
    for (const ag of this.agentes.values()) {
      ag.etq.classList.toggle('selecionado', ag.id === agentId);
      if (ag.sala) ag.sala.setSelecionada(ag.id === agentId);
    }
  }

  focarAgente(agentId, { immediate = false } = {}) {
    const ag = this.agentes.get(agentId);
    if (!ag?.sala) return false;
    const p = ag.sala.basePos.clone().add(new THREE.Vector3(-S / 2, S / 2, S / 2));
    const tx = p.dot(this.DIREITA);
    const ty = p.dot(this.CIMA);
    this._moverCamera(tx - this.meta.cx, ty - this.meta.cy, 0.48, immediate ? 0 : 0.42);
    return true;
  }

  resetCamera({ immediate = false } = {}) {
    this._moverCamera(0, 0, 1, immediate ? 0 : 0.4);
  }

  stepZoom(direction) {
    this.markActive();
    const { panX, panY, zoom } = this.rig;
    const base = this._targetZoom ?? zoom;
    const nextZoom = clamp(base / ZOOM_STEP ** direction, ZOOM_MIN, ZOOM_MAX);
    this._targetZoom = null;
    this._moverCamera(panX, panY, nextZoom, this.reducedMotion ? 0 : 0.2);
  }

  panBy(dx, dy) {
    const { panX, panY, hh, zoom } = this.rig;
    const unitsPerPixel = (2 * hh * zoom) / Math.max(1, innerHeight);
    this._moverCamera(panX - dx * unitsPerPixel, panY + dy * unitsPerPixel, zoom, 0);
  }

  _notificarZoom() {
    if (!this.cb.onZoomChange || this._ultimoZoom === this.rig.zoom) return;
    const zoom = this.rig.zoom;
    this._ultimoZoom = zoom;
    const percent = Math.round(100 / zoom);
    const canZoomIn = zoom > ZOOM_MIN;
    const canZoomOut = zoom < ZOOM_MAX;
    const ultimo = this._ultimoZoomInformado;
    if (ultimo?.percent === percent && ultimo.canZoomIn === canZoomIn && ultimo.canZoomOut === canZoomOut) return;
    this._ultimoZoomInformado = { percent, canZoomIn, canZoomOut };
    this.cb.onZoomChange(this._ultimoZoomInformado);
  }

  _moverCamera(panX, panY, zoom, dur) {
    if (this.cameraAnim) this.cameraAnim.vivo = false;
    if (!dur || this.reducedMotion) {
      Object.assign(this.rig, { panX, panY, zoom });
      this._atualizaCam(0, true);
      this.cam.updateMatrixWorld();
      this._atualizaEtiquetas();
      return;
    }

    const { panX: x0, panY: y0, zoom: z0 } = this.rig;
    this.cameraAnim = anim({
      dur,
      ease: E.out2,
      update: (k) => {
        this.rig.panX = x0 + (panX - x0) * k;
        this.rig.panY = y0 + (panY - y0) * k;
        this.rig.zoom = z0 + (zoom - z0) * k;
      },
    });
  }

  // ---------- Sincronização com o conjunto unificado + Modo Constelação (Multi-Colmeia) ----------
  sync(agentsList, orgData = null) {
    this.sombraSuja = true;
    if (orgData) {
      this.orgData = orgData;
      this.layoutMode = orgData.layoutMode === 'unica' ? 'unica' : 'constelacao';
    }
    const ordenados = [...agentsList].sort((a, b) => {
      if (a.isOrchestrator !== b.isOrchestrator) return a.isOrchestrator ? -1 : 1;
      return (a.cellIndex ?? 99) - (b.cellIndex ?? 99);
    });
    const renderaveis = ordenados.slice(0, MAX);
    this.hiddenOverflowCount = Math.max(0, ordenados.length - renderaveis.length);

    const vistos = new Set();
    const cargaEmLote = !this._jaEnquadrou || this.reducedMotion || renderaveis.length - this.agentes.size > 4;

    for (const d of renderaveis) {
      vistos.add(d.id);
      let ag = this.agentes.get(d.id);
      if (!ag) {
        ag = this._criarAgenteVisual(d, cargaEmLote);
        this.agentes.set(d.id, ag);
      } else {
        this._atualizarAgenteVisual(ag, d);
      }
    }

    for (const [id, ag] of this.agentes.entries()) {
      if (!vistos.has(id)) {
        this._removerAgenteVisual(ag);
        this.agentes.delete(id);
      }
    }

    // Limpa salas vazias (exceto centro 0 que sempre existe)
    for (const [cellIdx, sala] of this.salas.entries()) {
      if (!sala.ocupante && cellIdx !== 0) {
        sala.destruir();
        this.salas.delete(cellIdx);
        this.sujo = true;
      }
    }
    this._garantirSala(0, 0, cargaEmLote);
    this._aplicarLayoutConstelacao(renderaveis);
    this.sujo = true;
    if (!this._jaEnquadrou && renderaveis.length > 0) {
      this._jaEnquadrou = true;
      this._medeColmeia();
      this._atualizaCam(0, true);
      this.cam.updateMatrixWorld();
      this.cena.updateMatrixWorld();
      this._atualizaEtiquetas();
    }
    return { rendered: renderaveis.length, hiddenOverflowCount: this.hiddenOverflowCount };
  }

  setActiveHiveFilter(hiveId = 'all') {
    this.activeHiveFilter = hiveId || 'all';
    for (const ag of this.agentes.values()) this._aplicaFiltroVisual(ag);
    for (const [hid, b] of this.hiveBadges.entries()) {
      b.el.classList.toggle('active', hid === this.activeHiveFilter);
    }
  }

  focarMiniColmeia(hiveId, { immediate = false } = {}) {
    if (!hiveId || hiveId === 'all') {
      this.resetCamera({ immediate });
      return true;
    }
    const salasHive = [];
    for (const ag of this.agentes.values()) {
      const p = this.orgData?.profiles?.[ag.id];
      if (p?.hiveId === hiveId && ag.sala) salasHive.push(ag.sala);
    }
    if (!salasHive.length) {
      const c = this.hiveCenters.get(hiveId);
      if (!c) return false;
      this._moverCamera(c.dot(this.DIREITA) - this.meta.cx, c.dot(this.CIMA) - this.meta.cy, 0.56, immediate ? 0 : 0.45);
      return true;
    }
    let sx = 0;
    let sy = 0;
    for (const s of salasHive) {
      const p = s.basePos.clone().add(new THREE.Vector3(-S / 2, S / 2, S / 2));
      sx += p.dot(this.DIREITA);
      sy += p.dot(this.CIMA);
    }
    const tx = sx / salasHive.length;
    const ty = sy / salasHive.length;
    const targetZoom = salasHive.length > 4 ? 0.54 : 0.44;
    this._moverCamera(tx - this.meta.cx, ty - this.meta.cy, targetZoom, immediate ? 0 : 0.45);
    return true;
  }

  _aplicarLayoutConstelacao(renderaveis) {
    const isConst = this.layoutMode === 'constelacao' && this.orgData && Array.isArray(this.orgData.hives);
    const hives = isConst ? this.orgData.hives : [];
    const profiles = isConst ? this.orgData.profiles || {} : {};
    const links = isConst ? this.orgData.links || [] : [];

    // Calcula posição-alvo de cada sala (Constelação por Mini-Colmeia ou Colmeia Única clássica)
    const hiveBuckets = new Map();
    for (const h of hives) hiveBuckets.set(h.id, []);

    if (isConst) {
      for (const d of renderaveis) {
        const p = profiles[d.id];
        const hid = p?.hiveId && hiveBuckets.has(p.hiveId) ? p.hiveId : hives[0]?.id;
        if (hid) hiveBuckets.get(hid).push({ ag: this.agentes.get(d.id), data: d, profile: p });
      }
      for (const h of hives) {
        const list = hiveBuckets.get(h.id) || [];
        list.sort((a, b) => {
          if (a.data.isOrchestrator !== b.data.isOrchestrator) return a.data.isOrchestrator ? -1 : 1;
          const ra = RANK_SORT_ORDER[a.profile?.rank || 'specialist'] ?? 4;
          const rb = RANK_SORT_ORDER[b.profile?.rank || 'specialist'] ?? 4;
          return ra - rb || a.data.name.localeCompare(b.data.name);
        });
        const [aq, ar] =
          PREFERRED_HIVE_ANCHORS[h.id] ||
          (h.kind === 'ops' && /finops|modelo/i.test(h.name || '') ? PREFERRED_HIVE_ANCHORS.finops : null) ||
          h.anchor ||
          [0, 0];
        const centerAcc = new THREE.Vector3();
        const salasList = [];
        list.forEach((item, idx) => {
          const [oq, or] = LOCAL_CLUSTER_OFFSETS[idx % LOCAL_CLUSTER_OFFSETS.length];
          const pos = posAxial(aq + oq, ar + or);
          if (item.ag?.sala) {
            item.ag.sala.setBasePos(pos);
            salasList.push(item.ag.sala);
            centerAcc.add(pos.clone().add(new THREE.Vector3(-S / 2, S * 0.45, S / 2)));
          }
        });
        this.hiveRooms.set(h.id, salasList);
        if (list.length > 0) {
          this.hiveCenters.set(h.id, centerAcc.divideScalar(list.length));
        } else {
          this.hiveCenters.set(h.id, posAxial(aq, ar).add(new THREE.Vector3(-S / 2, S * 0.45, S / 2)));
        }
      }
    } else {
      for (const s of this.salas.values()) {
        s.setBasePos(posCela(s.idx));
      }
      this.hiveCenters.clear();
      this.hiveRooms.clear();
    }

    // Reconstroi fios 3D + badges de mini-colmeia somente quando estrutura mudou
    const sig = isConst
      ? JSON.stringify({
          m: this.layoutMode,
          h: hives.map((x) => [x.id, x.shortName, x.accent, x.anchor, (hiveBuckets.get(x.id) || []).length]),
          l: links.map((x) => [x.id, x.fromHiveId, x.toHiveId, x.color]),
        })
      : 'unica';
    if (sig === this._orgVisualSig) return;
    this._orgVisualSig = sig;

    // Limpa fios antigos
    for (const f of this.orgFios) {
      this.grupoFiosOrg.remove(f.linha, f.dot);
      f.linha.geometry.dispose();
      f.linha.material.dispose();
      f.dot.material.dispose();
      f.halo?.material.dispose();
    }
    this.orgFios = [];

    // Limpa badges antigos
    for (const b of this.hiveBadges.values()) b.el.remove();
    this.hiveBadges.clear();

    if (!isConst) return;

    // Cria fios 3D luminosos conectando o Boss Master diretamente ao Gerente/CTO de cada mini-colmeia!
    const pontoLiderOuCentro = (hiveId) => {
      const hive = hives.find((x) => x.id === hiveId);
      const leaderId = hive?.leaderAgentId;
      const leaderSala = leaderId ? this.agentes.get(leaderId)?.sala : null;
      if (leaderSala) {
        return leaderSala.basePos.clone().add(new THREE.Vector3(-S / 2, S * 0.48, S / 2));
      }
      return this.hiveCenters.get(hiveId)?.clone() || null;
    };

    for (let i = 0; i < links.length; i++) {
      const lnk = links[i];
      const p0 = pontoLiderOuCentro(lnk.fromHiveId);
      const p2 = pontoLiderOuCentro(lnk.toHiveId);
      if (!p0 || !p2) continue;
      const fromPt = p0.clone().add(new THREE.Vector3(0, 0.3, 0));
      const toPt = p2.clone().add(new THREE.Vector3(0, 0.3, 0));
      const mid = fromPt.clone().add(toPt).multiplyScalar(0.5);
      mid.y += 1.05 + fromPt.distanceTo(toPt) * 0.08;
      const curve = new THREE.QuadraticBezierCurve3(fromPt, mid, toPt);
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(22));
      const cor = new THREE.Color(lnk.color || '#ffd166');
      const matL = new THREE.LineBasicMaterial({
        color: cor,
        transparent: true,
        opacity: lnk.kind === 'hierarchy' ? 0.78 : 0.62,
      });
      const linha = new THREE.Line(geo, matL);
      const dot = new THREE.Mesh(
        FEIXE_BOLA_GEO,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96 })
      );
      const halo = new THREE.Mesh(
        FEIXE_HALO_GEO,
        new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.72 })
      );
      dot.add(halo);
      dot.scale.setScalar(0.95);
      dot.position.copy(fromPt);
      this.grupoFiosOrg.add(linha, dot);
      this.orgFios.push({ curve, linha, dot, halo, phase: (i * 0.23) % 1, speed: lnk.kind === 'hierarchy' ? 0.24 : 0.18 });
    }

    // Cria rótulo flutuante limpo para cada Mini-Colmeia
    for (const h of hives) {
      const count = (hiveBuckets.get(h.id) || []).length;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'hive-cluster-badge';
      if (h.id === 'conselho') el.classList.add('is-council');
      if (h.id === this.activeHiveFilter) el.classList.add('active');
      el.style.setProperty('--hive-accent', h.accent || '#ffd166');
      el.innerHTML = `<i class="hive-dot" aria-hidden="true"></i><span>${h.shortName || h.name}</span><em>${count}</em>`;
      el.title = `${h.name} (${count} agentes) — clique para focar esta mini-colmeia`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onSelectHive?.(h.id);
      });
      this.camada.appendChild(el);
      this.hiveBadges.set(h.id, { el, hive: h, count });
    }
  }

  _atualizaFiosOrg(dt) {
    if (!this.orgFios.length) return;
    const move = !this.reducedMotion;
    for (const f of this.orgFios) {
      if (move) {
        f.phase = (f.phase + dt * f.speed) % 1;
        f.dot.position.copy(f.curve.getPoint(f.phase));
      }
      f.dot.visible = move;
    }
  }

  _garantirSala(cellIdx, paletteIdx = cellIdx % PALETA.length, imediato = false) {
    let sala = this.salas.get(cellIdx);
    if (!sala) {
      sala = new SalaColmeia(this, cellIdx, paletteIdx, imediato);
      this.salas.set(cellIdx, sala);
      this.sujo = true;
    }
    return sala;
  }

  _criarAgenteVisual(d, imediato = false) {
    const robo = new Robo(1, { lotes: this.lotesDinamicos });
    robo.reducedMotion = this.reducedMotion;
    robo.hitbox.userData = { roboAgentId: d.id };
    robo.setCoroa(Boolean(d.isOrchestrator));
    robo.setCorEquipe(corEquipeArea(d.roleArea, d.isOrchestrator));

    const etq = document.createElement('button');
    etq.type = 'button';
    etq.tabIndex = -1;
    etq.className = 'etq';
    // Mapa limpo: indicador discreto de estado + nome do agente
    etq.innerHTML = '<i class="dot" aria-hidden="true"></i><b class="nm"></b>';
    etq.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setSelecionado(d.id);
      const ponto = { target: 'room', trigger: e.currentTarget, keyboard: e.detail === 0 };
      if (!ponto.keyboard) Object.assign(ponto, { x: e.clientX, y: e.clientY });
      this.cb.onSelectAgent?.(d.id, ponto);
    });
    etq.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      this.focarAgente(d.id);
    });
    this.camada.appendChild(etq);

    const balao = document.createElement('button');
    balao.type = 'button';
    balao.tabIndex = -1;
    balao.className = 'balao';
    balao.innerHTML = '<div></div>';
    balao.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = ag.data?.status;
      this.setSelecionado(d.id);
      if (st === 'respondeu' || st === 'terminou') {
        this.cb.onOpenFlowResponse?.(d.id);
      } else {
        this.reagirRobo(d.id);
        const ponto = { target: 'robot', trigger: e.currentTarget, keyboard: e.detail === 0 };
        if (!ponto.keyboard) Object.assign(ponto, { x: e.clientX, y: e.clientY });
        this.cb.onSelectAgent?.(d.id, ponto);
      }
    });
    this.camada.appendChild(balao);

    const balaoFesta = document.createElement('div');
    balaoFesta.className = 'balao-festa';
    balaoFesta.setAttribute('role', 'status');
    balaoFesta.setAttribute('aria-live', 'polite');
    this.camada.appendChild(balaoFesta);

    const ag = {
      id: d.id,
      data: d,
      robo,
      etq,
      balao,
      balaoFesta,
      _festaTimer: null,
      sala: null,
      estadoAplicado: null,
      balaoTipo: null,
      visivel: false,
      entrou: false,
    };

    this._posicionarAgenteNaSala(ag, d.cellIndex, d.paletteIdx, imediato);
    this._atualizarAgenteVisual(ag, d);
    return ag;
  }

  _posicionarAgenteNaSala(ag, targetCell, paletteIdx, imediato = false) {
    const cellIdx = clamp(targetCell ?? 0, 0, MAX - 1);
    if (ag.sala && ag.sala.idx === cellIdx) return;

    if (ag.sala && ag.sala.ocupante === ag) {
      ag.sala.limpar();
    }
    const sala = this._garantirSala(cellIdx, paletteIdx, imediato);
    ag.sala = sala;
    sala.ocupante = ag;
    ag.entrou = false;

    const montarRobo = () => {
      if (ag.sala !== sala) return;
      sala.cadeira.add(ag.robo.g);
      ag.robo.g.position.set(0, ASSENTO, 0.04);
      ag.robo.g.rotation.y = 0;
      ag.robo.altura = 0.02;
      if (imediato) {
        ag.robo.g.scale.setScalar(1);
      } else {
        ag.robo.g.scale.setScalar(0.001);
        tween(0.32, E.outBack, (k) => ag.robo.g.scale.setScalar(Math.max(0.001, k)));
      }
      ag.visivel = true;
      ag.entrou = true;
      this._aplicarEstadoRobo(ag);
      sala.atualizarVisual(ag.data);
    };

    if (imediato) montarRobo();
    else sala.pronto.then(montarRobo);
  }

  _atualizarAgenteVisual(ag, d) {
    const mudouCela = ag.data.cellIndex !== d.cellIndex;
    ag.data = d;
    ag.robo.setCoroa(Boolean(d.isOrchestrator));
    ag.robo.setCorEquipe(corEquipeArea(d.roleArea, d.isOrchestrator));
    if (mudouCela || !ag.sala) {
      this._posicionarAgenteNaSala(ag, d.cellIndex, d.paletteIdx);
    }
    if (ag.sala) {
      ag.sala.atualizarVisual(d);
    }
    if (ag.entrou) {
      this._aplicarEstadoRobo(ag);
    }
    this._atualizarEtiquetaDOM(ag);
    this._aplicaFiltroVisual(ag);
  }

  _removerAgenteVisual(ag) {
    clearTimeout(ag._festaTimer);
    if (ag.sala && ag.sala.ocupante === ag) ag.sala.limpar();
    ag.etq.remove();
    ag.balao.remove();
    ag.balaoFesta?.remove();
    if (ag.robo.g.parent) ag.robo.g.parent.remove(ag.robo.g);
  }

  _aplicarEstadoRobo(ag) {
    const raw = ag.data.status || 'ocioso';
    const e = !ag.data.online && ag.data.originKind === 'real' ? 'offline' : raw;
    ag.estadoAplicado = e;
    ag.robo.setEstado(e);
    if (ag.sala) {
      const monitorMode =
        e === 'offline'
          ? 'off'
          : e === 'em_andamento' || e === 'preparando_resposta'
            ? 'trabalhando'
            : e === 'respondeu'
              ? 'terminou'
              : e;
      ag.sala.monitor.setModo(monitorMode);
      ag.sala.alvoCadeira(e);
    }
    this._setBalao(ag, e);
    ag.etq.dataset.e = e;
  }

  _setBalao(ag, estado) {
    const tipo = STATUS_BALAO_SVG[estado] ? estado : 'ocioso';
    const anterior = ag.balaoTipo;
    if (anterior === tipo) return;
    ag.balaoTipo = tipo;
    const b = ag.balao;
    b.className = 'balao';
    const d = b.firstChild;
    d.innerHTML = STATUS_BALAO_SVG[tipo] || '';

    const label = STATUS_LABELS[tipo] || 'Em repouso';
    const nome = ag.data?.name || 'Agente';
    const clicavelResp = tipo === 'respondeu' || tipo === 'terminou';
    const novaEntrega = clicavelResp && anterior !== 'respondeu' && anterior !== 'terminou';
    if (!this.reducedMotion && anterior && (novaEntrega || tipo === 'esperando')) {
      ag.etq.firstElementChild.animate([
        { opacity: 0.52, transform: 'scale(0.9)' },
        { opacity: 1, transform: 'scale(1)' },
      ], { duration: 380, easing: 'ease-out' });
    }
    b.setAttribute(
      'aria-label',
      clicavelResp ? `${nome}: ${label} — clique para abrir a resposta no fluxo` : `${nome}: ${label}`
    );
    b.title = clicavelResp ? `${label} · Clique para abrir a resposta` : `${nome} · ${label}`;
    b.dataset.state = tipo;
    b.classList.add(`st-${tipo}`);
    if (clicavelResp) b.classList.add('clickable-resp');
    requestAnimationFrame(() => b.classList.add('on'));
  }

  _atualizarEtiquetaDOM(ag) {
    const d = ag.data;
    const k = ag.etq.children;
    const status = !d.online && d.originKind === 'real' ? 'offline' : d.status;
    const stLabel = STATUS_LABELS[status] || 'Ocioso';
    ag.etq.classList.toggle('orch', !!d.isOrchestrator);
    ag.etq.classList.toggle('enfase-destaque', d.emphasis === 'destaque');
    ag.etq.classList.toggle('enfase-foco', d.emphasis === 'foco');
    ag.etq.classList.toggle('selecionado', this.selectedId === d.id);
    ag.etq.classList.toggle('is-offline', d.status === 'offline' || !d.online);
    ag.etq.classList.toggle('is-demo', d.originKind === 'demo');
    const curto = nomeCurtoMapa(d.name);
    const rank = this.orgData?.profiles?.[d.id]?.rank;
    const isCouncilLead = rank === 'cto' || rank === 'finops';
    ag.etq.classList.toggle('council-lead', isCouncilLead);
    k[1].textContent = d.isOrchestrator ? `★ ${curto}` : isCouncilLead ? `♛ ${curto}` : curto;
    ag.etq.setAttribute('aria-label', `${d.name} — ${stLabel}`);
    ag.etq.title = `${d.name} · ${stLabel}`;
  }

  _aplicaFiltroVisual(ag) {
    const d = ag.data;
    const f = this.filtro;
    let ok = true;
    if (f.source !== 'all' && d.source !== f.source) ok = false;
    if (f.provider !== 'all' && d.provider !== f.provider) ok = false;
    if (f.status !== 'all' && d.status !== f.status) ok = false;
    if (f.search) {
      const q = f.search.toLowerCase();
      const hay = `${d.name} ${d.role} ${d.model} ${d.task} ${d.source} ${d.provider}`.toLowerCase();
      if (!hay.includes(q)) ok = false;
    }
    if (this.activeHiveFilter && this.activeHiveFilter !== 'all' && this.orgData?.profiles) {
      const hid = this.orgData.profiles[d.id]?.hiveId;
      if (hid && hid !== this.activeHiveFilter) ok = false;
    }
    ag.etq.classList.toggle('atenuado', !ok);
    if (ag.sala) ag.sala.setAtenuada(!ok);
  }

  // ---------- Comunicação entre quartos: ponto de luz escalonado + pulso no destino ----------
  enfileirarTrajeto(fromAgentId, toAgentId, kind = 'delegacao', { staggerIndex = 0 } = {}) {
    const fromAg = this.agentes.get(fromAgentId);
    const toAg = this.agentes.get(toAgentId);
    if (!fromAg?.sala || !toAg?.sala || fromAg.sala.idx === toAg.sala.idx) return false;

    const cor = BEAM_COLORS[kind] || 0xffcf5c;
    // Em movimento reduzido: apenas destaque breve nos quartos (remetente e destinatário), sem ponto voando
    if (this.reducedMotion) {
      fromAg.sala.pulsarRecebimento(cor, 0.75);
      toAg.sala.pulsarRecebimento(cor, 0.95);
      return true;
    }

    // Limita fila para manter responsividade mesmo em rajadas grandes
    if (this.beamQueue.length >= 32) this.beamQueue.shift();
    this.beamQueue.push({
      fromCell: fromAg.sala.idx,
      toCell: toAg.sala.idx,
      toAgentId,
      kind,
      delay: Math.max(0, staggerIndex * BEAM_STAGGER_SEC),
    });
    return true;
  }

  destacarParComunicacao(fromAgentId, toAgentId, kind = 'delegacao') {
    const fromAg = this.agentes.get(fromAgentId);
    const toAg = this.agentes.get(toAgentId);
    const cor = BEAM_COLORS[kind] || 0x38bdf8;
    if (fromAg?.sala) fromAg.sala.pulsarRecebimento(cor, 1.0);
    if (toAg?.sala) toAg.sala.pulsarRecebimento(cor, 1.25);
    if (fromAg?.sala && toAg?.sala && !this.reducedMotion) {
      this.disparaFeixe(fromAg.sala.idx, toAg.sala.idx, kind, toAgentId);
    }
    return Boolean(fromAg || toAg);
  }

  getEffectsStats() {
    return {
      activeBeams: this.feixes.length,
      queuedBeams: this.beamQueue.length,
      maxConcurrentBeams: MAX_CONCURRENT_BEAMS,
      activeFireworks: this.fogos.length,
      reducedMotion: this.reducedMotion,
    };
  }

  disparaFeixe(fromCell, toCell, kind = 'delegacao', toAgentId = null) {
    if (this.reducedMotion) {
      const destSala = this.salas.get(toCell);
      if (destSala) destSala.pulsarRecebimento(BEAM_COLORS[kind] || 0xffcf5c, 0.9);
      return;
    }
    // Limite rígido de efeitos simultâneos
    while (this.feixes.length >= MAX_CONCURRENT_BEAMS) {
      const oldest = this.feixes.shift();
      this._descartarFeixe(oldest);
    }

    const salaFrom = this.salas.get(fromCell);
    const salaTo = this.salas.get(toCell);
    const p0 = salaFrom ? salaFrom.basePos.clone().add(new THREE.Vector3(-S / 2, S * 0.45, S / 2)) : centroCela(fromCell);
    const p2 = salaTo ? salaTo.basePos.clone().add(new THREE.Vector3(-S / 2, S * 0.45, S / 2)) : centroCela(toCell);
    const mid = p0.clone().add(p2).multiplyScalar(0.5);
    mid.y += 1.45 + p0.distanceTo(p2) * 0.12;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
    const pts = curve.getPoints(24);
    const geoLinha = new THREE.BufferGeometry().setFromPoints(pts);
    const cor = BEAM_COLORS[kind] || 0xffcf5c;
    const matLinha = new THREE.LineBasicMaterial({ color: cor, transparent: true, opacity: 0.42 });
    const linha = new THREE.Line(geoLinha, matLinha);

    const bola = new THREE.Mesh(
      FEIXE_BOLA_GEO,
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const halo = new THREE.Mesh(
      FEIXE_HALO_GEO,
      new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.62 })
    );
    bola.add(halo);
    bola.position.copy(p0);
    this.grupoFeixes.add(linha, bola);

    const dur = 1.05 / Math.max(0.5, this.beamSpeed || 1);
    this.feixes.push({ curve, linha, bola, halo, matLinha, cor, toCell, toAgentId, t: 0, dur });
  }

  _descartarFeixe(f) {
    if (!f) return;
    this.grupoFeixes.remove(f.linha, f.bola);
    f.linha.geometry.dispose();
    f.matLinha.dispose();
    f.bola.material.dispose();
    f.halo?.material.dispose();
  }

  // ---------- Interação: Pan, Zoom, Seleção e Drag & Drop entre favos ----------
  _raycast(clientX, clientY, objetos) {
    const rect = this.canvas.getBoundingClientRect();
    this._ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this._raycaster.setFromCamera(this._ndc, this.cam);
    return this._raycaster.intersectObjects(objetos, true);
  }

  _encontrarRoboNoPonto(clientX, clientY) {
    const hitMeshes = [];
    for (const ag of this.agentes.values()) {
      if (ag.robo?.hitbox && ag.robo.g.parent) hitMeshes.push(ag.robo.hitbox);
    }
    const hits = this._raycast(clientX, clientY, hitMeshes);
    if (!hits.length) return null;
    const id = hits[0].object.userData?.roboAgentId;
    return id ? this.agentes.get(id) || null : null;
  }

  _encontrarSalaNoPonto(clientX, clientY) {
    const hitMeshes = [];
    for (const s of this.salas.values()) {
      if (s.hitbox) hitMeshes.push(s.hitbox);
    }
    const hits = this._raycast(clientX, clientY, hitMeshes);
    if (!hits.length) return null;
    return hits[0].object.userData.sala || null;
  }

  _encontrarSlotDrop(clientX, clientY) {
    const hits = this._raycast(clientX, clientY, [...this.dropSlots.values()]);
    if (!hits.length) return null;
    return hits[0].object.userData.dropCell;
  }

  _encerrarDrag(aplicar) {
    if (!this.dragState) return;
    const { agentId, hoverCell, ghost } = this.dragState;
    if (ghost) ghost.remove();
    this.grupoSlots.visible = false;
    for (const [idx, mesh] of this.dropSlots.entries()) {
      mesh.material.opacity = idx === 0 ? 0.36 : 0.16;
    }
    this.dragState = null;
    if (aplicar && typeof hoverCell === 'number') {
      this.cb.onMoveAgent?.(agentId, hoverCell);
    }
  }

  _initEvents() {
    let pan = null;
    let downInfo = null;

    this.canvas.addEventListener('pointerdown', (e) => {
      this.markActive();
      if (e.button !== 0) return;
      downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      const salaHit = this._encontrarSalaNoPonto(e.clientX, e.clientY);

      if ((this.modoMover || e.shiftKey) && salaHit && salaHit.ocupante) {
        const ag = salaHit.ocupante;
        if (ag.data.isOrchestrator) {
          this.cb.onToast?.('Para trocar o Orquestrador do centro [0,0], arraste OUTRO agente para o centro.');
          return;
        }
        const ghost = document.createElement('div');
        ghost.className = 'drag-ghost';
        ghost.textContent = `Movendo ${ag.data.name} — solte num favo ou no Centro [0,0]`;
        ghost.style.left = `${e.clientX}px`;
        ghost.style.top = `${e.clientY}px`;
        document.body.appendChild(ghost);
        this.grupoSlots.visible = true;
        this.dragState = { agentId: ag.id, fromCell: salaHit.idx, hoverCell: null, ghost };
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }

      if (this.cameraAnim) this.cameraAnim.vivo = false;
      pan = { x: e.clientX, y: e.clientY, px: this.rig.panX, py: this.rig.panY };
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.classList.add('arrasta');
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (downInfo && Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y) > 5) {
        downInfo.moved = true;
      }
      if (this.dragState) {
        this.dragState.ghost.style.left = `${e.clientX}px`;
        this.dragState.ghost.style.top = `${e.clientY}px`;
        const cell = this._encontrarSlotDrop(e.clientX, e.clientY);
        this.dragState.hoverCell = cell;
        for (const [idx, mesh] of this.dropSlots.entries()) {
          if (idx === cell) {
            mesh.material.opacity = 0.72;
            mesh.material.color.setHex(idx === 0 ? 0xffd166 : 0x4ade80);
          } else {
            mesh.material.opacity = idx === 0 ? 0.34 : 0.14;
            mesh.material.color.setHex(idx === 0 ? 0xffcf5c : 0x38bdf8);
          }
        }
        if (cell === 0) {
          this.dragState.ghost.textContent = '★ Solte no Centro [0,0] para tornar Orquestrador';
        } else if (typeof cell === 'number') {
          const occ = this.salas.get(cell)?.ocupante;
          this.dragState.ghost.textContent = occ
            ? `⇄ Trocar posição com ${occ.data.name} (Favo #${cell})`
            : `⬡ Mover para Favo #${cell}`;
        }
        return;
      }
      if (!pan) return;
      const u = (2 * this.rig.hh * this.rig.zoom) / innerHeight;
      this.rig.panX = pan.px - (e.clientX - pan.x) * u;
      this.rig.panY = pan.py + (e.clientY - pan.y) * u;
    });

    const solta = (e) => {
      if (this.dragState) {
        this._encerrarDrag(true);
        downInfo = null;
        return;
      }
      if (pan) {
        pan = null;
        this.canvas.classList.remove('arrasta');
      }
      if (downInfo && !downInfo.moved && performance.now() - downInfo.t < 350) {
        const roboHit = this._encontrarRoboNoPonto(e.clientX, e.clientY);
        if (roboHit) {
          this.setSelecionado(roboHit.id);
          this.reagirRobo(roboHit.id);
          this.cb.onSelectAgent?.(roboHit.id, { x: e.clientX, y: e.clientY, target: 'robot' });
        } else {
          const salaHit = this._encontrarSalaNoPonto(e.clientX, e.clientY);
          if (salaHit && salaHit.ocupante) {
            this.setSelecionado(salaHit.ocupante.id);
            this.cb.onSelectAgent?.(salaHit.ocupante.id, { x: e.clientX, y: e.clientY, target: 'room' });
          } else {
            this.setSelecionado(null);
            this.cb.onClickEmpty?.();
          }
        }
      }
      downInfo = null;
    };

    this.canvas.addEventListener('pointerup', solta);
    this.canvas.addEventListener('pointercancel', () => {
      this._encerrarDrag(false);
      pan = null;
      this.canvas.classList.remove('arrasta');
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.markActive();
        if (this.cameraAnim) this.cameraAnim.vivo = false;
        const baseZoom = this._targetZoom ?? this.rig.zoom;
        this._targetZoom = clamp(baseZoom * Math.exp(e.deltaY * 0.0011), ZOOM_MIN, ZOOM_MAX);
      },
      { passive: false }
    );

    this.canvas.addEventListener('dblclick', (e) => {
      const salaHit = this._encontrarSalaNoPonto(e.clientX, e.clientY);
      if (salaHit && salaHit.ocupante) {
        this.focarAgente(salaHit.ocupante.id);
      } else {
        this.resetCamera();
      }
    });

    // Pinch-to-zoom por toque em dispositivos móveis
    let pinchDist0 = null;
    let pinchZoom0 = 1;
    this.canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        if (this.cameraAnim) this.cameraAnim.vivo = false;
        this._encerrarDrag(false);
        pan = null;
        downInfo = null;
        this.canvas.classList.remove('arrasta');
        pinchDist0 = Math.hypot(dx, dy);
        pinchZoom0 = this.rig.zoom;
      }
    }, { passive: true });
    this.canvas.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && pinchDist0) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) this.rig.zoom = clamp(pinchZoom0 * (pinchDist0 / dist), ZOOM_MIN, ZOOM_MAX);
      }
    }, { passive: false });
    this.canvas.addEventListener('touchend', () => {
      pinchDist0 = null;
    });

    addEventListener('resize', () => this._redimensiona());
  }

  _redimensiona() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    if (this.salas.size > 0) {
      this._medeColmeia();
      this._atualizaCam(0, true);
    }
  }

  _medeColmeia() {
    const tamExt = S + T + 0.08;
    const RAIO = tamExt * Math.sqrt(2 / 3);
    const MEIA = tamExt * Math.SQRT1_2;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    const cs = [];
    const c = new THREE.Vector3();

    for (const s of this.salas.values()) {
      const p = s.basePos.clone().add(new THREE.Vector3(-S / 2, S / 2, S / 2));
      cs.push(p);
      c.add(p);
      const x = p.dot(this.DIREITA);
      const y = p.dot(this.CIMA);
      x0 = Math.min(x0, x - MEIA - 0.55);
      x1 = Math.max(x1, x + MEIA + 0.55);
      y0 = Math.min(y0, y - RAIO - 1.25);
      y1 = Math.max(y1, y + RAIO + 1.45);
    }
    if (!cs.length) return;
    c.divideScalar(cs.length);
    this.meta.cx = (x0 + x1) / 2;
    this.meta.cy = (y0 + y1) / 2;
    this.meta.hx = Math.max(1.8, (x1 - x0) / 2);
    this.meta.hy = Math.max(1.8, (y1 - y0) / 2);
    this.meta.centro.copy(c);
    this.meta.raio = Math.max(...cs.map((p) => p.distanceTo(c))) + PASSO * 1.4;

    this.sol.target.position.copy(c);
    this.sol.position.copy(c).addScaledVector(this.DIR_LUZ, 80);
    const sc = this.sol.shadow.camera;
    sc.left = sc.bottom = -this.meta.raio;
    sc.right = sc.top = this.meta.raio;
    sc.near = 80 - this.meta.raio - 6;
    sc.far = 80 + this.meta.raio + 6;
    sc.updateProjectionMatrix();
  }

  _atualizaCam(dt, duro = false) {
    const W = Math.max(1, innerWidth);
    const H = Math.max(1, innerHeight);
    const aspecto = W / H;
    const ins = this.insets || { top: 64, bottom: 120, left: 16, right: 16 };
    const availW = Math.max(200, W - ins.left - ins.right);
    const availH = Math.max(180, H - ins.top - ins.bottom);

    // Enquadra toda a colmeia dentro do retângulo livre entre HUD, compositor e inspetor (quando aberto)
    const pad = 0.88;
    const hhAlt = (this.meta.hy / pad) * (H / availH);
    const hhLarg = (this.meta.hx / pad) * (H / availW);
    const hh = Math.max(hhAlt, hhLarg);

    const k = duro ? 1 : 1 - Math.exp(-dt * 3.0);
    this.rig.hh += (hh - this.rig.hh) * k;

    // Interpolação suave de zoom no scroll/roda do mouse (60/120/144Hz manteiga)
    if (this._targetZoom !== null) {
      if (duro || this.reducedMotion) {
        this.rig.zoom = this._targetZoom;
        this._targetZoom = null;
      } else {
        const kz = 1 - Math.exp(-dt * 16);
        this.rig.zoom += (this._targetZoom - this.rig.zoom) * kz;
        if (Math.abs(this._targetZoom - this.rig.zoom) < 0.0008) {
          this.rig.zoom = this._targetZoom;
          this._targetZoom = null;
        }
      }
    }

    const h = this.rig.hh * this.rig.zoom;
    const worldPerPx = (2 * h) / H;
    const shiftXpx = (ins.left - ins.right) / 2;
    const shiftYpx = (ins.bottom - ins.top) / 2;

    const cxTarget = this.meta.cx - shiftXpx * worldPerPx;
    const cyTarget = this.meta.cy - shiftYpx * worldPerPx;

    this.rig.cx += (cxTarget - this.rig.cx) * k;
    this.rig.cy += (cyTarget - this.rig.cy) * k;

    const alvo = this.alvoCam
      .set(0, 0, 0)
      .addScaledVector(this.DIREITA, this.rig.cx + this.rig.panX)
      .addScaledVector(this.CIMA, this.rig.cy + this.rig.panY);
    this.cam.position.copy(alvo).addScaledVector(this.DIR_CAM, 95);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(alvo);
    this.cam.left = -h * aspecto;
    this.cam.right = h * aspecto;
    this.cam.top = h;
    this.cam.bottom = -h;
    this.cam.updateProjectionMatrix();
    this._notificarZoom();
  }

  _atualizaFeixes(dt) {
    // Processa fila escalonada respeitando MAX_CONCURRENT_BEAMS (pausa automaticamente quando document.hidden!)
    for (let i = this.beamQueue.length - 1; i >= 0; i--) {
      const q = this.beamQueue[i];
      q.delay -= dt;
      if (q.delay <= 0 && this.feixes.length < MAX_CONCURRENT_BEAMS) {
        this.beamQueue.splice(i, 1);
        this.disparaFeixe(q.fromCell, q.toCell, q.kind, q.toAgentId);
      }
    }

    for (let i = this.feixes.length - 1; i >= 0; i--) {
      const f = this.feixes[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.bola.position.copy(f.curve.getPoint(E.out2(k)));
      f.matLinha.opacity = (1 - k) * 0.45;
      if (f.halo) f.halo.material.opacity = (1 - k * 0.6) * 0.65;
      if (k >= 1) {
        // Quarto de destino pulsa uma vez ao receber!
        const destSala =
          (f.toAgentId ? this.agentes.get(f.toAgentId)?.sala : null) || this.salas.get(f.toCell);
        if (destSala) destSala.pulsarRecebimento(f.cor, 0.72);
        this._descartarFeixe(f);
        this.feixes.splice(i, 1);
      }
    }
  }

  _atualizaFogos(dt) {
    for (let i = this.fogos.length - 1; i >= 0; i--) {
      const p = this.fogos[i];
      p.t += dt;
      const k = Math.min(1, p.t / p.dur);
      p.vy -= 1.45 * dt;
      const pos = p.mesh.position;
      pos.x = clamp(pos.x + p.vx * dt, p.bounds.minX, p.bounds.maxX);
      pos.y = clamp(pos.y + p.vy * dt, p.bounds.minY, p.bounds.maxY);
      pos.z = clamp(pos.z + p.vz * dt, p.bounds.minZ, p.bounds.maxZ);
      p.mat.opacity = (1 - k) * 0.95;
      p.mesh.scale.setScalar(Math.max(0.15, 1 - k * 0.65));
      if (k >= 1) {
        this.grupoFogos.remove(p.mesh);
        p.mat.dispose();
        this.fogos.splice(i, 1);
      }
    }
  }

  _atualizaEtiquetas() {
    const wp = this._wp || (this._wp = new THREE.Vector3());
    const larg = innerWidth;
    const alt = innerHeight;
    const hAtual = this.rig.hh * this.rig.zoom;
    const passoPx = (PASSO * Math.SQRT2 * alt) / (2 * hAtual * this.labelScale);
    const densidadeAnterior = this.camada.dataset.labelDensity || 'normal';
    let densidade = 'normal';
    if (larg <= 780) {
      const limiteMarcadores = densidadeAnterior === 'markers' ? 68 : 60;
      const limiteNomes = densidadeAnterior === 'normal' ? 100 : 108;
      if (passoPx < limiteMarcadores) densidade = 'markers';
      else if (passoPx < limiteNomes) densidade = 'short';
    }
    if (densidade !== densidadeAnterior) this.camada.dataset.labelDensity = densidade;

    // Zoom Semântico (LOD contínuo): longe mostra títulos das Mini-Colmeias + Boss + CTOs; ao aproximar revela todos os nomes sem sobreposição!
    const lodAnterior = this.camada.dataset.zoomLod || 'near';
    let zoomLod = 'near';
    if (this.layoutMode === 'constelacao') {
      const limFar = lodAnterior === 'far' ? 84 : 76;
      const limMid = lodAnterior === 'near' ? 116 : 124;
      if (passoPx < limFar) zoomLod = 'far';
      else if (passoPx < limMid) zoomLod = 'mid';
    } else if (passoPx < 72) {
      zoomLod = 'mid';
    }
    if (zoomLod !== lodAnterior) this.camada.dataset.zoomLod = zoomLod;

    const modoCompacto = larg > 780 && this.agentes.size > 12 && hAtual > 8.2 && zoomLod !== 'far';
    const { left, right, top, bottom } = this.insets;
    const noMapa = (x, y) => x >= left && x <= larg - right && y >= top && y <= alt - bottom;
    for (const ag of this.agentes.values()) {
      const mostra = !!ag.sala;
      if (ag._lastMostra !== mostra) {
        ag._lastMostra = mostra;
        ag.etq.classList.toggle('on', mostra);
      }
      if (!mostra) {
        if (ag.etq.tabIndex !== -1) ag.etq.tabIndex = -1;
        if (ag.balao.tabIndex !== -1) ag.balao.tabIndex = -1;
        continue;
      }

      const selecionado = this.selectedId === ag.id;
      const destaque = ag.data.isOrchestrator || ag.data.emphasis === 'foco' || selecionado;
      const comp = modoCompacto && !destaque;
      if (ag._lastComp !== comp) {
        ag._lastComp = comp;
        ag.etq.classList.toggle('compacta', comp);
      }
      let balaoFocavel = false;
      if (ag.robo.g.parent) {
        ag.robo.pesc.getWorldPosition(wp);
        wp.y += ag.data.isOrchestrator ? 0.68 : 0.54;
        wp.project(this.cam);
        const sx = (wp.x * 0.5 + 0.5) * larg;
        const sy = (-wp.y * 0.5 + 0.5) * alt;
        const resposta = ag.balaoTipo === 'respondeu' || ag.balaoTipo === 'terminou';
        balaoFocavel = this.showStatusBubbles && (this.showZz || ag.balaoTipo !== 'ocioso') &&
          (densidade !== 'markers' || resposta) && noMapa(sx, sy - 17);
        if (Math.abs(sx - (ag._lastBx ?? -9999)) > 0.35 || Math.abs(sy - (ag._lastBy ?? -9999)) > 0.35) {
          ag._lastBx = sx;
          ag._lastBy = sy;
          ag.balao.style.transform = `translate3d(${sx.toFixed(1)}px, ${(sy - 4).toFixed(1)}px, 0)`;
          if (ag.balaoFesta) {
            ag.balaoFesta.style.transform = `translate3d(${sx.toFixed(1)}px, ${(sy - 34).toFixed(1)}px, 0)`;
          }
        }
      }

      const tabBalao = balaoFocavel ? 0 : -1;
      if (ag.balao.tabIndex !== tabBalao) ag.balao.tabIndex = tabBalao;

      wp.copy(ag.sala.g.position);
      wp.x -= S * 0.42;
      wp.z += S + 0.04;
      wp.y -= 0.04;
      wp.project(this.cam);
      const ex = (wp.x * 0.5 + 0.5) * larg;
      const ey = (-wp.y * 0.5 + 0.5) * alt;
      const tabEtiqueta = noMapa(ex, ey - 10 * this.labelScale) ? 0 : -1;
      if (ag.etq.tabIndex !== tabEtiqueta) ag.etq.tabIndex = tabEtiqueta;
      if (Math.abs(ex - (ag._lastEx ?? -9999)) > 0.35 || Math.abs(ey - (ag._lastEy ?? -9999)) > 0.35) {
        ag._lastEx = ex;
        ag._lastEy = ey;
        ag.etq.style.transform = `translate3d(${ex.toFixed(1)}px, ${ey.toFixed(1)}px, 0) translate(-50%, -62%) scale(var(--etq-scale, 1))`;
      }
    }

    // Posiciona rótulos flutuantes das Mini-Colmeias ACIMA do topo real do quarto mais alto (nunca sobrepõe quartos!)
    for (const [hid, b] of this.hiveBadges.entries()) {
      const salasList = this.hiveRooms.get(hid) || [];
      const c = this.hiveCenters.get(hid);
      if (!c) {
        b.el.classList.remove('on');
        continue;
      }
      let minSy = Infinity;
      let sumSx = 0;
      let countSx = 0;
      if (salasList.length > 0) {
        for (const s of salasList) {
          // Ponto mais alto visual do favo (canto traseiro superior: -S, +S, 0)
          wp.copy(s.g.position);
          wp.x -= S * 0.55;
          wp.y += S + 0.15;
          wp.z += S * 0.2;
          wp.project(this.cam);
          const sx = (wp.x * 0.5 + 0.5) * larg;
          const sy = (-wp.y * 0.5 + 0.5) * alt;
          if (sy < minSy) minSy = sy;
          sumSx += sx;
          countSx++;
        }
      } else {
        wp.copy(c);
        wp.y += S * 0.95;
        wp.project(this.cam);
        sumSx = (wp.x * 0.5 + 0.5) * larg;
        minSy = (-wp.y * 0.5 + 0.5) * alt;
        countSx = 1;
      }
      const bx = sumSx / Math.max(1, countSx);
      const by = Math.max(top + 28, minSy - 18);
      const inside = bx >= left && bx <= larg - right && by <= alt - bottom;
      b.el.classList.toggle('on', inside);
      if (Math.abs(bx - (b._lastX ?? -9999)) > 0.4 || Math.abs(by - (b._lastY ?? -9999)) > 0.4) {
        b._lastX = bx;
        b._lastY = by;
        b.el.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    }
  }

  markActive() {
    this._lastInteractionAt = performance.now();
    this._idleAccum = 0;
  }

  setAdaptiveFps(enabled) {
    this.adaptiveFpsEnabled = Boolean(enabled);
    this.markActive();
  }

  setAutoFpsGuard(enabled) {
    this.autoFpsGuard = Boolean(enabled);
    if (!this.autoFpsGuard) {
      this._lowFpsStrikes = 0;
    }
  }

  setShowOrgLinks(visible) {
    this.showOrgLinks = Boolean(visible);
    if (this.grupoFiosOrg) this.grupoFiosOrg.visible = this.showOrgLinks;
    this.markActive();
  }

  _hasActiveAgentsOrFx() {
    if (this.feixes.length > 0 || this.fogos.length > 0 || this.dragState) return true;
    if (this.cameraAnim?.vivo || this._targetZoom !== null) return true;
    for (const ag of this.agentes.values()) {
      if (ag.data && ['trabalhando', 'em_andamento', 'pensando', 'preparando_resposta', 'corrigindo'].includes(ag.data.status)) {
        return true;
      }
    }
    return false;
  }

  _loop() {
    if (this.parado) return;
    this._pedido = requestAnimationFrame(() => this._loop());
    if (document.hidden) return;
    let bruto = this.relogio.getDelta();
    // Em 'max_fps', nunca limita em idle -> roda na taxa nativa máxima do monitor (60/120/144/240Hz)!
    const allowIdleThrottle = this.perfProfile !== 'max_fps';
    const isIdle =
      allowIdleThrottle &&
      this.adaptiveFpsEnabled &&
      performance.now() - this._lastInteractionAt > 3000 &&
      !this._hasActiveAgentsOrFx();
    if (this.perfProfile === 'eco' || isIdle) {
      const targetStep = this.perfProfile === 'eco' ? 1 / 24 : 1 / 18;
      this._acum += bruto;
      if (this._acum < targetStep) return;
      bruto = this._acum;
      this._acum = 0;
    }
    const dt = Math.min(0.05, bruto);
    this._fpsFrames++;
    this._fpsAccum += bruto;
    if (this._fpsAccum >= 0.5) {
      this.fps = this._fpsFrames / this._fpsAccum;
      this._fpsFrames = 0;
      this._fpsAccum = 0;
      // Auto-Guard 60 FPS: em PCs mais fracos ou celulares, otimiza automaticamente se cair abaixo de 46 FPS em atividade
      if (
        this.autoFpsGuard &&
        !isIdle &&
        !this._autoBoosted &&
        this.perfProfile !== 'eco' &&
        this.perfProfile !== 'max_fps' &&
        this.fps > 5 &&
        this.fps < 46
      ) {
        this._lowFpsStrikes++;
        if (this._lowFpsStrikes >= 4) {
          this._autoBoosted = true;
          this.renderer.setPixelRatio(1);
          this.renderer.setSize(innerWidth, innerHeight, false);
          this.renderer.shadowMap.enabled = false;
          this.sol.castShadow = false;
          this.cena.environment = null;
          this.sombraSuja = true;
        }
      } else if (this.fps >= 54) {
        this._lowFpsStrikes = 0;
      }
    }

    const animando = passoAnims(dt);

    for (const s of this.salas.values()) s.update(dt);
    for (const ag of this.agentes.values()) {
      if (ag.robo.g.parent) ag.robo.update(dt);
    }
    if (this.ambientMotion && !this.reducedMotion && this.luzAcento) {
      this._bgPhase += dt * 0.45;
      this.luzAcento.intensity = 0.5 + Math.sin(this._bgPhase * 0.8) * 0.08;
    }
    this._atualizaFiosOrg(dt);
    this._atualizaFeixes(dt);
    this._atualizaFogos(dt);
    if (this.sujo) {
      this.sujo = false;
      this._medeColmeia();
      this.sombraSuja = true;
    }
    this._atualizaCam(dt);
    this.cam.updateMatrixWorld();
    this.cena.updateMatrixWorld();
    const moveisMudaram = this.lotes.update();
    this.lotesDinamicos.update();
    this._atualizaEtiquetas();

    // Otimização massiva de GPU: só recalcula shadowMap quando geometria/móveis mudam ou cadência baixa!
    const shadowInterval = this.perfProfile === 'ultra' ? 6 : this.perfProfile === 'balanceado' ? 24 : 90;
    const needShadowRefresh =
      this.renderer.shadowMap.enabled &&
      (this.sombraSuja || moveisMudaram || animando || (this.quadros % shadowInterval === 0 && this.agentes.size > 0));
    this.renderer.shadowMap.needsUpdate = needShadowRefresh;
    if (needShadowRefresh) this.sombraSuja = false;

    this.renderer.render(this.cena, this.cam);
    this.quadros++;
  }
}

// ---------- Sala individual (Favo cúbico isométrico) ----------
class SalaColmeia {
  constructor(col, idx, paletteIdx = idx % PALETA.length, imediato = false) {
    this.col = col;
    this.idx = idx;
    this.pal = PALETA[paletteIdx % PALETA.length];
    this.decoracao = DECORACOES[idx % DECORACOES.length];
    this.ocupante = null;
    this.g = new THREE.Group();
    this.basePos = posCela(idx);
    this.g.position.copy(this.basePos);
    col.cena.add(this.g);

    this.cad = { rot: Math.PI, z: 0.95, rotAlvo: Math.PI, zAlvo: 0.95 };
    this.olharCamTimer = 0;
    this.luzK = 0;
    this.elevAlvo = 0;
    this.elevAtual = 0;
    this.t = Math.random() * 10;
    this.grupoUpgrades = new THREE.Group();
    this.g.add(this.grupoUpgrades);
    this._upgradesKey = '';
    this._cadeiraUpgradeMesh = null;

    const rnd = (this.rnd = semente(300 + idx * 13));
    this.mPar = mat(this.pal.par, 0.92);
    this.mPiso = mat(this.pal.piso, this.decoracao.carpete ? 1 : 0.7);
    this._parBaseColor = new THREE.Color(this.pal.par);
    this._pisoBaseColor = new THREE.Color(this.pal.piso);
    this._atividadeAlvo = idx === 0 ? 0.75 : 0.35;
    this._atividadeAtual = this._atividadeAlvo;
    this._ultimoFatorCor = -1;
    this.cupulaMat = null;

    const piso = new THREE.Mesh(CAIXA, this.mPiso);
    piso.scale.set(S + T, T, S + T);
    piso.position.set(-(S + T) / 2, -T / 2, (S - T) / 2 + T / 2);
    piso.receiveShadow = true;
    this.g.add(piso);

    let pd = null;
    let pe = null;
    if (imediato) {
      const paredes = new THREE.Mesh(GEO_PAREDES_SALA, this.mPar);
      paredes.receiveShadow = true;
      this.g.add(paredes);
    } else {
      pd = new THREE.Mesh(CAIXA, this.mPar);
      pd.scale.set(S + T, S, T);
      pd.position.set(-(S + T) / 2, S / 2, -T / 2);
      pd.receiveShadow = true;

      pe = new THREE.Mesh(CAIXA, this.mPar);
      pe.scale.set(T, S, S);
      pe.position.set(-S - T / 2, S / 2, S / 2);
      pe.receiveShadow = true;

      this.g.add(pd, pe);
    }

    // Hitbox invisível para clique e drag-and-drop
    this.hitbox = new THREE.Mesh(GEO_HITBOX_SALA, MAT_HITBOX_SALA);
    this.hitbox.position.set(-S / 2, S / 2, S / 2);
    this.hitbox.userData = { sala: this };
    this.g.add(this.hitbox);

    // Moldura de destaque / Trono do Orquestrador / Ênfase alinhada à casca (S + T) com folga garantida
    this.matAura = new THREE.LineBasicMaterial({ color: idx === 0 ? 0xffd166 : 0x38bdf8, transparent: true, opacity: idx === 0 ? 0.95 : 0 });
    this.aura = new THREE.LineSegments(GEO_RING_AURA, this.matAura);
    this.aura.position.set(-(S + T) / 2, 0.03, (S - T) / 2 + T / 2);
    this.aura.visible = idx === 0;
    this.g.add(this.aura);

    // Contorno fino dedicado ao QUARTO SELECIONADO (ciano elétrico — distinto da coroa/trono dourado do Orquestrador!)
    this.matSelectBase = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 });
    this.selectBaseFrame = new THREE.LineSegments(GEO_RING_SEL, this.matSelectBase);
    this.selectBaseFrame.position.set(-(S + T) / 2, 0.015, (S - T) / 2 + T / 2);
    this.selectBaseFrame.visible = false;
    this.g.add(this.selectBaseFrame);

    // Pulso único ao receber mensagem / destaque breve em movimento reduzido
    this.matPulseBase = new THREE.LineBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0 });
    this.pulseBaseFrame = new THREE.LineSegments(GEO_RING_PULSE, this.matPulseBase);
    this.pulseBaseFrame.position.set(-(S + T) / 2, 0.04, (S - T) / 2 + T / 2);
    this.pulseBaseFrame.visible = false;
    this.g.add(this.pulseBaseFrame);
    this.pulseState = null; // { t, dur }

    // Animação de entrada (no carregamento inicial em lote ou movimento reduzido, entra pronto no frame 1!)
    if (!imediato && pd && pe) {
      piso.scale.set(0.001, T, 0.001);
      tween(0.36, E.outBack, (k) => {
        const sLim = Math.min(1.03, Math.max(0.001, k));
        piso.scale.set((S + T) * sLim, T, (S + T) * sLim);
      });
      for (const [p, d] of [[pd, 0.1], [pe, 0.18]]) {
        p.visible = false;
        tween(0.38, E.outBack, (k) => {
          const sLim = Math.min(1.03, Math.max(0.001, k));
          p.visible = true;
          p.scale.y = S * sLim;
          p.position.y = (S / 2) * sLim;
        }, d);
      }
    }

    this.pronto = this._mobiliar(imediato ? 0 : 0.32, imediato);
  }

  _mobiliar(atraso, imediato = false) {
    const g = this.g;
    const rnd = this.rnd;
    const v = this.idx % 4;
    const decor = this.decoracao;
    const movel = (nome) => this.col.lotes.adiciona(Mv.novo(nome));
    const poe = (o, x, y, z, d, ry) => {
      o.position.set(x, y, z);
      if (ry != null) o.rotation.y = ry;
      g.add(o);
      if (imediato) return Promise.resolve();
      const s0 = o.scale.clone();
      o.visible = false;
      return tween(0.3, E.outBack, (k) => {
        o.visible = true;
        o.scale.copy(s0).multiplyScalar(Math.max(0.001, k));
      }, atraso + d);
    };

    const ps = [];
    if (decor.tapete) ps.push(poe(this.col.lotes.adiciona(Mv.tapete(decor.tapete.w, decor.tapete.d)), DX, 0, decor.tapete.z, 0, decor.tapete.rot));
    ps.push(poe(movel('mesa'), DX, 0, 0.45, 0.04));
    ps.push(poe(movel('torre'), DX + 1.0, 0, 0.3, 0.1));
    this.cadeira = new THREE.Group();
    this.cadeira.add(movel('cadeira'));
    ps.push(poe(this.cadeira, DX, 0, 0.95, 0.16, Math.PI));
    this.monitor = Mv.monitor(1, this.col.lotes);
    ps.push(poe(this.monitor.g, DX, MESA, 0.27, 0.22));
    ps.push(poe(movel('teclado'), DX, MESA, 0.6, 0.26));
    ps.push(poe(this.col.lotes.adiciona(Mv.mouse()), DX + 0.34, MESA, 0.62, 0.28));

    // Enfeites de mesa: livros vão para Lotes; caneca/vasinho pequenos ficam fundidos
    if (v === 0) ps.push(poe(fundeEstatico(Mv.caneca()), DX - 0.45, MESA, 0.62, 0.32));
    else if (v === 1) ps.push(poe(fundeEstatico(Mv.vasinho(rnd)), DX - 0.56, MESA, 0.3, 0.32));
    else if (v === 2) ps.push(poe(fundeEstatico(Mv.caneca(Mv.MATS.creme)), DX + 0.52, MESA, 0.56, 0.32));
    else ps.push(poe(Mv.livros(3, rnd, true, this.col.lotes), DX - 0.55, MESA, 0.32, 0.32, 0.2));

    const naParede = (o, p, d) => {
      const fundo = p.parede === PAREDE.FUNDO;
      return poe(o, fundo ? p.centro : -S, p.y, fundo ? 0 : p.centro, d, fundo ? 0 : Math.PI / 2);
    };
    if (decor.prateleira) {
      const prat = Mv.prateleira(1.25, rnd, decor.prateleira.variante, { incluirGlb: false, lotes: this.col.lotes });
      const glbs = prat.userData.glbs || [];
      for (const item of glbs) {
        const m = movel(item.nome);
        if (item.scale !== 1) m.scale.setScalar(item.scale);
        m.position.set(item.pos[0], item.pos[1], item.pos[2]);
        prat.add(m);
      }
      ps.push(naParede(prat, decor.prateleira, 0.26));
    }
    decor.quadros.forEach((q, i) => ps.push(naParede(Mv.quadro(rnd, q.w, q.h, this.col.lotes), q, 0.3 + i * 0.05)));

    this.brilho = Mv.brilho(0xff9448, 1.9, 1.2);
    this.brilho.position.set(DX, 1.12, 0.006);
    this.brilho.material.opacity = 0;
    this.brilho.visible = false;
    g.add(this.brilho);

    if (decor.luminaria) {
      const lum = Mv.luminariaChao(this.col.lotes);
      this.cupulaMat = lum.userData.cupula || null;
      ps.push(poe(lum, -S + 0.42, 0, 0.42, 0.34));
    } else {
      const pl = movel('planta');
      pl.scale.setScalar(0.8);
      ps.push(poe(pl, -S + 0.5, 0, 0.5, 0.34, rnd() * 6));
    }

    this.letCv = tela(768, 192);
    this.letreiro = new THREE.Mesh(
      GEO_LETREIRO,
      new THREE.MeshBasicMaterial({ map: texCanvas(this.letCv), transparent: true, depthWrite: false, toneMapped: false })
    );
    this.letreiro.position.set(-S / 2, S - LETREIRO.margemTopo, 0.012);
    this.letreiro.visible = false;
    g.add(this.letreiro);

    return Promise.all(ps);
  }

  _nivelAtividadeParaEstado(e, isOrchestrator = false) {
    if (e === 'offline') return 0.0;
    if (['trabalhando', 'em_andamento', 'pensando', 'preparando_resposta', 'corrigindo', 'esperando', 'respondeu', 'terminou'].includes(e)) {
      return 1.0;
    }
    return isOrchestrator ? 0.62 : 0.34;
  }

  atualizarVisual(d) {
    const pal = PALETA[(d.paletteIdx ?? this.idx) % PALETA.length];
    this.pal = pal;
    this._parBaseColor.setHex(d.isOrchestrator ? 0xf7ecd6 : pal.par);
    this._pisoBaseColor.setHex(d.isOrchestrator ? 0xb57a34 : pal.piso);
    const e = !d.online && d.originKind === 'real' ? 'offline' : d.status || 'ocioso';
    this._atividadeAlvo = this._nivelAtividadeParaEstado(e, Boolean(d.isOrchestrator));
    this._ultimoFatorCor = -1;
    const fator = 0.68 + 0.32 * this._atividadeAtual;
    this.mPar.color.copy(this._parBaseColor).multiplyScalar(fator);
    this.mPiso.color.copy(this._pisoBaseColor).multiplyScalar(fator);

    // Letreiro neon na parede com nome curto legível (no Orquestrador central, nome + função)
    const curto = nomeCurtoMapa(d.name);
    const titulo = d.isOrchestrator ? `★ ${curto}` : curto;
    const subtitulo = d.isOrchestrator ? (d.role || 'Orquestrador central').slice(0, 32) : '';
    this._desenhaLetreiro(titulo, d.customAccent || (d.isOrchestrator ? '#ffd166' : pal.neon), subtitulo);

    // Ênfase visual + Trono (distinto da seleção!)
    if (d.isOrchestrator) {
      this.matAura.color.setHex(0xffd166);
      this.matAura.opacity = 0.85;
      this.elevAlvo = 0.24;
    } else if (d.emphasis === 'foco') {
      this.matAura.color.set(d.customAccent || '#f472b6');
      this.matAura.opacity = 0.95;
      this.elevAlvo = 0.16;
    } else if (d.emphasis === 'destaque') {
      this.matAura.color.set(d.customAccent || '#38bdf8');
      this.matAura.opacity = 0.72;
      this.elevAlvo = 0.08;
    } else {
      this.matAura.opacity = 0;
      this.elevAlvo = 0;
    }
    this.aura.visible = this.matAura.opacity > 0.01;

    // Contorno fino dedicado ao quarto selecionado (permanece aceso até trocar seleção ou clicar fora)
    this.matSelectBase.opacity = this.selecionada ? 1 : 0;
    this.selectBaseFrame.visible = Boolean(this.selecionada);

    this.aplicarUpgrades(Array.isArray(d.installedUpgrades) ? d.installedUpgrades : []);
  }

  pulsarRecebimento(corHex = 0x4ade80, duracao = 0.72) {
    this.matPulseBase.color.setHex(corHex);
    this.pulseBaseFrame.visible = true;
    this.pulseState = { t: 0, dur: duracao };
  }

  // Renderiza upgrades visuais do catálogo estritamente dentro das medidas do favo (S = 2.8)
  aplicarUpgrades(itemIds = []) {
    const key = [...itemIds].sort().join(',');
    if (key === this._upgradesKey) return;
    this._upgradesKey = key;

    while (this.grupoUpgrades.children.length > 0) {
      const ch = this.grupoUpgrades.children[0];
      this.grupoUpgrades.remove(ch);
    }
    if (this._cadeiraUpgradeMesh && this._cadeiraUpgradeMesh.parent) {
      this._cadeiraUpgradeMesh.parent.remove(this._cadeiraUpgradeMesh);
      this._cadeiraUpgradeMesh = null;
    }

    const set = new Set(itemIds);

    // 1. Tapete Geométrico (encaixado dentro do piso 2.8 x 2.8)
    if (set.has('tapete-premium')) {
      const tapete = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(1.76, 0.016, 1.38),
        new THREE.MeshStandardMaterial({ color: 0x3b2266, roughness: 0.9 })
      );
      const borda = new THREE.Mesh(
        new THREE.BoxGeometry(1.84, 0.01, 1.46),
        new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.45, metalness: 0.35 })
      );
      borda.position.y = -0.002;
      tapete.add(borda, base);
      tapete.position.set(DX + 0.08, 0.012, 1.48);
      this.grupoUpgrades.add(tapete);
    }

    // 2. PC Estação Pro (monitor secundário vertical + faixa RGB na torre sobre a mesa)
    if (set.has('pc-pro')) {
      const pc = new THREE.Group();
      const haste = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.24, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x222638, roughness: 0.4 })
      );
      haste.position.set(DX - 0.56, MESA + 0.12, 0.28);
      const telaSec = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.48, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x181c2e, roughness: 0.3 })
      );
      telaSec.position.set(DX - 0.56, MESA + 0.34, 0.28);
      telaSec.rotation.y = 0.26;
      const visorSec = new THREE.Mesh(
        new THREE.PlaneGeometry(0.28, 0.43),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      visorSec.position.set(0, 0, 0.017);
      telaSec.add(visorSec);
      const rgbTorre = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, 0.38, 0.025),
        new THREE.MeshBasicMaterial({ color: 0xc084fc })
      );
      rgbTorre.position.set(DX + 0.99, 0.36, 0.47);
      pc.add(haste, telaSec, rgbTorre);
      this.grupoUpgrades.add(pc);
    }

    // 3. Cadeira Ergonômica Pro (encosto executivo acoplado à cadeira)
    if (set.has('cadeira-pro') && this.cadeira) {
      const encosto = new THREE.Group();
      const almofada = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.58, 0.07),
        new THREE.MeshStandardMaterial({ color: 0x4b2b82, roughness: 0.55 })
      );
      almofada.position.set(0, 0.78, -0.22);
      const apoioCab = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.14, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.4, metalness: 0.25 })
      );
      apoioCab.position.set(0, 1.12, -0.21);
      encosto.add(almofada, apoioCab);
      this.cadeira.add(encosto);
      this._cadeiraUpgradeMesh = encosto;
    }

    // 4. Quadro Galeria (moldura dourada na parede interna esquerda)
    if (set.has('quadro-galeria')) {
      const q = new THREE.Group();
      const moldura = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.66, 0.86),
        new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.55, roughness: 0.3 })
      );
      const arte = new THREE.Mesh(
        new THREE.BoxGeometry(0.048, 0.56, 0.76),
        new THREE.MeshStandardMaterial({ color: 0x24164a, roughness: 0.7 })
      );
      const solArte = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.054, 16),
        new THREE.MeshBasicMaterial({ color: 0xf472b6 })
      );
      solArte.rotation.z = Math.PI / 2;
      solArte.position.set(0.002, 0.06, -0.1);
      q.add(moldura, arte, solArte);
      q.position.set(-S + 0.04, 1.66, 1.72);
      this.grupoUpgrades.add(q);
    }

    // 5. Fita LED Ambiente (contida internamente no topo das duas paredes do favo)
    if (set.has('led-perimetral')) {
      const matLed = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
      const ledFundo = new THREE.Mesh(new THREE.BoxGeometry(S - 0.16, 0.045, 0.045), matLed);
      ledFundo.position.set(-S / 2, S - 0.09, 0.03);
      const ledEsq = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, S - 0.16), matLed);
      ledEsq.position.set(-S + 0.03, S - 0.09, S / 2);
      this.grupoUpgrades.add(ledFundo, ledEsq);
    }
  }

  virarParaCameraPor(segundos = 2.0) {
    this.olharCamTimer = Math.max(this.olharCamTimer, segundos);
  }

  setSelecionada(sim) {
    this.selecionada = sim;
    if (this.ocupante) this.atualizarVisual(this.ocupante.data);
  }

  setAtenuada(sim) {
    this.mPar.transparent = sim;
    this.mPar.opacity = sim ? 0.35 : 1;
    this.mPiso.transparent = sim;
    this.mPiso.opacity = sim ? 0.35 : 1;
  }

  _desenhaLetreiro(txt, corNeon, subtitulo = '') {
    const chave = `${txt}|${corNeon}|${subtitulo}`;
    if (chave === this._letChave) return;
    this._letChave = chave;
    const c = this.letCv.getContext('2d');
    const W = 768;
    const H = 192;
    c.clearRect(0, 0, W, H);
    if (!txt) {
      this.letreiro.visible = false;
      return;
    }
    const t = txt.toUpperCase().slice(0, 16);
    let px = subtitulo ? 86 : 112;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const fonte = () => {
      c.font = `800 ${px}px "Avenir Next Condensed", "Segoe UI", Arial, sans-serif`;
    };
    fonte();
    while (c.measureText(t).width > W - 110 && px > 36) {
      px -= 6;
      fonte();
    }

    // Plaquinha escura translúcida arredondada para alto contraste em paredes claras
    const placaW = Math.min(W - 24, Math.max(c.measureText(t).width + 92, subtitulo ? 560 : 320));
    const placaH = subtitulo ? 168 : 138;
    const px0 = (W - placaW) / 2;
    const py0 = (H - placaH) / 2;
    c.fillStyle = 'rgba(18, 12, 38, 0.56)';
    c.beginPath();
    c.roundRect(px0, py0, placaW, placaH, 28);
    c.fill();
    c.strokeStyle = corNeon;
    c.globalAlpha = 0.55;
    c.lineWidth = 4;
    c.stroke();
    c.globalAlpha = 1;

    const yMain = subtitulo ? H * 0.37 : H / 2 + 2;
    c.fillStyle = 'rgba(10, 6, 24, 0.85)';
    for (let i = 4; i >= 1; i--) c.fillText(t, W / 2 + i, yMain + i);
    c.shadowColor = corNeon;
    c.shadowBlur = 16;
    c.fillStyle = corNeon;
    c.fillText(t, W / 2, yMain);
    c.shadowBlur = 0;
    c.fillStyle = 'rgba(255,255,255,.32)';
    c.fillText(t, W / 2, yMain);

    if (subtitulo) {
      c.font = '700 34px "Segoe UI", Arial, sans-serif';
      c.fillStyle = 'rgba(20, 14, 40, 0.72)';
      c.fillText(subtitulo, W / 2 + 2, H * 0.78 + 2);
      c.fillStyle = '#fff5db';
      c.fillText(subtitulo, W / 2, H * 0.78);
    }

    this.letreiro.material.map.needsUpdate = true;
    this.letreiro.visible = true;
  }

  alvoCadeira(e) {
    const c = this.cad;
    this._atividadeAlvo = this._nivelAtividadeParaEstado(e, Boolean(this.ocupante?.data?.isOrchestrator));
    if (e === 'trabalhando' || e === 'em_andamento' || e === 'preparando_resposta' || e === 'corrigindo') {
      c.rotAlvo = Math.PI;
      c.zAlvo = 0.95;
    } else if (e === 'pensando') {
      c.rotAlvo = Math.PI - 0.85;
      c.zAlvo = 1.06;
    } else if (e === 'ocioso') {
      c.rotAlvo = 1.42;
      c.zAlvo = 1.18;
    } else if (e === 'offline') {
      c.rotAlvo = Math.PI;
      c.zAlvo = 1.02;
    } else {
      c.rotAlvo = 0.78;
      c.zAlvo = 1.22;
    }
  }

  limpar() {
    this.ocupante = null;
    this._desenhaLetreiro('', '#fff');
    if (this.monitor) this.monitor.setModo('off');
    this.alvoCadeira('trabalhando');
    this.elevAlvo = 0;
    this.aplicarUpgrades([]);
  }

  setBasePos(vec3) {
    if (!vec3) return;
    if (this.basePos.distanceToSquared(vec3) < 0.0001) return;
    this.basePos.copy(vec3);
    this.g.position.set(this.basePos.x, this.basePos.y + this.elevAtual, this.basePos.z);
  }

  destruir() {
    if (this.g.parent) this.g.parent.remove(this.g);
  }

  update(dt) {
    this.t += dt;
    if (!this.cadeira) return;
    const c = this.cad;
    let rotDestino = c.rotAlvo;
    let zDestino = c.zAlvo;
    if (this.olharCamTimer > 0) {
      this.olharCamTimer = Math.max(0, this.olharCamTimer - dt);
      rotDestino = 0.78; // vira de frente para a câmera isométrica
      zDestino = 1.2;
    }
    c.rot = amortAng(c.rot, rotDestino, 6.5, dt);
    c.z = amort(c.z, zDestino, 6, dt);
    this.cadeira.rotation.y = c.rot;
    this.cadeira.position.z = c.z;
    this.monitor.update(dt);

    // Contraste vivo entre quarto acordado, em repouso e desconectado
    this._atividadeAtual = amort(this._atividadeAtual, this._atividadeAlvo, 4.2, dt);
    const fatorCor = 0.68 + 0.32 * this._atividadeAtual;
    if (Math.abs(fatorCor - this._ultimoFatorCor) > 0.004) {
      this._ultimoFatorCor = fatorCor;
      this.mPar.color.copy(this._parBaseColor).multiplyScalar(fatorCor);
      this.mPiso.color.copy(this._pisoBaseColor).multiplyScalar(fatorCor);
    }
    if (this.cupulaMat) {
      this.cupulaMat.emissiveIntensity = 0.08 + 1.25 * this._atividadeAtual;
    }

    const alvoLuz = this._atividadeAtual > 0.7 ? 1.0 : this._atividadeAtual > 0.2 ? 0.14 : 0;
    this.luzK = amort(this.luzK, alvoLuz, 4, dt);
    const opBrilho = this.luzK * 0.78;
    this.brilho.material.opacity = opBrilho;
    this.brilho.visible = opBrilho > 0.02;

    this.elevAtual = amort(this.elevAtual, this.elevAlvo, 5, dt);
    const pulso = this.idx === 0 && !this.col.reducedMotion ? Math.sin(this.t * 2.1) * 0.03 : 0;
    this.g.position.y = this.basePos.y + this.elevAtual + pulso;

    if (this.pulseState) {
      this.pulseState.t += dt;
      const k = Math.min(1, this.pulseState.t / this.pulseState.dur);
      const env = Math.sin(k * Math.PI);
      this.matPulseBase.opacity = env * 0.95;
      this.pulseBaseFrame.visible = env > 0.01;
      const sc = this.col.reducedMotion ? 1 : 1 + env * 0.045;
      this.pulseBaseFrame.scale.set(sc, 1, sc);
      if (k >= 1) {
        this.pulseState = null;
        this.matPulseBase.opacity = 0;
        this.pulseBaseFrame.visible = false;
        this.pulseBaseFrame.scale.set(1, 1, 1);
      }
    }
  }
}
