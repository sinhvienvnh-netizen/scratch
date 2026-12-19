'use strict';
// MP-04 phase 1: server-side bot simulation (port of the Scratch bot AI, movement part).
// Coordinates are the game's "world" coordinates (player world pos = (-x,-y)), Scratch directions
// (0 = up, 90 = right). The simulation runs at 30 ticks/s = the Scratch frame rate.
const fs = require('fs');
const path = require('path');
const WALL_PX = 4800, WALL_SCALE = 2.66875, WALL_C = 2400; // see tools/export_walls.py
const RAD = Math.PI / 180;
const sin = d => Math.sin(d * RAD), cos = d => Math.cos(d * RAD);
const atanDeg = v => Math.atan(v) / RAD;
const norm = d => { d = ((d + 180) % 360 + 360) % 360 - 180; return d === -180 ? 180 : d; }; // Scratch direction range (-180,180]

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

let _walls = null, _data = null;
function loadWalls(file = path.join(__dirname, '..', 'data', 'walls.bin')) {
  if (!_walls) { _walls = fs.readFileSync(file); if (_walls.length !== WALL_PX * WALL_PX / 8) throw new Error('walls.bin has wrong size'); }
  return _walls;
}
function loadData(file = path.join(__dirname, '..', 'data', 'botdata.json')) { if (!_data) _data = JSON.parse(fs.readFileSync(file, 'utf8')); return _data; }

function isWall(walls, wx, wy, ws = WALL_SCALE) { // ws = world units per wall-mask pixel (2.66875 at world scale 1, 5.3375 at scale 2)
  const px = Math.floor(WALL_C + wx / ws), py = Math.floor(WALL_C - wy / ws);
  if (px < 0 || py < 0 || px >= WALL_PX || py >= WALL_PX) return true; // outside the map = wall
  return (walls[py * 600 + (px >> 3)] >> (7 - (px & 7)) & 1) === 1;
}
// line of sight: true if no wall between the two world points (sampled every 40 units)
function los(walls, x0, y0, x1, y1, ws = WALL_SCALE) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 40);
  for (let i = 1; i < n; i++) if (isWall(walls, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, ws)) return false;
  return true;
}
const SIGHT = 700, ATTACK = 450, FIRE_EVERY = 24, FIRE_DMG = 9, SPREAD = 6, LOOT_MIN = 600, LOOT_MAX = 2400;
const R = 9, DIAG = R * Math.SQRT1_2; // bot body radius in world units (costume ~19x25 units)
const PROBES = [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R], [DIAG, DIAG], [-DIAG, DIAG], [DIAG, -DIAG], [-DIAG, -DIAG]];
function blocked(walls, x, y, ws = WALL_SCALE) { for (const [dx, dy] of PROBES) if (isWall(walls, x + dx, y + dy, ws)) return true; return false; }
// MP-10: world scale S (1 = old map, 2 = map x2). Layout data (spawns, loot, loot-search radius) x S, speeds x (1 + (S-1)/2), bounds x S.
function scaleData(d, S) {
  if (S === 1) return d;
  const m = a => (a || []).map(v => v * S), o = Object.assign({}, d);
  o.spawnX = m(d.spawnX); o.spawnY = m(d.spawnY); o.lootX = m(d.lootX); o.lootY = m(d.lootY);
  o.cfg = (d.cfg || []).map((v, i) => i % 6 === 5 ? v * S : v); // loot search radius per difficulty
  return o;
}

class Bot {
  constructor(i, sim) {
    const rnd = sim.rnd, d = sim.data; this.i = i;
    let s = Math.floor(rnd() * d.spawnX.length);
    for (let k = 0; k < 20 && blocked(sim.walls, d.spawnX[s], d.spawnY[s], sim.ws); k++) s = Math.floor(rnd() * d.spawnX.length); // never spawn inside a wall
    this.x = d.spawnX[s]; this.y = d.spawnY[s]; this.hdg = Math.floor(rnd() * 361) - 180; this.face = this.hdg;
    this.hp = 200; this.alive = true; this.gun = 0; this.state = 0; this.stT = 0; this.fr = 1 + Math.floor(rnd() * 30); this.spd = 0;
    this.lootAt = sim.rand(LOOT_MIN * 5, LOOT_MAX * 2); this.tgt = null; this.lootTgt = -1; this.skip = new Set(); this.heal = 0; this.stuck = 0; this.ovr = 0; this.dur = 10 + Math.floor(rnd() * 51); this.style = i % 5; this.exp = 0; this.ckx = this.x; this.cky = this.y;
  }
}

class BotSim {
  constructor({ seed = 1, count = 40, walls, data, zone, scale = 1 } = {}) {
    this.S = scale === 2 ? 2 : 1; this.ws = WALL_SCALE * this.S; this.vf = 1 + (this.S - 1) * 0.5; this.rnd = mulberry32(seed); this.walls = walls || loadWalls(); this.data = scaleData(data || loadData(), this.S);
    this.zone = zone || { x: 0, y: 0, r: 5978 * this.S }; this.tickNo = 0; this.botVsBot = true; this.targets = []; this.events = []; this.lootEvents = []; this.lootTaken = new Uint8Array((this.data.lootX || []).length);
    this.bots = []; for (let i = 1; i <= count; i++) this.bots.push(new Bot(i, this));
  }
  rand(a, b) { return a + Math.floor(this.rnd() * (b - a + 1)); }
  // players the bots may fight: [{id,x,y}] in world coords (only living players)
  setTargets(list) { this.targets = list; }
  setZone(x, y, r) { if ([x, y, r].every(Number.isFinite) && r > 0) this.zone = { x, y, r }; }
  _nearest(b) {
    let best = null, bd = SIGHT;
    for (const t of this.targets) { const d = Math.hypot(t.x - b.x, t.y - b.y); if (d < bd && los(this.walls, b.x, b.y, t.x, t.y, this.ws)) { bd = d; best = t; } }
    if (this.botVsBot) for (const o of this.bots) { if (o === b || !o.alive) continue; const d = Math.hypot(o.x - b.x, o.y - b.y); if (d < bd && los(this.walls, b.x, b.y, o.x, o.y, this.ws)) { bd = d; best = { id: 'bot' + o.i, x: o.x, y: o.y, bot: o }; } }
    return best ? { t: best, d: bd } : null;
  }
  _nearestLoot(b) {
    const d = this.data, n = d.lootX ? d.lootX.length : 0; let best = -1, bd = 1000 * this.S;
    for (let i = 0; i < n; i++) { if (this.lootTaken[i] || b.skip.has(i)) continue; const q = Math.hypot(d.lootX[i] - b.x, d.lootY[i] - b.y); if (q < bd) { bd = q; best = i; } }
    return best;
  }
  takeLootByIndex(idx) { const i = (this.data.lootIdx || []).indexOf(idx); if (i >= 0) this.lootTaken[i] = 1; return i >= 0; }
  _fireEvery(g) { const dl = (this.data.gunDelay || [])[g - 1]; return Math.max(24, Math.round((dl || 0.2) * 90)); }
  _dmg(g) { const p = (this.data.gunDmgPlayer || [])[g - 1]; return p ? Math.max(5, Math.round(p * 0.3)) : FIRE_DMG; }
  alive() { let n = 0; for (const b of this.bots) if (b.alive) n++; return n; }
  // Scratch procedure z31_39: try heading + TURN[k], first one that is free; else back off.
  _move(b) {
    const turn = this.data.turn; let ok = false, t = 0, dir = b.hdg;
    while (!ok && t < 5) {
      dir = norm(b.hdg + turn[t]); const nx = b.x + b.spd * sin(dir), ny = b.y + b.spd * cos(dir);
      if (blocked(this.walls, nx, ny, this.ws)) t++; else { b.x = nx; b.y = ny; ok = true; }
    }
    if (ok) b.hdg = dir;
    else {
      dir = norm(b.hdg + 180); const nx = b.x + b.spd * sin(dir), ny = b.y + b.spd * cos(dir);
      if (!blocked(this.walls, nx, ny, this.ws)) { b.x = nx; b.y = ny; }
      b.hdg = dir; b.stuck += 0.5;
    }
  }
  _angleTo(fx, fy, tx, ty) { const dy = ty - fy + 0.001; return atanDeg((tx - fx) / dy) + (dy < 0 ? 180 : 0); }
  _decide(b) {
    const z = this.zone, sty = this.data.sty;
    let zt = z.r - sty[b.style * 6 + 4]; if (b.state === 8) zt -= 250;
    const dist = Math.hypot(b.x - z.x, b.y - z.y);
    let nw = b.state;
    if (b.state === 3 || b.state === 2 || b.state === 6 || b.state === 7 || b.state === 8) nw = 1;
    if (b.state === 0 && b.stT > b.dur) nw = 1;
    if (b.state === 1 && b.stT > b.dur) nw = 0;
    const en = b.gun > 0 && dist <= zt ? this._nearest(b) : null; b.tgt = en;
    if (en) nw = en.d < ATTACK ? 5 : 4; else if (b.state === 4 || b.state === 5) nw = 1;
    if (!en && b.gun === 0 && dist <= zt) { b.lootTgt = this._nearestLoot(b); if (b.lootTgt >= 0) nw = 2; }
    else if (!en && b.hp < 120 && b.gun > 0 && dist <= zt) { nw = 7; }
    if (en && b.hp < 70) nw = 7;
    if (dist > zt) nw = 8;
    if (nw !== b.state) {
      b.state = nw; b.stT = 0;
      if (nw === 1) { b.dur = this.rand(180, 420); b.hdg += this.rand(-90, 90); }
      if (nw === 0) b.dur = this.rand(20, 70);
    }
    b.spd = 0;
    if (b.ovr > 0) { b.ovr--; b.spd = 6 * this.vf; }
    else {
      if (b.state === 1) {
        if (b.stT % 120 === 0) b.hdg += this.rand(-70, 70);
        if (Math.abs(b.x) > 5900 * this.S || Math.abs(b.y) > 5900 * this.S) b.hdg = this._angleTo(b.x, b.y, 0, 0);
        b.spd = 4 * this.vf;
      }
      if (b.state === 2 && b.lootTgt >= 0) { b.hdg = this._angleTo(b.x, b.y, this.data.lootX[b.lootTgt], this.data.lootY[b.lootTgt]); b.spd = 6 * this.vf; }
      if (b.state === 7) { if (b.tgt) { b.hdg = this._angleTo(b.x, b.y, b.tgt.t.x, b.tgt.t.y) + 180; b.spd = 8 * this.vf; } else b.spd = 0; }
      if (b.state === 4 && b.tgt) { b.hdg = this._angleTo(b.x, b.y, b.tgt.t.x, b.tgt.t.y); b.spd = 7 * this.vf; }
      if (b.state === 5 && b.tgt) { b.aim = this._angleTo(b.x, b.y, b.tgt.t.x, b.tgt.t.y); if (this.rnd() < 0.25) b.sg = -(b.sg || 1); b.hdg = b.aim + 90 * (b.sg || 1); b.spd = 3 * this.vf; } // strafe sideways while aiming
      if (b.state === 8) { b.hdg = this._angleTo(b.x, b.y, z.x, z.y); b.spd = 8 * this.vf; }
    }
    b.face = b.state === 5 && b.tgt ? b.aim : b.hdg;
  }
  tick() {
    this.tickNo++;
    for (const b of this.bots) {
      if (!b.alive) continue;
      b.fr++; b.stT++;
      if ((b.fr + b.i) % 6 === 0) this._decide(b);
      if (b.state === 2 && b.lootTgt >= 0 && !this.lootTaken[b.lootTgt] && Math.hypot(this.data.lootX[b.lootTgt] - b.x, this.data.lootY[b.lootTgt] - b.y) < 35) { this.lootTaken[b.lootTgt] = 1; this.lootEvents.push(this.data.lootIdx[b.lootTgt]); b.gun = this.data.lootGun[b.lootTgt]; b.lootTgt = -1; }
      if (b.state === 7 && b.hp < 200) b.hp = Math.min(200, b.hp + 0.4);
      if (!b.gun && this.tickNo >= b.lootAt) b.gun = 1; // simulated looting: bot "finds" a gun after 20-80 s (real loot positions not modelled)
      if (b.state === 5 && b.tgt && b.fr % this._fireEvery(b.gun) === 0) this.events.push({ x: Math.round(b.x), y: Math.round(b.y), dir: Math.round(norm(b.aim + (this.rnd() * 2 - 1) * SPREAD)), dmg: this._dmg(b.gun), gun: b.gun });
      if (b.state === 5 && b.tgt && b.tgt.t.bot && b.fr % this._fireEvery(b.gun) === 0 && this.rnd() < 0.6) { const o = b.tgt.t.bot; if (o.alive) { o.hp -= this._dmg(b.gun); if (o.hp < 1) { o.alive = false; o.hp = 0; o.spd = 0; this.botKills = (this.botKills || 0) + 1; } } } // bot-vs-bot: hit chance 60%
      b.exp += b.spd;
      if (b.spd > 0) {
        this._move(b);
        const L = 6150 * this.S; b.x = Math.max(-L, Math.min(L, b.x)); b.y = Math.max(-L, Math.min(L, b.y));
      }
      if (b.fr % 30 === 0) {
        if (b.exp > 40 && Math.abs(b.x - b.ckx) + Math.abs(b.y - b.cky) < b.exp * 0.2) {
          b.stuck++; b.hdg += this.rand(100, 260); b.ovr = 5;
          if (b.stuck > 2) { if (b.lootTgt >= 0) b.skip.add(b.lootTgt); b.stuck = 0; b.state = 1; b.stT = 0; b.dur = this.rand(180, 420); }
        } else b.stuck = 0;
        b.ckx = b.x; b.cky = b.y; b.exp = 0;
      }
    }
  }
  // damage from a player. Returns true if this hit killed the bot.
  hit(index, dmg) {
    const b = this.bots[index - 1]; if (!b || !b.alive) return false;
    b.hp -= dmg; if (b.hp < 1) { b.alive = false; b.hp = 0; b.spd = 0; return true; }
    return false;
  }
  snapshot() { const r = (v, d = 10) => Math.round(v * d) / d; return this.bots.map(b => [b.i, r(b.x), r(b.y), r(norm(b.face)), b.gun > 0 ? 1 : 0, b.alive ? 1 : 0]); }
}
module.exports = { scaleData, los, SIGHT, ATTACK, FIRE_EVERY, FIRE_DMG, BotSim, loadWalls, loadData, isWall, blocked, WALL_SCALE, WALL_C };
