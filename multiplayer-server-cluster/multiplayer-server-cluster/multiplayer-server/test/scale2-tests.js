'use strict';
// MP-10: world scale x2 (map x2). Layout data x2, wall mask pixel = 5.3375 units, speeds x1.5.
const { BotSim, loadWalls, loadData, blocked, scaleData } = require('../src/bots');
let pass = 0, fail = 0; const ok = (c, n) => { console.log(c ? 'PASS' : 'FAIL', n); c ? pass++ : fail++; };
const walls = loadWalls(), d1 = loadData(), d2 = scaleData(d1, 2), ws = 2.66875 * 2;
ok(d2.spawnX[0] === d1.spawnX[0] * 2 && d2.lootY[5] === d1.lootY[5] * 2 && d2.cfg[5] === d1.cfg[5] * 2 && d2.cfg[4] === d1.cfg[4], 'scaleData doubles spawns, loot, loot-search radius only');
let bs = 0; for (let i = 0; i < d2.spawnX.length; i++) if (blocked(walls, d2.spawnX[i], d2.spawnY[i], ws)) bs++;
let bl = 0; for (let i = 0; i < d2.lootX.length; i++) if (blocked(walls, d2.lootX[i], d2.lootY[i], ws)) bl++;
let bs1 = 0; for (let i = 0; i < d1.spawnX.length; i++) if (blocked(walls, d1.spawnX[i], d1.spawnY[i])) bs1++;
let bl1 = 0; for (let i = 0; i < d1.lootX.length; i++) if (blocked(walls, d1.lootX[i], d1.lootY[i])) bl1++;
ok(bs <= 20 && bl <= bl1, `x2 layout: spawns inside a wall ${bs}/400 (x1: ${bs1}; the server skips them, Scratch bots unstick), loot inside a wall ${bl}/113 (x1: ${bl1})`);
ok(blocked(walls, 12900, 0, ws) && blocked(walls, 0, -12900, ws), 'border is solid at x2');
for (const seed of [1, 2, 3]) {
  const s = new BotSim({ seed, scale: 2 }); let inW = 0, out = 0, maxd = 0;
  ok(s.zone.r === 11956 && Math.abs(s.vf - 1.5) < 1e-9, 'scale 2 zone r=11956, speed factor 1.5');
  for (let k = 1; k <= 18000; k++) { s.tick(); for (const b of s.bots) { if (!b.alive) continue; if (blocked(walls, b.x, b.y, ws)) inW++; if (Math.abs(b.x) > 12300.01 || Math.abs(b.y) > 12300.01) out++; maxd = Math.max(maxd, Math.hypot(b.x, b.y)); } }
  ok(inW === 0 && out === 0, `seed ${seed}: 10 min, bot ticks inside walls ${inW}, out of bounds ${out}, alive ${s.alive()}/40, farthest ${Math.round(maxd)}`);
  ok(s.lootEvents.length > 5 || s.bots.filter(b => b.gun).length > 20, `seed ${seed}: bots find guns (${s.lootEvents.length} real loot pickups)`);
}
const a = new BotSim({ seed: 1, scale: 1 }); ok(a.zone.r === 5978 && a.vf === 1, 'scale 1 unchanged');
console.log(`SCALE2 SUMMARY ${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
