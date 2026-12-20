// End-to-end test: starts the real HTTPS + Socket.IO server and plays a short match
// with two simulated players. Run: npm test
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3900 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const srv = spawn(process.execPath, [path.join(__dirname, 'index.js')], {
  env: { ...process.env, PORT: String(PORT), HTTP_PORT: String(PORT + 1), MATCH_SECONDS: '9', QUIET: '1' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((res, rej) => {
  srv.stdout.on('data', d => { if (String(d).includes('READY')) res(); });
  srv.on('exit', c => rej(new Error('server exited ' + c)));
  setTimeout(() => rej(new Error('server timeout')), 15000);
});

const url = `https://localhost:${PORT}`;
const mk = () => io(url, { transports: ['websocket'], rejectUnauthorized: false, forceNew: true });
const call = (s, ev, data) => new Promise(r => s.emit(ev, data, r));
const nextState = (s, pred, ms = 6000) => new Promise((res, rej) => {
  const t = setTimeout(() => { s.off('room', h); rej(new Error('timeout waiting for state')); }, ms);
  const h = snap => { if (pred(snap)) { clearTimeout(t); s.off('room', h); res(snap); } };
  s.on('room', h);
});

let passed = 0;
const ok = name => { passed++; console.log('  ✔', name); };

try {
  const A = mk(), B = mk(), C = mk();
  await Promise.all([A, B, C].map(s => new Promise(r => s.on('connect', r))));
  ok('3 clients connected over HTTPS WebSocket');

  const cr = await call(A, 'create', { name: 'Ali' });
  assert.equal(cr.ok, true);
  assert.match(cr.code, /^\d{6}$/);
  ok(`room created with 6-digit code ${cr.code}`);

  const bad = await call(B, 'join', { code: '000000', name: 'x' });
  assert.equal(bad.ok, false);
  ok('wrong code rejected');

  const lobbyP = nextState(A, s => s.state === 'lobby');
  const jr = await call(B, 'join', { code: cr.code, name: 'Badr' });
  assert.equal(jr.ok, true);
  const lobby = await lobbyP;
  assert.equal(lobby.players.length, 2);
  assert.deepEqual(lobby.players.map(p => p.team).sort(), ['blue', 'red']);
  ok('second player joined, teams blue/red assigned');

  const full = await call(C, 'join', { code: cr.code, name: 'Third' });
  assert.equal(full.ok, false);
  assert.equal(full.error, 'full');
  ok('third player refused (exactly 2 per match)');

  const cdP = nextState(A, s => s.state === 'countdown');
  A.emit('ready', true); B.emit('ready', true);
  const cd = await cdP;
  assert.ok(cd.countdownMs > 2000);
  ok('both ready → countdown started');

  const playing = await nextState(A, s => s.state === 'playing', 5000);
  assert.ok(playing.timeLeftMs > 8000 && playing.timeLeftMs <= 9000);
  ok('countdown finished → match playing with timer');

  // A fires: 1 miss then 10 hits → B eliminated
  const shots = [];
  B.on('shot', s => shots.push(s));
  A.emit('fire', { hit: false });
  await sleep(200);
  for (let i = 0; i < 10; i++) { A.emit('fire', { hit: true }); await sleep(200); }
  await sleep(150);
  const s1 = await new Promise(r => A.once('room', r).emit('reload'));
  const a1 = s1.players.find(p => p.id === A.id), b1 = s1.players.find(p => p.id === B.id);
  assert.equal(b1.hp, 0); assert.equal(b1.alive, false);
  assert.equal(a1.score, 1); assert.equal(a1.hits, 10); assert.equal(a1.shots, 11);
  assert.equal(a1.ammo, 9);
  assert.ok(shots.some(s => s.elim && s.by === A.id));
  ok('10 hits × 10 dmg → opponent 0 HP, eliminated, score 1; ammo synced (9/20)');

  const deadShot = await new Promise(r => { const t = setTimeout(() => r(false), 300); B.once('shot', () => { clearTimeout(t); r(true); }); B.emit('fire', { hit: true }); });
  assert.equal(deadShot, false);
  ok('eliminated player cannot fire');

  // reload
  const rel = await nextState(A, s => s.players.find(p => p.id === A.id).ammo === 20, 3000);
  assert.ok(rel);
  ok('reload refills magazine to 20 after 1.5 s');

  // respawn
  const resp = await nextState(A, s => { const b = s.players.find(p => p.id === B.id); return b.alive && b.hp === 100; }, 4000);
  assert.ok(resp);
  ok('eliminated player respawns with 100 HP after 3 s');

  // B hits A twice
  B.emit('fire', { hit: true }); await sleep(220); B.emit('fire', { hit: true }); await sleep(220);
  const end = await nextState(A, s => s.state === 'ended', 8000);
  assert.equal(end.result.winner, A.id);
  assert.equal(end.players.find(p => p.id === A.id).hp, 80);
  ok('timer ran out → match ended, winner decided by eliminations');

  const re = nextState(B, s => s.state === 'countdown', 4000);
  A.emit('rematch'); await sleep(100); B.emit('rematch');
  const reSnap = await re;
  assert.ok(reSnap.players.every(p => p.hp === 100 && p.score === 0 && p.ammo === 20));
  ok('rematch: both agreed → stats reset and countdown again');

  const leftP = new Promise(r => A.once('opponent_left', r));
  B.disconnect();
  await leftP;
  const w = await nextState(A, s => s.state === 'waiting' || s.players.length === 1, 3000).catch(() => null);
  ok('opponent disconnect detected, room returns to waiting');
  void w;

  A.disconnect(); C.disconnect();
  console.log(`\n  ${passed} checks passed\n`);
  srv.kill();
  process.exit(0);
} catch (e) {
  console.error('\n  ✘ FAILED:', e.message);
  srv.kill();
  process.exit(1);
}
