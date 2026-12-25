import sys; sys.path.insert(0,'/tmp/sc/work21')
from lib21 import *
SRC,OUT=sys.argv[1:3]
P=Proj(SRC,'/tmp/sc/work21/proj_b'); Bt=P.T['bot//bot']; g=G(P,Bt,'of')
for v in ['OF_CD','OF_I','OF_BD','OF_BI','OF_DX','OF_DY','OF_D']: g.lvar(v)
RANGE=650; PCT=55
rnd=lambda a,c:('raw',g.b('operator_random',{'FROM':g.n(a),'TO':g.n(c)}))
dx=lambda i:('-',('item','BOT_WORLD_X',i),('+',('var','BOT_X'),('var','x')))
dy=lambda i:('-',('item','BOT_WORLD_Y',i),('+',('var','BOT_Y'),('var','y')))
dist=lambda i:('sqrt',('+',('*',dx(i),dx(i)),('*',dy(i),dy(i))))
MUT={"tagName":"mutation","children":[],"proccode":"OF_SCAN","argumentids":"[]","argumentnames":"[]","argumentdefaults":"[]","warp":"true"}
body=g.chain([g.setv('OF_BD',9999),g.setv('OF_BI',0),g.setv('OF_I',1),
 g.repeat_until(('>',('var','OF_I'),('len','BOT_ALIVE')),g.chain([
   g.if_(('and',('not',('=',('var','OF_I'),('var','MY_INDEX'))),('and',('=',('item','BOT_ALIVE',('var','OF_I')),1),('<',dist(('var','OF_I')),('var','OF_BD')))),
      g.chain([g.setv('OF_BD',dist(('var','OF_I'))),g.setv('OF_BI',('var','OF_I'))])),
   g.chg('OF_I',1)]))])
proto=g.b('procedures_prototype',{},{},shadow=True,mutation=MUT)
pdef=g.b('procedures_definition',{'custom_block':[1,proto]}); d=Bt['blocks'][pdef]; d['topLevel']=True; d['x']=2400; d['y']=0; d['next']=body
call=g.b('procedures_call',{},{},mutation=dict(MUT))
dmg=('raw',g.b('operator_round',{'NUM':g.n(('/',('item','DAMAGE_THEO_SÚNG',('var','CÓ SÚNG')),6))}))
fight=g.chain([call,
  g.if_(('and',('>',('var','OF_BI'),0),('<',('var','OF_BD'),RANGE)),
     g.if_(('<',rnd(1,100),PCT),g.setitem('BVB_DMG',('var','OF_BI'),('+',('item','BVB_DMG',('var','OF_BI')),dmg))))])
tick=g.if_(('<',('var','OF_CD'),1),g.chain([g.setv('OF_CD',rnd(18,40)),fight]),g.chg('OF_CD',-1))
cond=('and',('=',('var','BOT_ONSC'),0),('and',('>',('var','CÓ SÚNG'),0),('and',('=',('var','BOT_DEAD'),0),('>',('var','MÁU BOT'),0))))
h=g.hat('control_start_as_clone')
g.chain([h,g.setv('OF_CD',rnd(18,40)),g.forever(g.chain([g.if_(cond,tick),g.wait(0.03)]))])
P.finish(OUT); print('ok')
