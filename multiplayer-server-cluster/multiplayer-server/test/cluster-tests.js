'use strict';
// Master + 2 Workers on localhost (3000 / 3001 / 3002): load balancing, friend rooms, capacity, failover, security.
const http = require('http');
const BT = { COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean' }, AT = { STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean' };
global.Scratch = { BlockType: BT, ArgumentType: AT, Cast: { toBoolean: v => !!v }, extensions: { register() {}, unsandboxed: true } };
const Ext = require('../../multiplayer-client/ffbot-network-extension.js');
const { createMaster } = require('../src/master');
const { createServer } = require('../src/server');
const { Client, sleep } = require('./client');
const until = async (f, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(20); } return false; };
let ok = 0, bad = 0; const T = (n, c) => { console.log(c ? 'PASS' : 'FAIL', n); c ? ok++ : bad++; };
const get = (port, path) => new Promise(r => http.get({ host: '127.0.0.1', port, path }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => r({ code: res.statusCode, body: b })); }).on('error', e => r({ code: 0, body: String(e) })));
const P = { master: +process.env.MASTER_PORT || 3000, w1: +process.env.W1_PORT || 3001, w2: +process.env.W2_PORT || 3002, w3: 3003 };
const SECRET = 'test-secret-123';
const mkWorker = (port, over = {}) => createServer(Object.assign({ masterUrl: 'ws://127.0.0.1:' + P.master, publicWsUrl: 'ws://127.0.0.1:' + port, clusterSecret: SECRET, heartbeatMs: 150, maxRooms: 2, reconnectGraceMs: 2000 }, over));
const MURL = 'ws://127.0.0.1:' + P.master;
const newExt = (name) => { const e = new Ext(); e._name = name; return e; };
async function enter(e, args = {}) { e.findMatch(Object.assign({ URL: MURL, NAME: e._name, AVATAR: 1, MODE: 'create', ROOM: '' }, args)); }

(async () => {
  const master = createMaster({ port: P.master, clusterSecret: SECRET, workerTimeoutMs: 1500, sweepMs: 100, maxRoomsPerWorker: 2 });
  await master.listen();
  const w1 = mkWorker(P.w1), w2 = mkWorker(P.w2);
  await w1.listen(P.w1); await w2.listen(P.w2);
  const U1 = 'ws://127.0.0.1:' + P.w1, U2 = 'ws://127.0.0.1:' + P.w2;

  // ---- 1. health + registration
  const h1 = await get(P.master, '/health'), h2 = await get(P.w1, '/health');
  T('master /health and worker /health return 200 OK', h1.code === 200 && h1.body === 'OK' && h2.code === 200);
  T('both workers register through HEARTBEAT', await until(() => master.workers.size === 2) && master.workers.has(U1) && master.workers.has(U2));
  const bad3 = mkWorker(P.w3, { clusterSecret: 'WRONG' }); await bad3.listen(P.w3); await sleep(600);
  T('worker with wrong CLUSTER_SECRET is rejected', master.workers.size === 2 && !master.workers.has('ws://127.0.0.1:' + P.w3) && master.stats.badSecret >= 1);
  await bad3.close();

  // ---- 2. load balancing: 4 players create rooms -> 2 / 2
  const ex = [newExt('P1'), newExt('P2'), newExt('P3'), newExt('P4')];
  const used = {};
  for (const e of ex) { await enter(e); T(e._name + ' redirected + room created', await until(() => e.getRoomCode().length === 5 && e.getStatus() === 'ONLINE', 6000)); used[e.getWorkerUrl()] = (used[e.getWorkerUrl()] || 0) + 1; }
  T('4 rooms spread 2/2 over the two workers: ' + JSON.stringify(used), used[U1] === 2 && used[U2] === 2 && w1.rooms.size === 2 && w2.rooms.size === 2);
  T('player reaches the worker without touching the master again (master socket dropped)', master.stats.redirects === 4);

  // ---- 3. capacity: both workers full (2 rooms each) -> NO_CAPACITY
  const full = newExt('P5'); await enter(full); T('5th create -> NO_CAPACITY (MAX_ROOMS_PER_WORKER reached)', await until(() => full.getLastError() === 'NO_CAPACITY') && full.getStatus() === 'DISCONNECTED');
  // direct connection to a full worker is refused by the worker itself
  const direct = new Client(U1); await direct.open(); await direct.hello('Direct'); direct.send({ type: 'create_room' });
  T('worker itself answers SERVER_FULL when at MAX_ROOMS', (await direct.wait('error')).code === 'SERVER_FULL'); direct.close();

  // ---- 4. friend room: master finds the worker that holds the room
  await sleep(400); // let heartbeats publish the room lists
  const target = ex[2]; const code = target.getRoomCode(), tw = target.getWorkerUrl();
  const friend = newExt('Friend'); await enter(friend, { ROOM: code.toLowerCase() });
  T('friend code -> redirected to the worker holding that room and joined it', await until(() => friend.getRoomCode() === code && friend.getPlayerCount() === 2, 6000) && friend.getWorkerUrl() === tw);
  const nf = newExt('Nobody'); await enter(nf, { ROOM: 'ZZZZZ' });
  T('unknown friend room -> ROOM_NOT_FOUND (after 3 retries, 2 s apart)', await until(() => nf.getLastError() === 'ROOM_NOT_FOUND', 12000));
  const bid = newExt('BadId'); await enter(bid, { ROOM: 'abc' });
  T('malformed room id rejected by master (BAD_ROOM_ID)', await until(() => bid.getLastError() === 'BAD_ROOM_ID'));

  // ---- 5. quick mode fills a waiting room even when the cluster is at room capacity
  const q = newExt('Quick'); await enter(q, { MODE: 'quick' });
  T('quick match joins an existing waiting room with space (cluster full for new rooms)', await until(() => q.getRoomCode().length === 5 && q.getPlayerCount() >= 2, 6000));

  // ---- 6. abrupt worker death: master drops it at once (socket closed) and routes new players to the other worker
  for (const e of [...ex, friend, q]) e.disconnect();
  await sleep(300);
  const w1Rooms = w1.rooms.size, w2Rooms = w2.rooms.size; T('rooms freed after players left (' + w1Rooms + '/' + w2Rooms + ')', w1Rooms === 0 && w2Rooms === 0);
  { const hh = newExt('Host2'); await enter(hh); await until(() => hh.getRoomCode().length === 5, 6000);
    const ff = newExt('Fast'); const t0 = Date.now(); await enter(ff, { ROOM: hh.getRoomCode() });
    const joined = await until(() => ff.getRoomCode() === hh.getRoomCode() && ff.getPlayerCount() === 2, 3000), dt = Date.now() - t0;
    T('friend joins a room created a moment ago (immediate heartbeat, ' + dt + ' ms, no retry delay)', joined && dt < 1500);
    hh.disconnect(); ff.disconnect(); await sleep(400); }
  for (const ws of w1.wss.clients) ws.terminate(); w1.httpServer.closeAllConnections && w1.httpServer.closeAllConnections();
  w1.cluster.stop(); // heartbeat socket dies without a goodbye
  await w1.close();
  T('master removes the dead worker', await until(() => !master.workers.has(U1), 2500));
  const after = []; for (let i = 0; i < 2; i++) { const e = newExt('A' + i); after.push(e); await enter(e); }
  T('new players are all sent to worker 2 after worker 1 died', await until(() => after.every(e => e.getRoomCode().length === 5), 6000) && after.every(e => e.getWorkerUrl() === U2));
  after.forEach(e => e.disconnect()); await sleep(500); // let heartbeats publish the freed rooms

  // ---- 7. stale registry entry (worker died < 15 s ago, master still lists it): client falls back via exclude
  master.workers.set('ws://127.0.0.1:3999', { url: 'ws://127.0.0.1:3999', rooms: 0, players: 0, rssMb: 10, roomList: [], lastSeen: Date.now(), ws: null });
  const fb = newExt('Fallback'); await enter(fb);
  T('client skips an unreachable worker and asks the master again (exclude) -> lands on worker 2', await until(() => fb.getRoomCode().length === 5 && fb.getWorkerUrl() === U2, 8000));
  fb.disconnect();
  T('silent worker is expired by the master after the timeout', await until(() => !master.workers.has('ws://127.0.0.1:3999'), 3000) && master.stats.expired >= 1);

  // ---- 8. no worker at all
  await w2.close(); await until(() => master.workers.size === 0, 2500);
  const nw = newExt('NoWorker'); await enter(nw); T('no worker alive -> NO_WORKER', await until(() => nw.getLastError() === 'NO_WORKER'));

  // ---- 9. master security
  const c = new Client(MURL, { origin: 'https://evil.example' }); let refused = false; try { await c.open(); } catch (e) { refused = /403/.test(String(e)); }
  T('master refuses browser clients from a foreign Origin', refused);
  const c2 = new Client(MURL); await c2.open(); c2.raw('not json'); T('garbage -> BAD_JSON', (await c2.wait(m => m.code === 'BAD_JSON')).type === 'ERROR');
  c2.raw(JSON.stringify({ type: 'HEARTBEAT' })); T('clients cannot use HEARTBEAT on the client endpoint', (await c2.wait(m => m.code === 'UNKNOWN_TYPE')).type === 'ERROR'); c2.close();

  // ---- 10. standalone worker (no MASTER_URL): no heartbeat, no room limit
  const solo = createServer({ masterUrl: '', publicWsUrl: '' }); const sp = await solo.listen(0);
  T('standalone mode: cluster inactive, unlimited rooms', solo.cluster.active === false && solo.cfg.maxRooms === 0);
  await solo.close();

  await master.close(); console.log('CLUSTER SUMMARY', ok + '/' + (ok + bad)); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e && e.stack); process.exit(1); });
