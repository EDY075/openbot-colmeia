// Prévia 3D interativa do robô (usada na ficha contextual e no inspetor sem precisar abrir o quarto).
// Usa 1 único contexto WebGL leve, permite girar 360° por arraste/toque/botão e acionar animações.
import * as THREE from 'three';
import { Robo } from './engine/robo.js';
import { corEquipeArea } from './colmeia3d.js';

export class RobotPreview3D {
  constructor() {
    this.host = null;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'robot-preview-canvas';
    this.canvas.setAttribute('aria-label', 'Prévia 3D interativa do robô');

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(34, 1.5, 0.1, 20);
    this.cam.position.set(0, 0.92, 2.35);
    this.cam.lookAt(0, 0.62, 0);

    this.scene.add(new THREE.HemisphereLight(0xeae2ff, 0x3b2663, 1.25));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.1);
    key.position.set(2.2, 3.4, 2.6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xa855f7, 0.95);
    rim.position.set(-2.4, 1.6, -2.0);
    this.scene.add(rim);

    // Pedestal discreto
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.52, 0.08, 28),
      new THREE.MeshStandardMaterial({ color: 0x2a1d54, roughness: 0.45, metalness: 0.2 })
    );
    ped.position.y = -0.04;
    this.scene.add(ped);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.015, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    this.ring = ring;
    this.scene.add(ring);

    this.pivot = new THREE.Group();
    this.robo = new Robo(1.08);
    this.robo.altura = 0.33;
    this.pivot.add(this.robo.g);
    this.scene.add(this.pivot);

    this.rotY = 0.35;
    this.targetRotY = 0.35;
    this.reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.robo.reducedMotion = this.reducedMotion;
    this.clock = new THREE.Clock();
    this._raf = 0;
    this._dragging = false;
    this._lastX = 0;

    this._bindDrag();
  }

  _bindDrag() {
    this.canvas.addEventListener('pointerdown', (e) => {
      this._dragging = true;
      this._lastX = e.clientX;
      this.canvas.setPointerCapture?.(e.pointerId);
      this.canvas.classList.add('grabbing');
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this._dragging) return;
      const dx = e.clientX - this._lastX;
      this._lastX = e.clientX;
      this.targetRotY += dx * 0.016;
    });
    const end = () => {
      this._dragging = false;
      this.canvas.classList.remove('grabbing');
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  attach(containerEl, agentData) {
    if (!containerEl) return;
    if (this.host !== containerEl) {
      this.host = containerEl;
      containerEl.innerHTML = '';
      containerEl.appendChild(this.canvas);
    }
    this.setAgent(agentData);
    this._resize();
    if (!this._raf) {
      this.clock.getDelta();
      this._loop();
    }
  }

  detach() {
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
    if (this.canvas.parentElement) this.canvas.parentElement.removeChild(this.canvas);
    this.host = null;
  }

  setAgent(ag) {
    if (!ag) return;
    this.robo.setCoroa(Boolean(ag.isOrchestrator));
    this.robo.setCorEquipe(corEquipeArea(ag.roleArea, ag.isOrchestrator));
    this.ring.material.color.setHex(ag.isOrchestrator ? 0xffd166 : 0x7c5cff);
    const st = !ag.online && ag.originKind === 'real' ? 'offline' : ag.status || 'ocioso';
    this.robo.setEstado(st === 'ocioso' ? 'parado' : st);
  }

  setReducedMotion(sim) {
    this.reducedMotion = Boolean(sim);
    this.robo.reducedMotion = this.reducedMotion;
  }

  spinStep(rad = Math.PI / 2) {
    this.targetRotY += rad;
  }

  animate(action = 'aceno') {
    if (action === 'trabalhando') {
      this.robo.setEstado('trabalhando');
    } else if (action === 'pensando') {
      this.robo.setEstado('pensando');
    } else if (action === 'celebrar') {
      this.robo.reagir('celebrar', this.reducedMotion);
    } else {
      this.robo.reagir('aceno', this.reducedMotion);
    }
  }

  _resize() {
    if (!this.host) return;
    const w = Math.max(140, Math.floor(this.host.clientWidth || 220));
    const h = Math.max(110, Math.floor(this.host.clientHeight || 136));
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  _loop() {
    if (!this.host || !this.host.isConnected) {
      this._raf = 0;
      return;
    }
    this._raf = requestAnimationFrame(() => this._loop());
    if (document.hidden) return;
    const dt = Math.min(0.05, this.clock.getDelta() || 0.016);
    this.rotY += (this.targetRotY - this.rotY) * Math.min(1, dt * 10);
    this.pivot.rotation.y = this.rotY;
    this.robo.update(dt);
    this.renderer.render(this.scene, this.cam);
  }
}
