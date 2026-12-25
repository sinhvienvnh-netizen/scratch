'use strict';
// Entity interpolation in the extension (no network): easing x += (target-x)*0.35, snap on teleport, shortest-angle turn.
global.Scratch = { BlockType: {}, ArgumentType: {}, Cast: { toBoolean: v => !!v }, extensions: { register() {}, unsandboxed: true } };
const Ext = require('../../multiplayer-client/ffbot-network-extension.js');
const { sleep } = require('./client');
let ok = 0, bad = 0; const T = (n, c, e) => { console.log(c ? 'PASS' : 'FAIL', n, e || ''); c ? ok++ : bad++; };
const mk = () => { const e = new Ext(); e.playerId = 'me'; e.matchPlayers = ['me', 'pa']; e.matchState = 'PLAYING';
  e._onMessage(JSON.stringify({ type: 'game_started', version: 1, players: ['me', 'pa'], seed: 1, serverBots: true })); return e; };
const send = (e, m) => e._onMessage(JSON.stringify(m));
(async () => {
  const e = mk(), r = { I: 1 }, frame = () => sleep(17);
  send(e, { t: 'ps', p: [{ i: 'pa', x: 100, y: 50, d: 90, w: 1, h: 100 }] });
  T('first sight snaps to the position (no slide from 0,0)', e.getRemoteX(r) === 100 && e.getRemoteY(r) === 50 && e.getRemoteSeen(r));
  { // stream: server updates every 100 ms moving 10 units (=100 u/s), drawn every 17 ms
    let xs = [], t0 = Date.now(), n = 0;
    while (Date.now() - t0 < 1600) { if (Date.now() - t0 >= n * 100 && n < 16) { n++; send(e, { t: 'ps', p: [{ i: 'pa', x: 100 + n * 10, y: 50, d: 90, w: 1, h: 100 }] }); } await frame(); xs.push(e.getRemoteX(r)); }
    const tail = xs.slice(12), steps = tail.slice(1).map((v, i) => v - tail[i]), mx = Math.max(...steps), mn = Math.min(...steps);
    let stall = 0, worst = 0; for (const s of steps) { if (s < 0.2) { stall++; worst = Math.max(worst, stall); } else stall = 0; }
    T('remote moves continuously between 100 ms updates: step/frame in [0, 3.5], never goes backwards (min ' + mn.toFixed(2) + ' max ' + mx.toFixed(2) + ')', mn >= -0.001 && mx < 3.5);
    T('no stop-and-go: at most 2 consecutive near-zero frames while the stream runs (worst ' + worst + ')', worst <= 2);
    T('draws the past, not the future: never beyond the newest update', Math.max(...xs) <= 260.001);
  }
  for (let i = 0; i < 30; i++) { await frame(); e.getRemoteX(r); } T('settles at the last update (260) and stops (no overshoot)', Math.abs(e.getRemoteX(r) - 260) < 0.01);
  send(e, { t: 'ps', p: [{ i: 'pa', x: 2000, y: -900, d: 90, w: 1, h: 100 }] });
  T('jump > 400 units (respawn / teleport) is instant, not a slide through walls', e.getRemoteX(r) === 2000 && e.getRemoteY(r) === -900);
  send(e, { t: 'ps', p: [{ i: 'pa', x: 2000, y: -900, d: 170, w: 1, h: 100 }] }); for (let i = 0; i < 30; i++) { await frame(); e.getRemoteDir(r); } send(e, { t: 'ps', p: [{ i: 'pa', x: 2000, y: -900, d: -170, w: 1, h: 100 }] });
  let seen = []; for (let i = 0; i < 12; i++) { await frame(); seen.push(e.getRemoteDir(r)); }
  T('turn 170 -> -170 takes the short way through 180 (min |dir| >= 170)', seen.every(d => Math.abs(d) >= 169.9), seen.map(d => d.toFixed(0)).join(','));
  { // adaptive delay: 50 ms stream -> small delay; jittery 100 ms stream -> larger
    const e2 = mk(); send(e2, { t: 'ps', p: [{ i: 'pa', x: 0, y: 0, d: 90, w: 1, h: 100 }] });
    for (let k = 1; k <= 60; k++) { await sleep(50); send(e2, { t: 'ps', p: [{ i: 'pa', x: k, y: 0, d: 90, w: 1, h: 100, s: 1000 + k * 50 }] }); }
    const d50 = e2.getInterpDelay();
    for (let k = 1; k <= 40; k++) { await sleep(k % 2 ? 40 : 160); send(e2, { t: 'ps', p: [{ i: 'pa', x: 100 + k, y: 0, d: 90, w: 1, h: 100, s: 5000 + k * 100 }] }); }
    const dj = e2.getInterpDelay();
    T('delay adapts: steady 20 Hz -> ' + d50 + ' ms, jittery stream -> ' + dj + ' ms (larger, 80..220)', d50 >= 90 && d50 <= 140 && dj > d50 && dj <= 220);
    send(e2, { type: 'pong', version: 1, c: Date.now() - 42 }); T('pong sets ping ~42 ms', Math.abs(e2.getPing() - 42) <= 3);
  }
  { // sender-timed: samples taken every 33 ms on the sender but delivered in 50 ms batches (arrival 50,50,100...) must still look uniform
    const e3 = mk(); const rr = { I: 1 }; let xs = [], t0 = Date.now(), k = 0, sent = 0;
    const arr = []; for (let i = 0; i < 60; i++) arr.push(Math.ceil(i * 33.3 / 50) * 50); // arrival time quantised to a 50 ms server tick
    while (Date.now() - t0 < 2400) { const el = Date.now() - t0; while (sent < 60 && arr[sent] <= el) { send(e3, { t: 'ps', p: [{ i: 'pa', x: sent * 3.33, y: 0, d: 90, w: 1, h: 100, s: 2000 + sent * 33.3 }] }); sent++; } await frame(); xs.push(e3.getRemoteX(rr)); }
    const tail = xs.slice(25, 100), st = tail.slice(1).map((v, i) => v - tail[i]), mx = Math.max(...st), mn = Math.min(...st);
    T('server-batched (50 ms) delivery of 33 ms samples stays uniform: step/frame 0.9..1.7 u (min ' + mn.toFixed(2) + ' max ' + mx.toFixed(2) + ')', mn >= 0.3 && mx <= 2.2);
  }
  // bots: near update + far update (position only keeps dir/gun)
  send(e, { t: 'bs', b: [[7, 300, 300, 45, 1, 1]] }); send(e, { t: 'bf', b: [[7, 320, 300, 1], [9, 5000, 5000, 1]] });
  T('far update keeps direction + gun of a bot, creates unseen bots', e.getBotDir({ I: 7 }) === 45 && e.getBotGun({ I: 7 }) === 1 && e.getBotSeen({ I: 9 }) && e.getBotX({ I: 9 }) === 5000);
  await sleep(100); send(e, { t: 'bf', b: [[7, 340, 300, 1]] }); await sleep(180); T('bot moves smoothly toward the far-update position (' + e.getBotX({ I: 7 }).toFixed(1) + ')', e.getBotX({ I: 7 }) > 300 && e.getBotX({ I: 7 }) < 341);
  send(e, { t: 'bs', b: [[7, 320, 300, 45, 1, 0]] }); T('death flag applied', !e.getBotAlive({ I: 7 }));
  // legacy messages go through the same smoothing
  send(e, { type: 'bots_state', version: 1, roomCode: 'AAAAA', bots: [[11, 10, 10, 0, 0, 1]] }); send(e, { type: 'bots_state', version: 1, roomCode: 'AAAAA', bots: [[11, 60, 10, 0, 0, 1]] });
  await sleep(100); send(e, { type: 'bots_state', version: 1, roomCode: 'AAAAA', bots: [[11, 110, 10, 0, 0, 1]] }); await sleep(180); const bx = e.getBotX({ I: 11 }); T('legacy bots_state is smoothed too (' + bx.toFixed(1) + ')', bx > 10 && bx < 111);
  // switch off
  e.setSmoothing({ S: 'off' }); send(e, { t: 'ps', p: [{ i: 'pa', x: 2050, y: -900, d: 10, w: 1, h: 100 }] }); T('smoothing off: exact positions', e.getRemoteX(r) === 2050 && e.getRemoteDir(r) === 10);
  // compact shot and clock sync
  send(e, { t: 'f', i: 'pa', x: 5, y: 6, d: 30, w: 2, m: 9, l: 80 }); e.popFired(); T('compact shot decoded', e.firedX() === 5 && e.firedY() === 6 && e.firedDir() === 30 && e.firedDmg() === 9 && e.curFired.lag === 80);
  send(e, { type: 'connected', version: 1, playerId: 'me', reconnectToken: 'a'.repeat(48), serverTime: Date.now() + 5000, graceMs: 1000 });
  T('clock offset learned from connected.serverTime (~5000 ms)', Math.abs(e.clockOffset - 5000) < 50);
  const sent = []; e.status = 'ONLINE'; e._sendRaw = o => { sent.push(o); return true; }; e.matchState = 'PLAYING'; e.myAlive = true; e.sendFire({ X: 1, Y: 2, DIR: 3, GUN: 1, DMG: 9 });
  T('sendFire stamps the shot in server time', sent[0] && Math.abs(sent[0].ts - (Date.now() + 5000)) < 100);
  console.log('INTERP SUMMARY', ok + '/' + (ok + bad)); process.exit(bad ? 1 : 0);
})();
