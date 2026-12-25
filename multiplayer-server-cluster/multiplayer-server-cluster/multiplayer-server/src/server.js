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

const { originAllowed } = require('./origin');
const { startHeartbeat } = require('./cluster-worker');
const { sendBotsForTick, sendPlayersForTick } = require('./broadcast');

function createServer(overrides = {}) {
  const cfg = Object.assign(load(), overrides);
  const verbose = !!cfg.verbose;
  const log = (...a) => { if (verbose) console.log(new Date().toISOString(), ...a); }; // never log tokens
  const players = new PlayerManager();
  const rooms = new RoomManager({ capacity: cfg.maxRoomSize });
  const send = (p, msg) => {
    const ws = p._ws;
    if (!ws || ws.readyState !== 1) return;
    if (msg.t === undefined) msg.version = cfg.version; ws.send(JSON.stringify(msg)); // compact messages carry no version
  };
  const presence = new PresenceManager({ send, version: cfg.version });
  let cluster = { stop() {}, beat() {}, active: false };
  const onRoomsChanged = () => { if (cluster.active) cluster.beat(); }; // push the room list to the master right away
  const router = new MessageRouter({ players, rooms, presence, config: cfg, log, onRoomsChanged });
  const stats = { connections: 0, rejectedOrigin: 0, badMessages: 0, rateLimited: 0 };
  // event-loop lag monitor: if this stays above ~30 ms the instance is CPU-starved (typical on Render free) and players will see stop-and-go movement
  let lagLast = Date.now(), lagEma = 0, lagPeak = 0;
  const lagTimer = setInterval(() => { const n = Date.now(), lag = Math.max(0, n - lagLast - 100); lagLast = n; lagEma += (lag - lagEma) * 0.1; lagPeak = Math.max(lagPeak * 0.97, lag); }, 100); lagTimer.unref();

  const httpServer = http.createServer((req, res) => {
    if (req.url === '/healthz' || req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: players.size, loopLagMs: Math.round(lagEma), loopLagPeakMs: Math.round(lagPeak) })); }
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
    p.compact = !!msg.compact; // opt-in short field names + area-of-interest culling
    direct({ type: 'connected', playerId: p.playerId, reconnectToken: p._token, resumed, reason: reason || null, graceMs: cfg.reconnectGraceMs,
      maxRoomSize: cfg.maxRoomSize, displayName: p.displayName, serverTime: Date.now(), compact: p.compact });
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
  let snapTick = 0;
  const tick = setInterval(() => {
    snapTick++;
    for (const room of rooms.rooms.values()) {
      if (room.status !== 'PLAYING') continue;
      sendPlayersForTick(room, snapTick, send, cfg);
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
    while (botNext <= now && steps < 5) {
      botNext += cfg.botTickMs; steps++;
      for (const room of rooms.rooms.values()) {
        if (!room.sim || room.status !== 'PLAYING') continue;
        room.sim.setTargets([...room.players.values()].filter(m => m.alive && m.pos && m.connection === 'ONLINE').map(m => ({ id: m.playerId, x: m.pos.x, y: m.pos.y })));
        room.sim.tick();
        for (const li of room.sim.lootEvents.splice(0)) { const lm = { type: 'loot_taken', roomCode: room.code, index: li }; for (const m of room.players.values()) if (m.connection === 'ONLINE') send(m, lm); }
        for (const ev of room.sim.events.splice(0)) { const fm = { type: 'bot_fired', roomCode: room.code, x: ev.x, y: ev.y, dir: ev.dir, dmg: ev.dmg }; for (const m of room.players.values()) if (m.connection === 'ONLINE') send(m, fm); }
        // legacy clients: whole snapshot every botSendEvery ticks (10 Hz). compact clients: area-of-interest culled, near 30 Hz / far 2 Hz.
        if (room.sim.tickNo % cfg.botSendEvery === 0) { let msg = null; for (const m of room.players.values()) if (m.connection === 'ONLINE' && !m.compact) send(m, msg || (msg = { type: 'bots_state', roomCode: room.code, bots: room.sim.snapshot() })); }
        sendBotsForTick(room, send, cfg);
      }
    }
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
    get cluster() { return cluster; },
    listen: (port = cfg.port) => new Promise(r => httpServer.listen(port, () => {
      // worker mode: only when MASTER_URL and a public URL are known; otherwise run standalone
      if (cfg.masterUrl && !cfg.publicWsUrl) console.warn('[worker] MASTER_URL is set but PUBLIC_WS_URL is empty: heartbeat disabled, running standalone');
      cluster = startHeartbeat({ cfg, rooms, players, log });
      r(httpServer.address().port);
    })),
    close: () => new Promise(r => {
      cluster.stop(); clearInterval(hb); clearInterval(sweep); clearInterval(tick); clearInterval(botLoop);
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
