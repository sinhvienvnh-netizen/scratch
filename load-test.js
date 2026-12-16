'use strict';
// Load test: spawns the server as a child process (so RSS is real), N simulated clients, measures connect/create/join/ready latency.
const { spawn } = require('child_process');
const fs = require('fs');
const { Client, sleep } = require('./client');
const rss = pid => { try { return Math.round(+/VmRSS:\s+(\d+)/.exec(fs.readFileSync('/proc/' + pid + '/status', 'utf8'))[1] / 1024 * 10) / 10; } catch (e) { return null; } };
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };
(async () => {
  const sizes = (process.argv[2] || '2,5,10,20,40').split(',').map(Number); const out = [];
  const child = spawn(process.execPath, ['src/server.js'], { cwd: __dirname + '/..', env: Object.assign({}, process.env, { PORT: '18765', ALLOW_NO_ORIGIN: '1' }) });
  let errs = ''; child.stderr.on('data', d => errs += d); await sleep(800);
  const URL = 'ws://127.0.0.1:18765'; const base = rss(child.pid);
  for (const n of sizes) {
    const t = { connect: [], create: [], join: [], ready: [] }; const clients = []; let fail = 0, errors = [];
    const time = async (arr, c, send, ev) => { const t0 = process.hrtime.bigint(); c.send(send); const m = await c.wait(ev, 5000); arr.push(Number(process.hrtime.bigint() - t0) / 1e6); return m; };
    const t0 = Date.now();
    const mk = async (i) => { const c = new Client(URL); const s = process.hrtime.bigint(); try { await c.open(); await c.hello('N' + i); t.connect.push(Number(process.hrtime.bigint() - s) / 1e6); clients.push(c); return c; } catch (e) { fail++; errors.push(e.message); return null; } };
    const host = await mk(0); const code = (await time(t.create, host, { type: 'create_room' }, 'room_created')).room.roomCode;
    await Promise.all(Array.from({ length: n - 1 }, (_, i) => mk(i + 1)).map(async p => { const c = await p; if (!c) return; try { await time(t.join, c, { type: 'join_room', roomCode: code }, 'room_joined'); } catch (e) { fail++; errors.push(e.message); } }));
    await sleep(300);
    // everyone toggles ready simultaneously; each client must observe n player_updated broadcasts
    const t1 = process.hrtime.bigint(); let seen = 0;
    await Promise.all(clients.map(async c => { c.send({ type: 'set_ready', ready: true }); }));
    const deadline = Date.now() + 5000; let complete = 0;
    while (Date.now() < deadline) { complete = clients.filter(c => c.msgs.filter(m => m.type === 'player_updated').length >= clients.length).length; if (complete === clients.length) break; await sleep(25); }
    t.ready.push(Number(process.hrtime.bigint() - t1) / 1e6);
    host.send({ type: 'request_room_state' }); const st = await host.wait('room_state'); const ready = st.room.players.filter(p => p.state === 'READY').length;
    const mem = rss(child.pid);
    out.push({ clients: n, connected: clients.length, failures: fail, inRoom: st.room.players.length, ready, allSawAllUpdates: complete + '/' + clients.length,
      connectMsP50: +pct(t.connect, .5).toFixed(1), connectMsP95: +pct(t.connect, .95).toFixed(1), joinMsP50: +pct(t.join, .5).toFixed(1), joinMsP95: +pct(t.join, .95).toFixed(1),
      readyFanoutAllMs: +t.ready[0].toFixed(0), totalSetupMs: Date.now() - t0, serverRssMB: mem, errors: errors.slice(0, 3) });
    clients.forEach(c => c.close(1000)); await sleep(300);
  }
  console.log(JSON.stringify({ baseRssMB: base, serverStderr: errs.slice(0, 300), results: out }, null, 1));
  child.kill(); process.exit(0);
})();
