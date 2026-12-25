# Mock-up composite (NOT a game capture): map crop + sprites drawn at the sizes computed from costume dimensions.
import json,zipfile,io,subprocess,re,csv
from PIL import Image,ImageDraw,ImageFont
z=zipfile.ZipFile('/mnt/user-data/outputs/FREE_FIRE_BOT_MULTIPLAYER_MP09.sb3');pj=json.loads(z.read('project.json'));T={t['name']:t for t in pj['targets']}
rows=list(csv.DictReader(open('out/SPRITE_DIMENSIONS.csv',encoding='utf-8')));house=json.load(open('out/house.json'))
def img(sp,idx,size_pct):
    c=T[sp]['costumes'][idx];d=z.read(c['md5ext'])
    if c['dataFormat']=='png': im=Image.open(io.BytesIO(d)).convert('RGBA');lw=im.size[0]/c.get('bitmapResolution',1);lh=im.size[1]/c.get('bitmapResolution',1)
    else:
        s=d.decode();m=re.search(r'<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"',s);lw,lh=float(m.group(1)),float(m.group(2))
        r=subprocess.run(['rsvg-convert','-z','4','-f','png'],input=s.encode(),capture_output=True);im=Image.open(io.BytesIO(r.stdout)).convert('RGBA')
    return im,lw*size_pct/100,lh*size_pct/100
mp=T['map']['costumes'][1];M=Image.open(io.BytesIO(z.read(mp['md5ext']))).convert('RGB');print('map',M.size,mp.get('bitmapResolution'))
U=2.66875;Z=2  # zoom: 1 world unit = 2 output px
vw,vh=854,480
cx,cy=house['cx'],house['cy']
crop=M.crop((int(cx-vw/U/2),int(cy-vh/U/2),int(cx+vw/U/2),int(cy+vh/U/2))).resize((vw*Z,vh*Z),Image.LANCZOS)
def R(sp,name,cost_no): return next(r for r in rows if r['sprite']==sp and r['costume_number']==str(cost_no))
def scene(which):
    S=crop.copy();dr=ImageDraw.Draw(S);f=ImageFont.load_default()
    def put(sp,cost_no,x,y,label=None):
        r=R(sp,'',cost_no);sz=float(r['new_size_pct' if which=='after' else 'old_size_pct']);im,w,h=img(sp,cost_no-1,sz)
        im=im.resize((max(1,round(w*Z)),max(1,round(h*Z))),Image.LANCZOS);S.paste(im,(int(x*Z-im.size[0]/2),int(y*Z-im.size[1]/2)),im)
        if label: dr.text((x*Z-20,(y+h/2+2)*Z),label,fill=(255,255,255),font=f)
    # characters (stage coords, 0,0 top-left)
    put('player',1,120,300,'player');put('REMOTE_PLAYER',1,160,300,'remote')
    for k,x in enumerate((205,245,285)): put('zombie',[2,2,2][k],x,300,'bot')
    # loot row
    items=[(1,'gun1'),(3,'gun3'),(33+5,'helm'),(36,'armor'),(42,'ammo'),(32,'medkit'),(26,'mag'),(48+0,'heal')]
    x=120
    for no,lab in (('loot',1),):pass
    seq=[(1,'AK'),(3,'sniper'),(5,'smg'),(38,'helmet'),(36,'armor'),(43,'ammo'),(32,'medkit'),(26,'mag'),(34,'redbull')]
    for i,(no,lab) in enumerate(seq): put('loot gun',no,100+i*50,380,lab)
    # house reference label
    dr.text((20,20),f"{which.upper()}  (mock-up from costume sizes; 1 world unit = {Z}px; typical village house ~190-213 units)",fill=(255,255,0),font=f)
    return S
b,a=scene('before'),scene('after');b.save('out/scale_before.png');a.save('out/scale_after.png')
sb=Image.new('RGB',(b.size[0],b.size[1]*2));sb.paste(b,(0,0));sb.paste(a,(0,b.size[1]));sb.save('out/scale_before_after.png');print('ok')
