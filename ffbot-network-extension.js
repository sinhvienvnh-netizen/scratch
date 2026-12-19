// FREE FIRE BOT - MP-01 network extension for TurboWarp (unsandboxed).
// One WebSocket per project. Use it only from the single `NetworkManager` sprite.
// Load: TurboWarp > Add Extension > Custom Extension > pick this file (or paste a URL / data: URL), tick "Run without sandbox".
(function (Scratch) {
  'use strict';
  const PROTOCOL_VERSION = 1;
  const BACKOFF = [500, 1000, 2000, 4000];

  class FFNet {
    constructor() {
      this.ws = null; this.url = ''; this.status = 'DISCONNECTED';
      this.playerId = ''; this.token = ''; this.name = 'Player'; this.avatarId = 0;
      this.room = null; this.lastError = ''; this.eventSeq = 0; this.graceMs = 30000;
      this.bots = new Map(); this._botBuf = new Map(); this.lastBotSync = 0; this.botHits = []; this.curBotHit = null; this.serverBots = false; this.botKills = 0; this.lootQ = []; this.curLoot = 0; this.matchState = 'LOBBY'; this.matchPlayers = []; this.remote = new Map(); this.fired = []; this.curFired = null; this.myAlive = true; this.winnerId = ''; this.lastPos = 0; this.matchSeq = 0;
      this._intentional = false; this._retry = 0; this._retryTimer = null; this._lostAt = 0;
      try { this.token = sessionStorage.getItem('ffnet_token') || ''; } catch (e) { this.token = ''; }
    }
    getInfo() {
      const B = Scratch.BlockType, A = Scratch.ArgumentType;
      return {
        id: 'ffnet', name: 'FF Network',
        blocks: [
          { opcode: 'wakeServer', blockType: B.COMMAND, text: 'wake server [URL]', arguments: { URL: { type: A.STRING, defaultValue: 'wss://example.onrender.com' } } },
          { opcode: 'connect', blockType: B.COMMAND, text: 'connect to [URL] as [NAME] avatar [AVATAR]', arguments: { URL: { type: A.STRING, defaultValue: 'ws://localhost:8080' }, NAME: { type: A.STRING, defaultValue: 'Player' }, AVATAR: { type: A.NUMBER, defaultValue: 0 } } },
          { opcode: 'disconnect', blockType: B.COMMAND, text: 'disconnect' },
          { opcode: 'createRoom', blockType: B.COMMAND, text: 'create room' },
          { opcode: 'joinRoom', blockType: B.COMMAND, text: 'join room [CODE]', arguments: { CODE: { type: A.STRING, defaultValue: 'ABCDE' } } },
          { opcode: 'leaveRoom', blockType: B.COMMAND, text: 'leave room' },
          { opcode: 'setReady', blockType: B.COMMAND, text: 'set ready [READY]', arguments: { READY: { type: A.BOOLEAN } } },
          { opcode: 'requestState', blockType: B.COMMAND, text: 'request room state' },
          '---',
          { opcode: 'getStatus', blockType: B.REPORTER, text: 'connection status' },
          { opcode: 'getRoomCode', blockType: B.REPORTER, text: 'room code' },
          { opcode: 'getPlayerCount', blockType: B.REPORTER, text: 'player count' },
          { opcode: 'getPlayerName', blockType: B.REPORTER, text: 'name of player [I]', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getPlayerReady', blockType: B.BOOLEAN, text: 'player [I] is ready?', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getPlayerState', blockType: B.REPORTER, text: 'state of player [I]', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getPlayerConnection', blockType: B.REPORTER, text: 'connection of player [I]', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getPlayerAvatar', blockType: B.REPORTER, text: 'avatar of player [I]', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getPlayerIsHost', blockType: B.BOOLEAN, text: 'player [I] is host?', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'isHost', blockType: B.BOOLEAN, text: 'I am host?' },
          { opcode: 'getMyIndex', blockType: B.REPORTER, text: 'my player number' },
          { opcode: 'getMyId', blockType: B.REPORTER, text: 'my player id' },
          { opcode: 'getLastError', blockType: B.REPORTER, text: 'last error' },
          { opcode: 'getEventSeq', blockType: B.REPORTER, text: 'network event counter' },
          '---',
          { opcode: 'startGame', blockType: B.COMMAND, text: 'host: start match' },
          { opcode: 'sendPos', blockType: B.COMMAND, text: 'send my position x [X] y [Y] dir [DIR] gun [GUN] hp [HP]', arguments: { X: { type: A.NUMBER }, Y: { type: A.NUMBER }, DIR: { type: A.NUMBER }, GUN: { type: A.NUMBER }, HP: { type: A.NUMBER } } },
          { opcode: 'sendFire', blockType: B.COMMAND, text: 'send shot x [X] y [Y] dir [DIR] gun [GUN] damage [DMG]', arguments: { X: { type: A.NUMBER }, Y: { type: A.NUMBER }, DIR: { type: A.NUMBER }, GUN: { type: A.NUMBER }, DMG: { type: A.NUMBER } } },
          { opcode: 'sendDied', blockType: B.COMMAND, text: 'send I died' },
          { opcode: 'getMatchState', blockType: B.REPORTER, text: 'match state' },
          { opcode: 'getMatchSeq', blockType: B.REPORTER, text: 'match start counter' },
          { opcode: 'getRemoteCount', blockType: B.REPORTER, text: 'remote player count' },
          { opcode: 'getRemoteX', blockType: B.REPORTER, text: 'remote [I] x', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getRemoteY', blockType: B.REPORTER, text: 'remote [I] y', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getRemoteDir', blockType: B.REPORTER, text: 'remote [I] direction', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getRemoteGun', blockType: B.REPORTER, text: 'remote [I] gun', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getRemoteHp', blockType: B.REPORTER, text: 'remote [I] hp', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getRemoteName', blockType: B.REPORTER, text: 'remote [I] name', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getRemoteAlive', blockType: B.BOOLEAN, text: 'remote [I] alive?', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getRemoteSeen', blockType: B.BOOLEAN, text: 'remote [I] position received?', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'firedPending', blockType: B.REPORTER, text: 'pending remote shots' },
          { opcode: 'popFired', blockType: B.COMMAND, text: 'take next remote shot' },
          { opcode: 'firedX', blockType: B.REPORTER, text: 'taken shot x' },
          { opcode: 'firedY', blockType: B.REPORTER, text: 'taken shot y' },
          { opcode: 'firedDir', blockType: B.REPORTER, text: 'taken shot direction' },
          { opcode: 'firedGun', blockType: B.REPORTER, text: 'taken shot gun' },
          { opcode: 'firedDmg', blockType: B.REPORTER, text: 'taken shot damage' },
          { opcode: 'getWinnerName', blockType: B.REPORTER, text: 'last winner name' },
          { opcode: 'sendBotState', blockType: B.COMMAND, text: 'host: bot [I] x [X] y [Y] dir [DIR] gun [GUN] alive [ALIVE]', arguments: { I: { type: A.NUMBER, defaultValue: 1 }, X: { type: A.NUMBER }, Y: { type: A.NUMBER }, DIR: { type: A.NUMBER }, GUN: { type: A.NUMBER }, ALIVE: { type: A.NUMBER } } },
          { opcode: 'flushBots', blockType: B.COMMAND, text: 'host: send bots now' },
          { opcode: 'sendBotFire', blockType: B.COMMAND, text: 'host: bot shot x [X] y [Y] dir [DIR] damage [DMG]', arguments: { X: { type: A.NUMBER }, Y: { type: A.NUMBER }, DIR: { type: A.NUMBER }, DMG: { type: A.NUMBER } } },
          { opcode: 'sendBotHit', blockType: B.COMMAND, text: 'guest: hit bot [I] damage [DMG]', arguments: { I: { type: A.NUMBER, defaultValue: 1 }, DMG: { type: A.NUMBER } } },
          { opcode: 'getBotX', blockType: B.REPORTER, text: 'bot [I] x', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getBotY', blockType: B.REPORTER, text: 'bot [I] y', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getBotDir', blockType: B.REPORTER, text: 'bot [I] direction', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getBotGun', blockType: B.REPORTER, text: 'bot [I] gun', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getBotAlive', blockType: B.BOOLEAN, text: 'bot [I] alive?', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getBotSeen', blockType: B.BOOLEAN, text: 'bot [I] data received?', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'getBotsAlive', blockType: B.REPORTER, text: 'bots alive (from host)' },
          { opcode: 'botHitPending', blockType: B.REPORTER, text: 'pending bot hits' },
          { opcode: 'popBotHit', blockType: B.COMMAND, text: 'take next bot hit' },
          { opcode: 'hitBotIndex', blockType: B.REPORTER, text: 'taken bot hit: bot' },
          { opcode: 'hitBotDmg', blockType: B.REPORTER, text: 'taken bot hit: damage' },
          { opcode: 'lootPending', blockType: B.REPORTER, text: 'loot taken by others (pending)' },
          { opcode: 'popLoot', blockType: B.COMMAND, text: 'take next loot taken' },
          { opcode: 'lootIndex', blockType: B.REPORTER, text: 'loot index taken' },
          { opcode: 'sendLootPick', blockType: B.COMMAND, text: 'I took loot [I]', arguments: { I: { type: A.NUMBER, defaultValue: 1 } } },
          { opcode: 'sendZone', blockType: B.COMMAND, text: 'send zone x [X] y [Y] r [R]', arguments: { X: { type: A.NUMBER, defaultValue: 0 }, Y: { type: A.NUMBER, defaultValue: 0 }, R: { type: A.NUMBER, defaultValue: 5978 } } },
          { opcode: 'isServerBots', blockType: B.BOOLEAN, text: 'bots run by server?' },
          { opcode: 'botKillsPending', blockType: B.REPORTER, text: 'my new bot kills' },
          { opcode: 'clearBotKills', blockType: B.COMMAND, text: 'clear my new bot kills' },
          { opcode: 'iWon', blockType: B.BOOLEAN, text: 'I won last match?' }
        ]
      };
    }

    // ---- connection ----
    _setStatus(s) { if (this.status !== s) { this.status = s; this.eventSeq++; } }
    _sendRaw(o) { if (this.ws && this.ws.readyState === 1) { o.version = PROTOCOL_VERSION; this.ws.send(JSON.stringify(o)); return true; } return false; }
    _open() {
      let ws;
      try { ws = new WebSocket(this.url); } catch (e) { this.lastError = 'BAD_URL'; this._setStatus('DISCONNECTED'); return; }
      this.ws = ws;
      ws.onopen = () => {
        if (this.ws !== ws) return;
        const hello = { type: 'hello', name: this.name, avatarId: this.avatarId };
        if (this.token) hello.reconnectToken = this.token;
        this._sendRaw(hello);
      };
      ws.onmessage = (ev) => { if (this.ws === ws) this._onMessage(ev.data); };
      ws.onclose = () => { if (this.ws === ws) this._onClose(); };
      ws.onerror = () => { setTimeout(() => { if (this.ws === ws && ws.readyState !== 1) { try { ws.close(); } catch (e) {} if (this.ws === ws) this._onClose(); } }, 60); };
    }
    _onClose() {
      this.ws = null;
      if (!this._intentional && !this.token && this.status === 'CONNECTING' && Date.now() < (this._connectDeadline || 0)) { // cold start: keep trying for ~75s
        this._retryTimer = setTimeout(() => { this._retryTimer = null; if (this.status === 'CONNECTING' && !this._intentional) this._open(); }, 3000); return;
      }
      if (this._intentional || !this.token) { this._setStatus('DISCONNECTED'); return; }
      // abrupt loss: keep room data, retry with the reconnect token within the server grace period
      if (this.status !== 'RECONNECTING') { this._lostAt = Date.now(); this._retry = 0; }
      this._setStatus('RECONNECTING'); this._scheduleRetry();
    }
    _scheduleRetry() {
      if (Date.now() - this._lostAt > this.graceMs) { this._giveUp(); return; }
      const d = BACKOFF[Math.min(this._retry++, BACKOFF.length - 1)];
      this._retryTimer = setTimeout(() => { this._retryTimer = null; if (this.status === 'RECONNECTING') { this._open(); this._watchOpen(); } }, d);
    }
    _watchOpen() { // if the attempt fails to open, onclose fires and schedules the next retry
    }
    _giveUp() { this.token = ''; try { sessionStorage.removeItem('ffnet_token'); } catch (e) {} this.room = null; this.playerId = ''; this.lastError = 'CONNECTION_LOST'; this._setStatus('DISCONNECTED'); }
    _onMessage(data) {
      let m; try { m = JSON.parse(data); } catch (e) { return; }
      if (!m || m.version !== PROTOCOL_VERSION) return;
      switch (m.type) {
        case 'connected':
          this.playerId = m.playerId; this.token = m.reconnectToken; this.graceMs = m.graceMs || this.graceMs;
          try { sessionStorage.setItem('ffnet_token', this.token); } catch (e) {}
          if (!m.resumed) { this.room = null; this.matchState = 'LOBBY'; }
          this._retry = 0; this._setStatus('ONLINE'); break;
        case 'room_created': case 'room_joined': case 'room_state': this.room = m.room; if (m.room && m.room.status === 'PLAYING' && this.matchState !== 'PLAYING') { this.matchState = 'PLAYING'; } break;
        case 'player_joined': if (this.room) { this.room.players = this.room.players.filter(p => p.playerId !== m.player.playerId); this.room.players.push(m.player); } break;
        case 'player_updated': if (this.room) { const i = this.room.players.findIndex(p => p.playerId === m.player.playerId); if (i >= 0) this.room.players[i] = m.player; else this.room.players.push(m.player); } break;
        case 'player_reconnecting': if (this.room) { const p = this.room.players.find(p => p.playerId === m.playerId); if (p) { p.connectionState = 'RECONNECTING'; p.state = 'RECONNECTING'; } } break;
        case 'player_left': if (m.playerId === this.playerId) this.room = null; else if (this.room) this.room.players = this.room.players.filter(p => p.playerId !== m.playerId); break;
        case 'host_changed': if (this.room) { this.room.hostId = m.hostId; this.room.players.forEach(p => { p.isHost = p.playerId === m.hostId; }); } break;
        case 'room_closed': this.room = null; break;
        case 'game_started': {
          this.matchState = 'PLAYING'; this.matchSeq++; this.myAlive = true; this.winnerId = ''; this.matchPlayers = m.players.slice(); this.fired = []; this.curFired = null; this.bots = new Map(); this._botBuf = new Map(); this.botHits = []; this.curBotHit = null; this.serverBots = !!m.serverBots; this.botKills = 0; this.lootQ = []; this.curLoot = 0;
          this.remote = new Map(); for (const id of m.players) if (id !== this.playerId) this.remote.set(id, { x: 0, y: 0, dir: 90, gun: 0, hp: 100, alive: true, seen: false }); break; }
        case 'snapshot': for (const e of m.players) { const r = this.remote.get(e.playerId); if (r) { r.x = e.x; r.y = e.y; r.dir = e.dir; r.gun = e.gun; r.hp = e.hp; r.seen = true; } } break;
        case 'bots_state': if (Array.isArray(m.bots)) for (const b of m.bots) if (Array.isArray(b) && b.length === 6) this.bots.set(b[0], { x: b[1], y: b[2], dir: b[3], gun: b[4], alive: b[5] === 1 }); break;
        case 'bot_fired': if (this.fired.length < 200) this.fired.push({ x: m.x, y: m.y, dir: m.dir, gun: 0, dmg: m.dmg, playerId: 'bot' }); break;
        case 'loot_taken': if (Number.isInteger(m.index) && this.lootQ.length < 300) this.lootQ.push(m.index); break;
        case 'bot_killed': this.botKills = (this.botKills || 0) + 1; break;
        case 'bot_hit': if (this.botHits.length < 200) this.botHits.push(m); break;
        case 'fired': if (this.fired.length < 200) this.fired.push(m); break;
        case 'player_died': { if (m.playerId === this.playerId) this.myAlive = false; else { const r = this.remote.get(m.playerId); if (r) r.alive = false; }
          if (this.room) { const p = this.room.players.find(p => p.playerId === m.playerId); if (p) p.state = 'DEAD'; } break; }
        case 'game_over': this.matchState = 'LOBBY'; this.winnerId = m.winnerId || ''; this.fired = []; break;
        case 'error': this.lastError = m.code; break;
      }
      this.eventSeq++;
    }
    _p(i) { const a = this.room ? this.room.players : []; return a[Math.floor(Number(i)) - 1] || null; }

    // ---- blocks ----
    // Wake a sleeping host (e.g. Render free tier) so it is already starting when the player presses CONNECT.
    wakeServer(args) {
      try { const u = String(args.URL || '').trim().replace(/^ws/i, 'http').replace(/\/+$/, ''); if (/^https?:\/\//i.test(u) && typeof fetch === 'function') fetch(u + '/healthz', { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch (e) {}
    }
    connect(args) {
      const url = String(args.URL || '').trim();
      if (!/^wss?:\/\//i.test(url)) { this.lastError = 'BAD_URL'; this.eventSeq++; return; }
      try { if (typeof location !== 'undefined' && location.protocol === 'https:' && /^ws:\/\//i.test(url) && !/^ws:\/\/(localhost|127\.0\.0\.1)/i.test(url)) { this.lastError = 'INSECURE_URL_USE_WSS'; this.eventSeq++; return; } } catch (e) {}
      if (this.ws || this.status === 'CONNECTING' || this.status === 'ONLINE' || this.status === 'RECONNECTING') return;
      this.url = url; this.name = String(args.NAME || 'Player').slice(0, 20) || 'Player'; this.avatarId = Math.max(0, Math.min(99, Math.floor(Number(args.AVATAR) || 0)));
      this._intentional = false; this.lastError = ''; this._connectDeadline = Date.now() + 75000; this.wakeServer({ URL: url }); this._setStatus('CONNECTING'); this._open();
    }
    disconnect() {
      this._intentional = true; if (this._retryTimer) { clearTimeout(this._retryTimer); this._retryTimer = null; }
      this.token = ''; try { sessionStorage.removeItem('ffnet_token'); } catch (e) {}
      if (this.ws) { try { this.ws.close(1000, 'bye'); } catch (e) {} this.ws = null; }
      this.room = null; this.playerId = ''; this._setStatus('DISCONNECTED');
    }
    createRoom() { let ws = 1; try { const st = Scratch.vm.runtime.getTargetForStage(); const v = st && st.lookupVariableByNameAndType('WORLD_SCALE', ''); if (v && Number(v.value) === 2) ws = 2; } catch (e) {} this._sendRaw({ type: 'create_room', worldScale: ws }); } // MP-10: project stage variable WORLD_SCALE (=2 in the map x2 build) selects the server's bot world scale
    joinRoom(args) { this._sendRaw({ type: 'join_room', roomCode: String(args.CODE).trim().toUpperCase() }); }
    leaveRoom() { this._sendRaw({ type: 'leave_room' }); }
    setReady(args) { this._sendRaw({ type: 'set_ready', ready: Scratch.Cast.toBoolean(args.READY) }); }
    requestState() { this._sendRaw({ type: 'request_room_state' }); }
    getStatus() { return this.status; }
    getRoomCode() { return this.room ? this.room.roomCode : ''; }
    getPlayerCount() { return this.room ? this.room.players.length : 0; }
    getPlayerName(a) { const p = this._p(a.I); return p ? p.displayName : ''; }
    getPlayerReady(a) { const p = this._p(a.I); return !!(p && p.ready); }
    getPlayerState(a) { const p = this._p(a.I); return p ? p.state : ''; }
    getPlayerConnection(a) { const p = this._p(a.I); return p ? p.connectionState : ''; }
    getPlayerAvatar(a) { const p = this._p(a.I); return p ? p.avatarId : 0; }
    getPlayerIsHost(a) { const p = this._p(a.I); return !!(p && p.isHost); }
    isHost() { return !!(this.room && this.room.hostId === this.playerId); }
    getMyIndex() { return this.room ? this.room.players.findIndex(p => p.playerId === this.playerId) + 1 : 0; }
    getMyId() { return this.playerId; }
    getLastError() { return this.lastError; }
    getEventSeq() { return this.eventSeq; }

    // ---- match (MP-02) ----
    _num(v, lim) { v = Number(v); return Number.isFinite(v) ? Math.max(-lim, Math.min(lim, Math.round(v * 10) / 10)) : 0; }
    // ---- MP-03: host-authoritative bots ----
    sendBotState(a) {
      if (this.matchState !== 'PLAYING' || !this.isHost()) return;
      const i = Math.max(1, Math.min(40, Math.round(Number(a.I) || 1)));
      this._botBuf.set(i, [i, this._num(a.X, 19999), this._num(a.Y, 19999), this._num(a.DIR, 360), Math.max(0, Math.min(30, Math.round(Number(a.GUN) || 0))), Number(a.ALIVE) ? 1 : 0]);
    }
    flushBots() {
      if (this.matchState !== 'PLAYING' || !this.isHost() || this._botBuf.size === 0) return;
      const now = Date.now(); if (now - this.lastBotSync < 80) return; this.lastBotSync = now; // ~12/s, below server limit
      this._sendRaw({ type: 'bots_sync', bots: Array.from(this._botBuf.values()) });
    }
    sendBotFire(a) {
      if (this.matchState !== 'PLAYING' || !this.isHost()) return;
      this._sendRaw({ type: 'bot_fire', x: this._num(a.X, 19999), y: this._num(a.Y, 19999), dir: this._num(a.DIR, 360), dmg: Math.max(1, Math.min(100, Math.round(Number(a.DMG) || 1))) });
    }
    sendBotHit(a) {
      if (this.matchState !== 'PLAYING' || !this.myAlive || (this.isHost() && !this.serverBots)) return;
      this._sendRaw({ type: 'bot_hit', botIndex: Math.max(1, Math.min(40, Math.round(Number(a.I) || 1))), dmg: Math.max(1, Math.min(100, Math.round(Number(a.DMG) || 1))) });
    }
    _bot(a) { return this.bots.get(Math.round(Number(a.I))); }
    getBotX(a) { const b = this._bot(a); return b ? b.x : 0; }
    getBotY(a) { const b = this._bot(a); return b ? b.y : 0; }
    getBotDir(a) { const b = this._bot(a); return b ? b.dir : 90; }
    getBotGun(a) { const b = this._bot(a); return b ? b.gun : 0; }
    getBotAlive(a) { const b = this._bot(a); return !!(b && b.alive); }
    getBotSeen(a) { return !!this._bot(a); }
    getBotsAlive() { let n = 0; for (const b of this.bots.values()) if (b.alive) n++; return n; }
    botHitPending() { return this.botHits.length; }
    popBotHit() { this.curBotHit = this.botHits.shift() || null; }
    hitBotIndex() { return this.curBotHit ? this.curBotHit.botIndex : 0; }
    hitBotDmg() { return this.curBotHit ? this.curBotHit.dmg : 0; }
    startGame() { this._sendRaw({ type: 'start_game' }); }
    sendPos(a) {
      if (this.matchState !== 'PLAYING' || !this.myAlive) return;
      const now = Date.now(); if (now - this.lastPos < 80) return; this.lastPos = now; // ~12/s, below the server limit
      this._sendRaw({ type: 'pos', x: this._num(a.X, 19999), y: this._num(a.Y, 19999), dir: this._num(a.DIR, 360), gun: Math.max(0, Math.min(30, Math.round(Number(a.GUN) || 0))), hp: Math.max(0, Math.min(1000, Math.round(Number(a.HP) || 0))) });
    }
    sendFire(a) {
      if (this.matchState !== 'PLAYING' || !this.myAlive) return;
      this._sendRaw({ type: 'fire', x: this._num(a.X, 19999), y: this._num(a.Y, 19999), dir: this._num(a.DIR, 360), gun: Math.max(0, Math.min(30, Math.round(Number(a.GUN) || 0))), dmg: Math.max(1, Math.min(100, Math.round(Number(a.DMG) || 1))) });
    }
    sendDied() { if (this.matchState === 'PLAYING' && this.myAlive) { this.myAlive = false; this._sendRaw({ type: 'died' }); } }
    getMatchState() { return this.matchState; }
    getMatchSeq() { return this.matchSeq; }
    _r(i) { const id = this.matchPlayers.filter(x => x !== this.playerId)[Math.floor(Number(i)) - 1]; return id ? Object.assign({ id }, this.remote.get(id)) : null; }
    getRemoteCount() { return this.remote.size; }
    getRemoteX(a) { const r = this._r(a.I); return r ? r.x : 0; }
    getRemoteY(a) { const r = this._r(a.I); return r ? r.y : 0; }
    getRemoteDir(a) { const r = this._r(a.I); return r ? r.dir : 90; }
    getRemoteGun(a) { const r = this._r(a.I); return r ? r.gun : 0; }
    getRemoteHp(a) { const r = this._r(a.I); return r ? r.hp : 0; }
    getRemoteAlive(a) { const r = this._r(a.I); return !!(r && r.alive); }
    getRemoteSeen(a) { const r = this._r(a.I); return !!(r && r.seen); }
    getRemoteName(a) { const r = this._r(a.I); const p = r && this.room && this.room.players.find(p => p.playerId === r.id); return p ? p.displayName : ''; }
    firedPending() { return this.fired.length; }
    popFired() { this.curFired = this.fired.shift() || null; }
    firedX() { return this.curFired ? this.curFired.x : 0; }
    firedY() { return this.curFired ? this.curFired.y : 0; }
    firedDir() { return this.curFired ? this.curFired.dir : 90; }
    firedGun() { return this.curFired ? this.curFired.gun : 0; }
    firedDmg() { return this.curFired ? this.curFired.dmg : 1; }
    getWinnerName() { const p = this.room && this.room.players.find(p => p.playerId === this.winnerId); return p ? p.displayName : ''; }
    sendZone(a) { const t = Date.now(); if (this.matchState !== 'PLAYING' || !this.serverBots || t - (this._zT || 0) < 500) return; this._zT = t; const n = v => Math.round(Number(v) || 0); const r = n(a.R); if (r <= 0) return; this._sendRaw({ type: 'zone', x: n(a.X), y: n(a.Y), r }); }
    lootPending() { return this.lootQ.length; }
    popLoot() { this.curLoot = this.lootQ.shift() || 0; }
    lootIndex() { return this.curLoot || 0; }
    sendLootPick(a) { const i = Math.round(Number(a.I) || 0); if (this.matchState !== 'PLAYING' || !this.serverBots || i < 1 || i > 260) return; this._sendRaw({ type: 'loot_pick', index: i }); }
    isServerBots() { return !!this.serverBots; }
    botKillsPending() { return this.botKills || 0; }
    clearBotKills() { this.botKills = 0; }
    iWon() { return !!this.winnerId && this.winnerId === this.playerId; }
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = FFNet;
  if (Scratch && Scratch.extensions && Scratch.extensions.register) {
    if (!Scratch.extensions.unsandboxed) throw new Error('FF Network must run unsandboxed (needs WebSocket).');
    Scratch.extensions.register(new FFNet());
  }
})(typeof Scratch !== 'undefined' ? Scratch : null);
