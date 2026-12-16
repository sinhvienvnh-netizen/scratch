'use strict';
const crypto = require('crypto');
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
class RoomManager {
  constructor({ capacity }) { this.capacity = capacity; this.rooms = new Map(); }
  _code() {
    for (let tries = 0; tries < 1000; tries++) {
      const b = crypto.randomBytes(5); let c = '';
      for (let i = 0; i < 5; i++) c += ALPHABET[b[i] % ALPHABET.length];
      if (!this.rooms.has(c)) return c;
    }
    throw new Error('cannot allocate room code');
  }
  create(host) {
    const now = Date.now();
    const room = { code: this._code(), hostId: host.playerId, players: new Map(), capacity: this.capacity, status: 'WAITING', createdAt: now, lastActivity: now };
    this.rooms.set(room.code, room);
    this._add(room, host);
    return room;
  }
  get(code) { return this.rooms.get(code) || null; }
  _add(room, p) {
    room.players.set(p.playerId, p); p.roomCode = room.code; p.ready = false; p.joinedAt = Date.now(); room.lastActivity = Date.now();
  }
  // returns {error} or {room}
  join(code, p) {
    const room = this.rooms.get(code);
    if (!room) return { error: 'ROOM_NOT_FOUND' };
    if (room.players.has(p.playerId)) return { error: 'ALREADY_IN_ROOM' };
    if (room.players.size >= room.capacity) return { error: 'ROOM_FULL' };
    if (room.status !== 'WAITING') return { error: 'ROOM_NOT_JOINABLE' };
    this._add(room, p);
    return { room };
  }
  // returns {room, closed, newHostId}
  leave(p) {
    const room = this.rooms.get(p.roomCode);
    if (!room) { p.roomCode = null; p.ready = false; return { room: null, closed: false, newHostId: null }; }
    room.players.delete(p.playerId); p.roomCode = null; p.ready = false; p.joinedAt = null; room.lastActivity = Date.now();
    if (room.players.size === 0) { this.rooms.delete(room.code); return { room, closed: true, newHostId: null }; }
    let newHostId = null;
    if (room.hostId === p.playerId) {
      // oldest joined member becomes host (Map keeps insertion order = join order)
      newHostId = room.players.keys().next().value; room.hostId = newHostId;
    }
    return { room, closed: false, newHostId };
  }
  close(code) { const r = this.rooms.get(code); if (r) { for (const p of r.players.values()) { p.roomCode = null; p.ready = false; p.joinedAt = null; } this.rooms.delete(code); } return r; }
  endMatch(room) { room.status = 'WAITING'; room.matchEndedAt = Date.now(); for (const p of room.players.values()) { p.alive = false; p.pos = null; p.dirty = false; p.ready = false; } }
  touch(room) { room.lastActivity = Date.now(); }
  get size() { return this.rooms.size; }
}
module.exports = { RoomManager };
