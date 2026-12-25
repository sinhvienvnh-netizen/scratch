# MP07 visibility patch: bigger bullets, loot guns and medkits. Usage: patch_vis.py <in.sb3> <out.sb3>
import json,sys,zipfile
src,dst=sys.argv[1:3]
zi=zipfile.ZipFile(src);pj=json.loads(zi.read('project.json'))
T={t['name']:t for t in pj['targets']}
T['ĐẠN']['size']=190; T['ĐẠN BOT']['size']=190           # bullets 3.7px -> ~16px long
b=T['loot gun']['blocks']['Y(']; assert b['opcode']=='looks_changesizeby'; b['inputs']['CHANGE'][1][1]='-18'  # loot gun 21px -> ~37px wide
b=T['túi cứu thương']['blocks']['P@']; assert b['opcode']=='looks_setsizeto'; b['inputs']['SIZE'][1][1]='100'    # medkit 9x12 -> 17x22
zo=zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED)
for i in zi.infolist(): zo.writestr(i, json.dumps(pj,ensure_ascii=False) if i.filename=='project.json' else zi.read(i.filename))
zo.close();print('ok')
