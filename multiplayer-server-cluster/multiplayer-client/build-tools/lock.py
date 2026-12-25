import sys; sys.path.insert(0,'/tmp/sc/work21')
from lib21 import *
from PIL import Image,ImageDraw
import math
SRC,OUT=sys.argv[1:3]
P=Proj(SRC,'/tmp/sc/work21/proj_a'); S=P.T
for v in ['LOCK_ON','LOCK_T','LOCK_HAS','LOCK_SX','LOCK_SY','LOCK_TAP']: P.svar(v,0)
BX,BY=266,-118
def btn(on):
    W=192; im=Image.new('RGBA',(W,W),(0,0,0,0)); d=ImageDraw.Draw(im)
    col=(230,60,40,255) if on else (25,28,38,235)
    d.ellipse((6,6,W-6,W-6),fill=col,outline=(255,255,255,255),width=8)
    c=W//2; r=46; w=9
    d.ellipse((c-r,c-r,c+r,c+r),outline=(255,255,255,255),width=w)
    for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): d.line((c+dx*30,c+dy*30,c+dx*70,c+dy*70),fill=(255,255,255,255),width=w)
    d.ellipse((c-8,c-8,c+8,c+8),fill=(255,255,255,255)); return im
def ring():
    W=160; im=Image.new('RGBA',(W,W),(0,0,0,0)); d=ImageDraw.Draw(im); c=W//2
    d.ellipse((12,12,W-12,W-12),outline=(255,50,40,255),width=7)
    for a in (0,90,180,270):
        ca,sa=math.cos(math.radians(a)),math.sin(math.radians(a))
        d.line((c+ca*52,c+sa*52,c+ca*76,c+sa*76),fill=(255,50,40,255),width=9)
    return im
LB=P.new_sprite('điện thoại//lock_btn',[P.costume('off',btn(False)),P.costume('on',btn(True))],BX,BY,50)
LR=P.new_sprite('điện thoại//lock_ring',[P.costume('ring',ring())],0,0,45)
g=G(P,LB,'lk'); R=380
# ---- button + logic
near=('<',('sqrt',('+',('*',('-',('mx',),BX),('-',('mx',),BX)),('*',('-',('my',),BY),('-',('my',),BY)))),30)
tap=('and',('mdown',),near)
dxs=lambda i:('+',('item','BOT_WORLD_X',i),('var','x')); dys=lambda i:('+',('item','BOT_WORLD_Y',i),('var','y'))
dist=lambda i:('sqrt',('+',('*',dxs(i),dxs(i)),('*',dys(i),dys(i))))
for v in ['LK_PREV','LK_I','LK_BD','LK_BI']: g.lvar(v)
valid=('and',('and',('=',('item','BOT_ALIVE',('var','LOCK_T')),1),('<',dist(('var','LOCK_T')),R+60)),('>',('var','LOCK_T'),0))
MUT={"tagName":"mutation","children":[],"proccode":"LK_SCAN","argumentids":"[]","argumentnames":"[]","argumentdefaults":"[]","warp":"true"}
scanbody=g.chain([g.setv('LK_BD',9999),g.setv('LK_BI',0),g.setv('LK_I',1),
  g.repeat_until(('>',('var','LK_I'),('len','BOT_ALIVE')),g.chain([
     g.if_(('and',('=',('item','BOT_ALIVE',('var','LK_I')),1),('and',('<',dist(('var','LK_I')),('var','LK_BD')),('<',dist(('var','LK_I')),R))),
        g.chain([g.setv('LK_BD',dist(('var','LK_I'))),g.setv('LK_BI',('var','LK_I'))])),
     g.chg('LK_I',1)])),
  g.setv('LOCK_T',('var','LK_BI'))])
proto=g.b('procedures_prototype',{},{},shadow=True,mutation=MUT)
pdef=g.b('procedures_definition',{'custom_block':[1,proto]}); LB['blocks'][pdef]['topLevel']=True; LB['blocks'][pdef]['x']=600; LB['blocks'][pdef]['y']=0; LB['blocks'][pdef]['next']=scanbody
scan=g.b('procedures_call',{},{},mutation=dict(MUT))
# invalid current -> rescan same frame
active=g.chain([
  g.if_(('and',('>',('var','LOCK_T'),0),('not',valid)),g.setv('LOCK_T',0)),
  g.if_(('=',('var','LOCK_T'),0),scan),
  g.if_(('>',('var','LOCK_T'),0),g.chain([g.setv('LOCK_SX',dxs(('var','LOCK_T'))),g.setv('LOCK_SY',dys(('var','LOCK_T'))),g.setv('LOCK_HAS',1)]),g.setv('LOCK_HAS',0))])
off=g.chain([g.setv('LOCK_HAS',0),g.setv('LOCK_T',0)])
loop=g.chain([
  g.if_(tap,g.setv('LOCK_TAP',1),g.setv('LOCK_TAP',0)),
  g.if_(('and',('=',('var','LOCK_TAP'),1),('=',('var','LK_PREV'),0)),g.setv('LOCK_ON',('-',1,('var','LOCK_ON')))),
  g.setv('LK_PREV',('var','LOCK_TAP')),
  g.if_(('=',('var','LOCK_ON'),1),g.chain([g.costume('on'),active]),g.chain([g.costume('off'),off]))])
playing=('and',('=',('var','PLAYING'),1),('=',('var','TRẬN KẾT THÚC'),0))
g.chain([g.hat_flag(),g.hide(),g.setv('LOCK_ON',0),g.setv('LOCK_HAS',0),g.setv('LOCK_T',0),g.setv('LOCK_TAP',0),
  g.forever(g.if_(playing,g.chain([g.show(),g.front(),loop]),g.chain([g.hide(),g.setv('LOCK_ON',0),g.setv('LOCK_HAS',0),g.setv('LOCK_TAP',0),g.setv('LK_PREV',0)])))])
# ---- ring
gr=G(P,LR,'lr')
gr.chain([gr.hat_flag(),gr.hide(),gr.forever(gr.if_(('=',('var','LOCK_HAS'),1),gr.chain([gr.show(),gr.front(),gr.goto(('var','LOCK_SX'),('var','LOCK_SY')),gr.turn(6)]),gr.hide()))])
# ---- patch aim_target: override aim after each goto, and block FIRE while pressing the lock button
A=S['điện thoại//aim_target']; ga=G(P,A,'al'); AB=A['blocks']
def lockgoto(): return ga.if_(('=',('var','LOCK_HAS'),1),ga.goto(('var','LOCK_SX'),('var','LOCK_SY')))
n=0
for k,b in list(AB.items()):
    if b['opcode']=='motion_goto' and not b['topLevel']:
        nxt=b['next']; lg=lockgoto(); b['next']=lg; AB[lg]['next']=nxt; n+=1
    elif b['opcode']=='motion_gotoxy':
        # only the 'goto AIM_X,AIM_Y' ones
        if all(isinstance(v[1],list) and v[1][0]==12 and v[1][1] in('AIM_X','AIM_Y') for v in [b['inputs']['X'],b['inputs']['Y']] if v[0]==3) and b['inputs']['X'][0]==3:
            nxt=b['next']; lg=lockgoto(); b['next']=lg; AB[lg]['next']=nxt; n+=1
print('aim patches',n)
forever=[k for k,b in AB.items() if b['opcode']=='control_forever'][0]
body=AB[forever]['inputs']['SUBSTACK'][1]
last=body
while AB[last]['next']: last=AB[last]['next']
blk=ga.if_(('and',('mdown',),('<',('sqrt',('+',('*',('-',('mx',),BX),('-',('mx',),BX)),('*',('-',('my',),BY),('-',('my',),BY)))),34)),ga.setv('FIRE_NOW',0)); AB[last]['next']=blk
P.finish(OUT); print('ok',OUT)
