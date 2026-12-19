'use strict';
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { load } = require('./config');
const { validate } = require('./validator');
const { PlayerManager } = require('./player-manager');
const { RoomManager } = require('./room-manager');
const { PresenceManager } = require('./presence-manager');
const { MessageRouter } = require('./message-router');

function originAllowed(origin, cfg) {
  if (!origin) return cfg.allowNoOrigin;
  for (const rule of cfg.allowedOrigins) {
    if (rule === '*') return true;
    if (rule === origin) return true;
    const m = /^(https?:\/\/)\*\.(.+)$/.exec(rule);
    if (m && origin.startsWith(m[1]) && origin.endsWith('.' + m[2]) && !origin.slice(m[1].length).includes('/')) return true;
  }
  return false;
}

function createServer(overrides = {}) {
  const cfg = Object.assign(load(), overrides);
  const verbose = !!cfg.verbose;
  const log = (...a) => { if (verbose) console.log(new Date().toISOString(), ...a); }; // never log tokens
  const players = new PlayerManager();
  const rooms = new RoomManager({ capacity: cfg.maxRoomSize });
  const send = (p, msg) => {
    const ws = p._ws;
    if (!ws || ws.readyState !== 1) return;
    msg.version = cfg.version; ws.send(JSON.stringify(msg));
  };
  const presence = new PresenceManager({ send, version: cfg.version });
  const router = new MessageRouter({ players, rooms, presence, config: cfg, log });
  const stats = { connections: 0, rejectedOrigin: 0, badMessages: 0, rateLimited: 0 };

  const httpServer = http.createServer((req, res) => {
    if (req.url === '/healthz') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: players.size })); }
    else if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); res.end('FFBOT multiplayer server OK'); }
    else { res.writeHead(404); res.end(); }
  });
  const wss = new WebSocketServer({ server: httpServer, maxPayload: cfg.maxPayload,
    verifyClient: (info, cb) => { if (originAllowed(info.origin, cfg)) cb(true); else { stats.rejectedOrigin++; cb(false, 403, 'Origin not allowed'); } } });

  function startGrace(p) {
    if (p._graceTimer) clearTimeout(p._graceTimer);
    p._graceTimer = setTimeout(() => { p._graceTimer = null; expire(p); }, cfg.reconnectGraceMs);
    if (p._graceTimer.unref) p._graceTimer.unref();
  }
  function expire(p) {
    if (p.connection !== 'RECONNECTING') return;
    log('grace expired', p.playerId);
    router.leaveRoom(p, 'timeout'); players.remove(p);
  }
  function dropSocket(ws, intentional) {
    const p = ws._player; if (!p || p._ws !== ws) return; // stale socket (already replaced) -> ignore
    p._ws = null;
    if (intentional) { router.leaveRoom(p, 'left'); players.remove(p); return; }
    p.connection = 'RECONNECTING';
    if (p.roomCode) {
      const room = rooms.get(p.roomCode);
      presence.toRoom(room, { type: 'player_reconnecting', roomCode: room.code, playerId: p.playerId, graceMs: cfg.reconnectGraceMs });
    }
    startGrace(p);
  }

  wss.on('connection', (ws) => {
    stats.connections++;
    ws._player = null; ws._missed = 0; ws._bad = 0; ws._tokens = cfg.rateBurst; ws._last = Date.now();
    ws.on('pong', () => { ws._missed = 0; });
    const direct = (msg) => { msg.version = cfg.version; if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
    const bad = (code, message) => { stats.badMessages++; direct({ type: 'error', code, message }); if (++ws._bad >= 5) ws.close(1008, 'too many invalid messages'); };

    ws.on('message', (data, isBinary) => {
      // token bucket rate limit
      const now = Date.now(); ws._tokens = Math.min(cfg.rateBurst, ws._tokens + (now - ws._last) / 1000 * cfg.ratePerSec); ws._last = now;
      if (ws._tokens < 1) { stats.rateLimited++; direct({ type: 'error', code: 'RATE_LIMITED', message: 'slow down' }); if (++ws._bad >= 5) ws.close(1008, 'rate limited'); return; }
      ws._tokens -= 1;
      if (isBinary) return bad('BAD_FORMAT', 'text messages only');
      let obj; try { obj = JSON.parse(data.toString('utf8')); } catch (e) { return bad('BAD_JSON', 'invalid json'); }
      const v = validate(obj);
      if (!v.ok) return bad(v.code, v.message);
      const msg = v.msg;
      if (!ws._player) {
        if (msg.type !== 'hello') return bad('HELLO_REQUIRED', 'send hello first');
        return doHello(ws, msg, direct);
      }
      try { router.handle(ws._player, msg); } catch (e) { console.error('handler error', e && (process.env.DEBUG_STACK ? e.stack : e.message)); direct({ type: 'error', code: 'INTERNAL', message: 'internal error' }); }
    });
    ws.on('close', (code) => { dropSocket(ws, code === 1000); });
    ws.on('error', () => {});
  });

  function doHello(ws, msg, direct) {
    let p = null, resumed = false, reason;
    if (msg.reconnectToken) {
      p = players.findByToken(msg.reconnectToken);
      if (p && p.connection !== 'LEFT') {
        // invalidate the old session's socket, bind the new one
        const old = p._ws; p._ws = ws; ws._player = p; resumed = true;
        if (old) { old._player = null; try { old.close(4001, 'replaced'); } catch (e) {} }
        if (p._graceTimer) { clearTimeout(p._graceTimer); p._graceTimer = null; }
        const was = p.connection; p.connection = 'ONLINE';
        if (msg.name) p.displayName = msg.name; if (msg.avatarId !== undefined) p.avatarId = msg.avatarId;
      } else { p = null; reason = 'token_expired'; }
    }
    if (!p) {
      p = players.create({ name: msg.name, avatarId: msg.avatarId });
      p._ws = ws; ws._player = p;
    }
    direct({ type: 'connected', playerId: p.playerId, reconnectToken: p._token, resumed, reason: reason || null, graceMs: cfg.reconnectGraceMs,
      maxRoomSize: cfg.maxRoomSize, displayName: p.displayName });
    if (resumed && p.roomCode) {
      const room = rooms.get(p.roomCode);
      direct({ type: 'room_state', room: presence.snapshot(room) });
      presence.toRoom(room, { type: 'player_updated', roomCode: room.code, player: presence.view(room, p) }, p.playerId);
    }
  }

  const hb = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws._missed >= cfg.maxMissedPongs) { ws.terminate(); continue; }
      ws._missed++; try { ws.ping(); } catch (e) {}
    }
  }, cfg.pingIntervalMs);
  const tick = setInterval(() => {
    for (const room of rooms.rooms.values()) {
      if (room.status !== 'PLAYING') continue;
      const dirty = [...room.players.values()].filter(m => m.dirty && m.pos);
      if (!dirty.length) continue;
      const list = dirty.map(m => Object.assign({ playerId: m.playerId }, m.pos));
      for (const m of room.players.values()) {
        if (m.connection !== 'ONLINE') continue;
        const others = list.filter(e => e.playerId !== m.playerId); if (others.length) send(m, { type: 'snapshot', players: others });
      }
      dirty.forEach(m => { m.dirty = false; });
    }
    const now = Date.now();
    for (const room of [...rooms.rooms.values()]) if (room.status === 'PLAYING' && now - room.matchStartedAt > cfg.matchMaxMs) {
      for (const m of room.players.values()) m.alive = false; router.checkGameOver(room);
    }
  }, cfg.tickMs);
  tick.unref();
  // MP-04: fixed-step bot simulation (30 Hz, catch-up capped), snapshot to every player ~10x/s
  let botNext = Date.now();
  const botLoop = setInterval(() => {
    const now = Date.now(); let steps = 0;
    while (botNext <= now && steps < 5) { botNext += cfg.botTickMs; steps++; for (const room of rooms.rooms.values()) if (room.sim && room.status === 'PLAYING') { room.sim.setTargets([...room.players.values()].filter(m => m.alive && m.pos && m.connection === 'ONLINE').map(m => ({ id: m.playerId, x: m.pos.x, y: m.pos.y }))); room.sim.tick(); for (const li of room.sim.lootEvents.splice(0)) { const lm = { type: 'loot_taken', roomCode: room.code, index: li }; for (const m of room.players.values()) if (m.connection === 'ONLINE') send(m, lm); } for (const ev of room.sim.events.splice(0)) { const fm = { type: 'bot_fired', roomCode: room.code, x: ev.x, y: ev.y, dir: ev.dir, dmg: ev.dmg }; for (const m of room.players.values()) if (m.connection === 'ONLINE') send(m, fm); } if (room.sim.tickNo % cfg.botSendEvery === 0) { const msg = { type: 'bots_state', roomCode: room.code, bots: room.sim.snapshot() }; for (const m of room.players.values()) if (m.connection === 'ONLINE') send(m, msg); } } }
    if (botNext < now - 500) botNext = now;
  }, 15);
  botLoop.unref();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const room of [...rooms.rooms.values()]) {
      if (now - room.lastActivity > cfg.roomIdleMs) {
        for (const m of room.players.values()) presence.toPlayer(m, { type: 'room_closed', roomCode: room.code, reason: 'idle' });
        rooms.close(room.code); log('room closed (idle)', room.code);
      }
    }
  }, Math.min(cfg.roomIdleMs, 60000));
  hb.unref(); sweep.unref();

  return {
    cfg, players, rooms, stats, httpServer, wss,
    listen: (port = cfg.port) => new Promise(r => httpServer.listen(port, () => r(httpServer.address().port))),
    close: () => new Promise(r => {
      clearInterval(hb); clearInterval(sweep); clearInterval(tick); clearInterval(botLoop);
      for (const room of [...rooms.rooms.values()]) { for (const m of room.players.values()) presence.toPlayer(m, { type: 'room_closed', roomCode: room.code, reason: 'server_shutdown' }); }
      for (const p of players.byId.values()) if (p._graceTimer) clearTimeout(p._graceTimer);
      for (const ws of wss.clients) ws.terminate();
      wss.close(() => httpServer.close(() => r()));
    })
  };
}

module.exports = { createServer, originAllowed };
if (require.main === module) {
  const srv = createServer({ verbose: true });
  srv.listen().then(port => console.log('FFBOT multiplayer server listening on :' + port + ' (use wss:// behind a TLS reverse proxy for public Internet)'));
  const stop = () => srv.close().then(() => process.exit(0)); process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
