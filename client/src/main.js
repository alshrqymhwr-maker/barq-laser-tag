import './style.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/cairo/400.css';
import '@fontsource/cairo/700.css';
import { FX } from './scene.js';
import { Detector } from './detector.js';
import { connect, makeSampler, openCamera, DEMO } from './env.js';
import { Sfx, vibrate } from './audio.js';
import { xrSupported, startXR } from './xr.js';

const $ = id => document.getElementById(id);
const sfx = new Sfx();
const det = new Detector();
const video = $('video');
const sampler = makeSampler(video);
const fx = new FX($('fx'));
const socket = connect();

let room = null, recvAt = 0, prevState = null, camReady = false, xr = null, xrPixels = null;
let localAmmo = 20, lastFire = 0, fireHeld = false, lastCd = -1, calibrated = false, preparing = false;
let FIRE_MS = 180;

const store = {
  get() { try { return JSON.parse(localStorage.getItem('barq-lan') || '{}'); } catch { return {}; } },
  set(v) { try { localStorage.setItem('barq-lan', JSON.stringify({ ...store.get(), ...v })); } catch { /* private mode */ } },
};
$('name').value = store.get().name || '';

// ---------------- helpers ----------------
const screens = ['home', 'lobby', 'hud', 'end'];
function show(id) { screens.forEach(s => $(s).classList.toggle('hide', s !== id)); }
function toast(text, ms = 2600) {
  const t = $('toast');
  t.textContent = text;
  t.classList.remove('hide');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hide'), ms);
}
function homeError(text) { $('homeErr').textContent = text || ''; $('homeErr').classList.toggle('hide', !text); }
const mmss = ms => { const s = Math.ceil(Math.max(0, ms) / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const meP = () => room && room.players.find(p => p.id === socket.id);
const opP = () => room && room.players.find(p => p.id !== socket.id);
const samplePixels = () => (xr ? xrPixels : sampler.sample());

// ---------------- network status ----------------
socket.on('connect', () => { $('dot').className = 'on'; $('netText').textContent = DEMO ? 'نسخة تجريبية: كاميرا وخصم افتراضيين — اسحب الشاشة عشان تلف' : 'متصل بخادم اللعبة على الشبكة'; });
socket.on('disconnect', () => {
  $('dot').className = 'off';
  $('netText').textContent = 'انقطع الاتصال بالخادم — تأكد إنك على نفس الواي فاي';
  if (room) { toast('انقطع الاتصال بالخادم'); room = null; prevState = null; show('home'); }
});
socket.on('connect_error', () => { $('dot').className = 'off'; $('netText').textContent = 'ما قدرنا نوصل للخادم'; });

// ---------------- camera / AR ----------------
let xrOK = false;
if (!DEMO) xrSupported().then(ok => { xrOK = ok; $('xrRow').classList.toggle('hide', !ok); });

function noCamera(code) {
  const msg = {
    insecure: 'الكاميرا تحتاج رابط https. افتح العنوان اللي يطلع في شاشة الخادم (يبدأ بـ https://).',
    denied: 'رفضت إذن الكاميرا. اسمح لها من إعدادات المتصفح (رمز القفل بجانب العنوان) ثم حدّث الصفحة.',
    unsupported: 'هذا المتصفح ما يدعم الكاميرا. استخدم Chrome.',
    nocam: 'ما لقينا كاميرا على هذا الجهاز.',
  }[code] || 'تعذّر تشغيل الكاميرا.';
  $('noCam').textContent = msg + ' تقدر تكمل، لكن إصاباتك ما راح تنحسب بدون كاميرا.';
  $('noCam').classList.remove('hide');
}

async function prepare() {
  if (preparing) return;
  preparing = true;
  try {
    sfx.unlock();
    if ($('useXR').checked && xrOK && !xr) {
      try {
        xr = await startXR(fx, $('overlay'), px => { xrPixels = px; }, () => { xr = null; xrPixels = null; if (!camReady) prepareCamera(); });
        video.classList.add('hide');
        setTimeout(() => {
          if (xr && !xr.hasCamera()) {
            toast('جوالك ما سمح بقراءة الكاميرا داخل AR — حولناك لوضع الكاميرا العادي', 4000);
            xr.session.end().catch(() => {});
          }
        }, 4000);
        return;
      } catch (e) {
        xr = null;
        toast('وضع AR غير متاح — نستخدم وضع الكاميرا');
      }
    }
    try {
      const el = document.documentElement;
      if (matchMedia('(pointer: coarse)').matches && el.requestFullscreen && !document.fullscreenElement) {
        await el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
        await screen.orientation?.lock?.('portrait').catch(() => {});
      }
    } catch { /* optional */ }
    try { await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    await prepareCamera();
  } finally {
    preparing = false;
  }
}
async function prepareCamera() {
  if (camReady) return;
  video.classList.remove('hide');
  try {
    await openCamera(video);
    camReady = true;
    $('noCam').classList.add('hide');
  } catch (e) {
    noCamera(e.code);
  }
}

// ---------------- home ----------------
function playerName() {
  const n = $('name').value.trim().slice(0, 14) || 'لاعب';
  store.set({ name: n });
  return n;
}
$('code').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); });
$('btnCreate').addEventListener('click', async () => {
  homeError('');
  if (!socket.connected) return homeError('مو متصل بالخادم. شغّل الخادم على الكمبيوتر وافتح رابطه.');
  const p = prepare();
  await p;
  socket.emit('create', { name: playerName() }, res => { if (!res?.ok) homeError('تعذّر إنشاء الغرفة'); });
});
$('btnJoin').addEventListener('click', async () => {
  homeError('');
  const code = $('code').value;
  if (DEMO) return homeError('في النسخة التجريبية اضغط "إنشاء غرفة" والخصم الافتراضي يدخل لحاله');
  if (code.length !== 6) return homeError('اكتب رمز من ٦ أرقام');
  if (!socket.connected) return homeError('مو متصل بالخادم. تأكد إنك على نفس الواي فاي.');
  await prepare();
  socket.emit('join', { code, name: playerName() }, res => {
    if (!res?.ok) homeError(res?.error === 'full' ? 'الغرفة فيها لاعبين — ممتلئة' : 'ما فيه غرفة بهذا الرمز');
  });
});
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnJoin').click(); });

// ---------------- lobby ----------------
function setCalState() {
  const t = det.target;
  $('calState').textContent = t.name === 'custom' ? 'الهدف: اللون اللي عايرته ✔' : `الهدف: ${t.name === 'red' ? 'أحمر' : 'أزرق'} (لون فريق خصمك)`;
}
function doCalibrate() {
  const ok = det.calibrate(samplePixels());
  if (ok) { calibrated = true; sfx.beep(true); vibrate(30); }
  return ok;
}
$('btnCal').addEventListener('click', () => {
  sfx.unlock();
  if (!doCalibrate()) toast('اللون تحت الدائرة باهت — قرّب من لبس خصمك أو استخدم لون أوضح');
  setCalState();
});
document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
  det.setPreset(b.dataset.preset); calibrated = true; setCalState();
}));
$('btnCal2').addEventListener('click', () => {
  toast(doCalibrate() ? 'تمت المعايرة على اللون تحت الدائرة 🎯' : 'اللون تحت الدائرة باهت');
});
$('btnReady').addEventListener('click', () => { sfx.unlock(); socket.emit('ready', true); });
$('btnLeave').addEventListener('click', leaveRoom);
function leaveRoom() { socket.emit('leave'); room = null; prevState = null; show('home'); }

function renderLobby() {
  const me = meP(), op = opP();
  $('roomCode').textContent = room.code;
  const list = $('lobbyPlayers');
  list.replaceChildren(...room.players.map(p => {
    const d = document.createElement('div');
    d.style.borderColor = p.team === 'blue' ? 'var(--blue)' : 'var(--red)';
    const n = document.createElement('span'); n.textContent = p.name + (p.id === socket.id ? ' (أنت)' : '');
    const s = document.createElement('span'); s.textContent = p.ready ? 'جاهز ✔' : (p.team === 'blue' ? 'الأزرق' : 'الأحمر');
    d.append(n, s);
    return d;
  }));
  if (!op) {
    $('lobbyText').textContent = 'بانتظار اللاعب الثاني يدخل الرمز…';
    $('btnReady').disabled = true;
    $('btnReady').textContent = 'جاهز';
  } else {
    $('lobbyText').textContent = me.ready ? 'بانتظار خصمك يضغط جاهز…' : 'الخصم دخل! عاير الهدف ثم اضغط جاهز';
    $('btnReady').disabled = !!me.ready;
    $('btnReady').textContent = me.ready ? 'بانتظار الخصم…' : 'جاهز';
  }
  const oppTeam = me.team === 'blue' ? 'red' : 'blue';
  $('calibHelp').textContent = `خصمك فريق ${oppTeam === 'red' ? 'الأحمر' : 'الأزرق'}: يلبس أو يمسك شي ${oppTeam === 'red' ? 'أحمر' : 'أزرق'}، أو وجّه الدائرة على أي لون واضح في لبسه واضغط "معايرة".`;
  setCalState();
}

// ---------------- room state ----------------
socket.on('room', snap => {
  room = snap;
  recvAt = performance.now();
  FIRE_MS = snap.cfg.FIRE_MS;
  const me = meP();
  if (!me) return;
  fx.setTeam(me.team);
  if (!calibrated) det.setPreset(me.team === 'blue' ? 'red' : 'blue');
  localAmmo = me.ammo;
  const st = room.state;

  if (st === 'waiting' || st === 'lobby') {
    show('lobby');
    renderLobby();
    $('countdown').classList.add('hide');
  } else if (st === 'countdown') {
    show('hud');
    $('banner').classList.add('hide');
    if (prevState !== 'countdown') lastCd = -1;
  } else if (st === 'playing') {
    show('hud');
    if (prevState === 'countdown') {
      const cd = $('countdown');
      cd.className = 'go'; cd.innerHTML = '<span>GO!</span>';
      sfx.beep(true); vibrate(120);
      setTimeout(() => cd.classList.add('hide'), 700);
    }
    renderHud();
  } else if (st === 'ended') {
    fireHeld = false;
    if (prevState !== 'ended') {
      const r = room.result;
      const win = r && r.winner === socket.id;
      if (r?.draw) sfx.beep(false); else if (win) { sfx.win(); vibrate([80, 60, 80]); } else { sfx.lose(); vibrate(300); }
    }
    renderEnd();
    show('end');
  }
  prevState = st;
});

socket.on('shot', s => {
  if (s.by === socket.id) {
    if (s.hit) {
      fx.hit(); sfx.hit();
      const hm = $('hitmark'); hm.classList.remove('on'); void hm.offsetWidth; hm.classList.add('on');
      floater('-10');
    }
    if (s.elim) {
      fx.explode(); sfx.kill(); vibrate([100, 50, 200]);
      banner('أقصيت خصمك! +1', 'good');
    }
  } else {
    fx.incoming(s.hit);
    sfx.enemyLaser();
    if (s.hit) {
      sfx.hurt(); vibrate([60, 30, 60]);
      const v = $('vignette'); v.classList.add('on'); setTimeout(() => v.classList.remove('on'), 120);
      const a = $('app'); a.classList.remove('shake'); void a.offsetWidth; a.classList.add('shake');
    }
    if (s.elim) { vibrate(400); banner('تم إقصاؤك!', 'bad'); }
  }
});
socket.on('opponent_left', () => toast('خصمك طلع من الغرفة — بانتظار لاعب جديد', 3500));

function floater(text) {
  const f = document.createElement('div');
  f.className = 'floater';
  f.textContent = text;
  f.style.left = `${45 + Math.random() * 10}%`;
  $('floaters').append(f);
  setTimeout(() => f.remove(), 800);
}
function banner(text, kind) {
  const b = $('banner');
  b.textContent = text;
  b.className = kind;
  clearTimeout(banner.t);
  banner.t = setTimeout(() => b.classList.add('hide'), 1600);
}

// ---------------- HUD ----------------
const cells = $('cells');
function renderAmmo(max) {
  if (cells.children.length !== max) cells.innerHTML = '<i></i>'.repeat(max);
  [...cells.children].forEach((c, i) => c.classList.toggle('e', i >= localAmmo));
  const n = $('ammoN');
  n.replaceChildren(String(localAmmo));
  const sm = document.createElement('small'); sm.textContent = '/' + max; n.append(sm);
  n.classList.toggle('empty', localAmmo === 0);
}
function renderHud() {
  const me = meP(), op = opP();
  if (!me) return;
  const max = room.cfg.MAX_HP;
  $('myName').textContent = me.name;
  $('myHp').style.width = (me.hp / max) * 100 + '%';
  $('myHpN').textContent = me.hp;
  $('myScore').textContent = me.score;
  if (op) {
    $('opName').textContent = op.name;
    $('opHp').style.width = (op.hp / max) * 100 + '%';
    $('opHpN').textContent = op.hp;
    $('opScore').textContent = op.score;
  }
  renderAmmo(room.cfg.MAG);
}
function renderEnd() {
  const me = meP(), op = opP(), r = room.result;
  const t = $('endTitle');
  if (!r || r.draw) { t.textContent = 'تعادل'; t.className = 'endtitle'; }
  else if (r.winner === socket.id) { t.textContent = 'فزت! 🏆'; t.className = 'endtitle win'; }
  else { t.textContent = 'خسرت'; t.className = 'endtitle lose'; }
  $('endScore').textContent = `${me.score} : ${op ? op.score : 0}`;
  const acc = me.shots ? Math.round((me.hits / me.shots) * 100) : 0;
  const stats = [[me.score, 'إقصاءات'], [me.hits, 'إصابات'], [acc + '%', 'الدقة']];
  $('endStats').replaceChildren(...stats.map(([v, l]) => { const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = l; d.append(b, s); return d; }));
  const w = $('endWait');
  if (!op) { w.textContent = 'خصمك طلع من الغرفة'; $('btnRematch').disabled = true; }
  else if (me.rematch) { w.textContent = 'بانتظار خصمك يوافق على الإعادة…'; $('btnRematch').disabled = true; }
  else { w.textContent = op.rematch ? 'خصمك يبي إعادة المباراة!' : ''; $('btnRematch').disabled = false; }
}
$('btnRematch').addEventListener('click', () => socket.emit('rematch'));
$('btnExit').addEventListener('click', leaveRoom);

// ---------------- shooting ----------------
function tryFire() {
  const me = meP();
  if (!room || room.state !== 'playing' || !me || !me.alive) return;
  const now = performance.now();
  if (now - lastFire < FIRE_MS) return;
  const reloadLeft = me.reloadingMs - (now - recvAt);
  if (reloadLeft > 0) return;
  if (localAmmo <= 0) { lastFire = now; sfx.empty(); socket.emit('reload'); return; }
  lastFire = now;
  localAmmo--;
  const hit = det.isOnTarget(samplePixels());
  fx.fire();
  sfx.laser();
  vibrate(12);
  socket.emit('fire', { hit });
  renderAmmo(room.cfg.MAG);
}
const fireBtn = $('btnFire');
fireBtn.addEventListener('pointerdown', e => { e.preventDefault(); sfx.unlock(); fireHeld = true; fireBtn.classList.add('down'); try { fireBtn.setPointerCapture(e.pointerId); } catch { /* */ } tryFire(); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => fireBtn.addEventListener(ev, () => { fireHeld = false; fireBtn.classList.remove('down'); }));
$('btnReload').addEventListener('pointerdown', e => { e.preventDefault(); if (room?.state === 'playing' && localAmmo < room.cfg.MAG) { socket.emit('reload'); sfx.reload(); } });
// tap anywhere on the camera view also fires
$('hud').addEventListener('pointerdown', e => { if (e.target === $('hud') || e.target.closest('#cross')) { sfx.unlock(); tryFire(); } });
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); fireHeld = true; tryFire(); }
  if (e.key === 'r' || e.key === 'R') $('btnReload').dispatchEvent(new PointerEvent('pointerdown'));
});
addEventListener('keyup', e => { if (e.code === 'Space') fireHeld = false; });

// ---------------- frame loop ----------------
let lastSample = 0, lastReloading = false;
function loop() {
  requestAnimationFrame(loop);
  const now = performance.now();
  if (!room) return;
  const since = now - recvAt;
  const st = room.state;

  if (st === 'countdown') {
    const left = room.countdownMs - since;
    const n = Math.max(1, Math.ceil(left / 1000));
    if (n !== lastCd && left > 0) {
      lastCd = n;
      const cd = $('countdown');
      cd.className = ''; cd.innerHTML = `<span>${n}</span>`;
      sfx.beep(false); vibrate(40);
    }
  }
  if (st === 'playing' || st === 'countdown') {
    const left = st === 'playing' ? room.timeLeftMs - since : room.cfg.MATCH_MS;
    $('timer').textContent = mmss(left);
    $('timer').classList.toggle('low', st === 'playing' && left < 30000);
    const me = meP();
    if (me) {
      const reloading = me.reloadingMs - since > 0;
      $('btnReload').classList.toggle('busy', reloading);
      $('btnReload').textContent = reloading ? '...' : 'RELOAD';
      if (lastReloading && !reloading) { localAmmo = room.cfg.MAG; renderAmmo(room.cfg.MAG); }
      if (!lastReloading && reloading && localAmmo === 0) sfx.reload();
      lastReloading = reloading;
      if (!me.alive) {
        const b = $('banner');
        b.className = 'bad';
        b.textContent = `تم إقصاؤك — ترجع بعد ${Math.max(1, Math.ceil((me.respawnMs - since) / 1000))}`;
      } else if ($('banner').textContent.startsWith('تم إقصاؤك —')) {
        $('banner').textContent = '';
        $('banner').classList.add('hide');
      }
    }
    if (fireHeld) tryFire();
  }
  if (now - lastSample > 80) {
    lastSample = now;
    const px = samplePixels();
    if (st === 'playing' || st === 'countdown') $('cross').classList.toggle('lock', det.isOnTarget(px));
    if (st === 'waiting' || st === 'lobby') $('liveSwatch').style.background = Detector.average(px);
  }
}
loop();

// ---------------- PWA ----------------
if (!DEMO && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* self-signed certs block SW registration; the game still works */ });
}

// expose a tiny debug hook for automated tests
window.__barq = { det, socket, get room() { return room; }, samplePixels };
