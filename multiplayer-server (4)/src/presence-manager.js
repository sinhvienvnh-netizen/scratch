'use strict';
const { PlayerManager } = require('./player-manager');
// Builds snapshots and sends only the needed updates to members of the same room.
class PresenceManager {
  constructor({ send, version }) { this.send = send; this.version = version; }
  snapshot(room) {
    return { roomCode: room.code, hostId: room.hostId, status: room.status, capacity: room.capacity, createdAt: room.createdAt,
      players: [...room.players.values()].map(p => PlayerManager.publicView(p, room.hostId)) };
  }
  toPlayer(p, msg) { this.send(p, msg); }
  toRoom(room, msg, exceptId) {
    for (const m of room.players.values()) {
      if (m.playerId === exceptId) continue;
      if (m.connection !== 'ONLINE') continue; // RECONNECTING members catch up via snapshot on resume
      this.send(m, msg);
    }
  }
  view(room, p) { return PlayerManager.publicView(p, room.hostId); }
}
module.exports = { PresenceManager };
