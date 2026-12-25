'use strict';
const crypto = require('crypto');
// A Player is a server-side session. playerId and token are generated here, never by the client.
class PlayerManager {
  constructor() { this.byId = new Map(); this.byToken = new Map(); this.counter = 0; }
  create({ name, avatarId }) {
    const id = 'p' + (++this.counter).toString(36) + crypto.randomBytes(3).toString('hex');
    const token = crypto.randomBytes(24).toString('hex');
    const p = {
      playerId: id, displayName: name || 'Player', avatarId: avatarId || 0,
      roomCode: null, ready: false, connection: 'ONLINE', // ONLINE | RECONNECTING | LEFT
      joinedAt: null, createdAt: Date.now(),
      alive: false, pos: null, dirty: false, _win: { pos: [], fire: [], bots: [], botfire: [], bothit: [] },
      _token: token, _ws: null, _graceTimer: null
    };
    this.byId.set(id, p); this.byToken.set(token, p);
    return p;
  }
  findByToken(token) { return this.byToken.get(token) || null; }
  remove(p) { this.byId.delete(p.playerId); this.byToken.delete(p._token); p.connection = 'LEFT'; if (p._graceTimer) clearTimeout(p._graceTimer); p._graceTimer = null; }
  get size() { return this.byId.size; }
  // Public view: no token, no socket
  static state(p) {
    if (p.connection === 'RECONNECTING') return 'RECONNECTING';
    if (p.connection === 'LEFT') return 'LEFT';
    if (!p.roomCode) return 'ONLINE';
    return p.ready ? 'READY' : 'WAITING';
  }
  static publicView(p, hostId) {
    return { playerId: p.playerId, displayName: p.displayName, roomCode: p.roomCode, ready: p.ready,
      connectionState: p.connection, state: PlayerManager.state(p), avatarId: p.avatarId, joinedAt: p.joinedAt, isHost: p.playerId === hostId };
  }
}
module.exports = { PlayerManager };
