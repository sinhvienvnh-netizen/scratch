'use strict';
const { createServer } = require('../src/server');
const { Client, sleep } = require('./client');
const results = [];
const T = async (name, fn) => { try { await fn(); results.push(1); console.log('PASS', name); } catch (e) { results.push(0); console.log('FAIL', name, '-', e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); };
(async () => {
  const srv = createServer({ tickMs: 50, pingIntervalMs: 200, reconnectGraceMs: 800 }); const port = await srv.listen(0); const URL = 'ws://127.0.0.1:' + port;
  const mk = async (n) => { const c = new Client(URL); await c.open(); await c.hello(n); return c; };
  const room = async (n) => { const h = await mk('H'); h.send({ type: 'create_room' }); const code = (await h.wait('room_created')).room.roomCode; const cs = [h];
    for (let i = 1; i < n; i++) { const c = await mk('P' + i); c.send({ type: 'join_room', roomCode: code }); await c.wait('room_joined'); c.send({ type: 'set_ready', ready: true }); cs.push(c); }
    await sleep(80); cs.forEach(c => { c.msgs.length = 0; }); return { cs, code }; };
  const start = async (cs) => { cs[0].send({ type: 'start_game' }); for (const c of cs) await c.wait('game_started'); };
  const POS = (x, y) => ({ type: 'pos', x, y, dir: 90, gun: 1, hp: 100 });

  await T('M1 only host can start; needs all ready and >=2 players', async () => {
    const { cs } = await room(3); cs[1].send({ type: 'start_game' }); eq((await cs[1].wait('error')).code, 'NOT_HOST');
    cs[2].send({ type: 'set_ready', ready: false }); await sleep(60); cs[0].send({ type: 'start_game' }); eq((await cs[0].wait('error')).code, 'NOT_ALL_READY');
    const h = await mk('solo'); h.send({ type: 'create_room' }); await h.wait('room_created'); h.send({ type: 'start_game' }); eq((await h.wait('error')).code, 'NOT_ENOUGH_PLAYERS');
    cs.forEach(c => c.close(1000)); h.close(1000);
  });
  await T('M2 start -> game_started to all with same seed; status PLAYING; no joins mid-match', async () => {
    const { cs, code } = await room(3); cs[0].send({ type: 'start_game' }); const g = []; for (const c of cs) g.push(await c.wait('game_started'));
    eq(new Set(g.map(m => m.seed)).size, 1); eq(g[0].players.length, 3); eq(srv.rooms.get(code).status, 'PLAYING');
    const late = await mk('late'); late.send({ type: 'join_room', roomCode: code }); eq((await late.wait('error')).code, 'ROOM_NOT_JOINABLE');
    cs[0].send({ type: 'start_game' }); eq((await cs[0].wait('error')).code, 'ALREADY_STARTED'); cs.forEach(c => c.close(1000)); late.close(1000);
  });
  await T('M3 positions: others get snapshot, sender does not get itself; only changed entries', async () => {
    const { cs } = await room(3); await start(cs); cs.forEach(c => { c.msgs.length = 0; });
    cs[1].send(POS(120.5, -40)); const s0 = await cs[0].wait('snapshot'); eq(s0.players.length, 1); eq(s0.players[0].playerId, cs[1].id); eq(s0.players[0].x, 120.5);
    await cs[2].wait('snapshot'); await sleep(150); if (cs[1].msgs.some(m => m.type === 'snapshot')) throw new Error('sender received own pos');
    await sleep(150); cs[0].msgs.length = 0; await sleep(200); if (cs[0].msgs.some(m => m.type === 'snapshot')) throw new Error('unchanged pos resent'); cs.forEach(c => c.close(1000));
  });
  await T('M4 fire relayed to others only, with sender id', async () => {
    const { cs } = await room(3); await start(cs); cs[2].send({ type: 'fire', x: 10, y: 20, dir: 45, gun: 2, dmg: 7 });
    const f = await cs[0].wait('fired'); eq(f.playerId, cs[2].id); eq(f.dmg, 7); eq(f.dir, 45); await cs[1].wait('fired'); await sleep(100); if (cs[2].msgs.some(m => m.type === 'fired')) throw new Error('echo'); cs.forEach(c => c.close(1000));
  });
  await T('M5 invalid pos/fire rejected (NaN-like, out of range, forged id, extra field)', async () => {
    const { cs } = await room(2); await start(cs); const bad = async o => { cs[0].send(o); eq((await cs[0].wait('error')).code, 'BAD_SCHEMA', JSON.stringify(o)); };
    await bad({ type: 'pos', x: 1e9, y: 0, dir: 0, gun: 1, hp: 1 }); await bad({ type: 'pos', x: 0, y: 0, dir: 0, gun: 1, hp: 1, playerId: 'x' });
    await bad({ type: 'fire', x: 0, y: 0, dir: 0, gun: 1, dmg: 9999 }); await bad({ type: 'pos', x: 'a', y: 0, dir: 0, gun: 1, hp: 1 }); cs.forEach(c => c.close(1000));
  });
  await T('M6 pos/fire ignored outside a match and from dead players; rate limited per player', async () => {
    const { cs } = await room(2); cs[0].send(POS(1, 1)); cs[0].send({ type: 'fire', x: 0, y: 0, dir: 0, gun: 1, dmg: 5 }); await sleep(150); if (cs[1].msgs.length) throw new Error('relayed before start');
    await start(cs); for (let i = 0; i < 60; i++) cs[0].send({ type: 'fire', x: i, y: 0, dir: 0, gun: 1, dmg: 5 }); await sleep(250);
    const n = cs[1].msgs.filter(m => m.type === 'fired').length; if (n > 13 || n < 5) throw new Error('fire relayed ' + n + ' (limit 12/s)'); cs.forEach(c => c.close(1000));
  });
  await T('M7 death: player_died broadcast; dead player no longer relayed; last survivor wins -> game_over + back to WAITING', async () => {
    const { cs, code } = await room(3); await start(cs); cs[1].send({ type: 'died', killerId: cs[0].id });
    const d = await cs[0].wait('player_died'); eq(d.playerId, cs[1].id); eq(d.killerId, cs[0].id); await cs[2].wait('player_died');
    cs[1].send(POS(5, 5)); await sleep(150); if (cs[0].msgs.some(m => m.type === 'snapshot')) throw new Error('dead player relayed');
    cs[2].send({ type: 'died', killerId: 'forged1' }); const d2 = await cs[0].wait(m => m.type === 'player_died' && m.playerId === cs[2].id); eq(d2.killerId, null, 'forged killer');
    const go = await cs[0].wait('game_over'); eq(go.winnerId, cs[0].id); for (const c of cs.slice(1)) await c.wait('game_over');
    await sleep(80); eq(srv.rooms.get(code).status, 'WAITING'); if (srv.rooms.get(code).players.get(cs[0].id).ready) throw new Error('ready not reset');
    cs.forEach(c => c.close(1000));
  });
  await T('M8 alive player leaving / timing out counts as death; winner decided; rematch possible', async () => {
    const { cs } = await room(2); await start(cs); cs[1].close(1000); const d = await cs[0].wait('player_died'); eq(d.reason, 'left'); eq((await cs[0].wait('game_over')).winnerId, cs[0].id);
    const { cs: c2 } = await room(3); await start(c2); c2[2].kill(); await c2[0].wait('player_reconnecting'); const t = await c2[0].wait('player_died', 2500); eq(t.reason, 'timeout');
    c2[1].send({ type: 'died' }); eq((await c2[0].wait('game_over')).winnerId, c2[0].id);
    c2[1].send({ type: 'set_ready', ready: true }); await sleep(80); c2[0].send({ type: 'start_game' }); eq((await c2[0].wait(m => m.type === 'game_started' || m.type === 'error')).type, 'game_started'); [...cs, ...c2].forEach(c => c.close(1000));
  });
  await T('M9 two matches in two rooms stay isolated', async () => {
    const A = await room(2), B = await room(2); await start(A.cs); await start(B.cs); A.cs[1].send(POS(77, 77)); await A.cs[0].wait('snapshot'); await sleep(150);
    if (B.cs.some(c => c.msgs.some(m => m.type === 'snapshot' || m.type === 'fired'))) throw new Error('leak'); B.cs[1].send({ type: 'died' }); await B.cs[0].wait('game_over'); await sleep(100);
    if (A.cs.some(c => c.msgs.some(m => m.type === 'game_over'))) throw new Error('game_over leaked'); [...A.cs, ...B.cs].forEach(c => c.close(1000));
  });
  await T('M10 reconnect during match keeps player alive and resumes', async () => {
    const { cs } = await room(2); await start(cs); const id = cs[1].id, tok = cs[1].token; cs[1].kill(); await cs[0].wait('player_reconnecting');
    const r = new Client(URL); await r.open(); r.send({ type: 'hello', reconnectToken: tok }); const c = await r.wait('connected'); eq(c.resumed, true);
    const st = await r.wait('room_state'); eq(st.room.status, 'PLAYING'); r.send(POS(9, 9)); const s = await cs[0].wait('snapshot'); eq(s.players[0].playerId, id); cs[0].close(1000); r.close(1000);
  });
  await srv.close(); const ok = results.filter(Boolean).length; console.log('MATCH SUMMARY', ok + '/' + results.length); process.exit(ok === results.length ? 0 : 1);
})();
