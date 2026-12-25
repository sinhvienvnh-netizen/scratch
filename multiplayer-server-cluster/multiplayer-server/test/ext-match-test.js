'use strict';
const BT = { COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean' }, AT = { STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean' };
global.Scratch = { BlockType: BT, ArgumentType: AT, Cast: { toBoolean: v => !!v }, extensions: { register() {}, unsandboxed: true } };
const Ext = require('../../multiplayer-client/ffbot-network-extension.js');
const { createServer } = require('../src/server'); const { sleep } = require('./client');
const until = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(15); } return false; };
let ok = 0, bad = 0; const T = (n, c) => { console.log(c ? 'PASS' : 'FAIL', n); c ? ok++ : bad++; };
(async () => {
  const srv = createServer({ tickMs: 50, serverBots: false }); const port = await srv.listen(0); const URL = 'ws://127.0.0.1:' + port;
  const a = new Ext(), b = new Ext(), c = new Ext();
  for (const [e, n] of [[a, 'Ann'], [b, 'Ben'], [c, 'Cy']]) { e.connect({ URL, NAME: n, AVATAR: 0 }); await until(() => e.getStatus() === 'ONLINE'); }
  a.createRoom(); await until(() => a.getRoomCode()); b.joinRoom({ CODE: a.getRoomCode() }); c.joinRoom({ CODE: a.getRoomCode() }); await until(() => c.getPlayerCount() === 3);
  b.setReady({ READY: true }); c.setReady({ READY: true }); await until(() => a.getPlayerReady({ I: 3 }));
  a.startGame(); T('all three enter PLAYING', await until(() => [a, b, c].every(e => e.getMatchState() === 'PLAYING')) && a.getRemoteCount() === 2 && a.getMatchSeq() === 1);
  b.sendPos({ X: 120.46, Y: -300, DIR: 45, GUN: 3, HP: 80 }); T('A sees B position (remote slot in join order)', await until(() => a.getRemoteSeen({ I: 1 })) && Math.abs(a.getRemoteX({ I: 1 }) - 120.5) <= 1 && a.getRemoteY({ I: 1 }) === -300 && a.getRemoteGun({ I: 1 }) === 3 && a.getRemoteHp({ I: 1 }) === 80 && a.getRemoteName({ I: 1 }) === 'Ben');
  T('C sees B as remote 2? (own slot excluded)', await until(() => c.getRemoteSeen({ I: 2 })) && c.getRemoteName({ I: 1 }) === 'Ann' && c.getRemoteName({ I: 2 }) === 'Ben');
  T('sender does not see itself / unknown slot is zero', b.getRemoteCount() === 2 && b.getRemoteX({ I: 5 }) === 0 && !b.getRemoteAlive({ I: 5 }));
  const orig = b._sendRaw.bind(b); let wire = 0; b._sendRaw = (o) => { if (o.type === 'pos') wire++; return orig(o); }; const t0 = Date.now(); let sent = 0; while (Date.now() - t0 < 1000) { b.sendPos({ X: sent, Y: 0, DIR: 0, GUN: 1, HP: 100 }); sent++; await sleep(2); } b._sendRaw = orig; T('client throttles position sends: ' + sent + ' calls -> ' + wire + ' on the wire in 1 s (<=22)', wire <= 22 && wire >= 8);
  b.sendFire({ X: 5, Y: 6, DIR: 30, GUN: 2, DMG: 9 }); T('A receives B shot', await until(() => a.firedPending() === 1)); a.popFired();
  T('shot fields', Math.abs(a.firedX() - 5) <= 3 && Math.abs(a.firedY() - 6) <= 3 && a.firedDir() === 30 && a.firedDmg() === 9 && a.firedPending() === 0);
  b.sendDied(); T('B death seen by A and C', await until(() => !a.getRemoteAlive({ I: 1 }) && !c.getRemoteAlive({ I: 2 })));
  b.sendPos({ X: 1, Y: 1, DIR: 0, GUN: 1, HP: 1 }); b.sendFire({ X: 1, Y: 1, DIR: 0, GUN: 1, DMG: 1 }); await sleep(150); T('dead player cannot send (client side guard)', a.firedPending() === 0);
  c.sendDied(); T('last survivor A wins; all back to LOBBY', await until(() => [a, b, c].every(e => e.getMatchState() === 'LOBBY')) && a.iWon() && !b.iWon() && b.getWinnerName() === 'Ann');
  a.disconnect(); b.disconnect(); c.disconnect(); await srv.close(); console.log('EXT MATCH SUMMARY', ok + '/' + (ok + bad)); process.exit(bad ? 1 : 0);
})();
