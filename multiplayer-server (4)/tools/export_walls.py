#!/usr/bin/env python3
"""Export the game's wall collision (sprite `hitbox_tuong` + the red/purple frame of sprite `map`)
from an .sb3 into data/walls.bin (4800x4800 bit-packed, row-major, bit 7 = leftmost) for the server.
World mapping (same as the game): px = 2400 + wx/2.66875 ; py = 2400 - wy/2.66875 (see src/bots.js)."""
import sys, json, zipfile, io
import numpy as np
from PIL import Image
sb3, out = sys.argv[1], sys.argv[2]
zf = zipfile.ZipFile(sb3); pj = json.loads(zf.read('project.json'))
def costume(name):
    t = [x for x in pj['targets'] if x['name'] == name][0]; c = t['costumes'][t['currentCostume']]
    return np.array(Image.open(io.BytesIO(zf.read(c['md5ext']))).convert('RGBA')), t, c
hb, th, ch = costume('hitbox_tuong'); mp, tm, cm = costume('map')
assert hb.shape[:2] == (4800, 4800) and mp.shape[:2] == (4800, 4800) and th['size'] == tm['size'] == 533.75 and ch['bitmapResolution'] == 2
purple = (abs(mp[:, :, 0].astype(int) - 153) < 6) & (abs(mp[:, :, 1].astype(int) - 102) < 6) & (abs(mp[:, :, 2].astype(int) - 255) < 6) & (mp[:, :, 3] > 200)
red = (mp[:, :, 0] > 240) & (mp[:, :, 1] < 15) & (mp[:, :, 2] < 15) & (mp[:, :, 3] > 200)
wall = (hb[:, :, 3] > 0) | purple | red
open(out, 'wb').write(np.packbits(wall, axis=1).tobytes())
print('wall pixels', int(wall.sum()), 'bytes', 4800 * 600)

# NOTE (MP-06): data/botdata.json also holds lootX/lootY/lootGun (loot types 1..8 = guns) and gunDelay/gunDmgPlayer; export from Stage lists 'LOOT X','LOOT Y','LOẠI LOOT','GUN_FIRE_DELAY','DAMAGE_THEO_SÚNG' (see HANDOFF_NEXT_AI.md).
