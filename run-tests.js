'use strict';
const { createServer } = require('../src/server');
const { Client, sleep } = require('./client');
const results = [];
const T = async (name, fn) => { try { await fn(); results.push([name, true]); console.log('PASS', name); } catch (e) { results.push([name, false, e.message]); console.log('FAIL', name, '-', e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); };
(async () => {
  const srv = createServer({ pingIntervalMs: 150, maxMissedPongs: 2, reconnectGraceMs: 800, allowedOrigins: ['https://turbowarp.org', 'https://*.turbowarp.org'], allowNoOrigin: true });
  const port = await srv.listen(0); const URL = 'ws://127.0.0.1:' + port;
  const mk = async (name, extra) => { const c = new Client(URL); await c.open(); await c.hello(name, extra); return c; };

  await T('1 single client connects (hello -> connected, server-assigned id+token)', async () => {
    const c = new Client(URL); await c.open(); const m = await c.hello('Solo');
    eq(m.version, 1); eq(m.resumed, false); if (!/^[0-9a-f]{48}$/.test(m.reconnectToken)) throw new Error('token format'); c.close(1000);
  });
  await T('2 client creates room (WAITING, host, code format)', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const m = await a.wait('room_created');
    if (!/^[A-HJ-NP-Z2-9]{5}$/.test(m.room.roomCode)) throw new Error('code'); eq(m.room.status, 'WAITING'); eq(m.room.hostId, a.id); eq(m.room.players.length, 1);
    eq(m.room.players[0].state, 'WAITING'); eq(JSON.stringify(m).includes(a.token), false, 'token leaked'); a.close(1000);
  });
  await T('3 second client joins; first gets player_joined; snapshot to joiner', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode;
    const b = await mk('B'); b.send({ type: 'join_room', roomCode: code }); const j = await b.wait('room_joined');
    eq(j.room.players.length, 2); const pj = await a.wait('player_joined'); eq(pj.player.playerId, b.id); eq(pj.player.isHost, false);
    a.close(1000); b.close(1000);
  });
  await T('4 many clients (12) join one room', async () => {
    const a = await mk('H'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode; const cs = [];
    for (let i = 0; i < 11; i++) { const c = await mk('M' + i); c.send({ type: 'join_room', roomCode: code }); await c.wait('room_joined'); cs.push(c); }
    a.send({ type: 'request_room_state' }); eq((await a.wait('room_state')).room.players.length, 12); [a, ...cs].forEach(c => c.close(1000));
  });
  await T('5 client #41 is rejected with ROOM_FULL (40 max)', async () => {
    const a = await mk('H'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode; const cs = [a];
    for (let i = 0; i < 39; i++) { const c = await mk('M' + i); c.send({ type: 'join_room', roomCode: code }); await c.wait('room_joined'); cs.push(c); }
    const x = await mk('X41'); x.send({ type: 'join_room', roomCode: code }); const e = await x.wait('error'); eq(e.code, 'ROOM_FULL');
    cs.forEach(c => c.close(1000)); x.close(1000);
  });
  await T('6 two clients toggle READY, broadcast to room', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode;
    const b = await mk('B'); b.send({ type: 'join_room', roomCode: code }); await b.wait('room_joined'); await a.wait('player_joined');
    a.send({ type: 'set_ready', ready: true }); const u1 = await b.wait('player_updated'); eq(u1.player.state, 'READY'); eq(u1.player.playerId, a.id);
    await a.wait('player_updated'); b.send({ type: 'set_ready', ready: true }); const u2 = await a.wait(m => m.type === 'player_updated' && m.player.playerId === b.id); eq(u2.player.state, 'READY');
    a.send({ type: 'set_ready', ready: false }); eq((await b.wait(m => m.type === 'player_updated' && m.player.playerId === a.id && m.player.state === 'WAITING')).player.state, 'WAITING'); a.close(1000); b.close(1000);
  });
  await T('7 voluntary leave_room: player_left to others, leaver can join elsewhere', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode;
    const b = await mk('B'); b.send({ type: 'join_room', roomCode: code }); await b.wait('room_joined'); await a.wait('player_joined');
    b.send({ type: 'leave_room' }); const pl = await a.wait('player_left'); eq(pl.playerId, b.id); eq(pl.reason, 'left'); await b.wait('player_left');
    b.send({ type: 'create_room' }); await b.wait('room_created'); a.close(1000); b.close(1000);
  });
  await T('8+9 network drop -> RECONNECTING; reconnect inside grace restores session & room', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode;
    const b = await mk('B'); b.send({ type: 'join_room', roomCode: code }); await b.wait('room_joined'); await a.wait('player_joined');
    const id = b.id, tok = b.token; b.kill();
    const r = await a.wait('player_reconnecting'); eq(r.playerId, id);
    const b2 = new Client(URL); await b2.open(); b2.send({ type: 'hello', reconnectToken: tok }); const c = await b2.wait('connected');
    eq(c.resumed, true); eq(c.playerId, id); const st = await b2.wait('room_state'); eq(st.room.players.length, 2);
    const up = await a.wait('player_updated'); eq(up.player.state, 'WAITING'); eq(up.player.playerId, id); a.close(1000); b2.close(1000);
  });
  await T('10 reconnect after grace expiry: player_left(timeout), token rejected -> new identity', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode;
    const b = await mk('B'); b.send({ type: 'join_room', roomCode: code }); await b.wait('room_joined'); await a.wait('player_joined');
    const tok = b.token, id = b.id; b.kill(); await a.wait('player_reconnecting');
    const pl = await a.wait('player_left', 2500); eq(pl.reason, 'timeout'); eq(pl.playerId, id);
    const b2 = new Client(URL); await b2.open(); b2.send({ type: 'hello', reconnectToken: tok }); const c = await b2.wait('connected');
    eq(c.resumed, false); eq(c.reason, 'token_expired'); if (c.playerId === id) throw new Error('identity reused'); a.close(1000); b2.close(1000);
  });
  await T('11 host leaves -> host_changed to oldest member; non-host cannot be host', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode;
    const b = await mk('B'); b.send({ type: 'join_room', roomCode: code }); await b.wait('room_joined');
    const c = await mk('C'); c.send({ type: 'join_room', roomCode: code }); await c.wait('room_joined');
    a.send({ type: 'leave_room' }); const h = await b.wait('host_changed'); eq(h.hostId, b.id); await c.wait('host_changed');
    c.send({ type: 'request_room_state' }); eq((await c.wait('room_state')).room.hostId, b.id); b.close(1000); c.close(1000); a.close(1000);
  });
  await T('12 empty room is deleted', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode;
    if (!srv.rooms.get(code)) throw new Error('room missing'); a.send({ type: 'leave_room' }); const rc = await a.wait('room_closed'); eq(rc.reason, 'empty');
    eq(srv.rooms.get(code), null); const b = await mk('B'); b.send({ type: 'join_room', roomCode: code }); eq((await b.wait('error')).code, 'ROOM_NOT_FOUND'); a.close(1000); b.close(1000);
  });
  await T('13 multiple rooms are independent', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const c1 = (await a.wait('room_created')).room.roomCode;
    const b = await mk('B'); b.send({ type: 'create_room' }); const c2 = (await b.wait('room_created')).room.roomCode; if (c1 === c2) throw new Error('same code');
    const x = await mk('X'); x.send({ type: 'join_room', roomCode: c1 }); await x.wait('room_joined'); await a.wait('player_joined');
    await sleep(100); if (b.msgs.length) throw new Error('room 2 got room 1 traffic ' + JSON.stringify(b.msgs));
    x.send({ type: 'set_ready', ready: true }); await a.wait('player_updated'); await sleep(100); if (b.msgs.length) throw new Error('leak'); a.close(1000); b.close(1000); x.close(1000);
  });
  await T('14 duplicate display names get distinct playerIds', async () => {
    const a = await mk('Same'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode;
    const b = await mk('Same'); b.send({ type: 'join_room', roomCode: code }); const j = await b.wait('room_joined');
    eq(j.room.players.length, 2); if (a.id === b.id) throw new Error('same id'); eq(j.room.players[0].displayName, 'Same'); eq(j.room.players[1].displayName, 'Same'); a.close(1000); b.close(1000);
  });
  await T('15 invalid messages rejected (schema/type/version/json/binary/extra fields/client-set ids)', async () => {
    const a = await mk('A'); const bad = async (o, code) => { a.send(o); try { eq((await a.wait('error')).code, code, JSON.stringify(o)); } catch (e) { throw new Error(JSON.stringify(o) + ' -> ' + e.message); } };
    await bad({ type: 'join_room', roomCode: 'abc' }, 'BAD_SCHEMA'); await bad({ type: 'set_ready', ready: 'yes' }, 'BAD_SCHEMA');
    await bad({ type: 'create_room', capacity: 999 }, 'BAD_SCHEMA'); await bad({ type: 'set_ready', ready: true, playerId: 'x' }, 'BAD_SCHEMA');
    a.close(1000); const a2 = await mk('A2'); a2.send({ type: 'nope' }); eq((await a2.wait('error')).code, 'UNKNOWN_TYPE'); a2.ws.send(JSON.stringify({ type: 'create_room', version: 2 })); eq((await a2.wait('error')).code, 'BAD_VERSION');
    a2.raw('{not json'); eq((await a2.wait('error')).code, 'BAD_JSON'); a2.send({ type: 'hello', name: 'again' }); eq((await a2.wait('error')).code, 'ALREADY_HELLO');
    a2.ws.send(Buffer.from([1,2,3])); eq((await a2.wait('error')).code, 'BAD_FORMAT'); a2.close(1000);
    // five invalid messages in a row close the connection
    const a3 = await mk('A3'); for (let i = 0; i < 5; i++) a3.send({ type: 'nope' }); eq(await a3.closedP(), 1008);
    const u = new Client(URL); await u.open(); u.send({ type: 'create_room' }); eq((await u.wait('error')).code, 'HELLO_REQUIRED'); u.close(1000);
  });
  await T('16 payload > 4KB closes connection', async () => {
    const a = await mk('A'); a.raw(JSON.stringify({ type: 'hello', version: 1, name: 'x'.repeat(5000) })); const code = await a.closedP(); eq(code, 1009);
  });
  await T('17 rate limit triggers', async () => {
    const a = await mk('A'); for (let i = 0; i < 250; i++) a.send({ type: 'request_room_state' }); await sleep(300);
    if (!a.msgs.some(m => m.code === 'RATE_LIMITED')) throw new Error('no RATE_LIMITED'); a.close(1000);
  });
  await T('18 Origin allowlist (allowed, wildcard, rejected)', async () => {
    const ok = new Client(URL, { origin: 'https://turbowarp.org' }); await ok.open(); ok.close(1000);
    const ok2 = new Client(URL, { origin: 'https://x.turbowarp.org' }); await ok2.open(); ok2.close(1000);
    let rejected = false; try { await new Client(URL, { origin: 'https://evil.example' }).open(); } catch (e) { rejected = /403/.test(e.message); } if (!rejected) throw new Error('evil origin accepted');
    let r2 = false; try { await new Client(URL, { origin: 'https://turbowarp.org.evil.com' }).open(); } catch (e) { r2 = true; } if (!r2) throw new Error('suffix spoof accepted');
  });
  await T('19 new session with token invalidates old socket (no hijack of other player)', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); await a.wait('room_created'); const old = a.ws;
    const a2 = new Client(URL); await a2.open(); a2.send({ type: 'hello', reconnectToken: a.token }); const c = await a2.wait('connected'); eq(c.resumed, true); eq(c.playerId, a.id);
    eq(await a.closedP(), 4001); a2.close(1000);
  });
  await T('20 heartbeat: silent client (no pong) is terminated and goes RECONNECTING', async () => {
    const a = await mk('A'); a.send({ type: 'create_room' }); const code = (await a.wait('room_created')).room.roomCode;
    const b = await mk('B'); b.send({ type: 'join_room', roomCode: code }); await b.wait('room_joined'); await a.wait('player_joined');
    b.ws._socket.pause(); b.ws.pong = () => {}; b.ws._receiver && 0; // stop reading -> no pong
    const r = await a.wait('player_reconnecting', 2500); eq(r.playerId, b.id); a.close(1000); b.kill();
  });
  await srv.close();
  const failed = results.filter(r => !r[1]);
  console.log('\nSUMMARY', results.length - failed.length + '/' + results.length, 'passed');
  process.exit(failed.length ? 1 : 0);
})();
