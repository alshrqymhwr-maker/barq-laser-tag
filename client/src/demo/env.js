// Demo build (npm run build:demo): no server and no camera needed.
// Runs the REAL server match logic (server/game.js) inside the page against a bot,
// and draws a fake camera feed of a room with an opponent in a red shirt.
import { attachGame } from '../../../server/game.js';
import { FakeCam } from './fakecam.js';

export const DEMO = true;

// ---- tiny in-page Socket.IO stand-in ----
const LAT = 25;
class Hub {
  constructor() { this.rooms = new Map(); this.connCb = null; }
  on(ev, cb) { if (ev === 'connection') this.connCb = cb; }
  to(code) { return { emit: (ev, data) => (this.rooms.get(code) || new Set()).forEach(s => s.client._deliver(ev, data)) }; }
}
const hub = new Hub();
const game = attachGame(hub);
let nextId = 1;

class ServerSide {
  constructor(client) { this.client = client; this.id = client.id; this.h = {}; this.joined = new Set(); }
  on(ev, cb) { this.h[ev] = cb; }
  join(code) { if (!hub.rooms.has(code)) hub.rooms.set(code, new Set()); hub.rooms.get(code).add(this); this.joined.add(code); }
  leave(code) { hub.rooms.get(code)?.delete(this); this.joined.delete(code); }
}
class Client {
  constructor() {
    this.id = 'p' + nextId++;
    this.connected = true;
    this.h = {};
    this.srv = new ServerSide(this);
    hub.connCb(this.srv);
    setTimeout(() => this._deliver('connect'), 30);
  }
  on(ev, cb) { (this.h[ev] ||= []).push(cb); return this; }
  off(ev, cb) { this.h[ev] = (this.h[ev] || []).filter(f => f !== cb); return this; }
  once(ev, cb) { const w = d => { this.off(ev, w); cb(d); }; return this.on(ev, w); }
  emit(ev, data, ack) {
    setTimeout(() => {
      const fn = this.srv.h[ev];
      if (fn) fn(data, res => setTimeout(() => ack && ack(res), LAT));
    }, LAT);
    return this;
  }
  _deliver(ev, data) { setTimeout(() => (this.h[ev] || []).slice().forEach(f => f(data)), LAT); }
}

// ---- bot opponent ----
function startBot(code) {
  const bot = new Client();
  let room = null, busy = false;
  const me = () => room?.players.find(p => p.id === bot.id);
  bot.on('room', s => {
    room = s;
    if (s.state === 'lobby' && !me()?.ready) setTimeout(() => bot.emit('ready', true), 1200);
    if (s.state === 'ended' && !me()?.rematch && s.players.find(p => p.id !== bot.id)?.rematch) setTimeout(() => bot.emit('rematch'), 900);
  });
  bot.emit('join', { code, name: 'خصم افتراضي' });
  setInterval(async () => {
    const p = me();
    if (busy || !room || room.state !== 'playing' || !p?.alive) return;
    const opp = room.players.find(q => q.id !== bot.id);
    if (!opp?.alive) return;
    busy = true;
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      bot.emit('fire', { hit: Math.random() < 0.3 });
      await new Promise(r => setTimeout(r, 220));
    }
    await new Promise(r => setTimeout(r, 900 + Math.random() * 1800));
    busy = false;
  }, 300);
}

export function connect() {
  const c = new Client();
  const emit = c.emit.bind(c);
  c.emit = (ev, data, ack) => {
    if (ev === 'create') return emit(ev, data, res => { ack && ack(res); if (res?.ok) setTimeout(() => startBot(res.code), 1800); });
    return emit(ev, data, ack);
  };
  return c;
}

let cam = null;
export function makeSampler() {
  cam ||= new FakeCam(document.getElementById('app'));
  return cam.sampler;
}
export async function openCamera(video) {
  video.classList.add('hide');
  cam ||= new FakeCam(document.getElementById('app'));
  cam.start();
}
export { game };
