# MP12: solo-mode bot-vs-bot. Bots with a gun treat the nearest visible armed-or-not bot (closer than the player) as their enemy.
import json,sys,os,shutil,zipfile
S='/tmp/claude-0/-home-claude/04aeabb1-f4f3-5178-9bb6-1796ddc34562/scratchpad/'
sys.path.insert(0,S+'scripts')
from dsl31 import *
SRC=sys.argv[1]; DST=sys.argv[2]
z0=zipfile.ZipFile(SRC); pj=json.loads(z0.read('project.json'))
ST=[t for t in pj['targets'] if t['isStage']][0]; Z=[t for t in pj['targets'] if t['name']=='zombie'][0]
RANGE=380; HIT_PCT=55
ST['lists']['l_bvb_dmg']=['BVB_DMG',[0]*40]
locs={v[0]:k for k,v in Z['variables'].items()}
for n in('BVB_T','BVB_I','BVB_BD','BVB_DX','BVB_DY','BVB_D','BVB_TX','BVB_TY'):
    i='v_'+n.lower(); Z['variables'][i]=[n,0]; locs[n]=i
g=H('bvb_',Z['blocks'],ST,locs)
B=Z['blocks']
def insert_after(anchor,first_last):
    first,last=first_last; nx=B[anchor]['next']
    B[anchor]['next']=first; B[first]['parent']=anchor
    B[last]['next']=nx
    if nx: B[nx]['parent']=last
def stack(xs):
    ids=g.flat(xs); g.chain(ids); return ids[0],ids[-1]
v=g.v
# (1) retarget, after "set BOT_PA" inside the 6-frame AI refresh
body=[g.set('BVB_T',0),
 g.IF(g.AND(g.eq(v('BOT_ONSC'),1),g.gt(v('CÓ SÚNG'),0)),
   g.set('BVB_BD',v('BOT_PD')), g.set('BVB_I',0),
   g.repeat(40,
     g.chg('BVB_I',1),
     g.IF(g.AND(g.NOT(g.eq(v('BVB_I'),v('MY_INDEX'))),g.eq(g.item('BOT_ALIVE',v('BVB_I')),1)),
       g.set('BVB_DX',g.sub(g.item('BOT_WORLD_X',v('BVB_I')),g.add(v('BOT_X'),v('x')))),
       g.set('BVB_DY',g.sub(g.item('BOT_WORLD_Y',v('BVB_I')),g.add(v('BOT_Y'),v('y')))),
       g.set('BVB_D',g.mathop('sqrt',g.add(g.mul(v('BVB_DX'),v('BVB_DX')),g.mul(v('BVB_DY'),v('BVB_DY'))))),
       g.IF(g.AND(g.lt(v('BVB_D'),v('BVB_BD')),g.lt(v('BVB_D'),RANGE)),
         g.set('BVB_BD',v('BVB_D')),g.set('BVB_T',v('BVB_I')),g.set('BVB_TX',v('BVB_DX')),g.set('BVB_TY',v('BVB_DY'))))),
   g.IF(g.gt(v('BVB_T'),0),
     g.set('BOT_PX',v('BVB_TX')),g.set('BOT_PY',v('BVB_TY')),g.set('BOT_PD',v('BVB_BD')),
     g.set('BOT_PA',g.add(g.mathop('atan',g.div(v('BOT_PX'),g.add(v('BOT_PY'),0.001))),g.mul(g.lt(g.add(v('BOT_PY'),0.001),0),180)))))]
insert_after('z31_498',stack(body))
# (2) after a real shot (end of the else-branch of the fire procedure): chance to damage the targeted bot
shot=[g.IF(g.gt(v('BVB_T'),0),
   g.IF(g.lt(g.rnd(1,100),HIT_PCT),
     g.rep('BVB_DMG',v('BVB_T'),g.add(g.item('BVB_DMG',v('BVB_T')),v('BOT_FIRE_DMG')))))]
insert_after('z31_147',stack(shot))
# (3) every frame, every bot: take queued bot-vs-bot damage (death handled by the existing MÁU BOT<1 check just after)
rx=[g.IF(g.gt(g.item('BVB_DMG',v('MY_INDEX')),0),
   g.set('BOT_T1',g.mul(g.item('BVB_DMG',v('MY_INDEX')),g.sub(1,g.div(g.add(g.item('HELMET_DR',g.add(v('BOT_HELM'),1)),g.item('ARMOR_DR',g.add(v('BOT_ARM'),1))),100)))),
   g.chg('MÁU BOT',g.sub(0,v('BOT_T1'))),
   g.rep('BVB_DMG',v('MY_INDEX'),0),
   g.set('BOT_SEEN_AT',v('BOT_FR')),g.set('BOT_ALERT_AT',v('BOT_FR')))]
insert_after('z31_1320',stack(rx))
# (4) at spawn: clear own damage slot and target
init=[g.rep('BVB_DMG',v('MY_INDEX'),0),g.set('BVB_T',0)]
insert_after('z31_1219',stack(init))
json.dump(pj,open('/tmp/sc/work/bvb_project.json','w'),ensure_ascii=False,separators=(',',':'))
with zipfile.ZipFile(DST,'w',zipfile.ZIP_DEFLATED) as zo:
    for it in z0.infolist():
        zo.writestr(it, json.dumps(pj,ensure_ascii=False,separators=(',',':')) if it.filename=='project.json' else z0.read(it.filename))
print('ok',DST)
