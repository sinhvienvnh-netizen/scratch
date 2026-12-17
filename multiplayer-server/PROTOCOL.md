
## MP-04 (server bots)
- S→C `game_started.serverBots` (bool). Khi true: `bots_state{bots:[[i,x,y,dir,gun,alive]…]}` gửi cho mọi người (~10/s); `bots_sync`/`bot_fire` từ client bị bỏ qua.
- C→S `bot_hit{botIndex 1..40, dmg}` (mọi người chơi kể cả host). S→C `bot_killed{botIndex}` chỉ gửi cho người hạ bot.
