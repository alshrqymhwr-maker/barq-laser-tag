// Authoritative match logic. The server owns HP, ammo, scores and the clock;
// clients only say "I fired, and my camera saw the target under the crosshair".

export const CFG = {
  MAX_HP: 100,
  DAMAGE: 10,
  MAG: 20,
  RELOAD_MS: 1500,
  FIRE_MS: 180,
  MATCH_MS: (Number(globalThis.process?.env?.MATCH_SECONDS) || 180) * 1000,
  COUNTDOWN_MS: 3000,
  RESPAWN_MS: 3000,
};

const TEAMS = ['blue', 'red'];

function newCode(rooms) {
  for (let i = 0; i < 1000; i++) {
    const c = String(Math.floor(100000 + Math.random() * 900000));
    if (!rooms.has(c)) return c;
  }
  throw new Error('no free room codes');
}

function cleanName(n) {
  return String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Player';
}

function resetPlayer(p) {
  Object.assign(p, {
    hp: CFG.MAX_HP, ammo: CFG.MAG, score: 0, hits: 0, shots: 0,
    alive: true, reloadUntil: 0, respawnAt: 0, lastFire: 0, rematch: false,
  });
}

export function attachGame(io) {
  const rooms = new Map();
  const timers = new WeakMap();

  const now = () => Date.now();

  function snapshot(room) {
    const t = now();
    return {
      code: room.code,
      state: room.state,
      timeLeftMs: room.state === 'playing' ? Math.max(0, room.endsAt - t) : room.state === 'ended' ? 0 : CFG.MATCH_MS,
      countdownMs: room.state === 'countdown' ? Math.max(0, room.goAt - t) : 0,
      cfg: { MAX_HP: CFG.MAX_HP, MAG: CFG.MAG, RELOAD_MS: CFG.RELOAD_MS, FIRE_MS: CFG.FIRE_MS, MATCH_MS: CFG.MATCH_MS },
      result: room.result || null,
      players: room.players.map(p => ({
        id: p.id, name: p.name, team: p.team, hp: p.hp, ammo: p.ammo, score: p.score,
        hits: p.hits, shots: p.shots, alive: p.alive, ready: p.ready, rematch: p.rematch,
        reloadingMs: Math.max(0, p.reloadUntil - t),
        respawnMs: p.alive ? 0 : Math.max(0, p.respawnAt - t),
      })),
    };
  }
  const broadcast = room => io.to(room.code).emit('room', snapshot(room));

  function clearTimers(room) {
    const list = timers.get(room) || [];
    list.forEach(clearTimeout);
    timers.set(room, []);
  }
  function later(room, ms, fn) {
    const id = setTimeout(() => { if (rooms.get(room.code) === room) fn(); }, ms);
    (timers.get(room) || timers.set(room, []).get(room)).push(id);
  }

  function startCountdown(room) {
    clearTimers(room);
    room.players.forEach(resetPlayer);
    room.result = null;
    room.state = 'countdown';
    room.goAt = now() + CFG.COUNTDOWN_MS;
    broadcast(room);
    later(room, CFG.COUNTDOWN_MS, () => {
      room.state = 'playing';
      room.endsAt = now() + CFG.MATCH_MS;
      broadcast(room);
      later(room, CFG.MATCH_MS, () => endMatch(room));
    });
  }

  function endMatch(room) {
    if (room.state !== 'playing') return;
    clearTimers(room);
    room.state = 'ended';
    const [a, b] = room.players;
    let winner = null;
    if (a && b) {
      if (a.score !== b.score) winner = a.score > b.score ? a.id : b.id;
      else if (a.hits !== b.hits) winner = a.hits > b.hits ? a.id : b.id;
      else if (a.hp !== b.hp) winner = a.hp > b.hp ? a.id : b.id;
    } else if (a) winner = a.id;
    room.result = { winner, draw: !winner };
    room.players.forEach(p => { p.rematch = false; });
    broadcast(room);
  }

  function finishReload(room, p) {
    if (p.reloadUntil && now() >= p.reloadUntil - 5) {
      p.reloadUntil = 0;
      p.ammo = CFG.MAG;
      broadcast(room);
    }
  }
  function startReload(room, p) {
    if (p.reloadUntil || p.ammo === CFG.MAG) return;
    p.reloadUntil = now() + CFG.RELOAD_MS;
    later(room, CFG.RELOAD_MS, () => finishReload(room, p));
    broadcast(room);
  }

  io.on('connection', socket => {
    let room = null;
    const me = () => room && room.players.find(p => p.id === socket.id);

    function enter(r, name, cb) {
      const p = { id: socket.id, name: cleanName(name), team: TEAMS.find(t => !r.players.some(q => q.team === t)), ready: false };
      resetPlayer(p);
      r.players.push(p);
      room = r;
      socket.join(r.code);
      cb && cb({ ok: true, code: r.code, you: socket.id, team: p.team });
      if (r.players.length === 2) r.state = 'lobby';
      broadcast(r);
    }

    socket.on('create', (msg = {}, cb) => {
      if (room) leave();
      const code = newCode(rooms);
      const r = { code, players: [], state: 'waiting', result: null };
      rooms.set(code, r);
      enter(r, msg.name, cb);
    });

    socket.on('join', (msg = {}, cb) => {
      const code = String(msg.code || '').replace(/\D/g, '');
      const r = rooms.get(code);
      if (!r) return cb && cb({ ok: false, error: 'not_found' });
      if (r.players.some(p => p.id === socket.id)) return cb && cb({ ok: true, code, you: socket.id });
      if (r.players.length >= 2) return cb && cb({ ok: false, error: 'full' });
      if (room) leave();
      enter(r, msg.name, cb);
    });

    socket.on('ready', (val = true) => {
      const p = me();
      if (!p || room.state !== 'lobby') return;
      p.ready = !!val;
      if (room.players.length === 2 && room.players.every(q => q.ready)) startCountdown(room);
      else broadcast(room);
    });

    socket.on('fire', (msg = {}) => {
      const p = me();
      if (!p || room.state !== 'playing' || !p.alive) return;
      const t = now();
      if (t - p.lastFire < CFG.FIRE_MS - 20) return;
      if (p.reloadUntil) { finishReload(room, p); if (p.reloadUntil) return; }
      if (p.ammo <= 0) return;
      p.lastFire = t;
      p.ammo--;
      p.shots++;
      const opp = room.players.find(q => q.id !== p.id);
      let hit = false, elim = false;
      if (msg.hit === true && opp && opp.alive) {
        hit = true;
        p.hits++;
        opp.hp = Math.max(0, opp.hp - CFG.DAMAGE);
        if (opp.hp === 0) {
          elim = true;
          p.score++;
          opp.alive = false;
          opp.respawnAt = t + CFG.RESPAWN_MS;
          opp.reloadUntil = 0;
          later(room, CFG.RESPAWN_MS, () => {
            if (room && room.state === 'playing' && opp && !opp.alive) {
              opp.alive = true; opp.hp = CFG.MAX_HP; opp.ammo = CFG.MAG; opp.respawnAt = 0;
              broadcast(room);
            }
          });
        }
      }
      io.to(room.code).emit('shot', { by: p.id, hit, elim, target: opp ? opp.id : null });
      if (p.ammo === 0) startReload(room, p);
      broadcast(room);
    });

    socket.on('reload', () => {
      const p = me();
      if (!p || room.state !== 'playing' || !p.alive) return;
      startReload(room, p);
    });

    socket.on('rematch', () => {
      const p = me();
      if (!p || room.state !== 'ended') return;
      p.rematch = true;
      if (room.players.length === 2 && room.players.every(q => q.rematch)) startCountdown(room);
      else broadcast(room);
    });

    function leave() {
      if (!room) return;
      const r = room;
      room = null;
      socket.leave(r.code);
      r.players = r.players.filter(p => p.id !== socket.id);
      if (!r.players.length) { clearTimers(r); rooms.delete(r.code); return; }
      clearTimers(r);
      r.state = 'waiting';
      r.result = null;
      r.players.forEach(p => { resetPlayer(p); p.ready = false; });
      io.to(r.code).emit('opponent_left');
      broadcast(r);
    }
    socket.on('leave', leave);
    socket.on('disconnect', leave);
  });

  return { rooms };
}
