# MP15: home screen in the layout of the reference (left menu, hero in the middle, mode card, Start bottom-right) in the project's own dark/orange style
import json,sys,zipfile,hashlib,io,re
from PIL import Image,ImageDraw,ImageFont,ImageFilter
S='/tmp/claude-0/-home-claude/04aeabb1-f4f3-5178-9bb6-1796ddc34562/scratchpad/'
sys.path.insert(0,S+'scripts'); from dsl31 import *
SRC,DST=sys.argv[1],sys.argv[2]
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; fnt=lambda s,k=2:ImageFont.truetype(F,int(s*k))
assets={}; 
def save(im):
    b=io.BytesIO(); im.save(b,'PNG',optimize=True); d=b.getvalue(); m=hashlib.md5(d).hexdigest(); assets[m+'.png']=d; return m
def cost(name,im,res=2): m=save(im); return dict(name=name,bitmapResolution=res,dataFormat='png',assetId=m,md5ext=m+'.png',rotationCenterX=im.width/2,rotationCenterY=im.height/2)
z0=zipfile.ZipFile(SRC); pj=json.loads(z0.read('project.json'))
ST=pj['targets'][0]; T={t['name']:t for t in pj['targets']}
# ---------- 1) backdrop: take the old lobby art, add the mode card under the top bar
old=[c for c in ST['costumes'] if c['name']=='lobby_bg'][0]
bg=Image.open('/tmp/sc/work/lobby_bg_nodisc.png').convert('RGBA'); W,HH=bg.size
L=Image.new('RGBA',(W,HH),(0,0,0,0)); d=ImageDraw.Draw(L)
d.rounded_rectangle([1296,138,1680,248],radius=18,fill=(6,8,18,190),outline=(255,255,255,90),width=3)
d.rectangle([1296,138,1312,248],fill=(255,150,30,255))
d.text((1336,170),'CHẾ ĐỘ',font=fnt(14),fill=(190,200,225,255),anchor='lm')
d.text((1336,206),'SOLO · 40 BOT',font=fnt(19),fill=(255,255,255,255),anchor='lm')
bg.alpha_composite(L); bgm=cost('lobby_bg',bg.convert('RGB'))
ST['costumes'][ST['costumes'].index(old)]=bgm; dropped={old['md5ext']}
# ---------- 2) left-menu plates replace costume1 of CÀI ĐẶT (Sprite3) and CỬA HÀNG
def plate(label,icon):
    w,h=130,46; I=Image.new('RGBA',(w*2,h*2),(0,0,0,0)); d=ImageDraw.Draw(I); k=2
    d.polygon([(0,0),(w*k,0),((w-18)*k,h*k),(0,h*k)],fill=(8,10,24,235)); d.polygon([(0,0),(12*k,0),(12*k,h*k),(0,h*k)],fill=(255,150,30,255))
    d.line([(0,0),(w*k,0),((w-18)*k,h*k),(0,h*k),(0,0)],fill=(255,255,255,70),width=3)
    cx,cy=30*k,h*k//2
    if icon=='gear':
        for a in range(8):
            import math; x=cx+17*math.cos(a*math.pi/4); y=cy+17*math.sin(a*math.pi/4); d.ellipse([x-4,y-4,x+4,y+4],fill=(255,190,80,255))
        d.ellipse([cx-14,cy-14,cx+14,cy+14],fill=(255,190,80,255)); d.ellipse([cx-6,cy-6,cx+6,cy+6],fill=(8,10,24,255))
    else:
        d.rounded_rectangle([cx-14,cy-6,cx+14,cy+16],radius=4,fill=(255,190,80,255)); d.arc([cx-8,cy-16,cx+8,cy+2],200,340,fill=(255,190,80,255),width=4)
    d.text((54*k,h*k//2),label,font=fnt(12),fill=(255,255,255,255),anchor='lm'); return I
for n,lab,ic in(('Sprite3','CÀI ĐẶT','gear'),('cửa hàng','CỬA HÀNG','bag')):
    t=T[n]; dropped.add(t['costumes'][0]['md5ext']); t['costumes'][0]=cost('costume1',plate(lab,ic))
    # displayed size = costume x (sprite size/100); sprite sizes stay (130/133 with hover growth) -> shrink the art so the plate reads ~165 px wide
# positions (stage px): left column
POS={'Sprite3':(-340,-40),'cửa hàng':(-340,20)}
def fix_goto(t,x,y):
    n=0
    for b in t['blocks'].values():
        if isinstance(b,dict) and b['opcode']=='motion_gotoxy':
            if not(isinstance(b['inputs']['X'][1],list) and isinstance(b['inputs']['Y'][1],list)): continue
            try: vx=float(b['inputs']['X'][1][1]); vy=float(b['inputs']['Y'][1][1])
            except ValueError: continue
            if (abs(vx+326.921875)<0.01 and abs(vy+131.55)<0.01) or (vx==-93 and vy==-191): b['inputs']['X'][1][1]=str(x); b['inputs']['Y'][1][1]=str(y); n+=1
    t['x'],t['y']=x,y; return n
for n,(x,y) in POS.items(): print(n,'goto fixed',fix_goto(T[n],x,y))
# ---------- 3) hero + floor disc (shown on the home screen only)
al=T['alok']['costumes'][0]
disc=Image.new('RGBA',(520,120),(0,0,0,0)); d=ImageDraw.Draw(disc)
d.ellipse([10,20,510,100],fill=(255,150,40,90)); d.ellipse([60,36,460,86],outline=(255,200,90,220),width=6)
disc=disc.filter(ImageFilter.GaussianBlur(2))
def sprite(name,costs,x,y,size):
    t=dict(isStage=False,name=name,variables={},lists={},broadcasts={},blocks={},comments={},currentCostume=0,costumes=costs,sounds=[],volume=100,layerOrder=max(q['layerOrder'] for q in pj['targets'])+1,visible=False,x=x,y=y,size=size,direction=90,draggable=False,rotationStyle='all around')
    pj['targets'].append(t); return t
hero_c=dict(al); hero_c['name']='alok_hero'
SZ=190
for nm,costs,x,y,size in(('lb_disc',[cost('disc',disc)],0,-150,100),('lb_hero',[hero_c],0,-8,SZ)):
    pass
for nm,costs,x,y,size in(('lb_disc',[cost('disc',disc)],0,-150,100),('lb_hero',[hero_c],0,-8,SZ),('lb_dsel1',[cost('disc',disc)],-297,-88,95),('lb_dsel2',[cost('disc',disc)],-64,-96,95)):
    t=sprite(nm,costs,x,y,size); g=H('l2_'+nm+'_',t['blocks'],ST,{})
    sel=nm.startswith('lb_dsel')
    hf=g.hat_flag(); g.chain([hf,g.goto(x,y),g.hide() if sel else g.show()]); hp=g.hat_bc('ẩn độ khó' if sel else 'play'); g.chain([hp,g.show() if sel else g.hide()])
    hc=g.hat_bc('đóng cửa hàng '); g.chain([hc,g.hide() if sel else g.show()]); ho=g.hat_bc('alok'); g.chain([ho,g.hide()]); h2=g.hat_bc('oscar'); g.chain([h2,g.hide()])
    for b in t['blocks'].values():
        if b['opcode'].startswith('event_when'): b['topLevel']=True
with zipfile.ZipFile(DST,'w',zipfile.ZIP_DEFLATED) as zo:
    for it in z0.infolist():
        if it.filename in dropped: continue
        zo.writestr(it, json.dumps(pj,ensure_ascii=False,separators=(',',':')) if it.filename=='project.json' else z0.read(it.filename))
    for n,dd in assets.items(): zo.writestr(n,dd)
json.dump(pj,open('/tmp/sc/work/l2_project.json','w'),ensure_ascii=False,separators=(',',':'))
bg.convert('RGB').save('/tmp/sc/work/lobby2_bg.png'); print('ok',DST)
