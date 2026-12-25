# MP13 stage B: Free-Fire-style lobby backdrop (art baked into a stage costume; layering-safe) + top bar
import json,sys,zipfile,hashlib,io,math,random
from PIL import Image,ImageDraw,ImageFont,ImageFilter
SRC,DST=sys.argv[1],sys.argv[2]
W,H=1708,960; K=2
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
fnt=lambda s:ImageFont.truetype(F,int(s*K))
img=Image.new('RGBA',(W,H))
px=img.load(); d=ImageDraw.Draw(img)
for y in range(H):
    t=y/H; c=(int(10+22*t),int(14+8*t),int(34+14*t),255)
    d.line([(0,y),(W,y)],fill=c)
# warm glow behind the characters
glow=Image.new('RGBA',(W,H),(0,0,0,0)); g=ImageDraw.Draw(glow)
for cx,cy,r,col in((520,500,520,(255,120,20,70)),(1300,380,420,(120,60,255,55))):
    g.ellipse([cx-r,cy-r,cx+r,cy+r],fill=col)
img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(120)))
# diagonal orange stripes (right side)
st=Image.new('RGBA',(W,H),(0,0,0,0)); s=ImageDraw.Draw(st)
for i in range(-10,30):
    x=900+i*90; s.polygon([(x,0),(x+36,0),(x-300,H),(x-336,H)],fill=(255,140,30,26))
img.alpha_composite(st)
# floor discs under the two characters
fl=Image.new('RGBA',(W,H),(0,0,0,0)); f=ImageDraw.Draw(fl)
import os
for cx,cy in(() if os.environ.get('NODISC') else ((260,640),(726,656))):
    f.ellipse([cx-190,cy-40,cx+190,cy+40],fill=(255,150,40,90)); f.ellipse([cx-140,cy-26,cx+140,cy+26],outline=(255,200,90,200),width=5)
img.alpha_composite(fl.filter(ImageFilter.GaussianBlur(3)))
d=ImageDraw.Draw(img)
# top bar
bar=Image.new('RGBA',(W,120),(0,0,0,0)); b=ImageDraw.Draw(bar)
b.rectangle([0,0,W,112],fill=(6,8,18,200)); b.rectangle([0,108,W,116],fill=(255,150,30,255))
img.alpha_composite(bar,(0,0)); d=ImageDraw.Draw(img)
def pill(x0,y0,x1,y1,fill=(0,0,0,110),outline=(255,255,255,90)):
    global d
    L=Image.new('RGBA',(W,H),(0,0,0,0)); ImageDraw.Draw(L).rounded_rectangle([x0,y0,x1,y1],radius=(y1-y0)//2,fill=fill,outline=outline,width=3)
    img.alpha_composite(L); d=ImageDraw.Draw(img)
# avatar + name + level (left; the network chip button lives at the far left of the stage)
d.ellipse([200,14,276,90],fill=(255,150,30,255)); d.ellipse([208,22,268,82],fill=(30,34,60,255))
d.text((238,52),'P',font=fnt(26),fill=(255,255,255,255),anchor='mm')
d.text((296,34),'PLAYER',font=fnt(21),fill=(255,255,255,255),anchor='lm')
pill(296,58,400,92,fill=(255,150,30,255),outline=(255,200,100,255)); d.text((348,76),'LV 1',font=fnt(17),fill=(20,20,30,255),anchor='mm')
pill(412,66,640,84,fill=(255,255,255,40),outline=(255,255,255,0)); d.rounded_rectangle([412,66,500,84],radius=9,fill=(60,220,120,255))
d.text((650,76),'XP',font=fnt(13),fill=(200,210,230,255),anchor='lm')
# currencies (right)
pill(1000,24,1240,84); d.ellipse([1012,32,1060,80],fill=(255,200,40,255),outline=(255,240,150,255),width=4); d.text((1036,56),'$',font=fnt(20),fill=(150,100,0,255),anchor='mm')
d.text((1150,55),'10,000',font=fnt(20),fill=(255,255,255,255),anchor='mm')
pill(1264,24,1484,84); cx,cy=1288,56; d.polygon([(cx,cy-24),(cx+24,cy),(cx,cy+24),(cx-24,cy)],fill=(60,200,255,255),outline=(200,245,255,255)); d.text((1390,55),'500',font=fnt(20),fill=(255,255,255,255),anchor='mm')
pill(1508,24,1676,84); d.text((1592,55),'LOBBY',font=fnt(18),fill=(255,180,60,255),anchor='mm')
# subtle bottom vignette
vg=Image.new('RGBA',(W,H),(0,0,0,0)); v=ImageDraw.Draw(vg)
for i in range(60): v.rectangle([0,H-i*3,W,H-i*3+3],fill=(0,0,0,int(2.2*(60-i))))
img.alpha_composite(vg)
buf=io.BytesIO(); img.convert('RGB').save(buf,'PNG',optimize=True); data=buf.getvalue()
md5=hashlib.md5(data).hexdigest()
open('/tmp/sc/work/lobby_bg.png','wb').write(data)
z0=zipfile.ZipFile(SRC); pj=json.loads(z0.read('project.json'))
ST=pj['targets'][0]; B=ST['blocks']
ST['costumes'].append(dict(name='lobby_bg',bitmapResolution=2,dataFormat='png',assetId=md5,md5ext=md5+'.png',rotationCenterX=W/2,rotationCenterY=H/2))
B['HV']['fields']['BACKDROP'][0]='lobby_bg'     # green flag -> lobby backdrop
for k in('Ia','Ic'):                              # character picked -> back to the plain backdrop for the match
    nid='lb_sw_'+k; mid='lb_mn_'+k
    B[mid]=dict(opcode='looks_backdrops',next=None,parent=nid,inputs={},fields={'BACKDROP':['backdrop1',None]},shadow=True,topLevel=False)
    B[nid]=dict(opcode='looks_switchbackdropto',next=B[k]['next'],parent=k,inputs={'BACKDROP':[1,mid]},fields={},shadow=False,topLevel=False)
    B[B[k]['next']]['parent']=nid; B[k]['next']=nid
with zipfile.ZipFile(DST,'w',zipfile.ZIP_DEFLATED) as zo:
    for it in z0.infolist(): zo.writestr(it, json.dumps(pj,ensure_ascii=False,separators=(',',':')) if it.filename=='project.json' else z0.read(it.filename))
    zo.writestr(md5+'.png',data)
print('ok',DST,len(data)//1024,'KB')
