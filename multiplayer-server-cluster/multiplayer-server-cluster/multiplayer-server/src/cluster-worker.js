'use strict';
// Worker side of the cluster: keeps one WebSocket to the master and sends HEARTBEAT every heartbeatMs.
const WebSocket = require('ws');

function startHeartbeat({ cfg, rooms, players, log }) {
  if (!cfg.masterUrl || !cfg.publicWsUrl) return { stop() {}, active: false };
  // MASTER_URL may be https://host or wss://host (with or without /cluster) -> wss://host/cluster
  let base = cfg.masterUrl.replace(/^http/i, 'ws').replace(/\/+$/, '').replace(/\/cluster$/, '');
  const url = base + '/cluster';
  let ws = null, timer = null, retryTimer = null, stopped = false, retry = 0;

  const payload = (extra) => {
    const roomList = [];
    for (const r of rooms.rooms.values()) { if (roomList.length >= 16) break; roomList.push({ code: r.code, players: r.players.size, capacity: r.capacity, status: r.status === 'PLAYING' ? 'P' : 'W' }); }
    return Object.assign({ type: 'HEARTBEAT', secret: cfg.clusterSecret, url: cfg.publicWsUrl, rooms: rooms.size, players: players.size,
      rssMb: Math.round(process.memoryUsage().rss / 1048576), roomList }, extra || {});
  };
  const beat = () => { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(payload())); } catch (e) {} } };
  const connect = () => {
    if (stopped) return;
    ws = new WebSocket(url);
    ws.on('open', () => { retry = 0; log('heartbeat connected', url); beat(); });
    ws.on('close', () => { ws = null; if (!stopped) { retryTimer = setTimeout(connect, Math.min(1000 * Math.pow(2, retry++), 10000)); if (retryTimer.unref) retryTimer.unref(); } });
    ws.on('error', () => {});
  };
  connect();
  timer = setInterval(beat, cfg.heartbeatMs); if (timer.unref) timer.unref();
  return {
    active: true, beat,
    stop() { stopped = true; clearInterval(timer); clearTimeout(retryTimer); if (ws) { try { if (ws.readyState === 1) ws.send(JSON.stringify(payload({ draining: true }))); ws.terminate(); } catch (e) {} } }
  };
}
module.exports = { startHeartbeat };
