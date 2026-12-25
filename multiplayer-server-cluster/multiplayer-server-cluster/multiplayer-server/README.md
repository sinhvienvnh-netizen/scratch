# FFBOT Multiplayer Server (MP-01: lobby & presence)

Node.js (>=18) + [`ws`](https://github.com/websockets/ws). One process, many independent rooms (max 40 players each).

```bash
cd multiplayer-server
npm install
cp .env.example .env     # optional; env vars are read from the process environment
PORT=8080 node src/server.js
npm test                 # 19 functional tests (in-process server, short timers)
node test/ext-test.js    # drives the real TurboWarp extension class against the server
node test/load-test.js 2,5,10,20,40   # separate server process, N simulated clients, latency + RSS
node test/sb3-integration-test.js ../FREE_FIRE_BOT_MULTIPLAYER_MP01.sb3  # needs scratch-vm (see header of the file)
```

Health check: `GET /healthz` -> `{ok, rooms, players}`.

## Configuration (environment variables)
See `.env.example`. Notable: `ALLOWED_ORIGINS` (Origin allowlist, wildcard subdomains `https://*.example.com`),
`ALLOW_NO_ORIGIN` (1 = accept clients without Origin header: desktop app / Node clients; set 0 for browser-only),
`RECONNECT_GRACE_MS` (30000), `PING_INTERVAL_MS` (20000), `MAX_MISSED_PONGS` (2), `MAX_PAYLOAD_BYTES` (4096).

## Production
Terminate TLS in a reverse proxy (nginx/Caddy/Cloudflare) and expose `wss://`. Browsers on https pages refuse plain `ws://`
(except localhost). The server itself speaks plain WebSocket and does not read `.env` automatically (use `node --env-file=.env src/server.js` on Node 20.6+, or your process manager).

Files: `src/server.js` (transport, heartbeat, hello/reconnect), `room-manager.js`, `player-manager.js`, `presence-manager.js`, `message-router.js`, `validator.js`, `config.js`.

## MP-02
Biến môi trường mới: `MIN_PLAYERS_TO_START` (mặc định 2). Xem MULTIPLAYER_PROTOCOL.md phần MP-02.

## Deploy (Render)
Build: `npm install` · Start: `npm start` · Env: `ALLOWED_ORIGINS=https://turbowarp.org,https://*.turbowarp.org` (mặc định đã có). Health: `/healthz`. Client dùng `wss://<tên-dịch-vụ>.onrender.com`.

## MP-04 (Phase 1): bot do server chạy
- Bật bằng biến môi trường `SERVER_BOTS=1` (mặc định tắt → vẫn chạy kiểu MP-03 host điều khiển bot).
- Server chạy 40 bot @30Hz (`src/bots.js`), né tường theo `data/walls.bin`, gửi `bots_state` ~10 lần/giây cho TẤT CẢ người chơi.
- Client gửi `bot_hit{botIndex,dmg}`; server trừ máu (200), bot chết → gửi `bot_killed` cho người hạ.
- `game_started` có thêm `serverBots:true/false`.
- Phase 1 CHƯA có: bot bắn/nhặt đồ/vòng bo thu hẹp, bot chỉ đi lang thang.
- Test: `node test/serverbots-tests.js` (10 test).
- Tái tạo dữ liệu tường: `python3 tools/export_walls.py <game.sb3> data`.

## MP-05 (Phase 2+3): bot bắn, vòng bo, mặc định bật
- `SERVER_BOTS` mặc định BẬT; `SERVER_BOTS=0` để quay về MP-03.
- Bot có tầm nhìn 700 (qua tường bị chặn), tấn công trong 450, bắn mỗi 0.8s (dmg 9, lệch ±6°) → `bot_fired` tới mọi client. Loot là MÔ PHỎNG (nhận súng sau 20–80 s).
- Client gửi `zone{x,y,r}` (≤4/s); host ưu tiên. Xem HANDOFF_NEXT_AI.md.

## MP-05b
Bot nhặt loot súng thật (data/botdata.json: lootX/lootY/lootGun), sát thương/nhịp bắn theo súng, hồi máu khi rảnh. Test: serverbots-tests 15/15.

## MP-06
Đồng bộ loot: `loot_taken{index}` (server→client), `loot_pick{index 1..260}` (client→server). Test serverbots 16/16.

## MP-07
Bot bắn nhau (60%), né ngang, chạy trốn khi hp<70, hồi máu. Test serverbots 17/17.

## MP-22: cluster (Master + Workers), compact payloads
* `npm run start:master` (matchmaker) / `npm start` (worker or standalone). Without `MASTER_URL` the server behaves exactly as before.
* Deploy: see `DEPLOY_RENDER.md` and `render.yaml`. Protocol: `PROTOCOL.md` (MP-22).
* Tests: `npm run test:all` (adds `test/cluster-tests.js` 26 checks on ports 3000-3003, `test/compact-aoi-tests.js` 16, `test/interp-tests.js` 14). `node test/cpu-bench.js 8 6` = bandwidth/CPU comparison legacy vs compact.
