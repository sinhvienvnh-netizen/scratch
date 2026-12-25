# MP16 on the user's edited MP15: seamless looping video, lobby music, top bar (player/money) above the video
import json,sys,zipfile,hashlib,io,shutil
from PIL import Image
S='/tmp/claude-0/-home-claude/04aeabb1-f4f3-5178-9bb6-1796ddc34562/scratchpad/'
sys.path.insert(0,S+'scripts'); from dsl31 import *
SRC,MP3,DST=sys.argv[1:4]
z0=zipfile.ZipFile(SRC); pj=json.loads(z0.read('project.json'))
ST=pj['targets'][0]; T={t['name']:t for t in pj['targets']}
assets={}
def add(data,ext):
    m=hashlib.md5(data).hexdigest(); assets[f'{m}.{ext}']=data; return m
# ---------- 1) video: load/show ONCE, then only restart from 0 (no reload => no black frame)
B3=T['Button3']; bl=B3['blocks']
ru=[k for k,b in bl.items() if isinstance(b,dict) and b['opcode']=='control_repeat_until' and b.get('topLevel') is False and any(bl[x]['opcode']=='lmsVideo_loadVideoURL' for x in [bl[k]['inputs']['SUBSTACK'][1]] if False) or (isinstance(b,dict) and b['opcode']=='control_repeat_until' and 'SUBSTACK' in b['inputs'] and isinstance(b['inputs']['SUBSTACK'][1],str) and bl[b['inputs']['SUBSTACK'][1]]['opcode']=='looks_gotofrontback')]
assert len(ru)==1,ru; ru=ru[0]
chain=[]; k=bl[ru]['inputs']['SUBSTACK'][1]
while k: chain.append(k); k=bl[k]['next']
ops=[bl[c]['opcode'] for c in chain]; print(ops)
# chain = back, show, goto, load, start, showVideo, wait
back,show,goto,load,start,showv,wait=chain
hat=bl[ru]['parent']
g=H('ux_b3_',bl,ST,{})
rs1=g.set('alok',0); rs2=g.set('oscar',0)
# new start block (restart from 0) cloned from the original start block
import copy
st2=g.new('lmsVideo_startVideo'); bl[st2]=copy.deepcopy(bl[start]); bl[st2]['next']=None; bl[st2]['parent']=None
# clone its menu/shadow children too
for nm,v in list(bl[st2]['inputs'].items()):
    if isinstance(v[1],str) and v[1] in bl:
        nid=g.new(bl[v[1]]['opcode']); bl[nid]=copy.deepcopy(bl[v[1]]); bl[nid]['parent']=st2; bl[st2]['inputs'][nm]=[v[0],nid]+v[2:]
wait2=g.new('control_wait',{'DURATION':N(9.5)}); bl[wait2]=copy.deepcopy(bl[wait]); bl[wait2]['next']=None; bl[wait2]['parent']=None
# hat -> resets -> back,show,goto,load,showVideo,start -> repeat_until{ wait, start(again) }
seq=[rs1,rs2,back,show,goto,load,showv,start]
bl[hat]['next']=None; g.chain([hat]+seq)
bl[start]['next']=ru; bl[ru]['parent']=start
bl[ru]['inputs']['SUBSTACK']=[2,wait2]; bl[wait2]['parent']=ru; bl[wait2]['next']=st2; bl[st2]['parent']=wait2; bl[ru]['next']=None
bl[wait]['parent']=None; bl[wait]['next']=None
# ---------- 2) lobby music on the Stage
mp3=open(MP3,'rb').read(); mm=add(mp3,'mp3')
ST['sounds'].append(dict(name='Victory_Under_Winter_Skies',assetId=mm,dataFormat='mp3',rate=44100,sampleCount=int(177.554208*44100),md5ext=mm+'.mp3'))
g=H('ux_st_',ST['blocks'],ST,{})
menu=g.new('sound_sounds_menu',fields={'SOUND_MENU':['Victory_Under_Winter_Skies',None]},shadow=True)
play=g.new('sound_playuntildone',{'SOUND_MENU':[1,menu]})
cond=g.OR(g.eq(g.v('alok'),1),g.eq(g.v('oscar'),1))
hf=g.hat_flag(); g.chain([hf,g.wait(0.2),g.until(cond,play)])
ha=g.hat_bc('alok'); hb=g.hat_bc('oscar')
for h in(ha,hb): g.chain([h,g.wuntil(g.eq(g.v('LOADING'),0)),g.new('sound_stopallsounds')])
for b in ST['blocks'].values():
    if isinstance(b,dict) and b['opcode'].startswith('event_when') and b['next'] and str(b.get('parent')) in('None',''): pass
for h in(hf,ha,hb): ST['blocks'][h]['topLevel']=True
# ---------- 3) top bar (player / level / money) and mode card as sprites ABOVE the video
bg=Image.open('/tmp/sc/work/lobby2_bg.png').convert('RGB')
def crop(box):
    im=bg.crop(box); b=io.BytesIO(); im.save(b,'PNG',optimize=True); return im,add(b.getvalue(),'png')
def sprite(name,box,cx,cy,hide_on):
    im,m=crop(box); sx=(box[0]+box[2])/2/2-427; sy=240-(box[1]+box[3])/2/2
    c=dict(name=name,bitmapResolution=2,dataFormat='png',assetId=m,md5ext=m+'.png',rotationCenterX=im.width/2,rotationCenterY=im.height/2)
    t=dict(isStage=False,name=name,variables={},lists={},broadcasts={},blocks={},comments={},currentCostume=0,costumes=[c],sounds=[],volume=100,layerOrder=max(q['layerOrder'] for q in pj['targets'])+1,visible=True,x=sx,y=sy,size=100,direction=90,draggable=False,rotationStyle='all around')
    pj['targets'].append(t); gg=H('ux_'+name+'_',t['blocks'],ST,{})
    h=gg.hat_flag(); gg.chain([h,gg.goto(sx,sy),gg.front(),gg.show()])
    for hn in hide_on:
        x=gg.hat_bc(hn); gg.chain([x,gg.hide()])
    for b in t['blocks'].values():
        if b['opcode'].startswith('event_when'): b['topLevel']=True
sprite('lb_top',(0,0,1708,118),0,0,['alok','oscar'])
sprite('lb_mode',(1296,138,1680,248),0,0,['alok','oscar'])
ext_extra={}
with zipfile.ZipFile(DST,'w',zipfile.ZIP_DEFLATED) as zo:
    for it in z0.infolist():
        zo.writestr(it, json.dumps(pj,ensure_ascii=False,separators=(',',':')) if it.filename=='project.json' else z0.read(it.filename))
    for n,d in assets.items(): zo.writestr(n,d)
json.dump(pj,open('/tmp/sc/work/ux_project.json','w'),ensure_ascii=False,separators=(',',':')); print('ok',DST)
