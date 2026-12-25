import json,zipfile,hashlib,copy,os,sys,shutil
from PIL import Image
SRC=sys.argv[1]; OUT=sys.argv[2]; A=sys.argv[3]
D='/tmp/sc/work/chr_proj'; shutil.rmtree(D,ignore_errors=True); os.makedirs(D)
zipfile.ZipFile(SRC).extractall(D)
pj=json.load(open(D+'/project.json'))
T={t['name']:t for t in pj['targets']}
# ---------- images
idle=Image.open(A+'f2803c02-image.png').convert('RGBA'); run=Image.open(A+'da079317-image.png').convert('RGBA')
def cells(im,cols,rows):
    w,h=im.size[0]//cols,im.size[1]//rows
    return [im.crop((c*w,r*h,(c+1)*w,(r+1)*h)) for r in range(rows) for c in range(cols)]
I=cells(idle,4,1); R=cells(run,4,2)
RUN=R[0:4]+R[4:7]          # frames without the corner sparkle
IDL=I[0:3]
def ubox(fr):
    bs=[f.getchannel('A').point(lambda v:255 if v>20 else 0).getbbox() for f in fr]
    return (min(b[0] for b in bs),min(b[1] for b in bs),max(b[2] for b in bs),max(b[3] for b in bs))
def prep(fr,height,pad=2):
    bx=ubox(fr); s=height/(bx[3]-bx[1]); out=[]
    for f in fr:
        c=f.crop(bx); c=c.resize((round(c.width*s),round(c.height*s)),Image.LANCZOS); out.append(c)
    return out
def save(im):
    p=D+'/_t.png'; im.save(p); b=open(p,'rb').read(); m=hashlib.md5(b).hexdigest(); open(f'{D}/{m}.png','wb').write(b); return m
def costume(name,im,res=2):
    m=save(im); return {'assetId':m,'name':name,'bitmapResolution':res,'md5ext':m+'.png','dataFormat':'png','rotationCenterX':im.width/2,'rotationCenterY':im.height*0.6}
IDLE_H=281; K=1.6
pidle=prep(IDL,IDLE_H); prun=prep(RUN,IDLE_H*308/456*K)
def pl_costumes():
    cs=[costume('tank',pidle[0])]+[costume('run%d'%(i+1),f) for i,f in enumerate(prun)]
    return cs
lob=prep(IDL,400)
# ---------- block helpers
cnt=[0]
def nid(p): cnt[0]+=1; return f'{p}{cnt[0]}'
class G:
    def __init__(s,t,p): s.t=t; s.B=t['blocks']; s.p=p; s.vars={}
    def var(s,name,val=0):
        for k,v in list(pj['targets'][0]['variables'].items())+list(s.t['variables'].items()):
            if v[0]==name: s.vars[name]=k; return k
        k=nid(s.p+'var'); s.t['variables'][k]=[name,val]; s.vars[name]=k; return k
    def b(s,op,inputs=None,fields=None,shadow=False,**x):
        i=nid(s.p); d={'opcode':op,'next':None,'parent':None,'inputs':inputs or {},'fields':fields or {},'shadow':shadow,'topLevel':False}; d.update(x); s.B[i]=d; return i
    def num(s,v): return [1,[4,str(v)]]
    def rv(s,name): s.var(name); return [3,[12,name,s.vars[name]],[10,'']]
    def blk(s,i): return [2,i]
    def setv(s,name,val):
        s.var(name); return s.b('data_setvariableto',{'VALUE':val if isinstance(val,list) else [1,[10,str(val)]]},{'VARIABLE':[name,s.vars[name]]})
    def chg(s,name,v): s.var(name); return s.b('data_changevariableby',{'VALUE':s.num(v)},{'VARIABLE':[name,s.vars[name]]})
    def op(s,o,a,c): return s.b('operator_'+o,{'OPERAND1':a,'OPERAND2':c})
    def gt(s,a,v): return s.blk(s.b('operator_gt',{'OPERAND1':a,'OPERAND2':s.num(v)}))
    def lt(s,a,v): return s.blk(s.b('operator_lt',{'OPERAND1':a,'OPERAND2':s.num(v)}))
    def rn(s,i): return [3,i,[4,'0']]
    def sub(s,a,c): return s.rn(s.b('operator_subtract',{'NUM1':a,'NUM2':c}))
    def abs(s,a): return s.rn(s.b('operator_mathop',{'NUM':a},{'OPERATOR':['abs',None]}))
    def add(s,a,c): return s.rn(s.b('operator_add',{'NUM1':a,'NUM2':c}))
    def cos_n(s,reporter):   # switch costume to a number held by reporter
        sh=s.b('looks_costume',{},{'COSTUME':['tank',None]},shadow=True)
        return s.b('looks_switchcostumeto',{'COSTUME':[3,reporter[1] if reporter[0]==3 else reporter,sh]})
    def cos_c(s,n): 
        sh=s.b('looks_costume',{},{'COSTUME':[n,None]},shadow=True)
        return s.b('looks_switchcostumeto',{'COSTUME':[1,sh]})
    def chain(s,ids):
        for a,c in zip(ids,ids[1:]): s.B[a]['next']=c
        return ids[0]
    def if_(s,cond,then,els=None):
        inp={'CONDITION':cond,'SUBSTACK':[2,then]}
        op='control_if'
        if els: inp['SUBSTACK2']=[2,els]; op='control_if_else'
        return s.b(op,inp)
    def forever(s,body): return s.b('control_forever',{'SUBSTACK':[2,body]})
    def wait(s,v): return s.b('control_wait',{'DURATION':s.num(v)})
    def hat(s,op,fields=None):
        i=s.b(op,{},fields or {}); s.B[i]['topLevel']=True; s.B[i]['x']=0; s.B[i]['y']=3000+len(s.B)*3; return i
    def bc_hat(s,name):
        bid=pj['targets'][0]['broadcasts']
        k=[k for k,v in bid.items() if v==name][0]
        return s.hat('event_whenbroadcastreceived',{'BROADCAST_OPTION':[name,k]})
    def flag(s): return s.hat('event_whenflagclicked')
def fixparents(t):
    B=t['blocks']
    for i,b in B.items():
        if isinstance(b,dict):
            if b['next']: B[b['next']]['parent']=i
            for v in b['inputs'].values():
                for x in v[1:]:
                    if isinstance(x,str) and x in B: B[x]['parent']=i
def drop_script(t,hat):
    B=t['blocks']; todo=[hat]
    while todo:
        i=todo.pop(); b=B.pop(i,None)
        if not b: continue
        if b.get('next'): todo.append(b['next'])
        for v in b['inputs'].values():
            for x in v[1:]:
                if isinstance(x,str): todo.append(x)
def clone_tree(B,i,p):
    m={}
    def rec(i):
        n=nid(p); m[i]=n; b=copy.deepcopy(B[i]); B[n]=b; b['next']=None
        for k,v in b['inputs'].items():
            for j,x in enumerate(v):
                if j>0 and isinstance(x,str) and x in B and x not in m.values(): v[j]=rec(x)
        return n
    return rec(i)
# ================= PLAYER =================
P=T['player//player']; g=G(P,'pc')
hats=[k for k,b in P['blocks'].items() if b['opcode']=='event_whenbroadcastreceived' and b['topLevel'] and b['next'] and P['blocks'][b['next']]['opcode']=='control_wait' ]
anim=[]
for h in list(P['blocks']):
    b=P['blocks'].get(h)
    if not b or not b['topLevel']: continue
    s=json.dumps(b)
    # find forever with costume tank2 anywhere in script
    ids=[];i=h
    while i: ids.append(i); i=P['blocks'][i]['next']
    if b['opcode']=='event_whenbroadcastreceived' and any(P['blocks'][x]['opcode']=='control_forever' for x in ids):
        f=[x for x in ids if P['blocks'][x]['opcode']=='control_forever'][0]
        body=P['blocks'][f]['inputs']['SUBSTACK'][1]; ifs=[];j=body
        while j: ifs.append(j); j=P['blocks'][j]['next']
        if len(ifs)==4 and all(P['blocks'][x]['opcode']=='control_if_else' for x in ifs):
            anim.append((h,[P['blocks'][x]['inputs']['CONDITION'][1] for x in ifs],P['blocks'][h]['fields']['BROADCAST_OPTION'][0]))
print('player anim scripts',[(a[0],a[2]) for a in anim])
for h,conds,bcname in anim:
    cs=[clone_tree(P['blocks'],c,'pcc') for c in conds]
    drop_script(P,h)
    g.var('PL_FR',2)
    orr=cs[0]
    for c in cs[1:]: orr=g.b('operator_or',{'OPERAND1':[2,orr],'OPERAND2':[2,c]})
    run_=g.chain([g.cos_n(g.rv('PL_FR')),g.chg('PL_FR',1),g.if_(g.gt(g.rv('PL_FR'),8),g.setv('PL_FR',2)),g.wait(0.07)])
    idle_=g.chain([g.cos_c('tank'),g.setv('PL_FR',2),g.wait(0.04)])
    hh=g.bc_hat(bcname)
    g.chain([hh,g.wait(0),g.b('control_wait_until',{'CONDITION':[2,g.b('operator_equals',{'OPERAND1':g.rv('LOADING'),'OPERAND2':g.num(0)})]}),
        g.setv('PL_FR',2),g.b('motion_setrotationstyle',{},{'STYLE':['left-right',None]}),
        g.forever(g.if_([2,orr],run_,idle_))])
# facing script (flip body toward aim)
for bcname in ('alok','oscar'):
    hh=g.bc_hat(bcname)
    menu=g.b('sensing_of_object_menu',{},{'OBJECT':['điện thoại//aim_target',None]},shadow=True)
    ax=g.b('sensing_of',{'OBJECT':[1,menu]},{'PROPERTY':['x position',None]})
    cond=g.blk(g.b('operator_lt',{'OPERAND1':[3,ax,[10,'']],'OPERAND2':[3,g.b('motion_xposition'),[4,'0']]}))
    left=g.b('motion_pointindirection',{'DIRECTION':g.num(-90)}); right=g.b('motion_pointindirection',{'DIRECTION':g.num(90)})
    g.chain([hh,g.wait(0),g.b('control_wait_until',{'CONDITION':[2,g.b('operator_equals',{'OPERAND1':g.rv('LOADING'),'OPERAND2':g.num(0)})]}),
        g.b('motion_setrotationstyle',{},{'STYLE':['left-right',None]}),g.forever(g.if_(cond,left,right))])
P['costumes']=pl_costumes(); P['currentCostume']=0; P['rotationStyle']='left-right'
# preload loop: stamp all 8 costumes
def bump(t,hatname_ids=None):
    n=0
    for k,b in t['blocks'].items():
        if b['opcode']=='data_setvariableto' and b['fields']['VARIABLE'][0]=='pl_i':
            pass
    return n
def patch_preload(t):
    B=t['blocks']
    for k,b in B.items():
        if b['opcode']=='control_repeat_until':
            c=B.get(b['inputs']['CONDITION'][1]) if 'CONDITION' in b['inputs'] else None
            if c and c['opcode']=='operator_gt':
                o1=c['inputs']['OPERAND1'][1]
                if isinstance(o1,list) and o1[1]=='pl_i': c['inputs']['OPERAND2']=[1,[4,'8']]; print(' preload >8')
        if b['opcode']=='operator_lt':
            o1=b['inputs']['OPERAND1'][1]
            if isinstance(o1,list) and len(o1)>1 and o1[1]=='pl_i': b['inputs']['OPERAND2']=[1,[4,'9']]; print(' preload <9')
patch_preload(P)
# ================= BOT =================
Bt=T['bot//bot']; gb=G(Bt,'bc'); BB=Bt['blocks']
Bt['costumes']=pl_costumes(); Bt['currentCostume']=0
for k,b in BB.items():
    if b['opcode']=='motion_setrotationstyle': b['fields']['STYLE']=['left-right',None]
    if b['opcode']=='looks_setsizeto' and b['inputs']['SIZE'][1][1]=='133.4375': b['inputs']['SIZE'][1][1]='58.71249999999999'; print(' bot size')
Bt['size']=25.086249999999993; Bt['rotationStyle']='left-right'
patch_preload(Bt)
gb.var('BA_LX');gb.var('BA_LY');gb.var('BA_FR',2)
h=gb.hat('control_start_as_clone')
mv=gb.add(gb.abs(gb.sub(gb.rv('BOT_X'),gb.rv('BA_LX'))),gb.abs(gb.sub(gb.rv('BOT_Y'),gb.rv('BA_LY'))))
mv=gb.blk(gb.b('operator_gt',{'OPERAND1':mv,'OPERAND2':gb.num(0.25)}))
run_=gb.chain([gb.cos_n(gb.rv('BA_FR')),gb.chg('BA_FR',1),gb.if_(gb.gt(gb.rv('BA_FR'),8),gb.setv('BA_FR',2))])
idle_=gb.chain([gb.cos_c('tank'),gb.setv('BA_FR',2)])
body=gb.chain([gb.if_(mv,run_,idle_),gb.setv('BA_LX',gb.rv('BOT_X')),gb.setv('BA_LY',gb.rv('BOT_Y')),gb.wait(0.07)])
gb.chain([h,gb.setv('BA_LX',gb.rv('BOT_X')),gb.setv('BA_LY',gb.rv('BOT_Y')),gb.setv('BA_FR',2),gb.forever(body)])
# ================= REMOTE_PLAYER =================
Rm=T['sảnh chờ//REMOTE_PLAYER']; gr=G(Rm,'rc'); RB=Rm['blocks']
Rm['costumes']=pl_costumes(); Rm['currentCostume']=0; Rm['rotationStyle']='left-right'
gr.var('RA_LX');gr.var('RA_FR',2)
h=gr.hat('control_start_as_clone')
dx=gr.sub(gr.rv('RWX'),gr.rv('RA_LX'))
mv=gr.blk(gr.b('operator_gt',{'OPERAND1':gr.abs(gr.sub(gr.rv('RWX'),gr.rv('RA_LX'))),'OPERAND2':gr.num(0.3)}))
face=gr.if_(gr.gt(gr.sub(gr.rv('RWX'),gr.rv('RA_LX')),0),gr.b('motion_pointindirection',{'DIRECTION':gr.num(90)}),gr.b('motion_pointindirection',{'DIRECTION':gr.num(-90)}))
run_=gr.chain([face,gr.cos_n(gr.rv('RA_FR')),gr.chg('RA_FR',1),gr.if_(gr.gt(gr.rv('RA_FR'),8),gr.setv('RA_FR',2))])
idle_=gr.chain([gr.cos_c('tank'),gr.setv('RA_FR',2)])
body=gr.chain([gr.if_(mv,run_,idle_),gr.setv('RA_LX',gr.rv('RWX')),gr.wait(0.07)])
gr.chain([h,gr.setv('RA_LX',gr.rv('RWX')),gr.setv('RA_FR',2),gr.forever(body)])
# ================= LOBBY HERO =================
H=T['sảnh chờ//lb_hero']; gh=G(H,'hc')
H['costumes']=[costume('hero%d'%(i+1),f) for i,f in enumerate(lob)]; H['currentCostume']=0
for c in H['costumes']: c['rotationCenterY']=c['rotationCenterY']
H['size']=50; H['rotationStyle']='all around'
hh=gh.flag(); 
seq=[]
for n in ['hero1','hero2']: seq+= [gh.cos_c(n),gh.wait(0.3)]
gh.chain([hh,gh.forever(gh.chain(seq))])
pj['targets'][0]['variables'][[k for k,v in pj['targets'][0]['variables'].items() if v[0]=='PL_TOTAL'][0]][1]=358
for t in pj['targets']: fixparents(t)
# drop unused assets
used=set()
for t in pj['targets']:
    for c in t['costumes']+t['sounds']: used.add(c['md5ext'])
for f in os.listdir(D):
    if f not in used and f!='project.json' and f!='_t.png' and (f.endswith('.png') or f.endswith('.svg')): pass
os.remove(D+'/_t.png')
json.dump(pj,open(D+'/project.json','w'),ensure_ascii=False)
z=zipfile.ZipFile(OUT,'w',zipfile.ZIP_DEFLATED)
for f in os.listdir(D): z.write(D+'/'+f,f)
z.close(); print('ok',OUT)
