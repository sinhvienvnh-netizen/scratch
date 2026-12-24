
## MP-04 (server bots)
- S→C `game_started.serverBots` (bool). Khi true: `bots_state{bots:[[i,x,y,dir,gun,alive]…]}` gửi cho mọi người (~10/s); `bots_sync`/`bot_fire` từ client bị bỏ qua.
- C→S `bot_hit{botIndex 1..40, dmg}` (mọi người chơi kể cả host). S→C `bot_killed{botIndex}` chỉ gửi cho người hạ bot.

---
## MP-22 — Master / Worker, compact payloads, interpolation, lag compensation

### Master (`src/master.js`, `npm run start:master`)
* `GET /health` → `200 OK`; `GET /status` → worker summary.
* `ws(s)://master/cluster` (workers only): `{type:"HEARTBEAT", secret, url, rooms, players, rssMb, roomList:[{code,players,capacity,status:"W"|"P"}]}` every 5 s (and immediately when a room is created/started/closed). `secret` = `CLUSTER_SECRET` (constant-time compare). A worker silent > 15 s (or whose socket closes) is dropped. `{draining:true}` removes it at once.
* `ws(s)://master/` (players, Origin allow-list): `{type:"FIND_MATCH", mode:"create"|"quick", roomId?:"ABCDE", exclude?:[workerUrl]}`
  * `roomId` given → worker that holds the room, else `ERROR ROOM_NOT_FOUND`.
  * `mode:"quick"` → fullest waiting room with space (any worker), otherwise as `create`.
  * `create` → worker with fewest rooms (then players, then RSS) that has `rooms < MAX_ROOMS_PER_WORKER` and `rssMb < MAX_WORKER_RSS_MB`.
  * Reply `{type:"REDIRECT", workerUrl, roomId|null, action:"join"|"create"}` or `{type:"ERROR", code:"NO_CAPACITY"|"NO_WORKER"|"ROOM_NOT_FOUND"|"BAD_ROOM_ID"|"RATE_LIMITED"|...}`.
* Client flow: master → REDIRECT → close master socket → open `workerUrl` → `hello` → `join_room{roomCode}` or `create_room`.
  Worker unreachable → ask the master again with `exclude:[thatWorker]`; worker answers `SERVER_FULL` → same.

### Worker additions
* `MASTER_URL` + `PUBLIC_WS_URL` (default `RENDER_EXTERNAL_URL`) + `CLUSTER_SECRET` turn on worker mode; `MAX_ROOMS` (default 4 in worker mode) → `create_room` answers `SERVER_FULL`.
* `GET /health` (alias of `/healthz`).

### Compact mode (opt-in: `hello{compact:true}`)
`connected` now also carries `serverTime` (ms) and `compact`. Compact messages have **no `version`, no `roomCode`**:
| message | meaning |
|---|---|
| `{t:"bs", b:[[i,x,y,d,g,a],…]}` | bots within `AOI_RADIUS` (1600) of the recipient, every `BOT_NEAR_EVERY` sim ticks (default 1 = 30 Hz); a bot that just died stays in the list ~10 ticks with `a=0` |
| `{t:"bf", b:[[i,x,y,a],…]}` | all far bots + dead bots, every `BOT_FAR_EVERY` ticks (15 = 2 Hz), position only |
| `{t:"ps", p:[{i,x,y,d,w,h},…]}` | other players: near ones when changed (10 Hz), far ones every 500 ms; integers |
| `{t:"f", i,x,y,d,w,m[,l]}` | shot: shooter id, gun, damage, `l` = lag compensation ms |
Legacy clients (no `compact`) keep receiving `bots_state` (10 Hz, all 40 bots), `snapshot`, `fired` exactly as before.

### Lag compensation
`fire` accepts `ts` (epoch ms in **server time** = `Date.now() + (serverTime − clientNow at connect)`). Server computes `lag = clamp(now − ts, 0, LAG_COMP_MAX_MS=200)` and advances the bullet origin by `BULLET_SPEED_UPS(600) × lag` along `dir` before relaying (`lag` is included). Without `ts` nothing changes. The measured lag is roughly the shooter's round-trip time (the clock offset ignores one-way latency). Server-side validation of bot hits against position history is NOT implemented.
