'use strict';
// MP-03: host-authoritative bots relay tests
const { createServer } = require('../src/server');
const { Client, sleep } = require('./client');
const results = [];
const T = async (name, fn) => { try { await fn(); results.push(1); console.log('PASS', name); } catch (e) { results.push(0); console.log('FAIL', name, '-', e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); };
(async () => {
  const srv = createServer({ serverBots: false, tickMs: 50, pingIntervalMs: 500, reconnectGraceMs: 800 }); const port = await srv.listen(0); const URL = 'ws://127.0.0.1:' + port;
  const mk = async (n) => { const c = new Client(URL); await c.open(); await c.hello(n); return c; };
  const room = async (n) => { const h = await mk('H'); h.send({ type: 'create_room' }); const code = (await h.wait('room_created')).room.roomCode; const cs = [h];
    for (let i = 1; i < n; i++) { const c = await mk('P' + i); c.send({ type: 'join_room', roomCode: code }); await c.wait('room_joined'); c.send({ type: 'set_ready', ready: true }); cs.push(c); }
    await sleep(80); h.send({ type: 'start_game' }); for (const c of cs) await c.wait('game_started'); cs.forEach(c => { c.msgs.length = 0; }); return cs; };
  const bots = (n = 40) => Array.from({ length: n }, (_, i) => [i + 1, 100.5 + i, -200.25, 45, i % 3, i % 2]);
  await T('B1 host bots_sync reaches guests (not the host); 40 bots fit in payload limit', async () => {
    const cs = await room(3); const m = { type: 'bots_sync', bots: bots() }; eq(JSON.stringify(m).length < 4096, true, 'size');
    cs[0].send(m); const a = await cs[1].wait('bots_state'); eq(a.bots.length, 40); await cs[2].wait('bots_state'); await sleep(100); eq(cs[0].msgs.some(x => x.type === 'bots_state'), false); cs.forEach(c => c.close(1000));
  });
  await T('B2 non-host bots_sync / bot_fire are ignored', async () => {
    const cs = await room(3); cs[1].send({ type: 'bots_sync', bots: bots(3) }); cs[1].send({ type: 'bot_fire', x: 1, y: 2, dir: 3, dmg: 5 }); await sleep(150);
    eq(cs[0].msgs.concat(cs[2].msgs).some(x => x.type === 'bots_state' || x.type === 'bot_fired'), false); cs.forEach(c => c.close(1000));
  });
  await T('B3 bot_fire from host -> bot_fired to guests with fields intact', async () => {
    const cs = await room(3); cs[0].send({ type: 'bot_fire', x: 10.5, y: -20, dir: 90, dmg: 12 }); const f = await cs[2].wait('bot_fired'); eq(f.dmg, 12); eq(f.x, 10.5); eq(f.dir, 90); cs.forEach(c => c.close(1000));
  });
  await T('B4 guest bot_hit goes only to host, with attackerId; host cannot hit', async () => {
    const cs = await room(3); cs[2].send({ type: 'bot_hit', botIndex: 7, dmg: 30 }); const h = await cs[0].wait('bot_hit'); eq(h.botIndex, 7); eq(h.dmg, 30); eq(h.attackerId, cs[2].id);
    await sleep(100); eq(cs[1].msgs.some(x => x.type === 'bot_hit'), false); cs[0].msgs.length = 0; cs[0].send({ type: 'bot_hit', botIndex: 1, dmg: 5 }); await sleep(100); eq(cs[0].msgs.some(x => x.type === 'bot_hit'), false); cs.forEach(c => c.close(1000));
  });
  await T('B5 invalid payloads rejected (index 0/41, dmg 0/1000, bad bot tuple, >40 bots, NaN strings)', async () => {
    const cs = await room(2); const bad = [{ type: 'bot_hit', botIndex: 0, dmg: 5 }, { type: 'bot_hit', botIndex: 41, dmg: 5 }, { type: 'bot_hit', botIndex: 3, dmg: 0 }, { type: 'bot_hit', botIndex: 3, dmg: 1000 },
      { type: 'bots_sync', bots: [[1, 2, 3]] }, { type: 'bots_sync', bots: bots(41) }, { type: 'bots_sync', bots: [[1, 'a', 2, 3, 4, 1]] }, { type: 'bots_sync', bots: [[1, 99999, 2, 3, 4, 1]] }];
    for (const m of bad) { cs[0].send(m); cs[1].send(m); }
    await sleep(200); eq(cs[0].msgs.concat(cs[1].msgs).some(x => x.type === 'bots_state' || x.type === 'bot_hit'), false); cs.forEach(c => c.close(1000));
  });
  await T('B6 outside a match nothing is relayed', async () => {
    const h = await mk('H'); h.send({ type: 'create_room' }); const code = (await h.wait('room_created')).room.roomCode; const g = await mk('G'); g.send({ type: 'join_room', roomCode: code }); await g.wait('room_joined'); g.msgs.length = 0;
    h.send({ type: 'bots_sync', bots: bots(5) }); h.send({ type: 'bot_fire', x: 1, y: 1, dir: 1, dmg: 1 }); await sleep(150); eq(g.msgs.some(x => x.type === 'bots_state' || x.type === 'bot_fired'), false); h.close(1000); g.close(1000);
  });
  await T('B7 sustained host traffic: 15 bots_sync/s allowed, flood is dropped silently (no disconnect)', async () => {
    const cs = await room(2); for (let i = 0; i < 100; i++) cs[0].send({ type: 'bots_sync', bots: bots(5) }); await sleep(300);
    const got = cs[1].msgs.filter(x => x.type === 'bots_state').length; eq(got > 0 && got < 100, true, 'got ' + got); eq(cs[0].closed, null); cs.forEach(c => c.close(1000));
  });
  const ok = results.filter(Boolean).length; console.log('BOTS SUMMARY ' + ok + '/' + results.length); await srv.close(); process.exit(ok === results.length ? 0 : 1);
})();
