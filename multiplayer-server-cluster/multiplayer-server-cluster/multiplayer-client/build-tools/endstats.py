# MP14 stage D-lite: result card (rank + kills) on game over / victory
import json,sys,zipfile,hashlib,io,copy
from PIL import Image,ImageDraw,ImageFont,ImageFilter
S='/tmp/claude-0/-home-claude/04aeabb1-f4f3-5178-9bb6-1796ddc34562/scratchpad/'
sys.path.insert(0,S+'scripts')
from dsl31 import *
SRC,DST=sys.argv[1],sys.argv[2]
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
assets={}
def png(im):
    b=io.BytesIO(); im.save(b,'PNG',optimize=True); d=b.getvalue(); m=hashlib.md5(d).hexdigest(); assets[m+'.png']=d; return m
def costume(name,im,res=2):
    m=png(im); return dict(name=name,bitmapResolution=res,dataFormat='png',assetId=m,md5ext=m+'.png',rotationCenterX=im.width/2,rotationCenterY=im.height/2)
# panel 920x340 (res 2 -> 460x170)
P=Image.new('RGBA',(920,340),(0,0,0,0)); d=ImageDraw.Draw(P)
d.rounded_rectangle([4,4,915,335],radius=34,fill=(8,10,24,225),outline=(255,150,30,255),width=6)
d.line([(460,40),(460,200)],fill=(255,255,255,60),width=3)
f=ImageFont.truetype(F,26); d.text((230,52),'XẾP HẠNG',font=f,fill=(190,200,225,255),anchor='mm'); d.text((690,52),'HẠ GỤC',font=f,fill=(190,200,225,255),anchor='mm')
d.line([(60,252),(860,252)],fill=(255,255,255,50),width=3)
d.text((460,296),'Bấm cờ xanh ▶ để về sảnh',font=ImageFont.truetype(F,28),fill=(255,190,80,255),anchor='mm')
panel=costume('panel',P)
def val(txt,col):
    I=Image.new('RGBA',(320,128),(0,0,0,0)); ImageDraw.Draw(I).text((160,64),txt,font=ImageFont.truetype(F,96),fill=col,anchor='mm'); return I
rank_c=[costume(f'r{n}',val(f'#{n}',(255,170,40,255))) for n in range(1,42)]
kill_c=[costume(f'k{n}',val(str(n),(255,255,255,255))) for n in range(0,60)]
z0=zipfile.ZipFile(SRC); pj=json.loads(z0.read('project.json'))
ST=pj['targets'][0]; T={t['name']:t for t in pj['targets']}
ST['broadcasts']['bc_end_stats']='end_stats_show'
def sprite(name,costs,x,y):
    t=dict(isStage=False,name=name,variables={},lists={},broadcasts={},blocks={},comments={},currentCostume=0,costumes=costs,sounds=[],volume=100,layerOrder=max(q['layerOrder'] for q in pj['targets'])+1,visible=False,x=x,y=y,size=100,direction=90,draggable=False,rotationStyle='all around')
    pj['targets'].append(t); return t
panel_t=sprite('end_panel',[panel],0,-95); rank_t=sprite('end_rank',rank_c,-115,-90); kill_t=sprite('end_kills',kill_c,115,-90)
def build(t,mid):
    g=H('es_'+t['name']+'_',t['blocks'],ST,{})
    hf=g.hat_flag(); g.chain([hf,g.hide()])
    for hn in('game over','end_stats_show'):
        h=g.hat_bc(hn)
        body=[g.wait(0.3 if mid is None else 0.5)]+([mid(g)] if mid else [])+[g.front(),g.show()]
        g.chain([h]+body)
    for k,b in t['blocks'].items():
        if b['opcode'].startswith('event_when'): b['topLevel']=True
# rank = bots left + 1 (the player is alive in the ALIVE counter), kills = KILL
def _sw(g,pre,expr,first):
    j=g.join(pre,g.mathop('round',expr)); m=g.new('looks_costume',fields={'COSTUME':[first,None]},shadow=True)
    return g.new('looks_switchcostumeto',{'COSTUME':[3,j[1],m]})
def rk(g): return _sw(g,'r',g.add(g.v('BOT CÒN LẠI'),1),'r1')
def kl(g): return _sw(g,'k',g.v('KILL'),'k0')
build(panel_t,None); build(rank_t,rk); build(kill_t,kl)
# VICTORY: show the card before "stop all"
V=T['VICTORY']['blocks']; stop=[k for k,b in V.items() if b['opcode']=='control_stop'][0]
g=H('es_v_',V,ST,{}); bw=g.bcw('end_stats_show'); par=V[stop]['parent']
V[par]['next']=bw; V[bw]['parent']=par; V[bw]['next']=stop; V[stop]['parent']=bw
with zipfile.ZipFile(DST,'w',zipfile.ZIP_DEFLATED) as zo:
    for it in z0.infolist(): zo.writestr(it, json.dumps(pj,ensure_ascii=False,separators=(',',':')) if it.filename=='project.json' else z0.read(it.filename))
    for n,dd in assets.items(): zo.writestr(n,dd)
json.dump(pj,open('/tmp/sc/work/es_project.json','w'),ensure_ascii=False,separators=(',',':'))
print('ok',DST,len(assets),'assets')
