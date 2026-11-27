// O robozinho da Colmeia Office: partes rígidas animadas por poses-alvo amortecidas,
// coroa dourada transferível do orquestrador, estados reais (cochilo Zz, trabalho, pensamento,
// preparando resposta, respondeu, aguardando, desconectado) e reação interativa ao clique.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PAL, amort, clamp } from './util.js';

let MAT;
function mats() {
  if (MAT) return MAT;
  MAT = {
    creme: new THREE.MeshPhysicalMaterial({ color: 0xf5ecdf, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.45 }),
    junta: new THREE.MeshStandardMaterial({ color: 0xb9afa3, roughness: 0.6 }),
    terracota: new THREE.MeshPhysicalMaterial({ color: PAL.terracota, roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.5 }),
    // Material branco neutro usado com instanceColor nos lotes (todos os robôs compartilham 1 shader + 1 draw call por peça!)
    acentoInst: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.5 }),
    visor: new THREE.MeshPhysicalMaterial({ color: 0x15141b, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 }),
    ouro: new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.78, roughness: 0.22, emissive: 0x5c3e08, emissiveIntensity: 0.35 }),
    gema: new THREE.MeshStandardMaterial({ color: 0xf472b6, metalness: 0.2, roughness: 0.2, emissive: 0xd946ef, emissiveIntensity: 0.45 }),
  };
  return MAT;
}

function fundirPartes(partes) {
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const geos = partes.map(({ geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    pos.set(p[0], p[1], p[2]);
    euler.set(r[0], r[1], r[2]);
    q.setFromEuler(euler);
    scl.set(s[0], s[1], s[2]);
    m4.compose(pos, q, scl);
    g.applyMatrix4(m4);
    g.clearGroups();
    return g;
  });
  const merged = mergeGeometries(geos);
  for (const g of geos) g.dispose();
  return merged;
}

const _olhoBase = new THREE.SphereGeometry(0.026, 12, 8);
const _sorrisoBase = new THREE.TorusGeometry(0.024, 0.0075, 6, 12, Math.PI);
const _orelhaBase = new THREE.CylinderGeometry(0.062, 0.062, 0.034, 16);
const _coroaAro = new THREE.CylinderGeometry(0.118, 0.104, 0.055, 16, 1, true);
const _coroaBase = new THREE.TorusGeometry(0.108, 0.014, 8, 20);
const _coroaPonta = new THREE.ConeGeometry(0.026, 0.072, 6);
const _coroaGema = new THREE.SphereGeometry(0.015, 8, 8);

const _coroaOuroPartes = [
  { geo: _coroaAro, p: [0, 0.025, 0] },
  { geo: _coroaBase, r: [Math.PI / 2, 0, 0] },
];
const _coroaGemaPartes = [];
for (let i = 0; i < 5; i++) {
  const ang = (i / 5) * Math.PI * 2;
  _coroaOuroPartes.push({ geo: _coroaPonta, p: [Math.cos(ang) * 0.108, 0.082, Math.sin(ang) * 0.108] });
  _coroaGemaPartes.push({ geo: _coroaGema, p: [Math.cos(ang) * 0.118, 0.032, Math.sin(ang) * 0.118] });
}

const G = {
  hitbox: new THREE.CylinderGeometry(0.28, 0.28, 0.96, 10),
  tronco: new THREE.CapsuleGeometry(0.125, 0.15, 6, 16),
  colar: new THREE.TorusGeometry(0.098, 0.03, 8, 20),
  cabeca: new RoundedBoxGeometry(0.37, 0.28, 0.31, 5, 0.125),
  visor: new RoundedBoxGeometry(0.285, 0.165, 0.08, 4, 0.07),
  olhosPar: fundirPartes([
    { geo: _olhoBase, p: [-0.062, 0, 0], s: [0.82, 1.25, 0.3] },
    { geo: _olhoBase, p: [0.062, 0, 0], s: [0.82, 1.25, 0.3] },
  ]),
  sorrisosPar: fundirPartes([
    { geo: _sorrisoBase, p: [-0.062, -0.008, 0] },
    { geo: _sorrisoBase, p: [0.062, -0.008, 0] },
  ]),
  orelhasPar: fundirPartes([
    { geo: _orelhaBase, p: [-0.187, 0.15, 0], r: [0, 0, Math.PI / 2] },
    { geo: _orelhaBase, p: [0.187, 0.15, 0], r: [0, 0, Math.PI / 2] },
  ]),
  haste: new THREE.CylinderGeometry(0.007, 0.007, 0.09, 6),
  bola: new THREE.SphereGeometry(0.03, 12, 8),
  braco: new THREE.CapsuleGeometry(0.034, 0.085, 4, 8),
  ante: new THREE.CapsuleGeometry(0.032, 0.075, 4, 8),
  mao: new THREE.SphereGeometry(0.048, 12, 8),
  coxa: new THREE.CapsuleGeometry(0.044, 0.075, 4, 8),
  canela: new THREE.CapsuleGeometry(0.04, 0.06, 4, 8),
  pe: new RoundedBoxGeometry(0.1, 0.06, 0.15, 3, 0.028),
  ombro: new THREE.SphereGeometry(0.042, 8, 6),
  luz: new THREE.CapsuleGeometry(0.013, 0.04, 4, 8),
  coroaOuro: fundirPartes(_coroaOuroPartes),
  coroaGemas: fundirPartes(_coroaGemaPartes),
};
_olhoBase.dispose();
_sorrisoBase.dispose();
_orelhaBase.dispose();
_coroaAro.dispose();
_coroaBase.dispose();
_coroaPonta.dispose();
_coroaGema.dispose();

const HITBOX_MAT = new THREE.MeshBasicMaterial({ visible: false });

const SENT = { qE: -1.5, jE: 1.42, qD: -1.5, jD: 1.42 };
const POSES = {
  parado:              { inc: 0,    cab: [0, 0, 0],        omE: [0.06, -0.1],   ctE: -0.18, omD: [0.06, 0.1],   ctD: -0.18, qE: 0, jE: 0, qD: 0, jD: 0 },
  andando:             { inc: 0.07, cab: [0, 0, 0],        omE: [0, -0.1],      ctE: -0.35, omD: [0, 0.1],      ctD: -0.35, qE: 0, jE: 0, qD: 0, jD: 0 },
  trabalhando:         { inc: 0.1,  cab: [0.08, 0, 0],     omE: [-1.12, 0.2],   ctE: -0.58, omD: [-1.12, -0.2], ctD: -0.58, ...SENT },
  em_andamento:        { inc: 0.1,  cab: [0.08, 0, 0],     omE: [-1.1, 0.18],   ctE: -0.56, omD: [-1.1, -0.18], ctD: -0.56, ...SENT },
  preparando_resposta: { inc: 0.12, cab: [0.05, 0, 0],     omE: [-1.18, 0.22],  ctE: -0.66, omD: [-1.18, -0.22], ctD: -0.66, ...SENT },
  pensando:            { inc: -0.04, cab: [-0.22, 0.25, 0.2], omE: [-0.5, -0.05], ctE: -0.9, omD: [-0.95, -0.38], ctD: -2.05, ...SENT },
  esperando:           { inc: -0.02, cab: [-0.1, 0, -0.1], omE: [-0.45, -0.05], ctE: -0.8,  omD: [-2.85, 0.28], ctD: -0.25, ...SENT },
  // Em repouso: cochilo suave, cabeça levemente inclinada e relaxada
  ocioso:              { inc: -0.16, cab: [0.34, 0.06, 0.16], omE: [-0.32, -0.1], ctE: -0.62, omD: [-0.32, 0.1], ctD: -0.62, qE: -1.42, jE: 1.25, qD: -1.42, jD: 1.25 },
  // Desconectado: postura neutra rígida/apagada — NUNCA parece cochilando!
  offline:             { inc: 0.0,  cab: [0.02, 0, 0],     omE: [-0.2, -0.08],  ctE: -0.45, omD: [-0.2, 0.08],  ctD: -0.45, ...SENT },
  respondeu:           { inc: -0.04, cab: [-0.12, 0, 0],   omE: [-1.45, -0.35], ctE: -0.5,  omD: [-2.55, 0.35], ctD: -0.3,  ...SENT },
  terminou:            { inc: -0.06, cab: [-0.2, 0, 0],    omE: [-2.7, -0.5],   ctE: -0.2,  omD: [-2.7, 0.5],   ctD: -0.2,  ...SENT },
  corrigindo:          { inc: 0.14, cab: [0.06, -0.12, 0.06], omE: [-1.18, 0.22], ctE: -0.64, omD: [-1.18, -0.22], ctD: -0.64, ...SENT },
  sentado:             { inc: 0,    cab: [0, 0, 0],        omE: [-0.4, -0.05],  ctE: -0.7,  omD: [-0.4, 0.05],  ctD: -0.7,  ...SENT },
};

const OMBROS = ['omE', 'omD'];
const ANGULOS = ['ctE', 'ctD', 'qE', 'jE', 'qD', 'jD'];
const CORES_LUZ = {
  trabalhando: 0x38bdf8,
  em_andamento: 0x38bdf8,
  preparando_resposta: 0xa78bfa,
  pensando: 0xffc45e,
  esperando: 0xf472b6,
  ocioso: 0x9a9088,
  respondeu: 0x4ade80,
  terminou: 0x62e08a,
  corrigindo: 0x38bdf8,
  offline: 0x3b4256,
  andando: 0xff8a52,
  parado: 0xff8a52,
  sentado: 0xff8a52,
};

function criarCoroa(m) {
  const coroa = new THREE.Group();
  const ouro = new THREE.Mesh(G.coroaOuro, m.ouro);
  ouro.castShadow = true;
  const gemas = new THREE.Mesh(G.coroaGemas, m.gema);
  coroa.add(ouro, gemas);
  coroa.visible = false;
  return coroa;
}

export class Robo {
  constructor(escala = 1, { lotes = null } = {}) {
    const m = mats();
    const g = (this.g = new THREE.Group());
    g.scale.setScalar(escala);
    this.escala = escala;
    this.corEquipe = new THREE.Color(PAL.terracota);
    this.mAcento = lotes ? null : m.terracota.clone();

    const malha = (geo, mt, p, { acento = false, sombra = true, pos = null, rot = null, scl = null } = {}) => {
      const matFinal = acento ? (lotes ? m.acentoInst : this.mAcento) : mt;
      const o = new THREE.Mesh(geo, matFinal);
      o.castShadow = sombra;
      o.receiveShadow = true;
      if (pos) o.position.set(pos[0], pos[1], pos[2]);
      if (rot) o.rotation.set(rot[0], rot[1], rot[2]);
      if (scl) o.scale.set(scl[0], scl[1], scl[2]);
      if (acento && lotes) o.userData.instanceColor = this.corEquipe;
      const node = lotes ? lotes.adiciona(o) : o;
      if (p) p.add(node);
      return node;
    };

    // Hitbox dedicada para clique direto no robô (separada da hitbox da sala)
    this.hitbox = new THREE.Mesh(G.hitbox, HITBOX_MAT);
    this.hitbox.position.set(0, 0.48, 0);
    g.add(this.hitbox);

    // Corpo: origem no quadril
    const corpo = (this.corpo = new THREE.Group());
    corpo.position.y = 0.33;
    g.add(corpo);
    malha(G.tronco, m.creme, corpo, { pos: [0, 0.2, 0], scl: [1.05, 1, 0.88] });
    malha(G.colar, null, corpo, { acento: true, sombra: false, pos: [0, 0.385, 0], rot: [Math.PI / 2, 0, 0], scl: [1, 0.9, 0.75] });
    this.mLuz = new THREE.MeshBasicMaterial({ color: 0xff8a52 });
    const luz = new THREE.Mesh(G.luz, this.mLuz);
    luz.rotation.z = Math.PI / 2;
    luz.position.set(0, 0.23, 0.113);
    corpo.add(luz);

    const pesc = (this.pesc = new THREE.Group());
    pesc.position.y = 0.405;
    corpo.add(pesc);
    malha(G.cabeca, m.creme, pesc, { pos: [0, 0.155, 0] });
    malha(G.visor, m.visor, pesc, { sombra: false, pos: [0, 0.15, 0.123] });

    this.mOlho = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.25, 0.75) });
    this.olhos = new THREE.Group();
    this.olhos.position.set(0, 0.152, 0.166);
    pesc.add(this.olhos);
    this.olhoMesh = new THREE.Mesh(G.olhosPar, this.mOlho);
    this.olhos.add(this.olhoMesh);
    this.sorrisoMesh = new THREE.Mesh(G.sorrisosPar, this.mOlho);
    this.sorrisoMesh.visible = false;
    this.olhos.add(this.sorrisoMesh);

    malha(G.orelhasPar, null, pesc, { acento: true, sombra: false });

    this.antena = new THREE.Group();
    this.antena.position.set(0.07, 0.29, 0);
    pesc.add(this.antena);
    malha(G.haste, m.junta, this.antena, { sombra: false, pos: [0, 0.045, 0] });
    malha(G.bola, null, this.antena, { acento: true, sombra: false, pos: [0, 0.1, 0] });

    // Coroa dourada do Orquestrador (montada no topo da cabeça)
    this.coroa = criarCoroa(m);
    this.coroa.position.set(-0.02, 0.295, 0.01);
    pesc.add(this.coroa);
    this._temCoroa = false;
    this._coroaPop = 0;

    // Braços
    const braco = (s) => {
      const om = new THREE.Group();
      om.position.set(s * 0.162, 0.31, 0);
      corpo.add(om);
      malha(G.ombro, m.junta, om, { sombra: false });
      malha(G.braco, m.creme, om, { pos: [0, -0.07, 0] });
      const ct = new THREE.Group();
      ct.position.y = -0.14;
      om.add(ct);
      malha(G.ante, m.creme, ct, { pos: [0, -0.065, 0] });
      const mao = new THREE.Group();
      mao.position.y = -0.15;
      ct.add(mao);
      malha(G.mao, null, mao, { acento: true, sombra: false, scl: [1, 0.9, 1] });
      return { om, ct, mao };
    };
    this.bE = braco(-1);
    this.bD = braco(1);

    // Pernas
    const perna = (s) => {
      const q = new THREE.Group();
      q.position.set(s * 0.068, 0.02, 0);
      corpo.add(q);
      malha(G.coxa, m.creme, q, { pos: [0, -0.07, 0] });
      const j = new THREE.Group();
      j.position.y = -0.15;
      q.add(j);
      malha(G.canela, m.creme, j, { pos: [0, -0.06, 0] });
      malha(G.pe, null, j, { acento: true, sombra: false, pos: [0, -0.15, 0.028] });
      return { q, j };
    };
    this.pE = perna(-1);
    this.pD = perna(1);

    this.estado = 'parado';
    this.t = Math.random() * 20;
    this.fase = 0;
    this.vel = 0;
    this.p = JSON.parse(JSON.stringify(POSES.parado));
    this.alturaCorpo = 0.33;
    this.altura = 0.33;
    this.pisca = 2 + Math.random() * 3;
    this.olhoY = 1;
    this.festa = 0;
    this.antV = 0;
    this.antA = 0;
    this.reacao = null; // { tipo, t, dur, reduced }
    this.reducedMotion = false;
  }

  setCorEquipe(corHex) {
    if (!corHex) return;
    this.corEquipe.setHex(corHex);
    if (this.mAcento) this.mAcento.color.setHex(corHex);
  }

  setCoroa(sim) {
    const next = Boolean(sim);
    if (next === this._temCoroa) return;
    this._temCoroa = next;
    this.coroa.visible = next;
    if (next) {
      this._coroaPop = 1;
      this.antV += 5;
    }
  }

  setEstado(e) {
    if (e === this.estado) return;
    this.estado = e;
    this.festa = e === 'terminou' || e === 'respondeu' ? 0 : this.festa;
    const cor = CORES_LUZ[e] || 0xff8a52;
    this.mLuz.color.set(cor).multiplyScalar(e === 'offline' ? 0.5 : 1.45);
    if (e === 'offline') {
      this.mOlho.color.setRGB(0.28, 0.32, 0.42);
    } else {
      this.mOlho.color.setRGB(1.7, 1.25, 0.75);
    }
    if (!this.reducedMotion && e !== 'offline') this.antV += 3;
  }

  // Reação interativa ao clicar no robô (ou acionar na prévia 3D)
  reagir(tipoOuEstado = null, reducedMotion = false) {
    const base = tipoOuEstado || this.estado || 'ocioso';
    let tipo = 'aceno';
    if (base === 'celebrar' || base === 'respondeu' || base === 'terminou') tipo = 'celebrar';
    else if (base === 'pensando') tipo = 'reflexivo';
    else if (base === 'esperando') tipo = 'atencao';
    else if (base === 'offline') tipo = 'offline';
    else if (base === 'trabalhando' || base === 'em_andamento' || base === 'preparando_resposta' || base === 'corrigindo') tipo = 'saudacao_trabalho';
    else tipo = 'aceno';

    this.reacao = {
      tipo,
      t: 0,
      dur: reducedMotion ? 0.7 : 1.75,
      reduced: Boolean(reducedMotion),
    };
    if (!reducedMotion && tipo !== 'offline') this.antV += 6;
  }

  update(dt) {
    const t = (this.t += dt);
    const e = this.estado;
    const P = POSES[e] || POSES.parado;
    const p = this.p;
    const k = e === 'andando' ? 14 : 7;

    p.inc = amort(p.inc, P.inc, k, dt);
    for (let i = 0; i < 3; i++) p.cab[i] = amort(p.cab[i], P.cab[i], k, dt);
    for (const n of OMBROS) {
      p[n][0] = amort(p[n][0], P[n][0], k, dt);
      p[n][1] = amort(p[n][1], P[n][1], k, dt);
    }
    for (const n of ANGULOS) p[n] = amort(p[n], P[n], k, dt);

    let inc = p.inc;
    let cx = p.cab[0];
    let cy = p.cab[1];
    let cz = p.cab[2];
    let oEx = p.omE[0];
    let oEz = p.omE[1];
    let cE = p.ctE;
    let oDx = p.omD[0];
    let oDz = p.omD[1];
    let cD = p.ctD;
    let qE = p.qE;
    let jE = p.jE;
    let qD = p.qD;
    let jD = p.jD;
    let dy = 0;
    let feliz = false;
    let abre = 1;
    let olharX = 0;
    let olharY = 0;
    const red = this.reducedMotion;
    const amp = red ? 0.18 : 1;

    // Respiração: presente em repouso/estados ativos, NUNCA em offline!
    const resp = e === 'offline' ? 0 : Math.sin(t * (e === 'ocioso' ? 1.3 : 1.7)) * (e === 'ocioso' ? 0.01 : 0.006) * amp;

    if (e === 'andando') {
      this.fase += dt * this.vel * 7.2;
      const s = Math.sin(this.fase);
      const c = Math.cos(this.fase);
      qE += s * 0.62 * amp;
      qD -= s * 0.62 * amp;
      jE += Math.max(0, c) * 0.75 * amp;
      jD += Math.max(0, -c) * 0.75 * amp;
      oEx += -s * 0.55 * amp;
      oDx += s * 0.55 * amp;
      dy = Math.abs(c) * 0.018 * amp;
      cz += s * 0.03 * amp;
      inc += 0.02;
    } else if (e === 'trabalhando' || e === 'em_andamento' || e === 'corrigindo' || e === 'preparando_resposta') {
      const mult = e === 'preparando_resposta' ? 1.35 : e === 'corrigindo' ? 1.2 : 1;
      const r1 = Math.sin(t * 16 * mult) * Math.sin(t * 2.3 + 1) * amp;
      const r2 = Math.sin(t * 14.5 * mult + 2) * Math.cos(t * 1.9) * amp;
      cE += r1 * 0.11 - 0.02;
      cD += r2 * 0.11 - 0.02;
      oEx += r1 * 0.03;
      oDx += r2 * 0.03;
      oEz += Math.sin(t * 0.9) * 0.05 * amp;
      oDz += Math.sin(t * 1.1 + 1) * 0.05 * amp;
      cx += Math.sin(t * 2.1) * 0.025 * amp;
      cy += Math.sin(t * 0.45) * 0.14 * Math.sin(t * 0.13) * amp;
      olharX = Math.sin(t * 0.9 * mult) * 0.25 * amp;
    } else if (e === 'pensando') {
      cz += Math.sin(t * 0.8) * 0.05 * amp;
      cx += Math.sin(t * 0.55) * 0.04 * amp;
      oDz += Math.sin(t * 1.3) * 0.02 * amp;
      cD += Math.sin(t * 2.6) * 0.04 * amp;
      olharX = 0.45;
      olharY = 0.5;
    } else if (e === 'esperando') {
      oDz += Math.sin(t * 5.0) * 0.24 * amp;
      cD += Math.sin(t * 5.0 + 0.8) * 0.1 * amp;
      cz += Math.sin(t * 2.4) * 0.04 * amp;
      dy = Math.max(0, Math.sin(t * 2.4)) * 0.01 * amp;
      abre = 1.15;
    } else if (e === 'ocioso') {
      // Em repouso: cochilo calmo com leve balanço da cabeça e olhos semicerrados
      cx += Math.sin(t * 1.3) * 0.045 * amp;
      cz += Math.cos(t * 0.9) * 0.03 * amp;
      inc += Math.sin(t * 1.3) * 0.018 * amp;
      abre = 0.16;
    } else if (e === 'offline') {
      // Desconectado: estático, alerta neutro e olhos desligados (nunca cochilando!)
      abre = 0.42;
    } else if (e === 'respondeu') {
      this.festa += dt;
      const f = clamp(1 - (this.festa - 3.5) / 1.5, 0.25, 1);
      oDz += Math.sin(t * 6.5) * 0.25 * f * amp;
      dy = Math.max(0, Math.sin(t * 5)) * 0.022 * f * amp;
      feliz = true;
    } else if (e === 'terminou') {
      this.festa += dt;
      const f = clamp(1 - (this.festa - 5) / 1.5, 0.25, 1);
      const pulo = Math.abs(Math.sin(t * 6.2)) * f * amp;
      dy = pulo * 0.055;
      oEz += Math.sin(t * 6.2) * 0.2 * f * amp;
      oDz -= Math.sin(t * 6.2) * 0.2 * f * amp;
      feliz = true;
    } else {
      cy += Math.sin(t * 0.5) * 0.05 * amp;
    }

    // Sobreposição da reação interativa ao clique no robô
    if (this.reacao) {
      this.reacao.t += dt;
      const r = this.reacao;
      const u = clamp(r.t / r.dur, 0, 1);
      const env = Math.sin(u * Math.PI); // entrada e saída suaves
      const rAmp = r.reduced ? 0.32 : 1;

      if (r.tipo === 'offline') {
        cz += Math.sin(u * Math.PI * 3) * 0.12 * env * rAmp;
      } else if (r.tipo === 'celebrar') {
        cx = amort(cx, -0.18, 12, dt);
        oEx = -2.65 * env + oEx * (1 - env);
        oDx = -2.65 * env + oDx * (1 - env);
        oEz -= 0.35 * env * rAmp;
        oDz += 0.35 * env * rAmp;
        dy += Math.abs(Math.sin(u * Math.PI * 3)) * 0.065 * rAmp;
        feliz = true;
        abre = 1.1;
      } else if (r.tipo === 'reflexivo') {
        cx = -0.15 * env + cx * (1 - env);
        cz += 0.18 * env * rAmp;
        oDx = -2.1 * env + oDx * (1 - env);
        oDz += Math.sin(u * Math.PI * 4) * 0.22 * env * rAmp;
        abre = 1.05;
      } else if (r.tipo === 'atencao') {
        oEx = -2.6 * env + oEx * (1 - env);
        oDx = -2.6 * env + oDx * (1 - env);
        oEz += Math.sin(u * Math.PI * 5) * 0.28 * env * rAmp;
        oDz -= Math.sin(u * Math.PI * 5) * 0.28 * env * rAmp;
        dy += Math.abs(Math.sin(u * Math.PI * 2)) * 0.04 * rAmp;
        feliz = true;
      } else {
        // aceno simpático (ocioso acorda para cumprimentar, trabalhando pausa e acena)
        cx = -0.06 * env + cx * (1 - env);
        cz = Math.sin(u * Math.PI * 2) * 0.1 * env * rAmp;
        oDx = -2.75 * env + oDx * (1 - env);
        cD = -0.35 * env + cD * (1 - env);
        oDz += (0.28 + Math.sin(u * Math.PI * 6) * 0.32 * rAmp) * env;
        dy += Math.max(0, Math.sin(u * Math.PI * 2)) * 0.025 * rAmp;
        feliz = true;
        abre = 1.12;
      }

      if (u >= 1) this.reacao = null;
    }

    this.corpo.position.y = this.altura + dy + resp;
    this.corpo.rotation.x = inc;
    this.pesc.rotation.set(cx, cy, cz);
    this.bE.om.rotation.set(oEx, 0, oEz);
    this.bE.ct.rotation.x = cE;
    this.bD.om.rotation.set(oDx, 0, oDz);
    this.bD.ct.rotation.x = cD;
    this.pE.q.rotation.x = qE;
    this.pE.j.rotation.x = jE;
    this.pD.q.rotation.x = qD;
    this.pD.j.rotation.x = jD;

    // Animação suave da coroa dourada ao transferir
    if (this._temCoroa) {
      if (this._coroaPop > 0) {
        this._coroaPop = Math.max(0, this._coroaPop - dt * 2.5);
        const s = 1 + Math.sin(this._coroaPop * Math.PI) * 0.28;
        this.coroa.scale.setScalar(s);
      } else {
        this.coroa.scale.setScalar(1);
      }
      this.coroa.position.y = 0.295 + (red ? 0 : Math.sin(t * 2.4) * 0.008);
    }

    // Antena com molinha
    if (e === 'offline') {
      this.antA = amort(this.antA, 0, 8, dt);
      this.antV = 0;
    } else {
      this.antV +=
        (-this.antA * 60 - this.antV * 5) * dt +
        (e === 'andando' ? Math.cos(this.fase) * dt * 14 * amp : 0) +
        (e === 'terminou' || e === 'respondeu' ? Math.sin(t * 6.2) * dt * 16 * amp : 0);
      this.antA += this.antV * dt;
    }
    this.antena.rotation.z = clamp(this.antA, -0.6, 0.6) - 0.12;

    // Olhos
    let fecha = 1;
    if (e !== 'offline' && e !== 'ocioso') {
      this.pisca -= dt;
      if (this.pisca < 0) {
        fecha = Math.abs(this.pisca + 0.07) / 0.07;
        if (this.pisca < -0.14) this.pisca = 1.8 + Math.random() * 3.5;
      }
    }
    this.olhoY = amort(this.olhoY, abre * Math.min(1, fecha), 24, dt);
    this.olhoMesh.visible = !feliz;
    this.sorrisoMesh.visible = feliz;
    this.olhoMesh.scale.y = Math.max(0.08, this.olhoY);
    this.olhos.position.x = amort(this.olhos.position.x, olharX * 0.022, 6, dt);
    this.olhos.position.y = amort(this.olhos.position.y, 0.152 + olharY * 0.02, 6, dt);
  }
}

export const ALT_EM_PE = 0.33;
