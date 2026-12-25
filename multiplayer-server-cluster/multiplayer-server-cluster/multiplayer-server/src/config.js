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
    posPerSec: num(env.POS_PER_SEC, 45),
    firePerSec: num(env.FIRE_PER_SEC, 12),
    serverBots: env.SERVER_BOTS !== '0',
    botTickMs: 1000 / 30, botSendEvery: 3,
    botsPerSec: num(env.BOTS_PER_SEC, 15),
    botFirePerSec: num(env.BOT_FIRE_PER_SEC, 40),
    botHitPerSec: num(env.BOT_HIT_PER_SEC, 30),
    tickMs: num(env.SNAPSHOT_TICK_MS, 100), // 10 Hz player snapshots (smoothness comes from sender-time interpolation; raise to 50 only on a strong server)
    maxMoveUps: num(env.MAX_MOVE_UPS, 1500), // anti-teleport: max plausible player speed (units/s); 0 = off
    minPlayersToStart: num(env.MIN_PLAYERS_TO_START, 2),
    matchMaxMs: num(env.MATCH_MAX_MS, 60 * 60 * 1000),
    // ---- cluster (Master / Worker) ----
    masterUrl: (env.MASTER_URL || '').trim(),
    publicWsUrl: (env.PUBLIC_WS_URL || env.RENDER_EXTERNAL_URL || '').trim().replace(/^http/i, 'ws').replace(/\/+$/, ''),
    clusterSecret: env.CLUSTER_SECRET || '',
    heartbeatMs: num(env.HEARTBEAT_MS, 5000),
    // 0 = unlimited (standalone). In worker mode default to 4 rooms to protect the 512MB free plan.
    maxRooms: env.MAX_ROOMS !== undefined ? Math.max(0, Math.floor(Number(env.MAX_ROOMS)) || 0) : (env.MASTER_URL ? 4 : 0),
    // ---- bandwidth / smoothness ----
    aoiRadius: num(env.AOI_RADIUS, 1600),          // area of interest (world units) for compact clients
    botNearEvery: num(env.BOT_NEAR_EVERY, 1),      // near bots every N sim ticks (30 Hz sim: 1 = 30 Hz)
    botFarEvery: num(env.BOT_FAR_EVERY, 15),       // far bots every N sim ticks (15 = 2 Hz)
    farPlayerEveryTicks: num(env.FAR_PLAYER_EVERY_TICKS, 5), // far players every N snapshot ticks (5 x 100 ms = 2 Hz)
    bulletSpeedUps: num(env.BULLET_SPEED_UPS, 600), // world units per second (20 units/frame at 30 fps)
    lagCompMaxMs: num(env.LAG_COMP_MAX_MS, 200),
    version: 1
  };
}
module.exports = { load };
