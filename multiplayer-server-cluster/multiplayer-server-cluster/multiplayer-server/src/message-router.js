'use strict';
const { PlayerManager } = require('./player-manager');
const { compensate } = require('./broadcast');
// Routes validated messages. Membership is always taken from server state (player.roomCode), never from the message.
class MessageRouter {
  constructor({ players, rooms, presence, config, log, onRoomsChanged }) { Object.assign(this, { players, rooms, presence, config, log }); this.onRoomsChanged = onRoomsChanged || (() => {}); }
  err(p, code, message) { this.presence.toPlayer(p, { type: 'error', code, message }); }
  handle(p, msg) {
    switch (msg.type) {
      case 'create_room': return this.createRoom(p, msg);
      case 'join_room': return this.joinRoom(p, msg.roomCode);
      case 'set_ready': return this.setReady(p, msg.ready);
      case 'request_room_state': return this.roomState(p);
      case 'leave_room': return this.leaveRoom(p, 'left');
      case 'start_game': return this.startGame(p);
      case 'ping': if (this._allow(p, 'ping', 5)) this.presence.toPlayer(p, { type: 'pong', version: 1, c: msg.c }); return;
      case 'pos': return this.onPos(p, msg);
      case 'fire': return this.onFire(p, msg);
      case 'died': return this.onDied(p, msg);
      case 'bots_sync': return this.onBotsSync(p, msg);
      case 'loot_pick': return this.onLootPick(p, msg);
      case 'zone': return this.onZone(p, msg);
      case 'bot_hit': return this.onBotHit(p, msg);
      case 'bot_fire': return this.onBotFire(p, msg);
      case 'hello': return this.err(p, 'ALREADY_HELLO', 'hello already completed');
    }
  }
  createRoom(p, msg) {
    if (p.roomCode) return this.err(p, 'ALREADY_IN_ROOM', 'leave current room first');
    if (this.config.maxRooms > 0 && this.rooms.size >= this.config.maxRooms) return this.err(p, 'SERVER_FULL', 'this server is full, ask the master for another worker');
    const room = this.rooms.create(p); room.worldScale = msg && msg.worldScale === 2 ? 2 : 1;
    this.log('room created', room.code); this.onRoomsChanged(); // worker mode: tell the master now, not in 5 s
    this.presence.toPlayer(p, { type: 'room_created', selfId: p.playerId, room: this.presence.snapshot(room) });
  }
  joinRoom(p, code) {
    if (p.roomCode) return this.err(p, 'ALREADY_IN_ROOM', 'leave current room first');
    const r = this.rooms.join(code, p);
    if (r.error) return this.err(p, r.error, r.error.toLowerCase().replace(/_/g, ' '));
    const room = r.room;
    this.presence.toPlayer(p, { type: 'room_joined', selfId: p.playerId, room: this.presence.snapshot(room) });
    this.presence.toRoom(room, { type: 'player_joined', roomCode: room.code, player: this.presence.view(room, p) }, p.playerId);
  }
  setReady(p, ready) {
    const room = p.roomCode && this.rooms.get(p.roomCode);
    if (!room) return this.err(p, 'NOT_IN_ROOM', 'join a room first');
    p.ready = ready; this.rooms.touch(room);
    this.presence.toRoom(room, { type: 'player_updated', roomCode: room.code, player: this.presence.view(room, p) });
  }
  roomState(p) {
    const room = p.roomCode && this.rooms.get(p.roomCode);
    if (!room) return this.err(p, 'NOT_IN_ROOM', 'join a room first');
    this.presence.toPlayer(p, { type: 'room_state', room: this.presence.snapshot(room) });
  }
  // ---- MP-02: match ----
  startGame(p) {
    const room = p.roomCode && this.rooms.get(p.roomCode);
    if (!room) return this.err(p, 'NOT_IN_ROOM', 'join a room first');
    if (room.hostId !== p.playerId) return this.err(p, 'NOT_HOST', 'only the host can start');
    if (room.status !== 'WAITING') return this.err(p, 'ALREADY_STARTED', 'match already running');
    const members = [...room.players.values()];
    if (members.some(m => m.connection !== 'ONLINE')) return this.err(p, 'PLAYER_RECONNECTING', 'wait for reconnecting players');
    if (members.length < this.config.minPlayersToStart) return this.err(p, 'NOT_ENOUGH_PLAYERS', 'need at least ' + this.config.minPlayersToStart + ' players');
    if (members.some(m => m.playerId !== room.hostId && !m.ready)) return this.err(p, 'NOT_ALL_READY', 'all players must be ready');
    room.status = 'PLAYING'; room.matchStartedAt = Date.now(); this.onRoomsChanged(); room.matchSize = members.length; this.rooms.touch(room);
    for (const m of members) { m.alive = true; m.pos = null; m.dirty = false; m._win = { pos: [], fire: [] }; }
    const seed = require('crypto').randomInt(1, 2 ** 31 - 1);
    room.sim = this.config.serverBots ? new (require('./bots').BotSim)({ seed, scale: room.worldScale }) : null; // MP-04: server-run bots (opt-in with SERVER_BOTS=1)
    this.presence.toRoom(room, { type: 'game_started', roomCode: room.code, seed, startedAt: room.matchStartedAt, players: members.map(m => m.playerId), serverBots: !!room.sim });
    this.log('match started', room.code, members.length);
  }
  _allow(p, kind, perSec) { // sliding 1s window; silently drop above limit
    const w = p._win[kind] || (p._win[kind] = []), now = Date.now();
    while (w.length && now - w[0] > 1000) w.shift();
    if (w.length >= perSec) return false; w.push(now); return true;
  }
  // MP-03: host-authoritative bots. Only the room host may publish bots; guests only report hits.
  _hostLive(p) { const room = p.roomCode && this.rooms.get(p.roomCode); return room && room.status === 'PLAYING' && !room.sim && room.hostId === p.playerId ? room : null; }
  onBotsSync(p, m) {
    const room = this._hostLive(p); if (!room || !this._allow(p, 'bots', this.config.botsPerSec)) return;
    room.lastActivity = Date.now();
    this.presence.toRoom(room, { type: 'bots_state', roomCode: room.code, bots: m.bots }, p.playerId);
  }
  onBotFire(p, m) {
    const room = this._hostLive(p); if (!room || !this._allow(p, 'botfire', this.config.botFirePerSec)) return;
    this.presence.toRoom(room, { type: 'bot_fired', roomCode: room.code, x: m.x, y: m.y, dir: m.dir, dmg: m.dmg }, p.playerId);
  }
  onBotHit(p, m) {
    const room = this._live(p); if (!room || !this._allow(p, 'bothit', this.config.botHitPerSec)) return;
    if (room.sim) { // server bots: the server applies the damage and credits the kill
      const killed = room.sim.hit(m.botIndex, m.dmg);
      if (killed) this.presence.toPlayer(p, { type: 'bot_killed', roomCode: room.code, botIndex: m.botIndex });
      return;
    }
    const host = room.players.get(room.hostId);
    if (host && host.playerId !== p.playerId && host.connection === 'ONLINE') this.presence.toPlayer(host, { type: 'bot_hit', roomCode: room.code, botIndex: m.botIndex, dmg: m.dmg, attackerId: p.playerId });
  }
  onLootPick(p, m) { // a player took loot #index: bots must not walk to it, other clients hide it
    const room = this._live(p); if (!room || !room.sim || !this._allow(p, 'lootpick', 20)) return;
    room.sim.takeLootByIndex(m.index); this.presence.toRoom(room, { type: 'loot_taken', roomCode: room.code, index: m.index }, p.playerId);
  }
  onZone(p, m) { // any client reports its zone circle (all clients run the same timer); the host's report wins
    const room = p.roomCode && this.rooms.get(p.roomCode); if (!room || room.status !== 'PLAYING' || !room.sim) return;
    if (!this._allow(p, 'zone', 4)) return; if (m.r <= 0 || m.r > 30000) return;
    if (room.hostId === p.playerId || !room._zoneT || Date.now() - room._zoneT > 3000) { room.sim.setZone(m.x, m.y, m.r); if (room.hostId === p.playerId) room._zoneT = Date.now(); }
  }
  _live(p) { const room = p.roomCode && this.rooms.get(p.roomCode); return room && room.status === 'PLAYING' && p.alive ? room : null; }
  onPos(p, m) {
    const room = this._live(p); if (!room) return; if (!this._allow(p, 'pos', this.config.posPerSec)) return;
    const now = Date.now(), max = this.config.maxMoveUps;
    if (max > 0 && p.pos && p.posAt && now - p.posAt < 1000) { // anti-teleport: ignore an update that moved further than a player plausibly can
      const dt = Math.max(now - p.posAt, 50) / 1000;
      if (Math.hypot(m.x - p.pos.x, m.y - p.pos.y) > max * dt + 600) { p.speedViolations = (p.speedViolations || 0) + 1; return; }
    }
    p.posAt = now; p.pos = { x: m.x, y: m.y, dir: m.dir, gun: m.gun, hp: m.hp, st: m.st }; p.dirty = true; room.lastActivity = now;
  }
  onFire(p, m) {
    const room = this._live(p); if (!room) return; if (!this._allow(p, 'fire', this.config.firePerSec)) return;
    // lag compensation: m.ts = shooter's clock in server time; the bullet origin is advanced by the shooter's latency (capped)
    const c = compensate(m, Date.now(), this.config);
    const X = Math.round(c.x * 10) / 10, Y = Math.round(c.y * 10) / 10;
    const legacy = { type: 'fired', roomCode: room.code, playerId: p.playerId, x: X, y: Y, dir: m.dir, gun: m.gun, dmg: m.dmg };
    if (c.lag) legacy.lag = c.lag;
    let cm = null; // compact version, built once
    for (const o of room.players.values()) {
      if (o.playerId === p.playerId || o.connection !== 'ONLINE') continue;
      if (o.compact) this.presence.toPlayer(o, cm || (cm = Object.assign({ t: 'f', i: p.playerId, x: Math.round(c.x), y: Math.round(c.y), d: Math.round(m.dir), w: m.gun, m: m.dmg }, c.lag ? { l: Math.round(c.lag) } : {})));
      else this.presence.toPlayer(o, legacy);
    }
  }
  onDied(p, m) {
    const room = this._live(p); if (!room) return;
    p.alive = false; const k = m.killerId && room.players.has(m.killerId) && m.killerId !== p.playerId ? m.killerId : null;
    this.presence.toRoom(room, { type: 'player_died', roomCode: room.code, playerId: p.playerId, killerId: k, reason: 'killed' });
    this.checkGameOver(room);
  }
  checkGameOver(room) {
    if (room.status !== 'PLAYING') return;
    const alive = [...room.players.values()].filter(x => x.alive);
    if (alive.length > 1 && room.matchSize >= 2) return;
    if (room.matchSize < 2 && alive.length >= 1) return;
    const winnerId = alive.length === 1 ? alive[0].playerId : null;
    this.presence.toRoom(room, { type: 'game_over', roomCode: room.code, winnerId });
    this.rooms.endMatch(room); room.sim = null; this.onRoomsChanged();
    this.presence.toRoom(room, { type: 'room_state', room: this.presence.snapshot(room) });
    this.log('match over', room.code);
  }
  // reason: 'left' | 'timeout' | 'disconnected'
  leaveRoom(p, reason) {
    if (!p.roomCode) { if (reason === 'left') this.err(p, 'NOT_IN_ROOM', 'not in a room'); return; }
    const wasRoom = this.rooms.get(p.roomCode);
    const wasAlive = !!(wasRoom && wasRoom.status === 'PLAYING' && p.alive);
    const r = this.rooms.leave(p);
    const room = r.room; if (!room) return;
    const notice = { type: 'player_left', roomCode: room.code, playerId: p.playerId, reason };
    if (p.connection === 'ONLINE') this.presence.toPlayer(p, notice);
    if (r.closed) {
      this.log('room closed (empty)', room.code); this.onRoomsChanged();
      if (p.connection === 'ONLINE') this.presence.toPlayer(p, { type: 'room_closed', roomCode: room.code, reason: 'empty' });
      return;
    }
    this.presence.toRoom(room, notice);
    if (wasAlive) { p.alive = false; this.presence.toRoom(room, { type: 'player_died', roomCode: room.code, playerId: p.playerId, killerId: null, reason }); this.checkGameOver(room); }
    if (r.newHostId) this.presence.toRoom(room, { type: 'host_changed', roomCode: room.code, hostId: r.newHostId });
  }
}
module.exports = { MessageRouter };
