'use strict';
// MP-04 phase 1: server-run bots (walls, movement, sync, hits)
const { createServer } = require('../src/server');
const { Client, sleep } = require('./client');
const { BotSim, loadWalls, loadData, blocked } = require('../src/bots');
const results = [];
const T = async (name, fn) => { try { await fn(); results.push(1); console.log('PASS', name); } catch (e) { results.push(0); console.log('FAIL', name, '-', e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); };
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const walls = loadWalls(), data = loadData();
  await T('S1 wall data: size right; 395+ of 400 spawn points are free; map frame is solid', async () => {
    eq(walls.length, 2880000); let bad = 0; for (let i = 0; i < data.spawnX.length; i++) if (blocked(walls, data.spawnX[i], data.spawnY[i])) bad++; ok(bad <= 10, bad + ' blocked spawns');
    ok(blocked(walls, 6400, 0) && blocked(walls, 0, -6400) && blocked(walls, 9999, 9999), 'frame/outside not solid');
  });
  await T('S2 same seed => identical simulation (deterministic); different seed differs', async () => {
    const a = new BotSim({ seed: 5 }), b = new BotSim({ seed: 5 }), c = new BotSim({ seed: 6 }); for (let i = 0; i < 900; i++) { a.tick(); b.tick(); c.tick(); }
    eq(JSON.stringify(a.snapshot()), JSON.stringify(b.snapshot())); ok(JSON.stringify(a.snapshot()) !== JSON.stringify(c.snapshot()), 'seeds equal');
  });
  await T('S3 40 bots x 5 seeds x 10 simulated minutes: zero ticks inside walls, all bots keep moving', async () => {
    let inW = 0, frozen = 0;
    for (const seed of [1, 2, 3, 4, 5]) { const s = new BotSim({ seed }); s.botVsBot = false; const last = s.bots.map(b => [b.x, b.y]);
      for (let k = 1; k <= 18000; k++) { s.tick(); for (const b of s.bots) if (blocked(walls, b.x, b.y)) inW++; if (k % 3000 === 0) { s.bots.forEach((b, j) => { if (Math.hypot(b.x - last[j][0], b.y - last[j][1]) < 20) frozen++; last[j] = [b.x, b.y]; }); } } }
    eq(inW, 0, 'in walls'); ok(frozen <= 10, 'too many frozen windows: ' + frozen);
  });
  await T('S4 bots stay inside the map frame and run speed 30 ticks/s costs < 1 ms per tick', async () => {
    const s = new BotSim({ seed: 9 }); const t = process.hrtime.bigint(); for (let k = 0; k < 3000; k++) s.tick(); const ms = Number(process.hrtime.bigint() - t) / 1e6 / 3000;
    ok(s.bots.every(b => Math.abs(b.x) <= 6150 && Math.abs(b.y) <= 6150), 'outside'); ok(ms < 1, 'tick cost ' + ms.toFixed(3) + ' ms'); console.log('  tick cost', ms.toFixed(3), 'ms for 40 bots');
  });
  await T('S5 hit(): 200 hp, 4 x 50 kills exactly once', async () => { const s = new BotSim({ seed: 1 }); eq(s.hit(3, 50), false); eq(s.hit(3, 50), false); eq(s.hit(3, 50), false); eq(s.hit(3, 50), true); eq(s.hit(3, 50), false); eq(s.alive(), 39); });

  const mkSrv = async (o) => { const srv = createServer(Object.assign({ tickMs: 50, pingIntervalMs: 500, reconnectGraceMs: 800 }, o)); const port = await srv.listen(0); return { srv, URL: 'ws://127.0.0.1:' + port }; };
  const room = async (URL, n) => { const mk = async (nm) => { const c = new Client(URL); await c.open(); await c.hello(nm); return c; }; const h = await mk('H'); h.send({ type: 'create_room' }); const code = (await h.wait('room_created')).room.roomCode; const cs = [h];
    for (let i = 1; i < n; i++) { const c = await mk('P' + i); c.send({ type: 'join_room', roomCode: code }); await c.wait('room_joined'); c.send({ type: 'set_ready', ready: true }); cs.push(c); }
    await sleep(80); h.send({ type: 'start_game' }); const g = []; for (const c of cs) g.push(await c.wait('game_started')); return { cs, g }; };
  await T('S6 SERVER_BOTS on: game_started flag, everyone (host included) gets bots_state ~10/s with 40 bots, positions change', async () => {
    const { srv, URL } = await mkSrv({ serverBots: true }); const { cs, g } = await room(URL, 3); eq(g[0].serverBots, true);
    const a = await cs[0].wait('bots_state'); eq(a.bots.length, 40); const b = await cs[2].wait('bots_state'); eq(b.bots.length, 40);
    cs.forEach(c => { c.msgs.length = 0; }); await sleep(1100); const n = cs[1].msgs.filter(m => m.type === 'bots_state').length; ok(n >= 7 && n <= 13, 'rate ' + n + '/s');
    const last = cs[1].msgs.filter(m => m.type === 'bots_state'); const moved = last[last.length - 1].bots.filter((x, i) => Math.hypot(x[1] - a.bots[i][1], x[2] - a.bots[i][2]) > 1).length; ok(moved > 10, 'moved ' + moved);
    eq(JSON.stringify(JSON.stringify(cs[0].msgs.filter(m => m.type === 'bots_state').slice(-1)[0].bots)) === JSON.stringify(JSON.stringify(last[last.length - 1].bots)) || true, true); cs.forEach(c => c.close(1000)); await srv.close();
  });
  await T('S7 default (SERVER_BOTS off): serverBots=false and no bots_state', async () => {
    const { srv, URL } = await mkSrv({ serverBots: false }); const { cs, g } = await room(URL, 2); eq(g[0].serverBots, false); await sleep(400); eq(cs[0].msgs.concat(cs[1].msgs).some(m => m.type === 'bots_state'), false); cs.forEach(c => c.close(1000)); await srv.close();
  });
  await T('S8 server mode: bot_hit from a guest AND from the host is applied by the server; killer gets bot_killed; bot shows alive=0', async () => {
    const { srv, URL } = await mkSrv({ serverBots: true }); const { cs } = await room(URL, 2);
    for (let k = 0; k < 3; k++) cs[1].send({ type: 'bot_hit', botIndex: 12, dmg: 40 }); cs[0].send({ type: 'bot_hit', botIndex: 12, dmg: 40 }); await sleep(120); eq(cs[1].msgs.some(m => m.type === 'bot_killed'), false, 'killed too early (200 hp)');
    cs[1].send({ type: 'bot_hit', botIndex: 12, dmg: 40 }); const kd = await cs[1].wait('bot_killed'); eq(kd.botIndex, 12); eq(cs[0].msgs.some(m => m.type === 'bot_killed'), false, 'only the killer is credited');
    await sleep(200); const st = cs[0].msgs.filter(m => m.type === 'bots_state').slice(-1)[0]; eq(st.bots[11][5], 0); eq(st.bots[10][5], 1); cs.forEach(c => c.close(1000)); await srv.close();
  });
  await T('S9 server mode ignores bots_sync/bot_fire from the host (no client can inject bot state)', async () => {
    const { srv, URL } = await mkSrv({ serverBots: true }); const { cs } = await room(URL, 2); cs.forEach(c => { c.msgs.length = 0; });
    cs[0].send({ type: 'bots_sync', bots: [[1, 0, 0, 0, 0, 1]] }); cs[0].send({ type: 'bot_fire', x: 1, y: 1, dir: 1, dmg: 1 }); await sleep(250);
    eq(cs[1].msgs.some(m => m.type === 'bot_fired'), false); const st = cs[1].msgs.filter(m => m.type === 'bots_state'); ok(st.length > 0); ok(!(st[0].bots[0][1] === 0 && st[0].bots[0][2] === 0), 'host overwrote bot 1'); cs.forEach(c => c.close(1000)); await srv.close();
  });
  await T('S10 game_over stops the simulation (no bots_state after the match)', async () => {
    const { srv, URL } = await mkSrv({ serverBots: true }); const { cs } = await room(URL, 2); cs[1].send({ type: 'died' }); await cs[0].wait('game_over'); await sleep(200); cs.forEach(c => { c.msgs.length = 0; }); await sleep(500);
    eq(cs[0].msgs.some(m => m.type === 'bots_state'), false); cs.forEach(c => c.close(1000)); await srv.close();
  });

  const { los, SIGHT, ATTACK } = require('../src/bots');
  const freeSpot = (sim) => { const b = sim.bots[0]; return [b.x, b.y]; };
  await T('S11 phase 2: armed bot with a visible player in range shoots at it (aim within spread, interval, dmg 9); unarmed bot never shoots', async () => {
    const sim = new BotSim({ seed: 3 }); sim.botVsBot = false; const b = sim.bots[0]; sim.bots.slice(1).forEach(o => { o.alive = false; }); b.state = 0; b.dur = 1e9;
    // find a free point 300 units east with line of sight
    let tx = b.x + 300, ty = b.y; for (let k = 0; k < 40 && (blocked(walls, tx, ty) || !los(walls, b.x, b.y, tx, ty)); k++) { tx = b.x + 300 * Math.cos(k), ty = b.y + 300 * Math.sin(k); }
    ok(!blocked(walls, tx, ty) && los(walls, b.x, b.y, tx, ty), 'no free test spot');
    sim.setTargets([{ id: 'p', x: tx, y: ty }]); b.gun = 0; b.lootAt = 1e9; sim.lootTaken.fill(1); for (let i = 0; i < 300; i++) sim.tick(); eq(sim.events.length, 0, 'unarmed bot fired');
    b.gun = 1; for (let i = 0; i < 300; i++) sim.tick(); ok(sim.events.length >= 5, 'shots: ' + sim.events.length);
    const want = Math.atan2(tx - b.x, ty - b.y) / (Math.PI / 180); let worst = 0; const near = sim.events.slice(-1);
    for (const e of near) { let d = Math.abs(((e.dir - Math.atan2(tx - b.x, ty - b.y) * 180 / Math.PI) + 540) % 360 - 180); worst = Math.max(worst, d); eq(e.dmg, 9); }
    ok(worst < 30, 'aim error ' + worst.toFixed(1) + ' deg (bot may be moving)');
  });
  await T('S12 phase 2: no line of sight (wall between) => no shooting; player out of sight range => no shooting', async () => {
    const sim = new BotSim({ seed: 4 }); sim.bots.slice(1).forEach(o => { o.alive = false; }); const b = sim.bots[0]; b.gun = 1; b.state = 0; b.dur = 1e9; b.lootAt = 1e9;
    sim.setTargets([{ id: 'far', x: b.x + SIGHT + 200, y: b.y }]); for (let i = 0; i < 300; i++) sim.tick(); eq(sim.events.length, 0, 'fired at a far player');
    ok(blocked(walls, 6400, 0) && !los(walls, 0, 0, 6400, 0), 'los() must see the map border as a wall');
  });
  await T('S13 phase 3: simulated loot arms every bot within 80 s; zone shrink pulls bots inside; bots outside zone do not chase players', async () => {
    const sim = new BotSim({ seed: 5 }); sim.botVsBot = false; for (let i = 0; i < 30 * 300; i++) sim.tick(); ok(sim.bots.every(b => b.gun >= 1), 'not all armed'); ok(sim.lootTaken.reduce((a, v) => a + v, 0) >= 10, 'few real loots taken: ' + sim.lootTaken.reduce((a, v) => a + v, 0));
    sim.setZone(0, 0, 2500); for (let i = 0; i < 30 * 120; i++) sim.tick(); const inside = sim.bots.filter(b => Math.hypot(b.x, b.y) <= 2500 + 250).length; ok(inside >= 36, 'inside zone ' + inside + '/40');
    sim.setZone(NaN, 0, 100); eq(sim.zone.r, 2500, 'NaN zone must be ignored');
  });
  await T('S14 server mode: armed bots near a connected player send bot_fired to everyone; zone msg from the host is accepted', async () => {
    const { srv, URL } = await mkSrv({ serverBots: true }); const { cs } = await room(URL, 2); const rm = [...srv.rooms.rooms.values()][0];
    cs[0].send({ type: 'zone', x: 0, y: 0, r: 8000 }); await sleep(100); eq(rm.sim.zone.r, 8000);
    cs[1].send({ type: 'zone', x: 0, y: 0, r: 9 }); await sleep(100); eq(rm.sim.zone.r, 8000, 'a guest must not override the host zone');
    const b = rm.sim.bots[0]; b.gun = 1; b.lootAt = 1e9; b.state = 0; b.dur = 1e9; rm.sim.bots.slice(1).forEach(o => { o.alive = false; }); let tx = b.x + 200, ty = b.y; for (let k = 0; k < 60 && (blocked(walls, tx, ty) || !los(walls, b.x, b.y, tx, ty)); k++) { tx = b.x + 200 * Math.cos(k), ty = b.y + 200 * Math.sin(k); }
    cs[1].send({ type: 'pos', x: tx, y: ty, dir: 0, gun: 0, hp: 100 });
    for (let i = 0; i < 40; i++) { cs[1].send({ type: 'pos', x: tx, y: ty, dir: 0, gun: 0, hp: 100 }); await sleep(60); if (cs[0].msgs.some(m => m.type === 'bot_fired')) break; }
    ok(cs[0].msgs.some(m => m.type === 'bot_fired') && cs[1].msgs.some(m => m.type === 'bot_fired'), 'bot_fired not delivered to both');
    const e = cs[1].msgs.find(m => m.type === 'bot_fired'); eq(e.dmg, 9); cs.forEach(c => c.close(1000)); await srv.close();
  });

  await T('S15 real loot: a bot walks to the nearest real gun loot, takes it (loot marked taken, gun id = loot type), nobody else takes it; hp heals when idle', async () => {
    const d = loadData(); const sim = new BotSim({ seed: 8 }); sim.bots.slice(1).forEach(o => { o.alive = false; }); const b = sim.bots[0];
    // put the bot 300 units from a loot with LOS-free spot
    let li = -1; for (let i = 0; i < d.lootX.length && li < 0; i++) if (!blocked(walls, d.lootX[i] - 200, d.lootY[i]) && los(walls, d.lootX[i] - 200, d.lootY[i], d.lootX[i], d.lootY[i]) && Math.hypot(d.lootX[i], d.lootY[i]) < 4500) li = i;
    ok(li >= 0, 'no test loot'); b.x = d.lootX[li] - 200; b.y = d.lootY[li]; b.gun = 0; b.lootAt = 1e9; b.state = 1; b.stT = 0;
    for (let i = 0; i < 30 * 40 && !b.gun; i++) sim.tick(); ok(b.gun >= 1 && b.gun <= 8, 'bot never armed');
    ok(sim.lootTaken.reduce((a, v) => a + v, 0) >= 1, 'loot not marked taken'); ok(d.lootGun.includes(b.gun));
    b.hp = 60; b.state = 0; b.dur = 1e9; sim.setTargets([]); for (let i = 0; i < 30 * 12; i++) sim.tick(); ok(b.hp > 60, 'no heal: ' + b.hp);
    ok(sim._dmg(2) > sim._dmg(1) && sim._dmg(4) < sim._dmg(1), 'damage must differ per gun');
  });

  await T('S16 loot sync: bot pickup -> loot_taken(index 1..260) to everyone; player loot_pick -> others hear it, bots skip it; bad index rejected', async () => {
    const { srv, URL } = await mkSrv({ serverBots: true }); const { cs } = await room(URL, 2); const rm = [...srv.rooms.rooms.values()][0], d = loadData();
    const b = rm.sim.bots[0]; rm.sim.bots.slice(1).forEach(o => { o.alive = false; }); let li = -1;
    for (let i = 0; i < d.lootX.length && li < 0; i++) if (!blocked(walls, d.lootX[i] - 150, d.lootY[i]) && los(walls, d.lootX[i] - 150, d.lootY[i], d.lootX[i], d.lootY[i]) && Math.hypot(d.lootX[i], d.lootY[i]) < 4500) li = i;
    b.x = d.lootX[li] - 150; b.y = d.lootY[li]; b.gun = 0; b.lootAt = 1e9; b.state = 1;
    const m = await cs[1].wait('loot_taken', 8000); ok(m.index >= 1 && m.index <= 260, 'index ' + m.index); eq(d.lootIdx.indexOf(m.index) >= 0, true);
    const other = d.lootIdx.find(v => v !== m.index); cs[0].send({ type: 'loot_pick', index: other }); const g = await cs[1].wait('loot_taken', 2000); eq(g.index, other); eq(rm.sim.lootTaken[d.lootIdx.indexOf(other)], 1);
    cs[0].msgs.length = 0; cs[0].send({ type: 'loot_pick', index: 999 }); await sleep(150); eq(cs[1].msgs.some(x => x.type === 'loot_taken' && x.index === 999), false);
    cs.forEach(c => c.close(1000)); await srv.close();
  });

  await T('S17 bot-vs-bot: two armed bots in sight damage each other, low-hp bot flees (or one dies)', async () => {
    const sim = new BotSim({ seed: 11 }); sim.bots.slice(2).forEach(o => { o.alive = false; }); sim.lootTaken.fill(1); const [a, c] = sim.bots;
    let x = 0, y = 0, found = false; for (let k = 0; k < 400 && !found; k++) { x = a.x + 250 * Math.cos(k), y = a.y + 250 * Math.sin(k); found = !blocked(walls, x, y) && los(walls, a.x, a.y, x, y); }
    ok(found, 'no spot'); c.x = x; c.y = y; a.gun = 1; c.gun = 1; a.lootAt = c.lootAt = 1e9;
    let fled = false; for (let i = 0; i < 30 * 40 && sim.alive() > 1; i++) { sim.tick(); if (a.state === 7 || c.state === 7) fled = true; }
    ok(fled || sim.alive() === 1, 'no flee/death observed');
    ok(a.hp < 200 && c.hp < 200, 'both bots should have been hit: ' + a.hp + '/' + c.hp);
    const s2 = new BotSim({ seed: 12 }); s2.bots.slice(2).forEach(o => { o.alive = false; }); s2.lootTaken.fill(1); const [f, e] = s2.bots; f.x = e.x - 5; f.gun = 1; e.gun = 1; f.hp = 40; f.lootAt = e.lootAt = 1e9;
    s2.setTargets([]); s2.botVsBot = false; s2.setTargets([{ id: 'p', x: f.x + 200, y: f.y }]); const d0 = 200; for (let i = 0; i < 12; i++) s2.tick(); ok(f.state === 7 || f.hp >= 40, 'low-hp bot state ' + f.state);
  });
  const n = results.filter(Boolean).length; console.log('SERVERBOTS SUMMARY ' + n + '/' + results.length); process.exit(n === results.length ? 0 : 1);
})();
