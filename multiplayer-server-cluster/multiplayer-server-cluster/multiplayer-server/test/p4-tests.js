'use strict';
// 20 Hz player snapshots, ping/pong, anti-teleport speed check, adaptive interpolation delay.
const { createServer } = require('../src/server');
const { Client, sleep } = require('./client');
let ok = 0, bad = 0; const T = (n, c, extra) => { console.log(c ? 'PASS' : 'FAIL', n, extra || ''); c ? ok++ : bad++; };
(async () => {
  const srv = createServer({ pingIntervalMs: 5000, minPlayersToStart: 2, tickMs: 50 }); const port = await srv.listen(0); const URL = 'ws://127.0.0.1:' + port;
  const mk = async (n) => { const c = new Client(URL); await c.open(); await c.hello(n, { compact: true }); return c; };
  const A = await mk('A'), B = await mk('B');
  const t0 = Date.now(); A.send({ type: 'ping', c: t0 }); const pg = await A.wait('pong');
  T('ping -> pong echoes the client timestamp', pg.c === t0 && pg.version === 1);
  A.send({ type: 'create_room' }); const code = (await A.wait('room_created')).room.roomCode;
  B.send({ type: 'join_room', roomCode: code }); await B.wait('room_joined'); B.send({ type: 'set_ready', ready: true }); await sleep(100);
  A.send({ type: 'start_game' }); await A.wait('game_started'); await B.wait('game_started');
  const pos = (c, x, y) => c.send({ type: 'pos', x, y, dir: 90, gun: 1, hp: 100 });
  pos(A, 0, 0); pos(B, 100, 0); await sleep(120); A.msgs.length = 0;
  for (let i = 0; i < 40; i++) { pos(B, 100 + i * 2, 0); await sleep(50); } // 20 updates/s, 100 u/s
  const ps = A.msgs.filter(m => m.t === 'ps' && m.p.some(e => e.i === B.id)); const rate = ps.length / 2;
  T('B moving at 20 pos/s reaches A at ~20 Hz (' + rate.toFixed(1) + '/s)', rate >= 15 && rate <= 24);
  // anti-teleport
  const before = srv.rooms.get(code).players.get(B.id).pos.x; pos(B, 9000, 0); await sleep(150);
  const p = srv.rooms.get(code).players.get(B.id);
  T('teleport of 8900 units in one update is ignored', p.pos.x === before && p.speedViolations >= 1, 'x=' + p.pos.x);
  pos(B, before + 5, 0); await sleep(120); T('normal movement still accepted afterwards', srv.rooms.get(code).players.get(B.id).pos.x === before + 5);
  await sleep(1100); pos(B, 3000, 500); await sleep(120); T('after a >1 s gap a big jump (respawn/landing) is accepted', srv.rooms.get(code).players.get(B.id).pos.x === 3000);
  console.log('P4 SUMMARY', ok + '/' + (ok + bad)); await srv.close(); process.exit(bad ? 1 : 0);
})();
