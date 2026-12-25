// FREE FIRE BOT - network extension for TurboWarp (unsandboxed). MP-01..MP-22: lobby, match, server bots, Master/Worker redirect, 60 FPS interpolation.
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
      this.smooth = true; this.interpDelay = 130; this.pingMs = 0; this._gapEma = 50; this._devEma = 10; this._lastPs = 0; this._fps = 0; this._fpsN = 0; this._fpsT = Date.now(); this._pingTimer = null; this._lastInterp = 0; this.clockOffset = 0; this._m = null; this._pending = null; this._phase = ''; this.workerUrl = '';
      this._intentional = false; this._retry = 0; this._retryTimer = null; this._lostAt = 0;
      try { this.token = sessionStorage.getItem('ffnet_token') || ''; } catch (e) { this.token = ''; }
    }
    getInfo() {
      const B = Scratch.BlockType, A = Scratch.ArgumentType;
      return {
        id: 'ffnet', name: 'FF Network',
        blocks: [
          { opcode: 'wakeServer', blockType: B.COMMAND, text: 'wake server [URL]', arguments: { URL: { type: A.STRING, defaultValue: 'wss://scratch-pqij.onrender.com' } } },
          { opcode: 'connect', blockType: B.COMMAND, text: 'connect to [URL] as [NAME] avatar [AVATAR]', arguments: { URL: { type: A.STRING, defaultValue: 'wss://scratch-pqij.onrender.com' }, NAME: { type: A.STRING, defaultValue: 'Player' }, AVATAR: { type: A.NUMBER, defaultValue: 0 } } },
          { opcode: 'findMatch', blockType: B.COMMAND, text: 'find match via master [URL] as [NAME] avatar [AVATAR] mode [MODE] friend room code [ROOM]', arguments: { URL: { type: A.STRING, defaultValue: 'wss://scratch-pqij.onrender.com' }, NAME: { type: A.STRING, defaultValue: 'Player' }, AVATAR: { type: A.NUMBER, defaultValue: 0 }, MODE: { type: A.STRING, menu: 'matchMode', defaultValue: 'create' }, ROOM: { type: A.STRING, defaultValue: '' } } },
          { opcode: 'getWorkerUrl', blockType: B.REPORTER, text: 'current worker url' },
          { opcode: 'setSmoothing', blockType: B.COMMAND, text: 'movement smoothing [S]', arguments: { S: { type: A.STRING, menu: 'onoff', defaultValue: 'on' } } },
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
          { opcode: 'getPing', blockType: B.REPORTER, text: 'ping (ms)' },
          { opcode: 'getFps', blockType: B.REPORTER, text: 'display fps' },
          { opcode: 'getInterpDelay', blockType: B.REPORTER, text: 'smoothing delay (ms)' },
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
        ],
        menus: { onoff: { acceptReporters: false, items: ['on', 'off'] }, matchMode: { acceptReporters: false, items: ['create', 'quick'] } }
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
        const hello = { type: 'hello', name: this.name, avatarId: this.avatarId, compact: true };
        if (this.token) hello.reconnectToken = this.token;
        this._sendRaw(hello);
      };
      ws.onmessage = (ev) => { if (this.ws === ws) this._onMessage(ev.data); };
      ws.onclose = () => { if (this.ws === ws) this._onClose(); };
      ws.onerror = () => { setTimeout(() => { if (this.ws === ws && ws.readyState !== 1) { try { ws.close(); } catch (e) {} if (this.ws === ws) this._onClose(); } }, 60); };
    }
    _onClose() {
      this.ws = null;
      if (this._m && this._phase === 'worker' && !this._intentional && this.status === 'CONNECTING') { this._workerFailed(); return; } // redirected worker unreachable -> ask the master again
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
      if (!m) return;
      if (m.t !== undefined) { this._onCompact(m); this.eventSeq++; return; } // compact messages (no version field)
      if (m.version !== PROTOCOL_VERSION) return;
      switch (m.type) {
        case 'connected':
          this.playerId = m.playerId; this.token = m.reconnectToken; this.graceMs = m.graceMs || this.graceMs;
          try { sessionStorage.setItem('ffnet_token', this.token); } catch (e) {}
          if (!m.resumed) { this.room = null; this.matchState = 'LOBBY'; }
          if (typeof m.serverTime === 'number') this.clockOffset = m.serverTime - Date.now(); // used to timestamp shots in server time
          this._retry = 0; this._setStatus('ONLINE'); this._startPing();
          if (this._pending) { const pd = this._pending; this._pending = null; if (pd.action === 'join' && pd.roomId) this.joinRoom({ CODE: pd.roomId }); else this.createRoom(); }
          break;
        case 'room_created': case 'room_joined': case 'room_state': this.room = m.room; if (m.room && m.room.status === 'PLAYING' && this.matchState !== 'PLAYING') { this.matchState = 'PLAYING'; } break;
        case 'player_joined': if (this.room) { this.room.players = this.room.players.filter(p => p.playerId !== m.player.playerId); this.room.players.push(m.player); } break;
        case 'player_updated': if (this.room) { const i = this.room.players.findIndex(p => p.playerId === m.player.playerId); if (i >= 0) this.room.players[i] = m.player; else this.room.players.push(m.player); } break;
        case 'player_reconnecting': if (this.room) { const p = this.room.players.find(p => p.playerId === m.playerId); if (p) { p.connectionState = 'RECONNECTING'; p.state = 'RECONNECTING'; } } break;
        case 'player_left': if (m.playerId === this.playerId) this.room = null; else if (this.room) this.room.players = this.room.players.filter(p => p.playerId !== m.playerId); break;
        case 'host_changed': if (this.room) { this.room.hostId = m.hostId; this.room.players.forEach(p => { p.isHost = p.playerId === m.hostId; }); } break;
        case 'room_closed': this.room = null; break;
        case 'game_started': {
          this.matchState = 'PLAYING'; this.matchSeq++; this.myAlive = true; this.winnerId = ''; this.matchPlayers = m.players.slice(); this.fired = []; this.curFired = null; this.bots = new Map(); this._botBuf = new Map(); this.botHits = []; this.curBotHit = null; this.serverBots = !!m.serverBots; this.botKills = 0; this.lootQ = []; this.curLoot = 0;
          this.remote = new Map(); for (const id of m.players) if (id !== this.playerId) this.remote.set(id, { x: 0, y: 0, dir: 90, tx: 0, ty: 0, td: 90, gun: 0, hp: 100, alive: true, seen: false }); break; }
        case 'pong': if (typeof m.c === 'number') { const r = Date.now() - m.c; if (r >= 0 && r < 10000) this.pingMs = this.pingMs ? this.pingMs * 0.7 + r * 0.3 : r; } break;
        case 'snapshot': this._arrival(Date.now()); for (const e of m.players) { const r = this.remote.get(e.playerId); if (r) { this._target(r, e.x, e.y, e.dir); r.gun = e.gun; r.hp = e.hp; r.seen = true; } } break;
        case 'bots_state': if (Array.isArray(m.bots)) for (const b of m.bots) if (Array.isArray(b) && b.length === 6) this._botUpdate(b[0], b[1], b[2], b[3], b[4], b[5] === 1); break;
        case 'bot_fired': if (this.fired.length < 200) this.fired.push({ x: m.x, y: m.y, dir: m.dir, gun: 0, dmg: m.dmg, playerId: 'bot' }); break;
        case 'loot_taken': if (Number.isInteger(m.index) && this.lootQ.length < 300) this.lootQ.push(m.index); break;
        case 'bot_killed': this.botKills = (this.botKills || 0) + 1; break;
        case 'bot_hit': if (this.botHits.length < 200) this.botHits.push(m); break;
        case 'fired': if (this.fired.length < 200) this.fired.push(m); break;
        case 'player_died': { if (m.playerId === this.playerId) this.myAlive = false; else { const r = this.remote.get(m.playerId); if (r) r.alive = false; }
          if (this.room) { const p = this.room.players.find(p => p.playerId === m.playerId); if (p) p.state = 'DEAD'; } break; }
        case 'game_over': this.matchState = 'LOBBY'; this.winnerId = m.winnerId || ''; this.fired = []; break;
        case 'error': this.lastError = m.code; if (['SERVER_FULL', 'ROOM_NOT_FOUND', 'ROOM_FULL', 'ROOM_NOT_JOINABLE'].includes(m.code) && this._m && this._m.mode !== 'friend' && this._m.exclude.length < 3) { this._reask(); return; } break;
      }
      this.eventSeq++;
    }
    // ---- smooth movement (snapshot-buffer interpolation) ----
    // Every network update is stored with its arrival time. Entities are DRAWN INTERP_DELAY_MS in the past and moved linearly between the two
    // samples around that time, so motion is continuous at any frame rate even though the server only sends ~10-30 updates/s.
    _arrival(now) { // learn the real update interval + jitter and size the render delay from it (1.6 intervals + 3x jitter, 80..220 ms)
      if (this._lastPs) { const g = now - this._lastPs; if (g < 400) this._gapEma += (g - this._gapEma) * 0.1; }
      this._lastPs = now; const want = Math.max(90, Math.min(250, 60 + this._devEma * 2.5 + this._gapEma * 0.8)); this.interpDelay += (want - this.interpDelay) * 0.05;
    }
    _target(e, x, y, dir, s) {
      const now = Date.now();
      e.tx = x; e.ty = y; e.td = dir;
      if (!this.smooth || !e.seen || Math.hypot(x - e.x, y - e.y) > 400) { e.x = x; e.y = y; e.dir = dir; e.buf = [{ t: now, x, y, d: dir }]; if (typeof s === 'number') e.off = now - s; return; } // first sight / teleport / respawn: snap
      let t = now;
      if (typeof s === 'number') { // time the sample by the SENDER's clock so server batching / network jitter does not change the apparent speed
        const cand = now - s; if (e.off === undefined || cand < e.off) e.off = cand; else e.off += (cand - e.off) * 0.01; // lowest-latency baseline, drifts up slowly
        t = s + e.off; const late = now - t; this._devEma += (late - this._devEma) * 0.05; if (t > now) t = now;
      }
      const buf = e.buf || (e.buf = []); const last = buf[buf.length - 1];
      if (last && t <= last.t) { if (t === last.t) { last.x = x; last.y = y; last.d = dir; } return; }
      buf.push({ t, x, y, d: dir }); if (buf.length > 24) buf.shift();
    }
    _botUpdate(i, x, y, dir, gun, alive) {
      let b = this.bots.get(i);
      if (!b) { const d0 = dir === null ? 90 : dir; b = { x, y, dir: d0, tx: x, ty: y, td: d0, gun: gun === null ? 0 : gun, alive, seen: false }; this.bots.set(i, b); }
      if (dir === null) dir = b.td; this._target(b, x, y, dir); b.seen = true;
      if (gun !== null) b.gun = gun; b.alive = alive;
    }
    _render(e, rt) {
      const buf = e.buf; if (!buf || !buf.length) return;
      const n = buf.length, L = buf[n - 1];
      if (rt >= L.t) { e.x = L.x; e.y = L.y; e.dir = L.d; return; } // newer than anything we have: hold (no extrapolation, so a stopped entity never ends up off its real spot)
      if (rt <= buf[0].t) { e.x = buf[0].x; e.y = buf[0].y; e.dir = buf[0].d; return; }
      let i = 0; while (i < n - 2 && buf[i + 1].t <= rt) i++;
      const A = buf[i], B = buf[i + 1], u = (rt - A.t) / (B.t - A.t || 1);
      e.x = A.x + (B.x - A.x) * u; e.y = A.y + (B.y - A.y) * u;
      const dd = ((B.d - A.d + 540) % 360) - 180; let d = A.d + dd * u; if (d > 180) d -= 360; else if (d <= -180) d += 360; e.dir = d;
      if (i > 1) buf.splice(0, i - 1); // keep one sample before the render time
    }
    _interp() { // cheap: at most once per ~10 ms
      if (!this.smooth) return;
      const now = Date.now(); if (now - this._lastInterp < 8) return; this._lastInterp = now;
      const rt = now - this.interpDelay;
      for (const e of this.remote.values()) this._render(e, rt);
      for (const b of this.bots.values()) this._render(b, rt);
    }
    _startPing() {
      if (this._pingTimer) return;
      this._pingTimer = setInterval(() => { if (this.ws && this.ws.readyState === 1) this._sendRaw({ type: 'ping', c: Date.now() }); else { clearInterval(this._pingTimer); this._pingTimer = null; } }, 2000);
      if (typeof requestAnimationFrame === 'function' && !this._fpsOn) { this._fpsOn = true; const loop = () => { this._fpsN++; const n = Date.now(); if (n - this._fpsT >= 1000) { this._fps = Math.round(this._fpsN * 1000 / (n - this._fpsT)); this._fpsN = 0; this._fpsT = n; } requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
    }
    getPing() { return Math.round(this.pingMs); }
    getFps() { return this._fps; }
    getInterpDelay() { return Math.round(this.interpDelay); }
    setSmoothing(a) { this.smooth = String(a.S).toLowerCase() !== 'off'; if (!this.smooth) { for (const e of [...this.remote.values(), ...this.bots.values()]) if (e.tx !== undefined) { e.x = e.tx; e.y = e.ty; e.dir = e.td; } } }
    _onCompact(m) {
      switch (m.t) {
        case 'bs': if (Array.isArray(m.b)) for (const b of m.b) if (Array.isArray(b) && b.length === 6) this._botUpdate(b[0], b[1], b[2], b[3], b[4], b[5] === 1); break;
        case 'bf': if (Array.isArray(m.b)) for (const b of m.b) if (Array.isArray(b) && b.length === 4) this._botUpdate(b[0], b[1], b[2], null, null, b[3] === 1); break; // far bots: position only (minimap)
        case 'ps': this._arrival(Date.now()); if (Array.isArray(m.p)) for (const e of m.p) { const r = this.remote.get(e.i); if (r) { this._target(r, e.x, e.y, e.d, e.s); r.gun = e.w; r.hp = e.h; r.seen = true; } } break;
        case 'f': if (this.fired.length < 200) this.fired.push({ playerId: m.i, x: m.x, y: m.y, dir: m.d, gun: m.w, dmg: m.m, lag: m.l || 0 }); break;
      }
    }
    // ---- Master / Worker ----
    // findMatch: connect to the master, get REDIRECT {workerUrl, roomId, action}, drop the master socket and open the worker, then create/join the room.
    findMatch(args) {
      const url = String(args.URL || '').trim();
      if (!/^wss?:\/\//i.test(url)) { this.lastError = 'BAD_URL'; this.eventSeq++; return; }
      try { if (typeof location !== 'undefined' && location.protocol === 'https:' && /^ws:\/\//i.test(url) && !/^ws:\/\/(localhost|127\.0\.0\.1)/i.test(url)) { this.lastError = 'INSECURE_URL_USE_WSS'; this.eventSeq++; return; } } catch (e) {}
      if (this.ws || this.status === 'CONNECTING' || this.status === 'ONLINE' || this.status === 'RECONNECTING') return;
      const room = String(args.ROOM || '').trim().toUpperCase();
      this.name = String(args.NAME || 'Player').slice(0, 20) || 'Player'; this.avatarId = Math.max(0, Math.min(99, Math.floor(Number(args.AVATAR) || 0)));
      this._m = { url, mode: room ? 'friend' : (String(args.MODE) === 'quick' ? 'quick' : 'create'), roomId: room, exclude: [] };
      this._intentional = false; this.lastError = ''; this.workerUrl = ''; this._connectDeadline = Date.now() + 75000; this.wakeServer({ URL: url });
      this._setStatus('CONNECTING'); this._askMaster();
    }
    _askMaster() {
      const m = this._m; if (!m) return; this._phase = 'master'; let ws;
      try { ws = new WebSocket(m.url); } catch (e) { this.lastError = 'BAD_URL'; this._m = null; this._setStatus('DISCONNECTED'); return; }
      this.ws = ws;
      ws.onopen = () => { if (this.ws === ws) { const q = { type: 'FIND_MATCH', mode: m.mode === 'quick' ? 'quick' : 'create', exclude: m.exclude }; if (m.roomId) q.roomId = m.roomId; try { ws.send(JSON.stringify(q)); } catch (e) {} } };
      ws.onmessage = (ev) => {
        if (this.ws !== ws) return; let r; try { r = JSON.parse(ev.data); } catch (e) { return; }
        if (r && r.type === 'REDIRECT') { this.ws = null; try { ws.close(1000); } catch (e) {} this._redirect(r); }
        else if (r && r.type === 'ERROR' && r.code === 'ROOM_NOT_FOUND' && m.mode === 'friend' && (m.tries = (m.tries || 0) + 1) <= 3) { this.ws = null; try { ws.close(1000); } catch (e) {} this._retryTimer = setTimeout(() => { this._retryTimer = null; if (this._m && !this._intentional) this._askMaster(); }, 2000); } // the room may have been created < 5 s ago: let the heartbeat catch up
        else if (r && r.type === 'ERROR') { this.ws = null; try { ws.close(1000); } catch (e) {} this.lastError = String(r.code || 'MASTER_ERROR'); this._m = null; this._phase = ''; this._setStatus('DISCONNECTED'); this.eventSeq++; }
      };
      ws.onclose = () => { if (this.ws === ws) { this.ws = null; this._masterDown(); } };
      ws.onerror = () => { setTimeout(() => { if (this.ws === ws && ws.readyState !== 1) { try { ws.close(); } catch (e) {} if (this.ws === ws) { this.ws = null; this._masterDown(); } } }, 60); };
    }
    _masterDown() { // master unreachable (cold start on Render can take ~50 s): keep trying
      if (this._intentional || !this._m) return;
      if (Date.now() < this._connectDeadline) { this._retryTimer = setTimeout(() => { this._retryTimer = null; if (this._m && this.status === 'CONNECTING' && !this._intentional) this._askMaster(); }, 3000); return; }
      this.lastError = 'MASTER_UNREACHABLE'; this._m = null; this._phase = ''; this._setStatus('DISCONNECTED');
    }
    _redirect(r) {
      const u = typeof r.workerUrl === 'string' ? r.workerUrl : '';
      if (!/^wss?:\/\/[^\s]{3,200}$/i.test(u)) { this.lastError = 'BAD_WORKER_URL'; this._m = null; this._phase = ''; this._setStatus('DISCONNECTED'); return; }
      try { if (typeof location !== 'undefined' && location.protocol === 'https:' && /^ws:\/\//i.test(u) && !/^ws:\/\/(localhost|127\.0\.0\.1)/i.test(u)) { this.lastError = 'INSECURE_URL_USE_WSS'; this._m = null; this._setStatus('DISCONNECTED'); return; } } catch (e) {}
      this.url = u; this.workerUrl = u; this._phase = 'worker'; this._pending = { action: r.action === 'join' ? 'join' : 'create', roomId: r.roomId || '' };
      this._connectDeadline = Date.now() + 20000; this.eventSeq++; this._open();
    }
    _workerFailed() { // the redirected worker could not be reached: ask the master for another one
      if (!this._m) return; this._m.exclude.push(this.url); this._pending = null; this.workerUrl = '';
      if (this._m.exclude.length > 3) { this.lastError = 'NO_WORKER'; this._m = null; this._phase = ''; this._setStatus('DISCONNECTED'); return; }
      this._connectDeadline = Date.now() + 75000; this._askMaster();
    }
    _reask() { // worker said it is full: forget it and ask the master again
      this._m.exclude.push(this.url); this._pending = null; this.token = ''; try { sessionStorage.removeItem('ffnet_token'); } catch (e) {}
      if (this.ws) { const w = this.ws; this.ws = null; try { w.close(1000); } catch (e) {} }
      this.room = null; this.playerId = ''; this.workerUrl = ''; this._setStatus('CONNECTING'); this._connectDeadline = Date.now() + 75000; this._askMaster();
    }
    getWorkerUrl() { return this.workerUrl || ''; }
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
      this._m = null; this._phase = ''; this.url = url; this.name = String(args.NAME || 'Player').slice(0, 20) || 'Player'; this.avatarId = Math.max(0, Math.min(99, Math.floor(Number(args.AVATAR) || 0)));
      this._intentional = false; this.lastError = ''; this._connectDeadline = Date.now() + 75000; this.wakeServer({ URL: url }); this._setStatus('CONNECTING'); this._open();
    }
    disconnect() {
      this._intentional = true; this._m = null; this._pending = null; this._phase = ''; this.workerUrl = ''; if (this._retryTimer) { clearTimeout(this._retryTimer); this._retryTimer = null; }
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
    getBotX(a) { this._interp(); const b = this._bot(a); return b ? b.x : 0; }
    getBotY(a) { this._interp(); const b = this._bot(a); return b ? b.y : 0; }
    getBotDir(a) { this._interp(); const b = this._bot(a); return b ? b.dir : 90; }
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
      const now = Date.now(); if (now - this.lastPos < 60) return; this.lastPos = now; // ~15/s (every 2nd Scratch frame): cheap for a small free server; smoothness comes from sender-time interpolation
      this._sendRaw({ type: 'pos', x: this._num(a.X, 19999), y: this._num(a.Y, 19999), dir: this._num(a.DIR, 360), gun: Math.max(0, Math.min(30, Math.round(Number(a.GUN) || 0))), hp: Math.max(0, Math.min(1000, Math.round(Number(a.HP) || 0))), st: Math.round(typeof performance !== 'undefined' ? performance.now() : Date.now() % 1e9) });
    }
    sendFire(a) {
      if (this.matchState !== 'PLAYING' || !this.myAlive) return;
      this._sendRaw({ type: 'fire', ts: Date.now() + this.clockOffset, x: this._num(a.X, 19999), y: this._num(a.Y, 19999), dir: this._num(a.DIR, 360), gun: Math.max(0, Math.min(30, Math.round(Number(a.GUN) || 0))), dmg: Math.max(1, Math.min(100, Math.round(Number(a.DMG) || 1))) });
    }
    sendDied() { if (this.matchState === 'PLAYING' && this.myAlive) { this.myAlive = false; this._sendRaw({ type: 'died' }); } }
    getMatchState() { return this.matchState; }
    getMatchSeq() { return this.matchSeq; }
    _r(i) { const id = this.matchPlayers.filter(x => x !== this.playerId)[Math.floor(Number(i)) - 1]; return id ? Object.assign({ id }, this.remote.get(id)) : null; }
    getRemoteCount() { return this.remote.size; }
    getRemoteX(a) { this._interp(); const r = this._r(a.I); return r ? r.x : 0; }
    getRemoteY(a) { this._interp(); const r = this._r(a.I); return r ? r.y : 0; }
    getRemoteDir(a) { this._interp(); const r = this._r(a.I); return r ? r.dir : 90; }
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
