import json,os,sys,shutil,hashlib,zipfile,copy
import numpy as np
from PIL import Image,ImageFilter
SRC='/tmp/sc/m09'; M06='/tmp/sc/m06'; OUT='/tmp/sc/m10'
S=2; VF=1+(S-1)*0.5   # world scale, speed factor (half of the factor, user option c)
NEWPX=6000
if os.path.exists(OUT): shutil.rmtree(OUT)
shutil.copytree(SRC,OUT)
pj=json.load(open(OUT+'/project.json')); old=json.load(open(M06+'/project.json'))
T={t['name']:t for t in pj['targets']}; O={t['name']:t for t in old['targets']}
st=T['Stage']; log=[]
# ---- 1. sizes back to the original (MP06) values
for n,t in T.items():
    if n=='Stage': continue
    if t.get('size')!=O[n].get('size'): log.append(('size',n,t.get('size'),O[n]['size'])); t['size']=O[n]['size']
    for k,b in t['blocks'].items():
        if isinstance(b,dict) and b['opcode'] in('looks_setsizeto','looks_changesizeby'):
            o=O[n]['blocks'].get(k)
            if o and o['inputs']!=b['inputs']: log.append(('blk',n,k,b['inputs'],o['inputs'])); b['inputs']=copy.deepcopy(o['inputs'])
# ---- 2. map image x1.25 (detail), exact wall colours re-snapped
mp=T['map']; c=mp['costumes'][1]; assert c['rotationCenterX']==2400
im0=Image.open(f"{SRC}/{c['md5ext']}").convert('RGB'); a0=np.array(im0)
def epx(a):
    k=(a[...,0].astype(np.int64)<<16)|(a[...,1].astype(np.int64)<<8)|a[...,2]
    P=k; A=np.roll(k,1,0); D=np.roll(k,-1,0); C=np.roll(k,1,1); B=np.roll(k,-1,1)
    o=np.empty((k.shape[0]*2,k.shape[1]*2,3),np.uint8)
    q=[P.copy(),P.copy(),P.copy(),P.copy()]
    q[0]=np.where((C==A)&(C!=D)&(A!=B),A,P); q[1]=np.where((A==B)&(A!=C)&(B!=D),B,P)
    q[2]=np.where((D==C)&(D!=B)&(C!=A),C,P); q[3]=np.where((B==D)&(B!=A)&(D!=C),D,P)
    for i,(dy,dx) in enumerate(((0,0),(0,1),(1,0),(1,1))):
        v=q[i]; o[dy::2,dx::2,0]=v>>16; o[dy::2,dx::2,1]=(v>>8)&255; o[dy::2,dx::2,2]=v&255
    return o
im1=Image.fromarray(epx(a0)).resize((NEWPX,NEWPX),Image.LANCZOS)
a1=np.array(im1).astype(np.int16)
nn=np.array(im0.resize((NEWPX,NEWPX),Image.NEAREST)).astype(np.int16)
for col in((153,102,255),(255,0,0)):
    exact=(nn==col).all(axis=2)
    near=(np.abs(a1-np.array(col)).sum(axis=2)<60)
    fix=near&~exact                       # accidental border-like colours made by blending -> take the neighbour colour
    a1[fix]=nn[fix]
    a1[exact]=col
res=Image.fromarray(a1.astype(np.uint8),'RGB')
tmp=OUT+'/_map.png'; res.save(tmp,optimize=True)
h=hashlib.md5(open(tmp,'rb').read()).hexdigest(); os.replace(tmp,f'{OUT}/{h}.png')
c.update(assetId=h,md5ext=h+'.png',dataFormat='png',rotationCenterX=NEWPX/2,rotationCenterY=NEWPX/2)
mapsize=100*(S*533.75*4800/2/ (NEWPX/2))   # = 100*world_width/ (px/res)
mapsize=round(S*533.75*(4800/NEWPX),6)
log.append(('map',h,mapsize))
# ---- 3. sizes of map / hitbox (hitbox mask stays 4800 px -> size x2)
def setsize(t,val):
    n=0
    for k,b in t['blocks'].items():
        if isinstance(b,dict) and b['opcode']=='looks_setsizeto' and b['inputs']['SIZE'][1][1] in('533.75','533.75000'):
            b['inputs']['SIZE']=[1,[4,str(val)]]; n+=1
    return n
assert setsize(mp,mapsize)==2 and setsize(T['hitbox_tuong'],S*533.75)==2
if 'size' in mp: mp['size']=mapsize
if 'size' in T['hitbox_tuong']: T['hitbox_tuong']['size']=S*533.75
# minimap marker: use hitbox size (map size is no longer 1:1 with world scale)
n=0
for k,b in T['mini player']['blocks'].items():
    if isinstance(b,dict) and b['opcode']=='sensing_of_object_menu' and b['fields']['OBJECT'][0]=='map': b['fields']['OBJECT'][0]='hitbox_tuong'; n+=1
assert n==2,n
# ---- 4. lists x S (layout)
def fnum(v): 
    f=float(v)*S; return str(int(f)) if f==int(f) else repr(round(f,6))
LN=('NHÀ X','NHÀ Y','LOOT X','LOOT Y','spawnX','spawn Y','BOT_SPAWN_X','BOT_SPAWN_Y','BO_TY_LE_BAN_KINH')
for t in pj['targets']:
    for lid,l in t['lists'].items():
        if l[0] in LN: l[1]=[ (float(x)*S if not isinstance(x,str) else float(x)*S) for x in l[1]]
        if l[0]=='BOT_CFG': l[1]=[ (float(x)*S if i%6==5 else x) for i,x in enumerate(l[1])]  # loot search radius
ql=T['quản ly loot']; cnt=0
for k,b in ql['blocks'].items():
    if isinstance(b,dict) and b['opcode']=='data_addtolist' and b['fields']['LIST'][0] in('NHÀ X','NHÀ Y','LOOT X','LOOT Y'):
        it=b['inputs']['ITEM']
        if isinstance(it[1],list): it[1][1]=fnum(it[1][1]); cnt+=1
log.append(('addtolist',cnt))
# ---- 5. minimap rings 1/81.216 -> /162.432 ; zombie constants ; speeds
n=0
for nm in('vòng bo hiện tại','vòng bo kế tiếp'):
    for k,b in T[nm]['blocks'].items():
        if isinstance(b,dict) and b['opcode']=='operator_divide' and b['inputs']['NUM2'][1][1]=='81.216': b['inputs']['NUM2'][1][1]=repr(81.216*S); n+=1
assert n==4
n=0
for nm in('vòng bo hiện tại','vòng bo kế tiếp'):
    for k,b in T[nm]['blocks'].items():
        if isinstance(b,dict) and b['opcode']=='operator_divide' and b['inputs']['NUM2'][1][1]=='40.608': b['inputs']['NUM2'][1][1]=repr(40.608*S); n+=1
assert n==2
z=T['zombie']; cl=0; sp=0
for k,b in z['blocks'].items():
    if not isinstance(b,dict): continue
    for nm,v in b['inputs'].items():
        if isinstance(v,list) and isinstance(v[1],list) and v[1][0] in(4,10):
            try: f=float(v[1][1])
            except: continue
            if abs(f) in(6150.0,5900.0): v[1][1]=str(int(f*S)); cl+=1
    if b['opcode']=='data_setvariableto' and b['fields']['VARIABLE'][0]=='BOT_SPD':
        v=b['inputs']['VALUE'][1]
        if isinstance(v,list) and float(v[1])>0: v[1]=repr(float(v[1])*VF); sp+=1
log.append(('zombie clamps',cl,'speed sets',sp)); assert cl==18 and sp==9,(cl,sp)
# ---- 6. player-speed (world scrolling) 8 -> 12 in sprites that mirror the player move
ms=0
for nm in('hitbox_tuong','loot gun','túi cứu thương'):
    for k,b in T[nm]['blocks'].items():
        if isinstance(b,dict) and b['opcode'] in('motion_changexby','motion_changeyby'):
            key='DX' if b['opcode']=='motion_changexby' else 'DY'; v=b['inputs'][key][1]
            if abs(float(v[1]))==8: v[1]=str(int(float(v[1])*VF)); ms+=1
log.append(('move blocks',ms))
# ---- 7. WORLD_SCALE stage variable (the network extension sends it to the server)
st['variables']['v_world_scale']=['WORLD_SCALE',S]
json.dump(pj,open(OUT+'/project.json','w'),ensure_ascii=False,separators=(',',':'))
for l in log: print(l)
dst=sys.argv[1]
with zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED) as zf:
    zf.write(OUT+'/project.json','project.json')
    for f in os.listdir(OUT):
        if f!='project.json' and not f.startswith('_'): zf.write(f'{OUT}/{f}',f)
print('built',dst,os.path.getsize(dst)//1024,'KB')
