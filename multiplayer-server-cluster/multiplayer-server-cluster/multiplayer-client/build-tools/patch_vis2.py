# MP08 patch on MP07: people 70% size, bullets ~9px, lobby list monitor moved into the left panel.
# NOTE: monitor x/y are in a 480x360 space centred in the (854x480) stage -> stage px = monitor + (187,60)
import json,sys,zipfile
src,dst=sys.argv[1:3]
zi=zipfile.ZipFile(src);pj=json.loads(zi.read('project.json'));T={t['name']:t for t in pj['targets']}
T['ĐẠN']['size']=110;T['ĐẠN BOT']['size']=110
b=T['player']['blocks']['K(']; assert b['opcode']=='looks_changesizeby'; b['inputs']['CHANGE'][1][1]='-41.1'      # 25.1 -> 17.6
b=T['zombie']['blocks']['Oe']; assert b['opcode']=='looks_changesizeby'; b['inputs']['CHANGE'][1][1]='-63.4'     # 99.8 -> 70
T['player']['size']=17.6; T['REMOTE_PLAYER']['size']=17.6; T['zombie']['size']=70
m=[m for m in pj['monitors'] if m['params'].get('LIST')=='NET_LOBBY'][0]; m['x']=-40; m['y']=68; m['width']=300; m['height']=250
zo=zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED)
for i in zi.infolist(): zo.writestr(i, json.dumps(pj,ensure_ascii=False) if i.filename=='project.json' else zi.read(i.filename))
zo.close();print('ok')
