#!/usr/bin/env python3
# WORLD SCALE calibration: MP09 -> MP09_SCALED. Usage: scale_mp09.py in.sb3 out.sb3 out_dir
import json,sys,zipfile,io,re,subprocess,csv,os
from PIL import Image
import numpy as np
src,dst,outd=sys.argv[1:4]
zi=zipfile.ZipFile(src);pj=json.loads(zi.read('project.json'));T={t['name']:t for t in pj['targets']};ST=pj['targets'][0]
PH=float(os.environ.get('PH','25'))   # PLAYER_REFERENCE_HEIGHT (world units == stage px at camera 1:1)
GUN_K=round(21.35*PH/25,3)   # size% of every gun sprite (hand + ground): rifle 116px -> 1.0 x player height
FLOOR=14.0                               # readability floor for the long side of small ground loot (px)
def dims(t,c):
    d=zi.read(c['md5ext'])
    if c['dataFormat']=='png':
        im=Image.open(io.BytesIO(d)).convert('RGBA');br=c.get('bitmapResolution',1);a=np.array(im)[...,3];ys,xs=np.where(a>20)
        return im.size[0]/br,im.size[1]/br,((xs.max()+1-xs.min())/br,(ys.max()+1-ys.min())/br) if len(xs) else (0,0)
    s=d.decode('utf8','ignore');m=re.search(r'<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"',s)
    if not m: return 0,0,(0,0)
    lw,lh=float(m.group(1)),float(m.group(2));r=subprocess.run(['rsvg-convert','-z','4','-f','png'],input=s.encode(),capture_output=True)
    if r.returncode or not r.stdout: return lw,lh,(0,0)
    im=Image.open(io.BytesIO(r.stdout)).convert('RGBA');a=np.array(im)[...,3];ys,xs=np.where(a>20);k=im.size[0]/lw
    return lw,lh,((xs.max()+1-xs.min())/k,(ys.max()+1-ys.min())/k) if len(xs) else (0,0)
def final_size(t):   # effective size% before this task (set-size minus change-size chains)
    return t['size']
OLD={n:t['size'] for n,t in T.items() if 'size' in t}; OLD['loot gun']=35.375
# ---- loot gun classification (costume index, 0-based) ----
def lootclass(i,name,bw,bh):
    name=name.strip()
    if i in (22,46,47,48): return 'placeholder'
    if i==49: return 'other'
    if name in('-','--'): return 'accessory'
    if 'băng đạn' in name or 'băn đạn' in name or 'scope' in name: return 'accessory'
    if name.startswith('giáp'): return 'armor'
    if name=='sửa giáp': return 'medical'
    if name=='mũi tên': return 'accessory'
    if name.startswith('mũ'): return 'helmet'
    if 'đạn' in name: return 'ammo'
    if name in('túi cứu thương','redbull','ống chích'): return 'medical'
    if name=='mũi tên': return 'accessory'
    return 'gun'
rows=[];SZ={}
def add(sprite,i,c,cls,new,old,lw,lh,bb):
    rows.append(dict(sprite=sprite,costume_number=i+1,costume=c['name'],format=c['dataFormat'],bitmapResolution=c.get('bitmapResolution',1),canvas_w=round(lw,1),canvas_h=round(lh,1),bbox_w=round(bb[0],1),bbox_h=round(bb[1],1),
        old_size_pct=round(old,2),old_display_w=round(bb[0]*old/100,1),old_display_h=round(bb[1]*old/100,1),cls=cls,new_size_pct=round(new,3),new_display_w=round(bb[0]*new/100,1),new_display_h=round(bb[1]*new/100,1),ratio_h_to_player=round(bb[1]*new/100/PH,2),ratio_long_to_player=round(max(bb[0],bb[1])*new/100/PH,2)))
for n in ('player','zombie','REMOTE_PLAYER'):
    t=T[n];SZ[n]=[]
    for i,c in enumerate(t['costumes']):
        lw,lh,bb=dims(t,c);s=PH/bb[1]*100;SZ[n].append(round(s,3));add(n,i,c,'character',s,OLD[n],lw,lh,bb)
for n in ('súng','SÚNG BOT'):
    t=T[n]
    for i,c in enumerate(t['costumes']):
        lw,lh,bb=dims(t,c);add(n,i,c,'gun_in_hand',GUN_K,OLD[n],lw,lh,bb)
t=T['loot gun'];SZ['loot']=[]
for i,c in enumerate(t['costumes']):
    lw,lh,bb=dims(t,c);cls=lootclass(i,c['name'],*bb);L=max(bb)
    if cls=='gun': s=GUN_K
    elif cls=='placeholder' or L<3: s=100.0
    elif cls=='other': s=FLOOR/L*100
    elif cls=='armor': s=0.60*PH/L*100
    else: s=FLOOR/L*100
    SZ['loot'].append(round(s,3));add('loot gun',i,c,cls,s,OLD['loot gun'],lw,lh,bb)
t=T['túi cứu thương'];c=t['costumes'][0];lw,lh,bb=dims(t,c);add('túi cứu thương',0,c,'medical',FLOOR/max(bb)*100,OLD['túi cứu thương'],lw,lh,bb)
for n in('ĐẠN','ĐẠN BOT'):
    t=T[n];c=t['costumes'][0];lw,lh,bb=dims(t,c);add(n,0,c,'bullet',0.36*PH/bb[0]*100,OLD[n],lw,lh,bb)
# ---- new sizes into project ----
def setv(blk,v): blk['inputs'][[k for k in blk['inputs']][0]][1][1]=str(v)
B=T['player']['blocks'];B['p:']['inputs']['SIZE'][1][1]=str(SZ['player'][0]);B['K(']['inputs']['CHANGE'][1][1]='0'
B=T['zombie']['blocks'];B['rW']['inputs']['SIZE'][1][1]=str(SZ['zombie'][0]);B['Oe']['inputs']['CHANGE'][1][1]='0'
B=T['SÚNG BOT']['blocks'];B['BX']['inputs']['SIZE'][1][1]=str(GUN_K);B['!n']['inputs']['CHANGE'][1][1]='0'
B=T['loot gun']['blocks'];B['ys']['inputs']['SIZE'][1][1]=str(SZ['loot'][0]);B['Y(']['inputs']['CHANGE'][1][1]='0'
T['túi cứu thương']['blocks']['P@']['inputs']['SIZE'][1][1]=str(round(FLOOR/18*0+FLOOR/22*100,3))
T['súng']['size']=GUN_K
for n,s in(('player',SZ['player'][0]),('REMOTE_PLAYER',SZ['REMOTE_PLAYER'][0]),('zombie',SZ['zombie'][0]),('SÚNG BOT',GUN_K),('loot gun',SZ['loot'][0]),('túi cứu thương',FLOOR/22*100)): T[n]['size']=round(s,3)
for n in('ĐẠN','ĐẠN BOT'): T[n]['size']=round(0.36*PH/8.41277*100,2)
# ---- per-costume size tables (computed at build time, read-only at run time) ----
LISTS={'SZ_PLAYER':SZ['player'],'SZ_ZOMBIE':SZ['zombie'],'SZ_LOOT':SZ['loot']}
LID={}
for nm,v in LISTS.items(): LID[nm]='sz_l_'+nm; ST['lists'][LID[nm]]=[nm,[str(x) for x in v]]
n_hooks={}
def hook(tname,listname):
    B=T[tname]['blocks'];cnt=0
    for k in [k for k,b in B.items() if isinstance(b,dict) and b['opcode']=='looks_switchcostumeto']:
        b=B[k];nxt=b['next'];p=f'sz_{tname}_{k}_'
        B[p+'n']=dict(opcode='looks_costumenumbername',next=None,parent=p+'i',inputs={},fields={'NUMBER_NAME':['number',None]},shadow=False,topLevel=False)
        B[p+'i']=dict(opcode='data_itemoflist',next=None,parent=p+'s',inputs={'INDEX':[3,p+'n',[7,'1']]},fields={'LIST':[listname,LID[listname]]},shadow=False,topLevel=False)
        B[p+'s']=dict(opcode='looks_setsizeto',next=nxt,parent=k,inputs={'SIZE':[3,p+'i',[4,'100']]},fields={},shadow=False,topLevel=False)
        b['next']=p+'s'
        if nxt: B[nxt]['parent']=p+'s'
        cnt+=1
    n_hooks[tname]=cnt

def tbl_size(tname,blk,listname):   # make an existing "set size to <const>" block table-driven (size of the CURRENT costume)
    B=T[tname]['blocks'];p=f'sz_{tname}_{blk}_'
    B[p+'n']=dict(opcode='looks_costumenumbername',next=None,parent=p+'i',inputs={},fields={'NUMBER_NAME':['number',None]},shadow=False,topLevel=False)
    B[p+'i']=dict(opcode='data_itemoflist',next=None,parent=blk,inputs={'INDEX':[3,p+'n',[7,'1']]},fields={'LIST':[listname,LID[listname]]},shadow=False,topLevel=False)
    B[blk]['inputs']['SIZE']=[3,p+'i',[4,'100']]
tbl_size('player','p:','SZ_PLAYER');tbl_size('zombie','rW','SZ_ZOMBIE');tbl_size('loot gun','ys','SZ_LOOT')
hook('player','SZ_PLAYER');hook('zombie','SZ_ZOMBIE');hook('loot gun','SZ_LOOT')
# ---- write ----
zo=zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED)
for i in zi.infolist(): zo.writestr(i,json.dumps(pj,ensure_ascii=False) if i.filename=='project.json' else zi.read(i.filename))
zo.close()
os.makedirs(outd,exist_ok=True)
with open(os.path.join(outd,'SPRITE_DIMENSIONS.csv'),'w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0].keys()));w.writeheader();w.writerows(rows)
json.dump(dict(rows=rows,SZ=SZ,hooks=n_hooks,OLD=OLD),open(os.path.join(outd,'scale_data.json'),'w'),ensure_ascii=False)
print('hooks',n_hooks,'rows',len(rows))
