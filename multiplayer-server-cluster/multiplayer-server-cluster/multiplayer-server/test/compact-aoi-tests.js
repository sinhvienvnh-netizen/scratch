'use strict';
// Compact payloads, area-of-interest culling (1600), far updates at 2 Hz, lag-compensated shots, legacy compatibility.
const { createServer } = require('../src/server');
const { Client, sleep } = require('./client');
let ok = 0, bad = 0; const T = (n, c, extra) => { console.log(c ? 'PASS' : 'FAIL', n, extra || ''); c ? ok++ : bad++; };
(async () => {
  const srv = createServer({ pingIntervalMs: 5000, minPlayersToStart: 2 }); const port = await srv.listen(0); const URL = 'ws://127.0.0.1:' + port;
  const mk = async (n, compact) => { const c = new Client(URL); await c.open(); await c.hello(n, compact ? { compact: true } : {}); return c; };
  const A = await mk('A', true), B = await mk('B', true), C = await mk('C', true), D = await mk('D', false);
  A.send({ type: 'create_room' }); const code = (await A.wait('room_created')).room.roomCode;
  for (const c of [B, C, D]) { c.send({ type: 'join_room', roomCode: code }); await c.wait('room_joined'); c.send({ type: 'set_ready', ready: true }); }
  await sleep(100); A.send({ type: 'start_game' }); for (const c of [A, B, C, D]) await c.wait('game_started');
  const room = srv.rooms.get(code), sim = room.sim;
  const pos = (c, x, y) => c.send({ type: 'pos', x, y, dir: 90, gun: 1, hp: 100 });
  // players: A at origin, B near (500), C far (4000), D (legacy) near
  pos(A, 0, 0); pos(B, 500.4, 0); pos(C, 4000, 0); pos(D, 100, 100); await sleep(150);
  // bots: 3 near A (alive), the rest far away; freeze them in place for a deterministic measurement
  sim.bots.forEach((b, k) => { b.x = k < 3 ? 100 + k * 50 : 5000 + k * 20; b.y = k < 3 ? 100 : -5000; b.gun = 1; b.state = 0; b.stT = 0; b.dur = 1e9; b.spd = 0; b.lootAt = 1e9; b.hp = 200; });
  const freeze = setInterval(() => sim.bots.forEach((b, k) => { if (b.alive) { b.x = k < 3 ? 100 + k * 50 : 5000 + k * 20; b.y = k < 3 ? 100 : -5000; b.spd = 0; b.state = 0; b.stT = 0; b.dur = 1e9; } }), 5);
  [A, B, C, D].forEach(c => { c.msgs.length = 0; });
  const bytes = (ms) => ms.reduce((n, m) => n + JSON.stringify(m).length, 0);
  await sleep(2000);
  const bsA = A.msgs.filter(m => m.t === 'bs'), bfA = A.msgs.filter(m => m.t === 'bf'), legacyD = D.msgs.filter(m => m.type === 'bots_state');
  T('compact client gets near bots at ~30 Hz (' + bsA.length + ' msgs in 2 s)', bsA.length >= 40 && bsA.length <= 66);
  T('near message holds only bots inside 1600 (3 of 40)', bsA.every(m => m.b.length === 3 && m.b.every(b => b[0] <= 3)));
  T('far bots arrive at ~2 Hz as [i,x,y,alive] (' + bfA.length + ' msgs in 2 s)', bfA.length >= 2 && bfA.length <= 6 && bfA[0].b.length === 37 && bfA[0].b.every(b => b.length === 4 && b[0] > 3));
  T('compact messages carry no version/roomCode/type and integer coordinates', bsA.concat(bfA).every(m => m.version === undefined && m.roomCode === undefined && m.type === undefined && m.b.every(b => b.slice(1, 3).every(Number.isInteger))));
  const legB = bytes(legacyD) / 2, cmpB = bytes(bsA.concat(bfA)) / 2;
  T('legacy client still gets the full bots_state (40 bots, ~10 Hz: ' + legacyD.length + ' msgs)', legacyD.length >= 14 && legacyD.length <= 26 && legacyD[0].bots.length === 40 && legacyD[0].version === 1);
  T('bandwidth bots: legacy ' + Math.round(legB) + ' B/s vs compact ' + Math.round(cmpB) + ' B/s -> ' + Math.round((1 - cmpB / legB) * 100) + '% less', cmpB < legB * 0.5);
  // players
  pos(B, 501, 0); await sleep(150); A.msgs.length = 0;
  for (let i = 0; i < 20; i++) { pos(B, 500 + i, 0); pos(C, 4000 + i, 0); await sleep(100); }
  const psA = A.msgs.filter(m => m.t === 'ps'); const nearB = psA.filter(m => m.p.some(e => e.i === B.id)).length, farC = psA.filter(m => m.p.some(e => e.i === C.id)).length;
  T('near player B updates every change (' + nearB + ' in 2 s), far player C only ~2 Hz (' + farC + ')', nearB >= 12 && farC >= 2 && farC <= 6);
  T('player entry uses short keys {i,x,y,d,w,h} and integers', psA[0].p.every(e => Object.keys(e).sort().join() === 'd,h,i,w,x,y' && Number.isInteger(e.x) && Number.isInteger(e.y)) && psA[0].version === undefined);
  const snapD = D.msgs.filter(m => m.type === 'snapshot'); T('legacy client: unchanged snapshot messages with playerId/x/y floats', snapD.length > 0 && snapD[0].players[0].playerId !== undefined && snapD[0].version === 1);
  // a freshly dead bot is announced immediately in the near list even though dead
  A.msgs.length = 0; sim.hit(1, 999); await sleep(200);
  T('bot death announced at once to compact clients near it (alive flag 0)', A.msgs.some(m => m.t === 'bs' && m.b.some(b => b[0] === 1 && b[5] === 0)));
  // lag compensation
  B.msgs.length = 0; A.send({ type: 'fire', x: 0, y: 0, dir: 90, gun: 1, dmg: 9, ts: Date.now() - 100 }); const f1 = await B.wait(m => m.t === 'f');
  T('shot with ts 100 ms old: origin advanced ~60 units along dir, lag reported (x=' + f1.x + ', l=' + f1.l + ')', f1.x >= 55 && f1.x <= 70 && Math.abs(f1.y) <= 1 && f1.l >= 100 && f1.l <= 125 && f1.i === A.id && f1.w === 1 && f1.m === 9 && f1.d === 90);
  A.send({ type: 'fire', x: 0, y: 0, dir: 0, gun: 1, dmg: 9, ts: Date.now() - 5000 }); const f2 = await B.wait(m => m.t === 'f');
  T('very old ts is capped at 200 ms (120 units, along dir 0 = up)', f2.l === 200 && f2.y === 120 && f2.x === 0);
  A.send({ type: 'fire', x: 10, y: 20, dir: 90, gun: 1, dmg: 9 }); const f3 = await B.wait(m => m.t === 'f');
  T('shot without ts: no compensation', f3.x === 10 && f3.y === 20 && f3.l === undefined);
  A.send({ type: 'fire', x: 10, y: 20, dir: 90, gun: 1, dmg: 9, ts: 9e15 }); const er = await A.wait('error');
  T('absurd ts (year 285000) rejected by validator', er.code === 'BAD_SCHEMA');
  D.msgs.length = 0; A.send({ type: 'fire', x: 10, y: 20, dir: 90, gun: 1, dmg: 9, ts: Date.now() - 50 }); const f4 = await D.wait('fired');
  T('legacy client receives the legacy fired message (lag field added)', f4.playerId === A.id && f4.version === 1 && f4.lag >= 50);
  const conn = new Client(URL); await conn.open(); conn.send({ type: 'hello', name: 'E', compact: true }); const cm = await conn.wait('connected'); T('connected message carries serverTime + compact echo', Math.abs(cm.serverTime - Date.now()) < 2000 && cm.compact === true);
  clearInterval(freeze); [A, B, C, D, conn].forEach(c => c.close(1000)); await sleep(100); await srv.close();
  console.log('COMPACT/AOI SUMMARY', ok + '/' + (ok + bad)); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e && e.stack); process.exit(1); });
