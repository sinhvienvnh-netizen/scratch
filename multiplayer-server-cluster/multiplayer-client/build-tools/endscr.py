import sys; sys.path.insert(0,'/tmp/sc/work21')
from lib21 import *
from PIL import Image,ImageDraw,ImageFont
SRC,OUT=sys.argv[1:3]
P=Proj(SRC,'/tmp/sc/work21/proj_c'); T=P.T
for v,val in [('ZOOM',1),('ZOOM_BASE',1),('END_PHASE',0)]: P.svar(v,val)
# ---- translucent panel costume (fill pixels -> alpha 150, border stays solid)
pan=T['còn lại//end_panel']; c0=pan['costumes'][0]
im=Image.open(P.d+'/'+c0['md5ext']).convert('RGBA'); px=im.load()
base=(8,10,24); n=0
for y in range(im.height):
    for x in range(im.width):
        r,g,b,a=px[x,y]
        if a>=200 and abs(r-base[0])<10 and abs(g-base[1])<10 and abs(b-base[2])<10: px[x,y]=(r,g,b,int(a*140/225)); n+=1
print('panel fill px',n,base)
pan['costumes'][0]=P.costume('panel',im,res=c0['bitmapResolution'],cx=c0['rotationCenterX'],cy=c0['rotationCenterY'])
# ---- banner art
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def banner(text,col):
    W,H=800,128; im=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle((4,4,W-4,H-4),28,fill=(15,15,22,210),outline=col,width=6)
    f=ImageFont.truetype(F,62); tw=d.textlength(text,font=f)
    x=(W-tw)/2; y=H/2-38
    for ox,oy in [(-3,0),(3,0),(0,-3),(0,3),(-3,-3),(3,3),(-3,3),(3,-3)]: d.text((x+ox,y+oy),text,font=f,fill=(0,0,0,255))
    d.text((x,y),text,font=f,fill=col+(255,)); return im
EB=P.new_sprite('còn lại//end_banner',[P.costume('dead',banner('BẠN ĐÃ CHẾT',(255,70,60))),P.costume('win',banner('CHIẾN THẮNG',(255,200,40)))],0,-150,100)
g=G(P,EB,'eb')
phase=lambda v:g.setv('END_PHASE',v)
anim=g.chain([g.show(),g.front(),g.setghost(100),
   g.b('control_repeat',{'TIMES':g.n(12),'SUBSTACK':[2,g.chain([g.b('looks_changeeffectby',{'CHANGE':g.n(-8)},{'EFFECT':['GHOST',None]}),g.wait(0.03)])]}),
   g.setghost(0),g.wait(0.3),
   # camera zoom out ZOOM_BASE -> ZOOM_BASE*0.75 (eased)
   g.b('control_repeat',{'TIMES':g.n(40),'SUBSTACK':[2,g.chain([g.setv('ZOOM',('+',('var','ZOOM'),('*',('-',('*',('var','ZOOM_BASE'),0.75),('var','ZOOM')),0.12))),g.wait(0.03)])]})])
g.chain([g.hat_flag(),g.hide(),g.setv('ZOOM',('var','ZOOM_BASE'))])
g.chain([g.hat_bc('game over'),g.costume('dead'),anim])
g.chain([g.hat_bc('end_stats_show'),g.costume('win'),g.copy if False else None] if False else [g.hat_bc('end_stats_show'),g.costume('win'),g.show(),g.front(),g.wait(0.05)])
# victory: banner anim must be part of the same handler (broadcast-and-wait waits for it) -> separate hat with the animation
anim2=g.chain([g.setghost(100),
   g.b('control_repeat',{'TIMES':g.n(12),'SUBSTACK':[2,g.chain([g.b('looks_changeeffectby',{'CHANGE':g.n(-8)},{'EFFECT':['GHOST',None]}),g.wait(0.03)])]}),
   g.setghost(0),g.wait(0.3),
   g.b('control_repeat',{'TIMES':g.n(40),'SUBSTACK':[2,g.chain([g.setv('ZOOM',('+',('var','ZOOM'),('*',('-',('*',('var','ZOOM_BASE'),0.75),('var','ZOOM')),0.12))),g.wait(0.03)])]})])
g.chain([g.hat_bc('end_stats_show'),anim2])
# ---- panel/rank/kills wait until the camera has pulled back
for nm in ['end_panel','end_rank','end_kills']:
    t=T['còn lại//'+nm]
    for b in t['blocks'].values():
        if b['opcode']=='control_wait': b['inputs']['DURATION']=[1,[4,'1.9' if nm=='end_panel' else '2.1']]
# ---- victory: no giant VICTORY picture any more (banner replaces it)
V=T['còn lại//VICTORY']
for b in V['blocks'].values():
    if b['opcode']=='looks_show': b['opcode']='looks_hide'
# ---- keep the player visible behind the panel
pl=T['player//player']
for k,b in list(pl['blocks'].items()):
    if b['opcode']=='looks_hide' and b['parent'] and pl['blocks'][b['parent']]['opcode']=='event_whenbroadcastreceived' and pl['blocks'][b['parent']]['fields']['BROADCAST_OPTION'][0]=='game over':
        h=b['parent']; pl['blocks'][h]['next']=b['next']; del pl['blocks'][k]; print('removed player hide')
# the player's death loops re-broadcast 'game over' EVERY frame (forever) -> every handler restarts each frame and
# never finishes (fade/zoom/panel). Stop the sender script after the first broadcast.
nstop=0
for k,b in list(pl['blocks'].items()):
    if b['opcode']=='event_broadcast':
        m=b['inputs']['BROADCAST_INPUT'][1]
        nm=m[1] if isinstance(m,list) else pl['blocks'][m]['fields']['BROADCAST_OPTION'][0]
        if nm=='game over' and not b['next']:
            st=P.nid('stp'); pl['blocks'][st]={'opcode':'control_stop','next':None,'parent':k,'inputs':{},'fields':{'STOP_OPTION':['this script',None]},'shadow':False,'topLevel':False,'mutation':{'tagName':'mutation','children':[],'hasnext':'false'}}
            b['next']=st; nstop+=1
print('stop-after-broadcast added',nstop)
P.finish(OUT); print('ok')
