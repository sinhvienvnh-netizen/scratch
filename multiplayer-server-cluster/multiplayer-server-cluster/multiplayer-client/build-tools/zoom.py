import sys; sys.path.insert(0,'/tmp/sc/work21')
from lib21 import *
from PIL import Image,ImageDraw,ImageFont
SRC,OUT=sys.argv[1:3]
P=Proj(SRC,'/tmp/sc/work21/proj_d'); S=P.T; ST=P.stage
ZB=0.88
zid=P.svar('ZOOM',1); 
for k,v in ST['variables'].items():
    if v[0]=='ZOOM_BASE': v[1]=ZB
for v in['SCOPE','SCOPE_ON','SCOPE_GEN','END_PHASE']: P.svar(v,0)
def nb(t,op,inputs=None,fields=None,shadow=False,**x):
    i=P.nid('zz'); d={'opcode':op,'next':None,'parent':None,'inputs':inputs or {},'fields':fields or {},'shadow':shadow,'topLevel':False}; d.update(x); t['blocks'][i]=d; return i
def zrep(t): return nb(t,'data_variable',{},{'VARIABLE':['ZOOM',zid]})
def mulz(t,inp): return [3,nb(t,'operator_multiply',{'NUM1':inp,'NUM2':[3,zrep(t),[4,'1']]}),[4,'0']]
def divz(t,inp): return [3,nb(t,'operator_divide',{'NUM1':inp,'NUM2':[3,zrep(t),[4,'1']]}),[4,'0']]
def names(t,inp):
    B=t['blocks']; out=set()
    def ri(v):
        for x in v[1:]:
            if isinstance(x,str) and x in B: rb(B[x])
            elif isinstance(x,list) and x and x[0] in(12,13): out.add(x[1])
            elif isinstance(x,list): ri(x)
    def rb(b):
        out.add(b['opcode'])
        for f in('VARIABLE','LIST'):
            if f in b['fields']: out.add(b['fields'][f][0])
        for v in b['inputs'].values(): ri(v)
    ri(inp); return out
def blocks(t,op):
    return [b for b in t['blocks'].values() if isinstance(b,dict) and b['opcode']==op]
cnt={}
def bump(k): cnt[k]=cnt.get(k,0)+1
# ---------- G1/G2 steps
STEP={'motion_changexby':'DX','motion_changeyby':'DY','motion_movesteps':'STEPS'}
for nm in ['bot//bot','bot//SÚNG BOT','bot//ĐẠN BOT','còn lại//hitbox_tuong','Vòng bo//loot gun','player//túi cứu thương','player//ĐẠN']:
    t=S[nm]
    for op,k in STEP.items():
        for b in blocks(t,op): b['inputs'][k]=mulz(t,b['inputs'][k]); bump('step')
# ---------- G4 goto
GN={'x','y','BOT_WORLD_X','BOT_WORLD_Y','BO_SCR_X','BO_SCR_Y','spawnX','spawn Y'}
for nm in ['Vòng bo//map','Vòng bo//loot gun','bot//bot','sảnh chờ//REMOTE_PLAYER','bot//SÚNG BOT','Vòng bo//vòng bo map thật','còn lại//hitbox_tuong']:
    t=S[nm]
    for b in blocks(t,'motion_gotoxy'):
        if (names(t,b['inputs']['X'])|names(t,b['inputs']['Y']))&GN:
            b['inputs']['X']=mulz(t,b['inputs']['X']); b['inputs']['Y']=mulz(t,b['inputs']['Y']); bump('goto')
# bot probe: BOT_PX/PY scaled
t=S['bot//bot']
for b in blocks(t,'motion_gotoxy'):
    for k in('X','Y'):
        if 'BOT_PX' in names(t,b['inputs'][k]) or 'BOT_PY' in names(t,b['inputs'][k]):
            # replace each BOT_PX/PY variable reporter reference in subtree
            B=t['blocks']
            def fix(blk):
                for ik,v in blk['inputs'].items():
                    if v[0] in(2,3) and isinstance(v[1],str) and v[1] in B:
                        c=B[v[1]]
                        if c['opcode']=='data_variable' and c['fields']['VARIABLE'][0] in('BOT_PX','BOT_PY'):
                            blk['inputs'][ik]=mulz(t,[3,v[1],[4,'0']]); bump('probe')
                        else: fix(c)
                    elif v[0]==3 and isinstance(v[1],list) and v[1][0]==12 and v[1][1] in('BOT_PX','BOT_PY'):
                        blk['inputs'][ik]=mulz(t,v); bump('probe')
            fix(B[b['inputs'][k][1]]) if isinstance(b['inputs'][k][1],str) else None
# ---------- G5 screen->world readbacks
def is_op(t,inp,op):
    return isinstance(inp[1],str) and t['blocks'].get(inp[1],{}).get('opcode')==op
def fix_pos(t,inp):
    """inp is an input whose subtree has a motion_x/yposition reporter directly: replace it with /ZOOM"""
    B=t['blocks']
    if is_op(t,inp,'motion_xposition') or is_op(t,inp,'motion_yposition'): return divz(t,inp)
    if isinstance(inp[1],str) and inp[1] in B:
        blk=B[inp[1]]
        for k,v in blk['inputs'].items(): blk['inputs'][k]=fix_pos(t,v)
    return inp
for nm in ['bot//bot']:
    t=S[nm]
    for b in blocks(t,'data_setvariableto'):
        if b['fields']['VARIABLE'][0] in('BOT_X','BOT_Y') and ('motion_xposition' in names(t,b['inputs']['VALUE']) or 'motion_yposition' in names(t,b['inputs']['VALUE'])):
            b['inputs']['VALUE']=fix_pos(t,b['inputs']['VALUE']); bump('rb')
    for b in blocks(t,'data_replaceitemoflist'):
        if b['fields']['LIST'][0] in('BOT_WORLD_X','BOT_WORLD_Y') and ('motion_xposition' in names(t,b['inputs']['ITEM']) or 'motion_yposition' in names(t,b['inputs']['ITEM'])):
            b['inputs']['ITEM']=fix_pos(t,b['inputs']['ITEM']); bump('rb')
t=S['còn lại//hitbox_tuong']
for b in blocks(t,'data_setvariableto'):
    if b['fields']['VARIABLE'][0] in('x','y') and ('motion_xposition' in names(t,b['inputs']['VALUE']) or 'motion_yposition' in names(t,b['inputs']['VALUE'])):
        b['inputs']['VALUE']=fix_pos(t,b['inputs']['VALUE']); bump('hbrb')
# hitbox forever: resync at start of each loop
for b in blocks(t,'control_forever'):
    first=b['inputs']['SUBSTACK'][1]
    xv=nb(t,'data_variable',{},{'VARIABLE':['x',P.svar('x')]}); yv=nb(t,'data_variable',{},{'VARIABLE':['y',P.svar('y')]})
    gt=nb(t,'motion_gotoxy',{'X':mulz(t,[3,xv,[4,'0']]),'Y':mulz(t,[3,yv,[4,'0']])})
    t['blocks'][gt]['next']=first; b['inputs']['SUBSTACK']=[2,gt]; bump('resync')
# net: fire X/Y, bot fire
for nm in ['sảnh chờ//NetworkManager','bot//ĐẠN BOT']:
    t=S[nm]
    for b in blocks(t,'ffnet_sendFire')+blocks(t,'ffnet_sendBotFire'):
        for k in('X','Y'):
            inp=b['inputs'][k]
            if isinstance(inp[1],str) and t['blocks'][inp[1]]['opcode']=='operator_subtract':
                sb=t['blocks'][inp[1]]; sb['inputs']['NUM1']=divz(t,sb['inputs']['NUM1']); bump('netfire')
    for b in blocks(t,'data_setvariableto'):
        if b['fields']['VARIABLE'][0] in('BOT BẮN X','BOT BẮN Y') and (names(t,b['inputs']['VALUE'])&{'x','y'}):
            b['inputs']['VALUE']=mulz(t,b['inputs']['VALUE']); bump('netrecv')
# ---------- G6 thresholds
TH={453.6875,300.0,533.75}
for nm in['bot//bot','bot//SÚNG BOT','Vòng bo//vòng bo map thật','Vòng bo//loot gun']:
    t=S[nm]
    for b in list(t['blocks'].values()):
        if isinstance(b,dict) and b['opcode'] in('operator_gt','operator_lt','operator_add'):
            for k,v in list(b['inputs'].items()):
                if v[0]==1 and isinstance(v[1],list) and v[1][0]==4:
                    try: f=abs(float(v[1][1]))
                    except: continue
                    if any(abs(f-a)<1e-6 for a in TH): b['inputs'][k]=divz(t,v); bump('thr')
# bo map thật size expr
t=S['Vòng bo//vòng bo map thật']
for b in blocks(t,'looks_setsizeto'):
    if is_op(t,b['inputs']['SIZE'],'operator_multiply'): b['inputs']['SIZE']=mulz(t,b['inputs']['SIZE']); bump('bosize')
# lock: screen position scaled
t=S['điện thoại//lock_btn']
for b in blocks(t,'data_setvariableto'):
    if b['fields']['VARIABLE'][0] in('LOCK_SX','LOCK_SY'): b['inputs']['VALUE']=mulz(t,b['inputs']['VALUE']); bump('lock')
# ---------- G3 sizes
def size_script(t,base,clone):
    for hatop in (['event_whenflagclicked']+(['control_start_as_clone'] if clone else [])):
        h=nb(t,hatop); t['blocks'][h].update(topLevel=True,x=900,y=len(t['blocks'])*3)
        m=nb(t,'operator_multiply',{'NUM1':[1,[4,repr(base)]],'NUM2':[3,zrep(t),[4,'1']]})
        s=nb(t,'looks_setsizeto',{'SIZE':[3,m,[4,'100']]})
        f=nb(t,'control_forever',{'SUBSTACK':[2,s]})
        t['blocks'][h]['next']=f; bump('sizescript')
for nm,base,cl in [('Vòng bo//map',854.0,0),('còn lại//hitbox_tuong',1067.5,0),('player//player',37.0,0),('player//súng',28.0,0),
    ('bot//SÚNG BOT',27.0,1),('bot//bot',37.0,1),('Vòng bo//loot gun',19.74875,1),('player//túi cứu thương',53.375,0),
    ('player//ĐẠN',43.54178503308086,1),('bot//ĐẠN BOT',53.375,1),('sảnh chờ//REMOTE_PLAYER',37.0,1)]:
    size_script(S[nm],base,cl)
# ---------- end_banner: END_PHASE flag
t=S['còn lại//end_banner']
for b in list(t['blocks'].values()):
    if isinstance(b,dict) and b['topLevel'] and b['opcode'] in('event_whenflagclicked','event_whenbroadcastreceived'):
        if b['opcode']=='event_whenbroadcastreceived' and b['fields']['BROADCAST_OPTION'][0]=='end_stats_show' and b['next'] and t['blocks'][b['next']]['opcode']!='looks_switchcostumeto': continue
        v=1 if b['opcode']=='event_whenbroadcastreceived' else 0
        e=nb(t,'data_setvariableto',{'VALUE':[1,[4,str(v)]]},{'VARIABLE':['END_PHASE',P.svar('END_PHASE')]})
        t['blocks'][e]['next']=b['next']; b['next']=e; bump('endphase')
# ---------- new sprites: scope pickup + scope button
def icon(lv,on=None,W=128):
    im=Image.new('RGBA',(W,W),(0,0,0,0)); d=ImageDraw.Draw(im)
    if on is None: fill=(230,180,40,255)
    else: fill=(60,200,90,255) if on else (25,28,38,235)
    d.ellipse((5,5,W-5,W-5),fill=fill if on is not None else (20,24,34,235),outline=(255,255,255,255),width=6)
    c=W//2
    col=(255,215,70,255) if on is None else (255,255,255,255)
    d.ellipse((c-30,c-30,c+30,c+30),outline=col,width=6)
    for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): d.line((c+dx*18,c+dy*18,c+dx*46,c+dy*46),fill=col,width=6)
    try: f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',26)
    except Exception: f=ImageFont.load_default()
    d.text((c,W-24),f'{lv*2}x',fill=col,font=f,anchor='mm'); return im
PK=P.new_sprite('còn lại//scope_pick',[P.costume(f's{i}',icon(i)) for i in(1,2,3)],0,0,40)
BT=P.new_sprite('điện thoại//scope_btn',[P.costume(f'off{i}',icon(i,False)) for i in(1,2,3)]+[P.costume(f'on{i}',icon(i,True)) for i in(1,2,3)],190,-165,50)
g=G(P,PK,'sp')
for v in['SC_WX','SC_WY','SC_LV','SC_GEN','SC_N']: g.lvar(v)
sv=lambda n:('var',n)
spawn=g.chain([g.setv('SCOPE_GEN',('+',sv('SCOPE_GEN'),1)),g.setv('SCOPE',0),g.setv('SCOPE_ON',0),g.setv('END_PHASE',0),g.setv('SC_N',0),
  g.b('control_repeat',{'TIMES':g.n(8),'SUBSTACK':[2,g.chain([g.chg('SC_N',1),
     g.setv('SC_LV',1),g.if_(('>',sv('SC_N'),4),g.setv('SC_LV',2)),g.if_(('>',sv('SC_N'),7),g.setv('SC_LV',3)),
     g.setv('SC_GEN',sv('SCOPE_GEN')),
     g.setv('SC_WX',('+',('item','NHÀ X',('raw',g.b('operator_random',{'FROM':g.n(1),'TO':g.n(('raw',g.b('data_lengthoflist',{},{'LIST':g.lst('NHÀ X')})))}))),0)),
     ])]})]) if False else None
# build spawn with explicit random-index var
g.lvar('SC_I')
rnd=lambda a,b_:('raw',g.b('operator_random',{'FROM':g.n(a),'TO':g.n(b_)}))
body=g.chain([g.chg('SC_N',1),
  g.setv('SC_LV',1),g.if_(('>',sv('SC_N'),4),g.setv('SC_LV',2)),g.if_(('>',sv('SC_N'),7),g.setv('SC_LV',3)),
  g.setv('SC_GEN',sv('SCOPE_GEN')),
  g.setv('SC_I',rnd(1,('len','NHÀ X'))),
  g.setv('SC_WX',('+',('item','NHÀ X',sv('SC_I')),rnd(-70,70))),
  g.setv('SC_WY',('+',('item','NHÀ Y',sv('SC_I')),rnd(-70,70))),
  g.b('control_create_clone_of',{'CLONE_OPTION':[1,g.b('control_create_clone_of_menu',{},{'CLONE_OPTION':['_myself_',None]},shadow=True)]})])
rep=g.b('control_repeat',{'TIMES':g.n(8),'SUBSTACK':[2,body]})
spawn=g.chain([g.setv('SCOPE_GEN',('+',sv('SCOPE_GEN'),1)),g.setv('SCOPE',0),g.setv('SCOPE_ON',0),g.setv('END_PHASE',0),g.setv('SC_N',0),rep])
for bc in('alok','oscar'):
    g.chain([g.hat_bc(bc),g.wait(0),g.wait_until(('=',sv('LOADING'),0)),spawn if bc=='alok' else None])
# oscar needs its own copy of spawn: rebuild
def build_spawn():
    body=g.chain([g.chg('SC_N',1),
      g.setv('SC_LV',1),g.if_(('>',sv('SC_N'),4),g.setv('SC_LV',2)),g.if_(('>',sv('SC_N'),7),g.setv('SC_LV',3)),
      g.setv('SC_GEN',sv('SCOPE_GEN')),g.setv('SC_I',rnd(1,('len','NHÀ X'))),
      g.setv('SC_WX',('+',('item','NHÀ X',sv('SC_I')),rnd(-70,70))),g.setv('SC_WY',('+',('item','NHÀ Y',sv('SC_I')),rnd(-70,70))),
      g.b('control_create_clone_of',{'CLONE_OPTION':[1,g.b('control_create_clone_of_menu',{},{'CLONE_OPTION':['_myself_',None]},shadow=True)]})])
    rep=g.b('control_repeat',{'TIMES':g.n(8),'SUBSTACK':[2,body]})
    return g.chain([g.setv('SCOPE_GEN',('+',sv('SCOPE_GEN'),1)),g.setv('SCOPE',0),g.setv('SCOPE_ON',0),g.setv('END_PHASE',0),g.setv('SC_N',0),rep])
# remove the two half-built hats from above and rebuild cleanly
for k in [k for k,b in list(PK['blocks'].items())]: del PK['blocks'][k]
g=G(P,PK,'sq')
for v in['SC_WX','SC_WY','SC_LV','SC_GEN','SC_N','SC_I']: g.lvar(v)
for bc in('alok','oscar'):
    g.chain([g.hat_bc(bc),g.wait(0),g.wait_until(('=',sv('LOADING'),0)),build_spawn()])
# flag: hide, constants, zoom tween
tween=g.chain([
  g.if_(('=',sv('END_PHASE'),0),g.setv('ZOOM',('+',sv('ZOOM'),('*',('-',('*',sv('ZOOM_BASE'),('-',1,('*',0.15,('*',sv('SCOPE'),sv('SCOPE_ON'))))),sv('ZOOM')),0.15)))),
  g.wait(0.02)])
g.chain([g.hat_flag(),g.hide(),g.setv('ZOOM_BASE',ZB),g.setv('ZOOM',ZB),g.setv('SCOPE',0),g.setv('SCOPE_ON',0),g.setv('END_PHASE',0),g.forever(tween)])
# clone
dxs=('+',sv('SC_WX'),sv('x')); dys=('+',sv('SC_WY'),sv('y'))
near=('<',('sqrt',('+',('*',dxs,dxs),('*',dys,dys))),32)
pick=g.if_(('and',('and',near,('>',sv('SC_LV'),sv('SCOPE'))),('=',sv('END_PHASE'),0)),g.chain([g.setv('SCOPE',sv('SC_LV')),g.b('control_delete_this_clone')]))
cl=g.chain([g.hat('control_start_as_clone'),
  g.if_(('=',sv('SC_LV'),1),g.costume('s1')),g.if_(('=',sv('SC_LV'),2),g.costume('s2')),g.if_(('=',sv('SC_LV'),3),g.costume('s3')),
  g.show(),
  g.forever(g.chain([
    g.if_(('not',('=',sv('SC_GEN'),sv('SCOPE_GEN'))),g.b('control_delete_this_clone')),
    g.setsize(('*',40,sv('ZOOM'))),
    g.goto(('*',dxs,sv('ZOOM')),('*',dys,sv('ZOOM'))),
    pick]))])
# scope button
gb=G(P,BT,'sb')
for v in['SB_PREV','SB_TAP']: gb.lvar(v)
bx=('xpos',); by=('ypos',)
nearb=('<',('sqrt',('+',('*',('-',('mx',),bx),('-',('mx',),bx)),('*',('-',('my',),by),('-',('my',),by)))),32)
def costs():
    ch=[]
    for lv in(1,2,3):
        ch.append(gb.if_(('=',sv('SCOPE'),lv),gb.if_(('=',sv('SCOPE_ON'),1),gb.costume(f'on{lv}'),gb.costume(f'off{lv}'))))
    return gb.chain(ch)
loopb=gb.chain([gb.if_(('and',('mdown',),nearb),gb.setv('SB_TAP',1),gb.setv('SB_TAP',0)),
  gb.if_(('and',('=',sv('SB_TAP'),1),('=',sv('SB_PREV'),0)),gb.setv('SCOPE_ON',('-',1,sv('SCOPE_ON')))),
  gb.setv('SB_PREV',sv('SB_TAP')),costs()])
playing=('and',('and',('=',sv('PLAYING'),1),('=',sv('TRẬN KẾT THÚC'),0)),('and',('=',sv('END_PHASE'),0),('>',sv('SCOPE'),0)))
gb.chain([gb.hat_flag(),gb.hide(),gb.forever(gb.if_(playing,gb.chain([gb.show(),gb.front(),loopb]),gb.chain([gb.hide(),gb.setv('SB_PREV',0),gb.setv('SB_TAP',0),gb.if_(('=',sv('SCOPE'),0),gb.setv('SCOPE_ON',0))])))])
P.finish(OUT); print(cnt)
