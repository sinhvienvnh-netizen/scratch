'use strict';
// FFBOT Master (matchmaker). Very light: no rooms, no game logic.
//  - Workers connect to  /cluster  and send HEARTBEAT every ~5 s (authenticated with CLUSTER_SECRET).
//  - Players connect to  /  and send FIND_MATCH; the master answers REDIRECT {workerUrl, roomId, action}.
//  - GET /health  -> 200 OK (for UptimeRobot); GET /status -> worker summary (no secrets).
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { originAllowed } = require('./origin');

const ROOM_RE = /^[A-HJ-NP-Z2-9]{5}$/;
const WS_URL_RE = /^wss?:\/\/[A-Za-z0-9.\-]+(:\d{1,5})?(\/[A-Za-z0-9._~\-\/]*)?$/;
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };

function loadMasterConfig(env = process.env) {
  return {
    port: num(env.PORT, 3000),
    clusterSecret: env.CLUSTER_SECRET || '',
    maxRoomsPerWorker: num(env.MAX_ROOMS_PER_WORKER, 4),
    maxRssMb: num(env.MAX_WORKER_RSS_MB, 440),      // above this a worker is considered overloaded (512 MB plan)
    workerTimeoutMs: num(env.WORKER_TIMEOUT_MS, 15000),
    sweepMs: num(env.SWEEP_MS, 1000),
    allowedOrigins: (env.ALLOWED_ORIGINS === undefined
      ? 'https://turbowarp.org,https://*.turbowarp.org,http://localhost:8000,http://localhost:3000'
      : env.ALLOWED_ORIGINS).split(',').map(s => s.trim()).filter(Boolean),
    allowNoOrigin: env.ALLOW_NO_ORIGIN !== '0',
    clientRatePerSec: num(env.MASTER_CLIENT_RATE, 5)
  };
}

function secretOk(expected, given) {
  if (!expected) return true;                       // dev mode (a warning is logged at start-up)
  if (typeof given !== 'string') return false;
  const a = crypto.createHash('sha256').update(expected).digest();
  const b = crypto.createHash('sha256').update(given).digest();
  return crypto.timingSafeEqual(a, b);
}

function createMaster(overrides = {}) {
  const cfg = Object.assign(loadMasterConfig(), overrides);
  const log = (...a) => { if (cfg.verbose) console.log(new Date().toISOString(), '[master]', ...a); };
  /** @type {Map<string, {url:string, rooms:number, players:number, rssMb:number, roomList:Array, lastSeen:number, ws:any}>} */
  const workers = new Map();
  const stats = { heartbeats: 0, badSecret: 0, findMatch: 0, redirects: 0, noCapacity: 0, expired: 0 };
  if (!cfg.clusterSecret) console.warn('[master] WARNING: CLUSTER_SECRET is empty - anybody can register as a worker. Set it in production.');

  const usable = (w) => w.rooms < cfg.maxRoomsPerWorker && w.rssMb < cfg.maxRssMb;
  const order = (a, b) => (a.rooms - b.rooms) || (a.players - b.players) || (a.rssMb - b.rssMb) || (a.url < b.url ? -1 : 1);

  // ---- routing -------------------------------------------------------------------------------
  function findMatch(req) {
    const exclude = new Set(Array.isArray(req.exclude) ? req.exclude : []);
    const list = [...workers.values()].filter(w => !exclude.has(w.url));
    if (req.roomId) {                                                // friend room: the worker that holds it
      for (const w of list) if (w.roomList.some(r => r.code === req.roomId)) return { workerUrl: w.url, roomId: req.roomId, action: 'join', w };
      return { error: 'ROOM_NOT_FOUND' };
    }
    if (req.mode === 'quick') {                                      // fill a waiting room that still has space (fullest first)
      let best = null;
      for (const w of list) for (const r of w.roomList) if (r.status === 'W' && r.players < r.capacity && (!best || r.players > best.r.players)) best = { w, r };
      if (best) return { workerUrl: best.w.url, roomId: best.r.code, action: 'join', w: best.w };
    }
    const cands = list.filter(usable).sort(order);                   // create a room on the least loaded worker
    if (!cands.length) return { error: list.length ? 'NO_CAPACITY' : 'NO_WORKER' };
    const w = cands[0]; w.rooms++;                                   // reserve now; next heartbeat overwrites with the truth
    return { workerUrl: w.url, roomId: null, action: 'create', w };
  }

  // ---- http ----------------------------------------------------------------------------------
  const httpServer = http.createServer((req, res) => {
    const url = (req.url || '').split('?')[0];
    if (url === '/health' || url === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('OK'); return; }
    if (url === '/status') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, workers: [...workers.values()].map(w => ({ url: w.url, rooms: w.rooms, players: w.players, rssMb: w.rssMb, ageMs: Date.now() - w.lastSeen })), stats }));
      return;
    }
    if (url === '/') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); res.end('FFBOT master OK'); return; }
    res.writeHead(404); res.end();
  });

  // ---- websockets: two endpoints --------------------------------------------------------------
  const clientWss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const workerWss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  httpServer.on('upgrade', (req, socket, head) => {
    const path = (req.url || '').split('?')[0];
    if (path === '/cluster') {                                       // server-to-server: no Origin check, secret checked on every HEARTBEAT
      workerWss.handleUpgrade(req, socket, head, ws => workerWss.emit('connection', ws, req));
    } else if (path === '/' || path === '') {
      if (!originAllowed(req.headers.origin, cfg)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
      clientWss.handleUpgrade(req, socket, head, ws => clientWss.emit('connection', ws, req));
    } else { socket.write('HTTP/1.1 404 Not Found\r\n\r\n'); socket.destroy(); }
  });

  workerWss.on('connection', (ws) => {
    let registered = null, bad = 0;
    ws.on('message', (data) => {
      let m; try { m = JSON.parse(data.toString('utf8')); } catch (e) { if (++bad >= 3) ws.close(1008); return; }
      if (!m || m.type !== 'HEARTBEAT') { if (++bad >= 3) ws.close(1008); return; }
      if (!secretOk(cfg.clusterSecret, m.secret)) { stats.badSecret++; ws.close(1008, 'bad secret'); return; }
      if (typeof m.url !== 'string' || m.url.length > 200 || !WS_URL_RE.test(m.url)) { if (++bad >= 3) ws.close(1008); return; }
      const toInt = (v, lim) => { v = Math.floor(Number(v)); return Number.isFinite(v) && v >= 0 ? Math.min(v, lim) : 0; };
      const roomList = (Array.isArray(m.roomList) ? m.roomList : []).slice(0, 16).filter(r => r && ROOM_RE.test(r.code)).map(r => ({
        code: r.code, players: toInt(r.players, 100), capacity: toInt(r.capacity, 100) || 40, status: r.status === 'P' ? 'P' : 'W' }));
      if (m.draining) { workers.delete(m.url); return; }
      registered = m.url; stats.heartbeats++;
      const w = workers.get(m.url) || { url: m.url };
      Object.assign(w, { rooms: toInt(m.rooms, 1000), players: toInt(m.players, 100000), rssMb: toInt(m.rssMb, 100000), roomList, lastSeen: Date.now(), ws });
      if (!workers.has(m.url)) log('worker registered', m.url);
      workers.set(m.url, w);
    });
    ws.on('close', () => { if (registered) { const w = workers.get(registered); if (w && w.ws === ws) { workers.delete(registered); log('worker disconnected', registered); } } });
    ws.on('error', () => {});
  });

  clientWss.on('connection', (ws) => {
    let bad = 0, tokens = cfg.clientRatePerSec * 2, last = Date.now();
    const reply = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
    ws.on('message', (data) => {
      const now = Date.now(); tokens = Math.min(cfg.clientRatePerSec * 2, tokens + (now - last) / 1000 * cfg.clientRatePerSec); last = now;
      if (tokens < 1) { reply({ type: 'ERROR', code: 'RATE_LIMITED' }); if (++bad >= 5) ws.close(1008); return; }
      tokens -= 1;
      let m; try { m = JSON.parse(data.toString('utf8')); } catch (e) { reply({ type: 'ERROR', code: 'BAD_JSON' }); if (++bad >= 5) ws.close(1008); return; }
      if (!m || m.type !== 'FIND_MATCH') { reply({ type: 'ERROR', code: 'UNKNOWN_TYPE' }); if (++bad >= 5) ws.close(1008); return; }
      const roomId = typeof m.roomId === 'string' && m.roomId ? m.roomId.trim().toUpperCase() : '';
      if (roomId && !ROOM_RE.test(roomId)) { reply({ type: 'ERROR', code: 'BAD_ROOM_ID' }); return; }
      const mode = m.mode === 'quick' ? 'quick' : 'create';
      const exclude = Array.isArray(m.exclude) ? m.exclude.filter(u => typeof u === 'string' && u.length <= 200).slice(0, 8) : [];
      stats.findMatch++;
      const r = findMatch({ roomId, mode, exclude });
      if (r.error) { if (r.error === 'NO_CAPACITY' || r.error === 'NO_WORKER') stats.noCapacity++; reply({ type: 'ERROR', code: r.error }); return; }
      stats.redirects++;
      reply({ type: 'REDIRECT', workerUrl: r.workerUrl, roomId: r.roomId, action: r.action });
    });
    ws.on('error', () => {});
  });

  // ---- sweep: drop silent workers --------------------------------------------------------------
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [url, w] of workers) if (now - w.lastSeen > cfg.workerTimeoutMs) { workers.delete(url); stats.expired++; log('worker expired', url); try { w.ws && w.ws.terminate(); } catch (e) {} }
  }, cfg.sweepMs);
  sweep.unref();

  return {
    cfg, workers, stats, httpServer, findMatch,
    listen: (port = cfg.port) => new Promise(r => httpServer.listen(port, () => r(httpServer.address().port))),
    close: () => new Promise(r => {
      clearInterval(sweep);
      for (const ws of clientWss.clients) ws.terminate();
      for (const ws of workerWss.clients) ws.terminate();
      clientWss.close(); workerWss.close(); httpServer.close(() => r());
      if (httpServer.closeAllConnections) httpServer.closeAllConnections();
    })
  };
}

module.exports = { createMaster, loadMasterConfig };
if (require.main === module) {
  const m = createMaster({ verbose: true });
  m.listen().then(port => console.log('FFBOT master listening on :' + port));
  const stop = () => m.close().then(() => process.exit(0)); process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
