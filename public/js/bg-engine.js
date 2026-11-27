// Motor leve de Background Animado para a Colmeia Office
// 7 modos animados + 6 paletas de tema + parallax suave + pausa automática com aba oculta.

export const BG_THEMES = {
  grafite: {
    label: 'Estúdio Grafite',
    stops: ['#0d0f14', '#12161f', '#171c26'],
    orbs: ['rgba(234,179,8,0.11)', 'rgba(148,163,184,0.10)', 'rgba(56,189,248,0.09)', 'rgba(255,255,255,0.05)'],
    line: 'rgba(148,163,184,0.13)',
    particle: '#cbd5e1',
  },
  obsidiana: {
    label: 'Obsidiana',
    stops: ['#090b10', '#0e121b', '#141a26'],
    orbs: ['rgba(56,189,248,0.14)', 'rgba(148,163,184,0.10)', 'rgba(16,185,129,0.09)', 'rgba(234,179,8,0.09)'],
    line: 'rgba(100,116,139,0.15)',
    particle: '#cbd5e1',
  },
  noite: {
    label: 'Noite Azul',
    stops: ['#080d18', '#0e1628', '#152038'],
    orbs: ['rgba(59,130,246,0.18)', 'rgba(56,189,248,0.13)', 'rgba(148,163,184,0.10)', 'rgba(234,179,8,0.09)'],
    line: 'rgba(96,165,250,0.14)',
    particle: '#dbeafe',
  },
  ambar: {
    label: 'Areia Escura',
    stops: ['#120f0c', '#1a1511', '#231c16'],
    orbs: ['rgba(234,179,8,0.14)', 'rgba(217,119,6,0.11)', 'rgba(168,162,158,0.08)', 'rgba(251,191,36,0.08)'],
    line: 'rgba(214,211,209,0.12)',
    particle: '#f5f5f4',
  },
  roxo: {
    label: 'Ametista',
    stops: ['#0f0d1c', '#17132c', '#221b40'],
    orbs: ['rgba(168,85,247,0.18)', 'rgba(99,102,241,0.14)', 'rgba(234,179,8,0.11)', 'rgba(56,189,248,0.11)'],
    line: 'rgba(167,139,250,0.14)',
    particle: '#e9d5ff',
  },
  'roxo-suave': {
    label: 'Lavanda Escura',
    stops: ['#141226', '#1d1936', '#28224a'],
    orbs: ['rgba(192,132,252,0.16)', 'rgba(148,163,184,0.12)', 'rgba(56,189,248,0.11)', 'rgba(234,179,8,0.10)'],
    line: 'rgba(196,181,253,0.14)',
    particle: '#ede9fe',
  },
};

export const BG_MODES = [
  { id: 'aurora', label: 'Aurora Cósmica' },
  { id: 'hexgrid', label: 'Colmeia Viva' },
  { id: 'starfield', label: 'Campo Estelar' },
  { id: 'cybergrid', label: 'Grade Tática' },
  { id: 'waves', label: 'Ondas de Fluxo' },
  { id: 'mesh', label: 'Gradiente Líquido' },
  { id: 'static', label: 'Estático Puro' },
];

export class BackgroundEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.theme = 'roxo';
    this.mode = 'aurora';
    this.speed = 1.0;
    this.intensity = 0.72;
    this.mouseParallax = true;
    this.reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.perfProfile = 'balanceado';

    this.w = 1;
    this.h = 1;
    this.t = 0;
    this.mx = 0.5;
    this.my = 0.5;
    this.tmx = 0.5;
    this.tmy = 0.5;
    this._lastTs = 0;
    this._raf = 0;
    this._dirtyStatic = true;
    this._running = false;

    // Estrelas pré-alocadas (zero GC por frame)
    this.stars = Array.from({ length: 95 }, (_, i) => ({
      x: ((i * 73.13) % 100) / 100,
      y: ((i * 41.77) % 100) / 100,
      z: 0.25 + ((i * 19.3) % 100) / 130,
      r: 0.7 + (i % 4) * 0.45,
      tw: (i * 1.7) % (Math.PI * 2),
    }));

    this._onResize = () => this.resize();
    this._onMove = (e) => {
      if (!this.mouseParallax) return;
      this.tmx = e.clientX / Math.max(1, innerWidth);
      this.tmy = e.clientY / Math.max(1, innerHeight);
    };
    addEventListener('resize', this._onResize, { passive: true });
    addEventListener('pointermove', this._onMove, { passive: true });
    this.resize();
  }

  setConfig(cfg = {}) {
    let changed = false;
    if (cfg.theme && BG_THEMES[cfg.theme] && cfg.theme !== this.theme) {
      this.theme = cfg.theme;
      changed = true;
    }
    if (cfg.mode && cfg.mode !== this.mode) {
      this.mode = cfg.mode;
      changed = true;
    }
    if (typeof cfg.speed === 'number') this.speed = Math.max(0.1, Math.min(2.5, cfg.speed));
    if (typeof cfg.intensity === 'number') {
      this.intensity = Math.max(0.1, Math.min(1.0, cfg.intensity));
      changed = true;
    }
    if (typeof cfg.mouseParallax === 'boolean') this.mouseParallax = cfg.mouseParallax;
    if (typeof cfg.reducedMotion === 'boolean') {
      this.reducedMotion = cfg.reducedMotion;
      changed = true;
    }
    if (cfg.perfProfile) this.perfProfile = cfg.perfProfile;
    if (changed) {
      this._dirtyStatic = true;
      this._drawFrame(0);
    }
  }

  resize() {
    // Escala leve (0.75x em eco/max_fps, 1.0x nos demais) para background ultra-suave com mínimo custo GPU
    const scale = this.perfProfile === 'eco' || this.perfProfile === 'max_fps' ? 0.75 : 1;
    this.w = Math.max(320, Math.round(innerWidth * scale));
    this.h = Math.max(240, Math.round(innerHeight * scale));
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this._dirtyStatic = true;
    this._drawFrame(0);
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._lastTs = performance.now();
    const tick = (ts) => {
      if (!this._running) return;
      this._raf = requestAnimationFrame(tick);
      if (document.hidden) {
        this._lastTs = ts;
        return;
      }
      const isStatic = this.mode === 'static' || this.reducedMotion;
      if (isStatic) {
        if (this._dirtyStatic) {
          this._drawFrame(0);
          this._dirtyStatic = false;
        }
        this._lastTs = ts;
        return;
      }
      const minStep = this.perfProfile === 'eco' ? 50 : this.perfProfile === 'max_fps' ? 33 : 24;
      const elapsed = ts - this._lastTs;
      if (elapsed < minStep) return;
      this._lastTs = ts;
      const dt = Math.min(0.08, elapsed / 1000);
      this.t += dt * this.speed;
      if (this.mouseParallax) {
        this.mx += (this.tmx - this.mx) * Math.min(1, dt * 3.5);
        this.my += (this.tmy - this.my) * Math.min(1, dt * 3.5);
      }
      this._drawFrame(dt);
    };
    this._raf = requestAnimationFrame(tick);
  }

  stop() {
    this._running = false;
    cancelAnimationFrame(this._raf);
  }

  _drawBaseGradient(pal) {
    const { ctx, w, h } = this;
    const gr = ctx.createLinearGradient(0, 0, w * 0.25, h);
    gr.addColorStop(0, pal.stops[0]);
    gr.addColorStop(0.52, pal.stops[1]);
    gr.addColorStop(1, pal.stops[2]);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
  }

  _drawFrame() {
    const pal = BG_THEMES[this.theme] || BG_THEMES.roxo;
    const { ctx, w, h, t, intensity } = this;
    this._drawBaseGradient(pal);

    if (this.mode === 'static' || this.reducedMotion) return;

    const px = (this.mx - 0.5) * 44;
    const py = (this.my - 0.5) * 34;

    if (this.mode === 'aurora' || this.mode === 'mesh') {
      const count = this.mode === 'mesh' ? 4 : 3;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = intensity;
      for (let i = 0; i < count; i++) {
        const phase = t * (0.28 + i * 0.09) + i * 2.1;
        const cx = w * (0.24 + 0.52 * (0.5 + 0.5 * Math.sin(phase))) + px * (0.5 + i * 0.22);
        const cy = h * (0.22 + 0.56 * (0.5 + 0.5 * Math.cos(phase * 0.82 + i))) + py * (0.5 + i * 0.22);
        const rad = Math.max(w, h) * (this.mode === 'mesh' ? 0.46 : 0.38 - i * 0.04);
        const g = ctx.createRadialGradient(cx, cy, rad * 0.04, cx, cy, rad);
        g.addColorStop(0, pal.orbs[i % pal.orbs.length]);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (this.mode === 'hexgrid') {
      const r = Math.max(28, Math.min(46, Math.round(w / 32)));
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      const cols = Math.ceil(w / dx) + 2;
      const rows = Math.ceil(h / dy) + 2;
      const centerX = w * 0.5 + px * 0.6;
      const centerY = h * 0.5 + py * 0.6;
      const pulseR = ((t * 110) % (Math.max(w, h) * 0.85));

      ctx.save();
      ctx.lineWidth = 1;
      for (let c = -1; c < cols; c++) {
        for (let row = -1; row < rows; row++) {
          const x = c * dx;
          const y = row * dy + (c % 2 ? dy / 2 : 0);
          const dist = Math.hypot(x - centerX, y - centerY);
          const wave = Math.max(0, 1 - Math.abs(dist - pulseR) / 140);
          const mouseDist = Math.hypot(x - this.mx * w, y - this.my * h);
          const hover = this.mouseParallax ? Math.max(0, 1 - mouseDist / 190) : 0;
          const alpha = (0.06 + wave * 0.24 + hover * 0.22) * intensity;
          if (alpha < 0.04) continue;
          ctx.strokeStyle = pal.line;
          ctx.globalAlpha = Math.min(0.85, alpha);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k;
            const hx = x + Math.cos(a) * (r * 0.92);
            const hy = y + Math.sin(a) * (r * 0.92);
            if (k === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
      ctx.restore();
      return;
    }

    if (this.mode === 'starfield') {
      ctx.save();
      // Leve brilho central
      const cg = ctx.createRadialGradient(w * 0.5 + px, h * 0.5 + py, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.55);
      cg.addColorStop(0, pal.orbs[0]);
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = intensity * 0.55;
      ctx.fillStyle = cg;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = pal.particle;
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        const sx = ((s.x * w + t * 8 * s.z + px * s.z * 0.8) % w + w) % w;
        const sy = ((s.y * h + t * 3.5 * s.z + py * s.z * 0.8) % h + h) % h;
        const tw = 0.45 + 0.55 * Math.sin(t * 2.1 + s.tw);
        ctx.globalAlpha = Math.min(1, tw * s.z * intensity * 0.95);
        ctx.beginPath();
        ctx.arc(sx, sy, s.r * s.z, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (this.mode === 'cybergrid') {
      ctx.save();
      const step = 48;
      const offX = ((t * 14 + px * 0.5) % step + step) % step;
      const offY = ((t * 10 + py * 0.5) % step + step) % step;
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.28 * intensity;
      ctx.beginPath();
      for (let x = offX - step; x < w + step; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = offY - step; y < h + step; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Faixa de varredura tática suave
      const scanY = ((t * 68) % (h + 180)) - 90;
      const sg = ctx.createLinearGradient(0, scanY - 70, 0, scanY + 70);
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(0.5, pal.orbs[1]);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.65 * intensity;
      ctx.fillStyle = sg;
      ctx.fillRect(0, scanY - 70, w, 140);
      ctx.restore();
      return;
    }

    if (this.mode === 'waves') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        const baseY = h * (0.28 + i * 0.16) + py * (0.25 + i * 0.1);
        const amp = 24 + i * 10;
        const freq = 0.0045 + i * 0.0012;
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 24) {
          const y = baseY + Math.sin(x * freq + t * (0.65 + i * 0.18) + i) * amp;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = pal.orbs[i % pal.orbs.length];
        ctx.globalAlpha = 0.26 * intensity;
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
