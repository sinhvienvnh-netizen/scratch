'use strict';
// Per-recipient state broadcast with Area-of-Interest culling and compact payloads.
// Only clients that said hello{compact:true} get the compact format; everybody else keeps the legacy messages.
//
// Compact messages (no "version", no "roomCode", short keys, integer coordinates):
//   {t:'bs', b:[[i,x,y,d,g,a], ...]}   near bots, every botNearEvery sim ticks (30 Hz default)
//   {t:'bf', b:[[i,x,y,a], ...]}       far bots + recently dead bots, every botFarEvery ticks (2 Hz) - minimap dots
//   {t:'ps', p:[{i,x,y,d,w,h}, ...]}   other players (i=id, d=dir, w=gun, h=hp)
//   {t:'f',  i,x,y,d,w,m[,l]}          a shot (i=shooter, w=gun, m=damage, l=lag compensation in ms)
const R = Math.round;
const norm = d => { d = ((d + 180) % 360 + 360) % 360 - 180; return d === -180 ? 180 : d; };

function within(m, x, y, r2) { // recipient without a known position gets everything (first moments of a match)
  if (!m.pos) return true;
  const dx = m.pos.x - x, dy = m.pos.y - y; return dx * dx + dy * dy <= r2;
}

// called once per bot-sim tick for a room that has a simulation
function sendBotsForTick(room, send, cfg) {
  const sim = room.sim, tickNo = sim.tickNo, r2 = cfg.aoiRadius * cfg.aoiRadius;
  const near = tickNo % cfg.botNearEvery === 0, far = tickNo % cfg.botFarEvery === 0;
  const dead = room._deadSeen || (room._deadSeen = new Map());
  for (const b of sim.bots) if (!b.alive && !dead.has(b.i)) dead.set(b.i, tickNo);
  if (!near && !far) return;
  for (const m of room.players.values()) {
    if (m.connection !== 'ONLINE' || !m.compact) continue;
    if (near) {
      const list = [];
      for (const b of sim.bots) {
        if (b.alive) { if (within(m, b.x, b.y, r2)) list.push([b.i, R(b.x), R(b.y), R(norm(b.face)), b.gun > 0 ? 1 : 0, 1]); }
        else if (tickNo - dead.get(b.i) < 10 && within(m, b.x, b.y, r2)) list.push([b.i, R(b.x), R(b.y), R(norm(b.face)), b.gun > 0 ? 1 : 0, 0]); // announce a fresh death immediately
      }
      if (list.length) send(m, { t: 'bs', b: list });
    }
    if (far) {
      const list = [];
      for (const b of sim.bots) if (!b.alive || !within(m, b.x, b.y, r2)) list.push([b.i, R(b.x), R(b.y), b.alive ? 1 : 0]);
      if (list.length) send(m, { t: 'bf', b: list });
    }
  }
}

// called from the 100 ms snapshot tick. Returns after sending; clears the dirty flags itself.
function sendPlayersForTick(room, tickCounter, send, cfg) {
  const r2 = cfg.aoiRadius * cfg.aoiRadius, members = [...room.players.values()];
  const dirty = members.filter(m => m.dirty && m.pos);
  const farCycle = tickCounter % cfg.farPlayerEveryTicks === 0;
  const compact = (m) => ({ i: m.playerId, x: R(m.pos.x), y: R(m.pos.y), d: R(m.pos.dir), w: m.pos.gun, h: m.pos.hp, s: m.pos.st });
  for (const m of members) {
    if (m.connection !== 'ONLINE') continue;
    if (!m.compact) { // legacy path: unchanged behaviour
      if (!dirty.length) continue;
      const others = dirty.filter(e => e.playerId !== m.playerId).map(e => Object.assign({ playerId: e.playerId }, e.pos));
      if (others.length) send(m, { type: 'snapshot', players: others });
      continue;
    }
    const out = [];
    for (const e of members) {
      if (e === m || !e.pos) continue;
      const isNear = within(m, e.pos.x, e.pos.y, r2);
      if (isNear ? e.dirty : farCycle) out.push(compact(e)); // near: only when changed; far: everybody, 2 Hz
    }
    if (out.length) send(m, { t: 'ps', p: out });
  }
  for (const m of dirty) m.dirty = false;
}

// shot relay with lag compensation: advance the bullet origin by the shooter's latency (capped)
function compensate(msg, serverNow, cfg) {
  let lag = 0;
  if (msg.ts !== undefined) lag = Math.max(0, Math.min(cfg.lagCompMaxMs, serverNow - msg.ts));
  if (!lag) return { x: msg.x, y: msg.y, lag: 0 };
  const d = cfg.bulletSpeedUps * lag / 1000, a = msg.dir * Math.PI / 180;
  return { x: msg.x + Math.sin(a) * d, y: msg.y + Math.cos(a) * d, lag };
}

module.exports = { sendBotsForTick, sendPlayersForTick, compensate };
