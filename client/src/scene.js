import * as THREE from 'three';

const TEAM_COLORS = { blue: 0x19e6ff, red: 0xff2a55 };

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Three.js layer drawn over the camera: the 3D laser gun, beams, hit sparks and explosions. */
export class FX {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 9 / 16, 0.01, 100);
    this.scene.add(this.camera);
    this.glow = glowTexture();
    this.color = new THREE.Color(TEAM_COLORS.blue);
    this.effects = [];
    this.kick = 0;
    this.t = 0;
    this.xrFrameHook = null;

    this.scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x220a14, 1.2));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(1, 2, 1);
    this.camera.add(key);
    this.gunLight = new THREE.PointLight(this.color, 2, 1.5);
    this.camera.add(this.gunLight);

    this.buildGun();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    let last = performance.now();
    this.renderer.setAnimationLoop((time, frame) => {
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (frame && this.xrFrameHook) this.xrFrameHook(frame);
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    });
  }

  resize() {
    if (this.renderer.xr.isPresenting) return;
    const r = this.canvas.parentElement.getBoundingClientRect();
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
    this.placeGun();
  }

  placeGun() {
    const z = -0.5;
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * -z;
    const halfW = halfH * this.camera.aspect;
    this.gunHome = new THREE.Vector3(halfW * 0.52, -halfH * 0.62, z);
    const s = Math.min(0.95, Math.max(0.5, halfW / 0.24));
    this.gun.scale.setScalar(s);
    this.gun.position.copy(this.gunHome);
  }

  buildGun() {
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x161b2b, metalness: 0.85, roughness: 0.28 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0a0d16, metalness: 0.6, roughness: 0.5 });
    const plate = new THREE.MeshStandardMaterial({ color: 0x2b3350, metalness: 0.7, roughness: 0.35 });
    this.neon = new THREE.MeshBasicMaterial({ color: this.color });
    this.neonSoft = new THREE.MeshBasicMaterial({ color: this.color, transparent: true, opacity: 0.55 });
    const red = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
    const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
    const cyl = (r1, r2, l, m, x, y, z, seg = 18) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, l, seg), m); c.rotation.x = Math.PI / 2; c.position.set(x, y, z); g.add(c); return c; };

    box(0.075, 0.085, 0.34, metal, 0, 0, 0);            // receiver
    box(0.082, 0.03, 0.3, plate, 0, 0.05, -0.01);        // top plate
    box(0.03, 0.018, 0.26, dark, 0, 0.074, -0.01);       // rail
    for (let i = 0; i < 6; i++) box(0.036, 0.008, 0.012, plate, 0, 0.086, -0.12 + i * 0.045);
    box(0.06, 0.12, 0.06, dark, 0, -0.085, 0.09).rotation.x = 0.28;  // grip
    box(0.05, 0.08, 0.05, metal, 0, -0.07, -0.05);        // cell housing
    cyl(0.024, 0.024, 0.07, this.neonSoft, 0, -0.07, -0.05, 12).rotation.set(0, 0, 0);
    cyl(0.028, 0.03, 0.2, metal, 0, 0.005, -0.25);        // barrel
    cyl(0.02, 0.02, 0.05, dark, 0, 0.005, -0.37);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.006, 8, 24), this.neon);
      ring.position.set(0, 0.005, -0.19 - i * 0.045);
      g.add(ring);
    }
    box(0.078, 0.008, 0.28, this.neon, 0, 0.02, 0.0).position.x = 0.039;   // side strips
    box(0.078, 0.008, 0.28, this.neon, 0, 0.02, 0.0).position.x = -0.039;
    box(0.004, 0.06, 0.004, this.neon, 0.04, -0.005, 0.12);
    cyl(0.018, 0.018, 0.09, dark, 0, 0.105, 0.02);        // scope
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.014, 16), red);
    lens.position.set(0, 0.105, 0.066);
    g.add(lens);
    this.emitter = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), this.neon);
    this.emitter.position.set(0, 0.005, -0.4);
    g.add(this.emitter);
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.005, -0.41);
    g.add(this.muzzle);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: this.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flash.position.copy(this.muzzle.position);
    this.flash.scale.setScalar(0.14);
    g.add(this.flash);
    g.rotation.y = 0.07;
    this.gun = g;
    this.camera.add(g);
  }

  setTeam(team) {
    this.color.set(TEAM_COLORS[team] || TEAM_COLORS.blue);
    this.neon.color.copy(this.color);
    this.neonSoft.color.copy(this.color);
    this.flash.material.color.copy(this.color);
    this.gunLight.color.copy(this.color);
  }

  _muzzleLocal() {
    this.camera.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    this.muzzle.getWorldPosition(p);
    return this.camera.worldToLocal(p);
  }

  _beam(from, to, color, life = 0.14, width = 1) {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const grp = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.004 * width, 0.002 * width, len, 6, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * width, 0.006 * width, len, 10, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    grp.add(core, glow);
    grp.position.copy(mid);
    grp.quaternion.copy(q);
    this.camera.add(grp);
    this.effects.push({ obj: grp, life, max: life, kind: 'beam', mats: [core.material, glow.material] });
  }

  _sparks(at, color, count = 60, speed = 2.2, life = 0.55, size = 0.06) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3), vel = [];
    for (let i = 0; i < count; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()));
      vel.push(v);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: this.glow, color, size, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    this.camera.add(pts);
    this.effects.push({ obj: pts, life, max: life, kind: 'sparks', vel, mats: [mat] });
  }

  _ring(at, color, life = 0.6, grow = 3) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.13, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    m.position.copy(at);
    this.camera.add(m);
    this.effects.push({ obj: m, life, max: life, kind: 'ring', grow, mats: [m.material] });
  }

  _flare(at, color, size, life) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.copy(at);
    s.scale.setScalar(size);
    this.camera.add(s);
    this.effects.push({ obj: s, life, max: life, kind: 'flare', size, mats: [s.material] });
  }

  /** your own shot */
  fire() {
    const from = this._muzzleLocal();
    const to = new THREE.Vector3((Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.02, -6);
    this._beam(from, to, this.color);
    this.flash.material.opacity = 1;
    this.flash.scale.setScalar(0.12 + Math.random() * 0.06);
    this.kick = 1;
  }
  /** server confirmed your shot hit */
  hit() {
    const at = new THREE.Vector3(0, 0, -2.5);
    this._sparks(at, this.color, 50, 1.6, 0.45, 0.07);
    this._sparks(at, 0xffffff, 20, 1.0, 0.3, 0.05);
    this._flare(at, this.color, 0.6, 0.18);
  }
  /** you eliminated the opponent */
  explode() {
    const at = new THREE.Vector3(0, 0, -2.5);
    this._flare(at, 0xffffff, 2.2, 0.35);
    this._flare(at, 0xffa040, 1.6, 0.6);
    this._sparks(at, 0xffb347, 160, 3.2, 0.9, 0.09);
    this._sparks(at, this.color, 120, 2.4, 1.0, 0.08);
    this._ring(at, this.color, 0.7, 6);
    this._ring(at, 0xffffff, 0.45, 4);
  }
  /** opponent's beam coming at you */
  incoming(hit) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const from = new THREE.Vector3(side * 0.9, 0.5 + Math.random() * 0.4, -4);
    const to = hit ? new THREE.Vector3(side * 0.05, -0.05, -0.3) : new THREE.Vector3(-side * 0.9, -0.5, -0.4);
    this._beam(from, to, 0xff2a55, 0.18, 1.6);
    if (hit) this._sparks(new THREE.Vector3(side * 0.04, -0.04, -0.35), 0xff2a55, 30, 0.6, 0.35, 0.03);
  }

  update(dt) {
    this.t += dt;
    if (this.gunHome) {
      this.kick = Math.max(0, this.kick - dt * 9);
      const sway = this.renderer.xr.isPresenting ? 0 : 1;
      this.gun.position.set(
        this.gunHome.x + Math.sin(this.t * 1.3) * 0.004 * sway,
        this.gunHome.y + Math.sin(this.t * 2.1) * 0.004 * sway + this.kick * 0.01,
        this.gunHome.z + this.kick * 0.05,
      );
      this.gun.rotation.x = this.kick * 0.12;
    }
    this.flash.material.opacity = Math.max(0, this.flash.material.opacity - dt * 14);
    this.emitter.scale.setScalar(1 + Math.sin(this.t * 8) * 0.15 + this.flash.material.opacity);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.life -= dt;
      const k = Math.max(0, e.life / e.max);
      if (e.kind === 'sparks') {
        const p = e.obj.geometry.attributes.position;
        for (let j = 0; j < e.vel.length; j++) {
          e.vel[j].multiplyScalar(0.96);
          p.array[j * 3] += e.vel[j].x * dt; p.array[j * 3 + 1] += e.vel[j].y * dt - 0.3 * dt; p.array[j * 3 + 2] += e.vel[j].z * dt;
        }
        p.needsUpdate = true;
        e.mats[0].opacity = k;
      } else if (e.kind === 'ring') {
        e.obj.scale.setScalar(1 + (1 - k) * e.grow);
        e.mats[0].opacity = k;
      } else if (e.kind === 'flare') {
        e.obj.scale.setScalar(e.size * (1 + (1 - k) * 0.6));
        e.mats[0].opacity = k;
      } else {
        e.mats[0].opacity = k;
        e.mats[1].opacity = 0.6 * k;
      }
      if (e.life <= 0) {
        this.camera.remove(e.obj);
        e.obj.traverse(o => { o.geometry?.dispose(); });
        e.mats.forEach(m => m.dispose());
        this.effects.splice(i, 1);
      }
    }
  }
}
