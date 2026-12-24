'use strict';
// Rough CPU/bandwidth benchmark of the broadcast loop (server process only, clients are in this same process so numbers are an upper bound).
// usage: node test/cpu-bench.js [players=8] [seconds=6]
const { createServer } = require('../src/server'); const { Client, sleep } = require('./client');
const N = +process.argv[2] || 8, SEC = +process.argv[3] || 6;
async function run(compact) {
  const srv = createServer({ pingIntervalMs: 60000 }); const port = await srv.listen(0); const cs = [];
  for (let i = 0; i < N; i++) { const c = new Client('ws://127.0.0.1:' + port); await c.open(); await c.hello('P' + i, compact ? { compact: true } : {}); cs.push(c); }
  cs[0].send({ type: 'create_room' }); const code = (await cs[0].wait('room_created')).room.roomCode;
  for (let i = 1; i < N; i++) { cs[i].send({ type: 'join_room', roomCode: code }); await cs[i].wait('room_joined'); cs[i].send({ type: 'set_ready', ready: true }); }
  await sleep(100); cs[0].send({ type: 'start_game' }); for (const c of cs) await c.wait('game_started');
  let bytes = 0; for (const c of cs) c.ws.on('message', d => { bytes += d.length; });
  const iv = setInterval(() => cs.forEach((c, i) => c.send({ type: 'pos', x: -2000 + i * 500 + (Date.now() % 400) / 4, y: (i % 3) * 700, dir: 90, gun: 1, hp: 100 })), 100);
  await sleep(500); const c0 = process.cpuUsage(), b0 = bytes, t0 = Date.now(); await sleep(SEC * 1000);
  const cpu = process.cpuUsage(c0), dt = (Date.now() - t0) / 1000, rate = (bytes - b0) / dt;
  clearInterval(iv); cs.forEach(c => c.close(1000)); await sleep(100); await srv.close();
  return { cpuPct: Math.round((cpu.user + cpu.system) / 1000 / dt / 10), kbps: Math.round(rate / 1024 * 8), perClientKBs: Math.round(rate / N / 1024 * 10) / 10 };
}
(async () => {
  const a = await run(false), b = await run(true);
  console.log(`legacy : ${N} players, CPU ${a.cpuPct}% of one core (server+bench clients), ${a.perClientKBs} KB/s per player`);
  console.log(`compact: ${N} players, CPU ${b.cpuPct}% of one core (server+bench clients), ${b.perClientKBs} KB/s per player`);
  console.log(`bandwidth saved: ${Math.round((1 - b.perClientKBs / a.perClientKBs) * 100)}%`); process.exit(0);
})();
