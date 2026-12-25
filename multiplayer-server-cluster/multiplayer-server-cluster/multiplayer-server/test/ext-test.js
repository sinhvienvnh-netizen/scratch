'use strict';
// Drives the real extension class (with node's WebSocket) against the real server.
const path = require('path');
const BT = { COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean' }, AT = { STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean' };
global.Scratch = { BlockType: BT, ArgumentType: AT, Cast: { toBoolean: v => !!v }, extensions: { register() {}, unsandboxed: true } };
const Ext = require('../../multiplayer-client/ffbot-network-extension.js');
const { createServer } = require('../src/server'); const { sleep } = require('./client');
const until = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(20); } return false; };
let ok = 0, bad = 0; const T = (n, c) => { console.log(c ? 'PASS' : 'FAIL', n); c ? ok++ : bad++; };
(async () => {
  const srv = createServer({ reconnectGraceMs: 3000, pingIntervalMs: 200 }); const port = await srv.listen(0); const URL = 'ws://127.0.0.1:' + port;
  const a = new Ext(), b = new Ext();
  a.connect({ URL, NAME: 'Alice', AVATAR: 3 }); T('ext A connects (ONLINE)', await until(() => a.getStatus() === 'ONLINE'));
  a.createRoom(); T('ext A creates room', await until(() => a.getRoomCode().length === 5) && a.isHost() && a.getPlayerCount() === 1);
  b.connect({ URL, NAME: 'Bob', AVATAR: 5 }); await until(() => b.getStatus() === 'ONLINE'); b.joinRoom({ CODE: a.getRoomCode().toLowerCase() });
  T('ext B joins (lower-case code accepted client side)', await until(() => b.getPlayerCount() === 2) && await until(() => a.getPlayerCount() === 2));
  T('names/avatars', a.getPlayerName({ I: 2 }) === 'Bob' && a.getPlayerAvatar({ I: 2 }) === 5 && b.getMyIndex() === 2 && !b.isHost());
  b.setReady({ READY: true }); T('ready propagates to A', await until(() => a.getPlayerReady({ I: 2 }) && a.getPlayerState({ I: 2 }) === 'READY'));
  const seq = a.getEventSeq(); b.setReady({ READY: false }); await until(() => a.getEventSeq() > seq); T('event counter increments on events', a.getEventSeq() > seq);
  // abrupt loss on B: auto-reconnect with token, same playerId, room restored
  const id = b.getMyId(); srv.players.byId.get(id)._ws.terminate(); T('B goes RECONNECTING', await until(() => b.getStatus() === 'RECONNECTING'));
  T('A sees B RECONNECTING', await until(() => a.getPlayerConnection({ I: 2 }) === 'RECONNECTING'));
  T('B auto-reconnects, same id, room kept', await until(() => b.getStatus() === 'ONLINE', 5000) && b.getMyId() === id && await until(() => b.getPlayerCount() === 2));
  T('A sees B ONLINE again', await until(() => a.getPlayerConnection({ I: 2 }) === 'ONLINE'));
  a.leaveRoom(); T('host leaves -> B becomes host', await until(() => b.isHost() && b.getPlayerCount() === 1) && a.getRoomCode() === '');
  b.disconnect(); T('B disconnect (intentional) -> room deleted immediately', await until(() => srv.rooms.size === 0, 1500) && b.getStatus() === 'DISCONNECTED');
  a.connect({ URL: 'http://x', NAME: 'x', AVATAR: 0 }); T('bad URL rejected', a.getLastError() === 'BAD_URL');
  a.joinRoom({ CODE: 'ZZZZZ' }); await until(() => a.getLastError() === 'ROOM_NOT_FOUND'); T('server error surfaced (ROOM_NOT_FOUND)', a.getLastError() === 'ROOM_NOT_FOUND');
  a.disconnect(); await srv.close(); console.log('EXT SUMMARY', ok + '/' + (ok + bad)); process.exit(bad ? 1 : 0);
})();
