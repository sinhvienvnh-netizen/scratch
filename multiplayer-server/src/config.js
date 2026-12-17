'use strict';
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
function load(env = process.env) {
  return {
    port: num(env.PORT, 8080),
    allowedOrigins: (env.ALLOWED_ORIGINS === undefined
      ? 'https://turbowarp.org,https://*.turbowarp.org,http://localhost:8000,http://localhost:3000'
      : env.ALLOWED_ORIGINS).split(',').map(s => s.trim()).filter(Boolean),
    allowNoOrigin: env.ALLOW_NO_ORIGIN !== '0',
    maxRoomSize: Math.min(40, num(env.MAX_ROOM_SIZE, 40)), // hard cap 40, never client controlled
    pingIntervalMs: num(env.PING_INTERVAL_MS, 20000),
    maxMissedPongs: num(env.MAX_MISSED_PONGS, 2),
    reconnectGraceMs: num(env.RECONNECT_GRACE_MS, 30000),
    roomIdleMs: num(env.ROOM_IDLE_MS, 30 * 60 * 1000),
    maxPayload: num(env.MAX_PAYLOAD_BYTES, 4096),
    rateBurst: num(env.RATE_BURST, 160),
    ratePerSec: num(env.RATE_PER_SEC, 100),
    posPerSec: num(env.POS_PER_SEC, 20),
    firePerSec: num(env.FIRE_PER_SEC, 12),
    serverBots: env.SERVER_BOTS !== '0',
    botTickMs: 1000 / 30, botSendEvery: 3,
    botsPerSec: num(env.BOTS_PER_SEC, 15),
    botFirePerSec: num(env.BOT_FIRE_PER_SEC, 40),
    botHitPerSec: num(env.BOT_HIT_PER_SEC, 30),
    tickMs: num(env.SNAPSHOT_TICK_MS, 100),
    minPlayersToStart: num(env.MIN_PLAYERS_TO_START, 2),
    matchMaxMs: num(env.MATCH_MAX_MS, 60 * 60 * 1000),
    version: 1
  };
}
module.exports = { load };
