// A pretend camera feed: a room panorama with an opponent wearing a red shirt.
// Drag on the screen to "turn the phone".

const W = 720, H = 1280, WORLD = 2600, Z = 0.7, VW = W / Z, VH = H / Z, BGH = 2500, OFF = 500;

export class FakeCam {
  constructor(app) {
    this.cv = document.createElement('canvas');
    this.cv.width = W; this.cv.height = H;
    Object.assign(this.cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover' });
    app.insertBefore(this.cv, document.getElementById('fx'));
    this.g = this.cv.getContext('2d', { willReadFrequently: true });
    this.pan = 1300; this.tilt = 0; this.t = 0;
    this.opp = { x: 1300, dir: 1, speed: 120, next: 0, flash: 0, wasHp: 100, fall: 0 };
    this.bg = this.paintRoom();
    this.running = false;
    const s = document.createElement('canvas'); s.width = s.height = 40;
    const sg = s.getContext('2d', { willReadFrequently: true });
    this.sampler = {
      sample: (frac = 0.14) => {
        const r = this.cv.getBoundingClientRect();
        if (!r.width) return null;
        const scale = Math.max(r.width / W, r.height / H);
        const side = (frac * Math.min(r.width, r.height)) / scale;
        sg.drawImage(this.cv, W / 2 - side / 2, H / 2 - side / 2, side, side, 0, 0, 40, 40);
        return sg.getImageData(0, 0, 40, 40).data;
      },
    };
    this.draw();
    let drag = null;
    document.addEventListener('pointerdown', e => {
      if (e.target.closest('button, input, label, .panel')) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    document.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const r = this.cv.getBoundingClientRect(), k = W / r.width;
      this.pan = Math.max(VW / 2 + 10, Math.min(WORLD - VW / 2 - 10, this.pan - (e.clientX - drag.x) * k * 1.4 / Z));
      this.tilt = Math.max(-100, Math.min(100, this.tilt - (e.clientY - drag.y) * k / Z));
      drag.x = e.clientX; drag.y = e.clientY;
    });
    const end = e => { if (drag && e.pointerId === drag.id) drag = null; };
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  }

  paintRoom() {
    const c = document.createElement('canvas');
    c.width = WORLD; c.height = BGH;
    const g = c.getContext('2d');
    g.fillStyle = '#585f6b'; g.fillRect(0, 0, WORLD, OFF + 10);
    g.translate(0, OFF);
    const floorY = 900;
    let grd = g.createLinearGradient(0, 0, 0, floorY);
    grd.addColorStop(0, '#5d6470'); grd.addColorStop(1, '#8a8f98');
    g.fillStyle = grd; g.fillRect(0, 0, WORLD, floorY);
    for (let x = 0; x < WORLD; x += 260) { g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(x, 0, 6, floorY); }
    grd = g.createLinearGradient(0, floorY, 0, c.height);
    grd.addColorStop(0, '#6b5848'); grd.addColorStop(1, '#3e3128');
    g.fillStyle = grd; g.fillRect(0, floorY, WORLD, c.height - floorY);
    for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, floorY + i * 55); g.lineTo(WORLD, floorY + i * 55); g.stroke(); }
    g.fillStyle = '#3a3f49'; g.fillRect(0, floorY - 14, WORLD, 18);
    // windows
    for (const x of [300, 1900]) {
      grd = g.createLinearGradient(x, 200, x + 380, 700);
      grd.addColorStop(0, '#d9e7f2'); grd.addColorStop(1, '#a9c2d6');
      g.fillStyle = '#e8e8e8'; g.fillRect(x - 16, 184, 412, 532);
      g.fillStyle = grd; g.fillRect(x, 200, 380, 500);
      g.fillStyle = '#e8e8e8'; g.fillRect(x + 184, 200, 12, 500); g.fillRect(x, 444, 380, 12);
      g.fillStyle = '#5b6b5a'; g.fillRect(x - 70, 150, 70, 780); g.fillRect(x + 380, 150, 70, 780);
    }
    // bookshelf
    g.fillStyle = '#2f2a26'; g.fillRect(900, 260, 460, 640);
    const book = ['#3d5a80', '#98c1d9', '#ee6c4d', '#293241', '#e0d6c0', '#6a994e', '#bc6c25'];
    for (let r = 0; r < 5; r++) {
      g.fillStyle = '#1f1b18'; g.fillRect(910, 270 + r * 126 + 110, 440, 10);
      let x = 920;
      while (x < 1330) { const w = 14 + Math.random() * 22, h = 70 + Math.random() * 35; g.fillStyle = book[(Math.random() * book.length) | 0]; g.fillRect(x, 270 + r * 126 + 110 - h, w, h); x += w + 3; }
    }
    // couch
    g.fillStyle = '#4a4e57'; g.fillRect(1450, 760, 380, 160); g.fillRect(1430, 700, 60, 220); g.fillRect(1790, 700, 60, 220);
    g.fillStyle = '#585d68'; g.fillRect(1490, 680, 300, 100);
    // plant + lamp
    g.fillStyle = '#8b5e3c'; g.fillRect(760, 800, 80, 110);
    g.fillStyle = '#3f7d3b'; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(800 + Math.cos(i) * 40, 740 - i * 12, 26, 60, i * 0.7, 0, 7); g.fill(); }
    g.fillStyle = '#222'; g.fillRect(2420, 420, 8, 490); g.fillStyle = '#e9d8a6'; g.beginPath(); g.moveTo(2370, 430); g.lineTo(2480, 430); g.lineTo(2450, 340); g.lineTo(2400, 340); g.fill();
    // ceiling light glow
    grd = g.createRadialGradient(1300, -OFF, 20, 1300, -OFF, 1200);
    grd.addColorStop(0, 'rgba(255,240,210,.35)'); grd.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = grd; g.fillRect(0, -OFF, WORLD, floorY + OFF);
    return c;
  }

  person(g, x, alpha, flash) {
    g.save();
    g.globalAlpha = alpha;
    const y = 900 + OFF, bob = Math.sin(this.t * 7) * 6;
    g.translate(x, y + bob);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(0, 18, 95, 18, 0, 0, 7); g.fill();
    g.fillStyle = '#1f2633';
    const step = Math.sin(this.t * 9) * 10;
    g.fillRect(-48, -330, 40, 330 + step); g.fillRect(8, -330, 40, 330 - step);
    g.fillStyle = '#111'; g.fillRect(-54, -10 + step, 52, 18); g.fillRect(4, -10 - step, 52, 18);
    // red shirt (the target)
    g.fillStyle = flash ? '#ff8fa0' : '#dd1f3d';
    g.beginPath(); g.roundRect(-78, -600, 156, 290, 26); g.fill();
    g.fillRect(-112, -585, 40, 210); g.fillRect(72, -585, 40, 210);
    g.fillStyle = '#c99772'; g.fillRect(-108, -380, 32, 60); g.fillRect(76, -380, 32, 60);
    g.fillRect(-18, -630, 36, 40);
    g.beginPath(); g.ellipse(0, -690, 52, 64, 0, 0, 7); g.fill();
    g.fillStyle = '#231a14'; g.beginPath(); g.ellipse(0, -725, 56, 36, 0, Math.PI, 0); g.fill();
    // phone in hand
    g.fillStyle = '#0b0b0b'; g.fillRect(70, -420, 34, 62);
    g.fillStyle = '#19e6ff'; g.fillRect(74, -416, 26, 6);
    g.restore();
  }

  start() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const loop = () => {
      requestAnimationFrame(loop);
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.update(dt);
      this.draw();
    };
    loop();
  }

  update(dt) {
    this.t += dt;
    const o = this.opp;
    const room = window.__barq?.room;
    const opp = room?.players.find(p => p.id !== window.__barq.socket.id);
    const playing = room?.state === 'playing';
    if (opp) {
      if (opp.hp < o.wasHp) o.flash = 0.12;
      o.wasHp = opp.hp;
      o.alive = opp.alive;
    } else o.alive = true;
    o.flash = Math.max(0, o.flash - dt);
    o.fall = o.alive ? Math.max(0, o.fall - dt * 3) : Math.min(1, o.fall + dt * 3);
    if (playing && o.alive) {
      o.next -= dt;
      if (o.next <= 0) { o.dir = Math.random() < 0.5 ? -1 : 1; o.speed = 80 + Math.random() * 260; o.next = 0.6 + Math.random() * 1.6; }
      o.x += o.dir * o.speed * dt;
      if (o.x < 500 || o.x > 2100) { o.dir *= -1; o.x = Math.max(500, Math.min(2100, o.x)); }
    }
  }

  draw() {
    const g = this.g;
    const wob = Math.sin(this.t * 1.7) * 6, wob2 = Math.cos(this.t * 1.3) * 5;
    const sx = this.pan - VW / 2 + wob, sy = 60 + this.tilt + wob2;
    g.drawImage(this.bg, sx, sy, VW, VH, 0, 0, W, H);
    g.save();
    g.scale(Z, Z);
    g.translate(-sx, -sy);
    this.person(g, this.opp.x, 1 - this.opp.fall * 0.85, this.opp.flash > 0);
    g.restore();
    // slight camera noise / vignette so it reads as a camera
    const v = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.45)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
  }
}
