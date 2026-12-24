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
  send(e, { t: 'ps', p: [{ i: 'pa', x: 140, y: 50, d: 90, w: 1, h: 100 }] });
  await frame(); const x1 = e.getRemoteX(r); await frame(); const x2 = e.getRemoteX(r); await frame(); await frame(); const x3 = e.getRemoteX(r);
  T('small move is eased over several frames (' + x1.toFixed(1) + ' < ' + x2.toFixed(1) + ' < ' + x3.toFixed(1) + ' < 140)', x1 > 100 && x1 < x2 && x2 < x3 && x3 < 140.0001);
  const ratio = (x1 - 100) / 40; T('first frame closes ~35% of the gap (got ' + Math.round(ratio * 100) + '%)', ratio > 0.3 && ratio < 0.65);
  for (let i = 0; i < 30; i++) { await frame(); e.getRemoteX(r); } T('converges to the target', e.getRemoteX(r) === 140);
  send(e, { t: 'ps', p: [{ i: 'pa', x: 2000, y: -900, d: 90, w: 1, h: 100 }] });
  T('jump > 400 units (respawn / teleport) is instant, not a slide through walls', e.getRemoteX(r) === 2000 && e.getRemoteY(r) === -900);
  send(e, { t: 'ps', p: [{ i: 'pa', x: 2000, y: -900, d: 170, w: 1, h: 100 }] }); for (let i = 0; i < 30; i++) { await frame(); e.getRemoteDir(r); } send(e, { t: 'ps', p: [{ i: 'pa', x: 2000, y: -900, d: -170, w: 1, h: 100 }] });
  let seen = []; for (let i = 0; i < 12; i++) { await frame(); seen.push(e.getRemoteDir(r)); }
  T('turn 170 -> -170 takes the short way through 180 (min |dir| >= 170)', seen.every(d => Math.abs(d) >= 169.9), seen.map(d => d.toFixed(0)).join(','));
  // bots: near update + far update (position only keeps dir/gun)
  send(e, { t: 'bs', b: [[7, 300, 300, 45, 1, 1]] }); send(e, { t: 'bf', b: [[7, 320, 300, 1], [9, 5000, 5000, 1]] });
  T('far update keeps direction + gun of a bot, creates unseen bots', e.getBotDir({ I: 7 }) === 45 && e.getBotGun({ I: 7 }) === 1 && e.getBotSeen({ I: 9 }) && e.getBotX({ I: 9 }) === 5000);
  await frame(); await frame(); T('bot moves smoothly toward the far-update position', e.getBotX({ I: 7 }) > 300 && e.getBotX({ I: 7 }) < 320);
  send(e, { t: 'bs', b: [[7, 320, 300, 45, 1, 0]] }); T('death flag applied', !e.getBotAlive({ I: 7 }));
  // legacy messages go through the same smoothing
  send(e, { type: 'bots_state', version: 1, roomCode: 'AAAAA', bots: [[11, 10, 10, 0, 0, 1]] }); send(e, { type: 'bots_state', version: 1, roomCode: 'AAAAA', bots: [[11, 60, 10, 0, 0, 1]] });
  await frame(); const bx = e.getBotX({ I: 11 }); T('legacy bots_state is smoothed too (' + bx.toFixed(1) + ')', bx > 10 && bx < 60);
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
