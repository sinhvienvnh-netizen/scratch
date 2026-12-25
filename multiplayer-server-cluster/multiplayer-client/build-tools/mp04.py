import json,zipfile,sys,hashlib,base64
S='/tmp/claude-0/-home-claude/04aeabb1-f4f3-5178-9bb6-1796ddc34562/scratchpad/'
sys.path.insert(0,S+'scripts')
from dsl31 import *
SRC='/mnt/user-data/outputs/FREE_FIRE_BOT_PHASE_8.sb3'
OUT=sys.argv[1]
ZIPSRC=SRC
EXT=open('/mnt/user-data/outputs/multiplayer-client/ffbot-network-extension.js','rb').read()
zin=zipfile.ZipFile(SRC); pj=json.loads(zin.read('project.json'))
ST=[t for t in pj['targets'] if t['isStage']][0]
ST['broadcasts']['mp_bc_spawn']='net_remote_spawn'
ST['broadcasts']['mp_bc_mhide']='net_menu_hide'
ST['broadcasts']['mp_bc_bothit']='net_bot_hit'
for _n in ['NET_ON','NET_GUEST','NET_RELAY','NET_HOSTM','NET_HIT_I','NET_HIT_D']: ST['variables']['mp3_v_'+_n]=[_n,0]
for _n in ['BOT_ALIVE','BOT_NET_GUN','BOT_NET_DIR']: ST['lists']['mp3_l_'+_n]=[_n,[]]
assert not any(t['name']=='NetworkManager' for t in pj['targets'])
ST['broadcasts']['mp_bc_nodiff']='difficulty_removed'
for _sp,_h in (('Button3','O['),('Button6','Pp'),('Button4','PG'),('Button7','PX')):
    _t=[t for t in pj['targets'] if t['name']==_sp][0]; _t['blocks'][_h]['fields']['BROADCAST_OPTION']=['difficulty_removed','mp_bc_nodiff']
# ---- costumes (SVG) ----
def svg_chip():
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="110" height="34" viewBox="0 0 110 34"><rect x="1" y="1" width="108" height="32" rx="10" fill="#1b5e20" stroke="#69f0ae" stroke-width="2"/>'
            '<circle cx="18" cy="17" r="5" fill="#69f0ae"/><text x="62" y="23" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#ffffff" text-anchor="middle">ONLINE</text></svg>')
BT=[('KẾT NỐI',120),('TẠO PHÒNG',80),('VÀO PHÒNG',40),('SẴN SÀNG',0),('BẮT ĐẦU (CHỦ PHÒNG)',-40),('RỜI PHÒNG',-80),('NGẮT KẾT NỐI',-120)]
def svg_panel():
    s='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="340" viewBox="0 0 600 340">'
    s+='<rect x="2" y="2" width="596" height="336" rx="18" fill="#0d1b12" fill-opacity="0.96" stroke="#69f0ae" stroke-width="3"/>'
    s+='<text x="20" y="34" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#69f0ae">PHÒNG CHỜ ONLINE</text>'
    s+='<rect x="18" y="52" width="320" height="270" rx="10" fill="#000" fill-opacity="0.35" stroke="#2e7d32" stroke-width="2"/>'
    for t,y in BT:
        cy=170-y
        s+=f'<rect x="415" y="{cy-17}" width="150" height="34" rx="9" fill="#1b5e20" stroke="#69f0ae" stroke-width="2"/><text x="490" y="{cy+6}" font-family="Arial, sans-serif" font-size="15" font-weight="bold" fill="#fff" text-anchor="middle">{t}</text>'
    s+='<rect x="555" y="15" width="30" height="30" rx="7" fill="#b71c1c" stroke="#ff8a80" stroke-width="2"/><text x="570" y="37" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#fff" text-anchor="middle">X</text></svg>'
    return s
assets={}
def asset(name,svg,w,h):
    b=svg.encode(); md=hashlib.md5(b).hexdigest(); assets[md+'.svg']=b
    return dict(name=name,bitmapResolution=1,dataFormat='svg',assetId=md,md5ext=md+'.svg',rotationCenterX=w/2,rotationCenterY=h/2)
costumes=[asset('chip',svg_chip(),110,34),asset('panel',svg_panel(),600,340)]
# ---- target ----
LV={n:'mp_v_'+n for n in ['NET_OPEN','NET_CLK','NET_SEQ','NET_URL','NET_I','NET_MATCH','NET_MSEQ','NET_PF','NET_N','NET_BI']}
variables={LV[n]:[n,d] for n,d in [('NET_OPEN',0),('NET_CLK',0),('NET_SEQ',-1),('NET_URL','wss://tubrowarp-1.onrender.com'),('NET_I',0),('NET_MATCH',0),('NET_MSEQ',0),('NET_PF',0),('NET_N',0),('NET_BI',0)]}
LIST_ID='mp_l_NET_LOBBY'; ST['lists'][LIST_ID]=['NET_LOBBY',[]]
B={}
tgt=dict(isStage=False,name='NetworkManager',variables=variables,lists={},broadcasts={},blocks=B,comments={},currentCostume=0,costumes=costumes,sounds=[],
         volume=100,layerOrder=max(t.get('layerOrder',0) for t in pj['targets'])+1,visible=False,x=-372,y=205,size=100,direction=90,draggable=False,rotationStyle='all around')
pj['targets'].append(tgt)
g=H('mp1_',B,ST,locs=LV)
def E(op,**a): return g.new('ffnet_'+op,{k:g.c(v) for k,v in a.items()})
def ER(op,**a): return g.R(g.new('ffnet_'+op,{k:g.c(v) for k,v in a.items()}))
def EB(op,**a): return [2,g.new('ffnet_'+op,{k:g.c(v) for k,v in a.items()})]
def ask(q): return g.new('sensing_askandwait',{'QUESTION':g.c(q)})
def ans(): return g.R(g.new('sensing_answer'))
def inrect(cx,cy,hw,hh):
    return g.andl(g.gt(g.mx(),cx-hw),g.lt(g.mx(),cx+hw),g.gt(g.my(),cy-hh),g.lt(g.my(),cy+hh))
def showl(on=True): return g.new('data_showlist' if on else 'data_hidelist',fields={'LIST':g.LF('NET_LOBBY')})
# refresh procedure
def lst(*xs): return g.addl('NET_LOBBY',g.join(*xs))
refresh=g.proc_def('net_refresh',[
  g.delall('NET_LOBBY'),
  lst('Trạng thái: ',ER('getStatus')),
  lst('Phòng: ',ER('getRoomCode')),
  lst('Người chơi: ',ER('getPlayerCount'),' / 40'),
  g.IF(g.NOT(g.eq(ER('getLastError'),'')),lst('Lỗi: ',ER('getLastError'))),
  lst('Mẹo: mỗi người 1 cửa sổ riêng, không để tab bị ẩn'),
  g.set('NET_I',0),
  g.repeat(ER('getPlayerCount'),g.chg('NET_I',1),
     g.IFE(EB('getPlayerIsHost',I=g.v('NET_I')),
        lst(g.v('NET_I'),'. ',ER('getPlayerName',I=g.v('NET_I')),'  [',ER('getPlayerState',I=g.v('NET_I')),'] (chủ phòng)'),
        lst(g.v('NET_I'),'. ',ER('getPlayerName',I=g.v('NET_I')),'  [',ER('getPlayerState',I=g.v('NET_I')),']')))
],y=900)
def click_chip(): return g.IF(inrect(-372,205,55,17),g.set('NET_OPEN',1),g.call('net_refresh'))
def panel_clicks():
    bx=190
    return [
      g.IF(inrect(bx,120,75,17),g.IF(g.eq(ER('getStatus'),'DISCONNECTED'),
            ask('Địa chỉ server (để trống = '+'mặc định)'),g.IF(g.NOT(g.eq(ans(),'')),g.set('NET_URL',ans())),
            ask('Tên hiển thị của bạn (tối đa 20 ký tự):'),
            E('connect',URL=g.v('NET_URL'),NAME=ans(),AVATAR=0))),
      g.IF(inrect(bx,80,75,17),g.IF(g.eq(ER('getStatus'),'ONLINE'),E('createRoom'))),
      g.IF(inrect(bx,40,75,17),g.IF(g.eq(ER('getStatus'),'ONLINE'),ask('Nhập mã phòng:'),E('joinRoom',CODE=ans()))),
      g.IF(inrect(bx,0,75,17),g.IF(g.NOT(g.eq(ER('getRoomCode'),'')),E('setReady',READY=g.NOT(EB('getPlayerReady',I=ER('getMyIndex')))))),
      g.IF(inrect(bx,-40,75,17),g.IF(EB('isHost'),E('startGame'))),
      g.IF(inrect(bx,-80,75,17),E('leaveRoom')),
      g.IF(inrect(bx,-120,75,17),E('disconnect')),
      g.IF(inrect(270,140,15,15),g.set('NET_OPEN',0),showl(False)),
    ]
def ui_loop():
    return g.forever(
      g.IFE(g.OR(g.eq(g.v('INV_HUD'),1),g.eq(g.v('LOADING'),1)),
         [g.hide(),g.set('NET_OPEN',0),showl(False)],
         [g.IFE(g.eq(g.v('NET_OPEN'),0),
             [g.costume('chip'),g.goto(-372,205),g.show(),g.front(),showl(False)],
             [g.costume('panel'),g.goto(0,0),g.show(),g.front(),showl(True)])]),
      g.IFE(g.mdown(),
         g.IF(g.eq(g.v('NET_CLK'),0),g.set('NET_CLK',1),
              g.IFE(g.eq(g.v('NET_OPEN'),0),
                    g.IF(g.eq(g.v('INV_HUD'),0),g.IF(g.eq(g.v('LOADING'),0),click_chip())),
                    panel_clicks())),
         g.set('NET_CLK',0)),
      g.IF(g.NOT(g.eq(ER('getEventSeq'),g.v('NET_SEQ'))),g.set('NET_SEQ',ER('getEventSeq')),g.call('net_refresh')))
g.script(g.hat_flag(),[g.hide(),g.set('NET_OPEN',0),g.set('NET_CLK',0),g.set('NET_SEQ',-1),showl(False),g.call('net_refresh'),ui_loop()],y=0)

def sof(prop,obj):
    m=g.new('sensing_of_object_menu',fields={'OBJECT':[obj,None]},shadow=True)
    return g.R(g.new('sensing_of',{'OBJECT':[1,m]},{'PROPERTY':[prop,None]}))
def pl(): return g.eq(ER('getMatchState'),'PLAYING')
def start_match():
    dif=lambda: g.eq(g.v('ĐỘ KHÓ ZOMBIE'),'')
    return [g.set('NET_MATCH',1),g.set('NET_ON',1),g.set('NET_RELAY',0),g.set('NET_GUEST',0),g.set('NET_HOSTM',0),g.IFE(g.AND(EB('isHost'),g.NOT(EB('isServerBots'))),g.set('NET_HOSTM',1),g.set('NET_GUEST',1)),g.set('NET_OPEN',0),showl(False),
      g.IF(g.eq(g.v('ĐỘ KHÓ ZOMBIE'),''),g.set('ĐỘ KHÓ ZOMBIE','dễ')),
      g.bc('play'),g.wait(0.1),g.bc('ẩn độ khó'),g.wait(0.1),g.bc('net_menu_hide'),g.bc('alok'),
      g.IFE(g.eq(g.v('ĐỘ KHÓ ZOMBIE'),'dễ'),g.bc('dễ'),
        g.IFE(g.eq(g.v('ĐỘ KHÓ ZOMBIE'),'khó'),g.bc('khó'),g.bc('Trung Bình '))),
      g.bc('net_remote_spawn')]
def in_match():
    return [
      E('sendPos',X=g.sub(0,g.v('x')),Y=g.sub(0,g.v('y')),DIR=sof('direction','súng'),GUN=g.v('súng đang cầm'),HP=g.v('máu')),
      g.IFE(g.eq(g.v('đang bắn'),1),
         g.IF(g.eq(g.v('NET_PF'),0),g.set('NET_PF',1),
              E('sendFire',X=g.sub(sof('x position','súng'),g.v('x')),Y=g.sub(sof('y position','súng'),g.v('y')),
                DIR=sof('direction','súng'),GUN=g.v('súng đang cầm'),DMG=g.v('DAMAGE'))),
         g.set('NET_PF',0)),
      g.set('NET_N',0),
      g.until(g.OR(g.eq(ER('lootPending'),0),g.gt(g.v('NET_N'),20)),E('popLoot'),g.rep('LOOT_STATE',ER('lootIndex'),0),g.chg('NET_N',1)),
      E('sendZone',X=g.v('BO_TAM_X'),Y=g.v('BO_TAM_Y'),R=g.v('BO_BAN_KINH_HIEN_TAI')),
      g.set('NET_N',0),
      g.until(g.OR(g.eq(ER('firedPending'),0),g.gt(g.v('NET_N'),9)),
         E('popFired'),
         g.set('BOT BẮN X',g.add(ER('firedX'),g.v('x'))),g.set('BOT BẮN Y',g.add(ER('firedY'),g.v('y'))),
         g.set('BOT_FIRE_DIR',ER('firedDir')),g.set('BOT_FIRE_DMG',ER('firedDmg')),
         g.set('NET_RELAY',1),g.bcw('bot_bắn'),g.set('NET_RELAY',0),g.chg('NET_N',1)),
      g.IF(g.eq(g.v('NET_HOSTM'),1),
         g.call('net_bots_push'),E('flushBots'),g.set('NET_N',0),
         g.until(g.OR(g.eq(ER('botHitPending'),0),g.gt(g.v('NET_N'),9)),
            E('popBotHit'),g.set('NET_HIT_I',ER('hitBotIndex')),g.set('NET_HIT_D',ER('hitBotDmg')),g.bc('net_bot_hit'),g.chg('NET_N',1))),
      g.IF(g.gt(ER('botKillsPending'),0),g.chg('KILL',ER('botKillsPending')),g.chg('Điểm',g.mul(ER('botKillsPending'),10)),E('clearBotKills')),
      g.IF(g.eq(g.v('NET_GUEST'),1),g.IF(g.gt(ER('getBotsAlive'),0),g.set('BOT CÒN LẠI',ER('getBotsAlive'))))]
def match_loop():
    return g.forever(
      g.IF(g.NOT(g.eq(ER('getMatchSeq'),g.v('NET_MSEQ'))),g.set('NET_MSEQ',ER('getMatchSeq')),
           g.IF(pl(),*start_match())),
      g.IF(g.eq(g.v('NET_MATCH'),1),
         g.IFE(pl(),
            g.IF(g.eq(g.v('INV_HUD'),1),g.IF(g.gt(g.v('máu'),0),*in_match())),
            [g.set('NET_MATCH',0),g.set('NET_ON',0),g.set('NET_GUEST',0),g.set('NET_HOSTM',0),g.IF(EB('iWon'),g.set('BOT CÒN LẠI',0))])))
g.proc_def('net_bots_push',[g.set('NET_BI',0),g.repeat(40,g.chg('NET_BI',1),
   E('sendBotState',I=g.v('NET_BI'),X=g.sub(g.item('BOT_WORLD_X',g.v('NET_BI')),g.v('x')),Y=g.sub(g.item('BOT_WORLD_Y',g.v('NET_BI')),g.v('y')),
     DIR=g.item('BOT_NET_DIR',g.v('NET_BI')),GUN=g.item('BOT_NET_GUN',g.v('NET_BI')),ALIVE=g.item('BOT_ALIVE',g.v('NET_BI'))))],y=1800)
g.script(g.hat_flag(),[E('wakeServer',URL=g.v('NET_URL')),g.set('NET_MATCH',0),g.set('NET_ON',0),g.set('NET_GUEST',0),g.set('NET_HOSTM',0),g.set('NET_RELAY',0),g.set('NET_PF',0),g.set('NET_MSEQ',ER('getMatchSeq')),match_loop()],y=1200)
died=g.hat_bc('game over')
g.script(died,[g.IF(g.eq(g.v('NET_MATCH'),1),E('sendDied'))],y=1500)
g.fix()
# ---- REMOTE_PLAYER sprite ----
PL=[t for t in pj['targets'] if t['name']=='player'][0]
pc=[c for c in PL['costumes'] if c['name']=='tank'][0]
RV={n:'mp_r_'+n for n in ['MY_I','RWX','RWY','RSEEN','RK']}
RB={}
rt=dict(isStage=False,name='REMOTE_PLAYER',variables={RV[n]:[n,0] for n in RV},lists={},broadcasts={},blocks=RB,comments={},currentCostume=0,
        costumes=[dict(pc)],sounds=[],volume=100,layerOrder=tgt['layerOrder']+1,visible=False,x=0,y=0,size=PL['size'],direction=90,draggable=False,rotationStyle="don't rotate")
pj['targets'].append(rt)
r=H('mp2_',RB,ST,locs=RV)
def RE(op,**a): return r.R(r.new('ffnet_'+op,{k:r.c(v) for k,v in a.items()}))
def REB(op,**a): return [2,r.new('ffnet_'+op,{k:r.c(v) for k,v in a.items()})]
def clone_me():
    m=r.new('control_create_clone_of_menu',fields={'CLONE_OPTION':['_myself_',None]},shadow=True)
    return r.new('control_create_clone_of',{'CLONE_OPTION':[1,m]})
r.script(r.hat_flag(),[r.hide(),r.set('RK',0)],y=0)
r.script(r.hat_bc('net_remote_spawn'),[r.set('RK',0),
    r.repeat(RE('getRemoteCount'),r.chg('RK',1),r.set('MY_I',r.v('RK')),clone_me())],y=200)
cl=r.new('control_start_as_clone')
fx=lambda: r.new('looks_seteffectto',{'VALUE':r.c(60)},{'EFFECT':['COLOR',None]})
r.script(cl,[r.set('RSEEN',0),fx(),r.forever(
    r.IF(r.NOT(r.eq(RE('getMatchState'),'PLAYING')),r.delclone()),
    r.IFE(r.andl(REB('getRemoteAlive',I=r.v('MY_I')),REB('getRemoteSeen',I=r.v('MY_I'))),
       [r.IFE(r.eq(r.v('RSEEN'),0),
            [r.set('RWX',RE('getRemoteX',I=r.v('MY_I'))),r.set('RWY',RE('getRemoteY',I=r.v('MY_I'))),r.set('RSEEN',1)],
            [r.set('RWX',r.add(r.v('RWX'),r.mul(r.sub(RE('getRemoteX',I=r.v('MY_I')),r.v('RWX')),0.35))),
             r.set('RWY',r.add(r.v('RWY'),r.mul(r.sub(RE('getRemoteY',I=r.v('MY_I')),r.v('RWY')),0.35)))]),
        r.goto(r.add(r.v('RWX'),r.v('x')),r.add(r.v('RWY'),r.v('y'))),r.show()],
       r.hide()))],y=400)
r.fix()
for _n,_p in [('Button2','mh1_'),('alok','mh2_'),('oscar','mh3_')]:
    _t=[t for t in pj['targets'] if t['name']==_n][0]; _g=H(_p,_t['blocks'],ST)
    _g.script(_g.hat_bc('net_menu_hide'),[_g.hide()],y=3000); _g.fix()

# ======== MP-03 patches on game sprites ========
def tgt_of(n): return [t for t in pj['targets'] if t['name']==n][0]
def splice_after(Bk,bid,first,last):
    nxt=Bk[bid]['next']; Bk[bid]['next']=first; Bk[first]['parent']=bid; Bk[last]['next']=nxt
    if nxt: Bk[nxt]['parent']=last
Z=tgt_of('zombie'); ZB=Z['blocks']; ZL={v[0]:k for k,v in Z['variables'].items()}
zg=H('mz_',ZB,ST,locs=ZL)
def ZE(op,**a): return zg.new('ffnet_'+op,{k:zg.c(v) for k,v in a.items()})
def ZR(op,**a): return zg.R(zg.new('ffnet_'+op,{k:zg.c(v) for k,v in a.items()}))
def ZB_(op,**a): return [2,zg.new('ffnet_'+op,{k:zg.c(v) for k,v in a.items()})]
MI=lambda: zg.v('MY_INDEX')
# (d) list init for the 3 new lists
ids=[zg.addl('BOT_ALIVE',1),zg.addl('BOT_NET_GUN',0),zg.addl('BOT_NET_DIR',0)]; zg.chain(ids); splice_after(ZB,'q(',ids[0],ids[-1])
ids=[zg.delall('BOT_ALIVE'),zg.delall('BOT_NET_GUN'),zg.delall('BOT_NET_DIR')]; zg.chain(ids); splice_after(ZB,'MY',ids[0],ids[-1])
# alive=0 at death (inside the BOT_DEAD=1 branch)
a0=zg.rep('BOT_ALIVE',MI(),0); splice_after(ZB,'z32g1_r',a0,a0)
# (e) per-frame export of gun id + direction for the host
ids=[zg.rep('BOT_NET_GUN',MI(),zg.v('CÓ SÚNG')),zg.rep('BOT_NET_DIR',MI(),zg.dirr())]; zg.chain(ids); splice_after(ZB,'N%',ids[0],ids[-1])
# (c) death check from remote damage (guest hits applied by net_bot_hit)
dchk=zg.IF(zg.AND(zg.lt(zg.v('MÁU BOT'),1),zg.eq(zg.v('BOT_DEAD'),0)),zg.set('BOT_KILLER',0),zg.call('bot_die'))
splice_after(ZB,'z31_1320',dchk,dchk)
# (b) net_bot_hit hat
hh=zg.hat_bc('net_bot_hit'); zg.script(hh,[zg.IF(zg.eq(MI(),zg.v('NET_HIT_I')),zg.chg('MÁU BOT',zg.sub(0,zg.v('NET_HIT_D'))))],y=9800)
# (a) puppet mode for guests: forever body -> if NET_GUEST then puppet else old AI
fe=ZB['q*']; old=fe['inputs']['SUBSTACK'][1]
inb=lambda: zg.andl(zg.gt(zg.add(zg.v('BOT_X'),zg.v('x')),-453.6875),zg.lt(zg.add(zg.v('BOT_X'),zg.v('x')),453.6875),zg.gt(zg.add(zg.v('BOT_Y'),zg.v('y')),-300),zg.lt(zg.add(zg.v('BOT_Y'),zg.v('y')),300))
pup=[zg.IFE(zg.NOT(ZB_('getBotAlive',I=MI())),
     [zg.hide(),zg.rep('BOT_HAS_GUN',MI(),0)],
     [zg.IFE(zg.eq(zg.v('BOT_T4'),0),
         zg.IF(ZB_('getBotSeen',I=MI()),zg.set('BOT_X',ZR('getBotX',I=MI())),zg.set('BOT_Y',ZR('getBotY',I=MI())),zg.set('BOT_T4',1)),
         [zg.set('BOT_X',zg.add(zg.v('BOT_X'),zg.mul(zg.sub(ZR('getBotX',I=MI()),zg.v('BOT_X')),0.4))),
          zg.set('BOT_Y',zg.add(zg.v('BOT_Y'),zg.mul(zg.sub(ZR('getBotY',I=MI()),zg.v('BOT_Y')),0.4)))]),
      zg.rep('BOT_WORLD_X',MI(),zg.add(zg.v('BOT_X'),zg.v('x'))),zg.rep('BOT_WORLD_Y',MI(),zg.add(zg.v('BOT_Y'),zg.v('y'))),
      zg.rep('BOT_DIRECTION',MI(),ZR('getBotDir',I=MI())),
      zg.IFE(inb(),
         [zg.rep('BOT_HAS_GUN',MI(),ZR('getBotGun',I=MI())),zg.show(),zg.goto(zg.add(zg.v('BOT_X'),zg.v('x')),zg.add(zg.v('BOT_Y'),zg.v('y'))),
          zg.IF(zg.touchobj('ĐẠN'),ZE('sendBotHit',I=MI(),DMG=zg.v('DAMAGE')),zg.wait(0.08))],
         [zg.hide(),zg.rep('BOT_HAS_GUN',MI(),0)])])]
puppet=zg.chain(pup)
ife=zg.new('control_if_else',{'CONDITION':zg.eq(zg.v('NET_GUEST'),1),'SUBSTACK':[2,puppet],'SUBSTACK2':[2,old]})
ZB[old]['parent']=ife; fe['inputs']['SUBSTACK']=[2,ife]
zg.fix()
# ĐẠN BOT: host forwards every bot shot to guests (not the shots it replays itself)
DB=tgt_of('ĐẠN BOT'); DBB=DB['blocks']; dg=H('mb_',DBB,ST)
def DE(op,**a): return dg.new('ffnet_'+op,{k:dg.c(v) for k,v in a.items()})
hook=dg.IF(dg.andl(dg.eq(dg.v('NET_HOSTM'),1),dg.eq(dg.v('NET_RELAY'),0)),
   DE('sendBotFire',X=dg.sub(dg.v('BOT BẮN X'),dg.v('x')),Y=dg.sub(dg.v('BOT BẮN Y'),dg.v('y')),DIR=dg.v('BOT_FIRE_DIR'),DMG=dg.v('BOT_FIRE_DMG')))
splice_after(DBB,'!A',hook,hook); dg.fix()
# loot sync: tell server when a player takes loot
LT=tgt_of('loot gun'); LB=LT['blocks']; lg=H('ml_',LB,ST,locs={'CHỈ SỐ LOOT':'qYPk24J2TIDMEA44E0ba'})
for _id in ('lg31_12','lg31_9'):
    _h=lg.new('ffnet_sendLootPick',{'I':lg.c(lg.v('CHỈ SỐ LOOT'))}); splice_after(LB,_id,_h,_h)
lg.fix()
# VICTORY must not trigger from the bot counter while in an online match
VT=tgt_of('VICTORY'); VB=VT['blocks']; vg=H('mv_',VB,ST)
cond_old=VB['lp']['inputs']['CONDITION'][1]
newc=vg.AND([2,cond_old],vg.eq(vg.v('NET_ON'),0))
VB['lp']['inputs']['CONDITION']=[2,newc[1]]; VB[cond_old]['parent']=newc[1]; vg.fix(); VB[newc[1]]['parent']='lp'

# difficulty removed: on play, fix level to medium and go straight to character pick
g.script(g.hat_bc('play'),[g.set('ĐỘ KHÓ ZOMBIE','trung bình'),g.wait(0.05),g.bc('ẩn độ khó')],y=1500)
g.fix()
# ---- project-level wiring ----
pj['extensions'].append('ffnet'); pj.setdefault('extensionURLs',{})['ffnet']='data:text/javascript;base64,'+base64.b64encode(EXT).decode()
pj['monitors'].append(dict(id=LIST_ID,mode='list',opcode='data_listcontents',params={'LIST':'NET_LOBBY'},spriteName=None,value=[],width=300,height=250,x=165,y=130,visible=False))
zo=zipfile.ZipFile(OUT,'w',zipfile.ZIP_DEFLATED)
for it in zin.infolist():
    zo.writestr(it, json.dumps(pj,ensure_ascii=False,separators=(',',':')) if it.filename=='project.json' else zin.read(it.filename))
for n,b in assets.items(): zo.writestr(n,b)
zo.close(); print('ok',len(B),'blocks')
