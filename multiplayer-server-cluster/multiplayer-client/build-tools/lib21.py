import json,zipfile,os,shutil,hashlib,copy
class Proj:
    def __init__(s,src,d):
        s.d=d; shutil.rmtree(d,ignore_errors=True); os.makedirs(d); zipfile.ZipFile(src).extractall(d)
        s.pj=json.load(open(d+'/project.json')); s.stage=s.pj['targets'][0]; s.cnt=0
        s.T={t['name']:t for t in s.pj['targets']}
    def nid(s,p): s.cnt+=1; return f'{p}{s.cnt}'
    def save_png(s,im):
        p=s.d+'/_t.png'; im.save(p); b=open(p,'rb').read(); m=hashlib.md5(b).hexdigest(); open(f'{s.d}/{m}.png','wb').write(b); os.remove(p); return m
    def costume(s,name,im,res=2,cx=None,cy=None):
        m=s.save_png(im); return {'assetId':m,'name':name,'bitmapResolution':res,'md5ext':m+'.png','dataFormat':'png','rotationCenterX':im.width/2 if cx is None else cx,'rotationCenterY':im.height/2 if cy is None else cy}
    def new_sprite(s,name,costumes,x=0,y=0,size=100,visible=False):
        lo=max(t.get('layerOrder',0) for t in s.pj['targets'])+1
        t={'isStage':False,'name':name,'variables':{},'lists':{},'broadcasts':{},'blocks':{},'comments':{},'currentCostume':0,'costumes':costumes,'sounds':[],'volume':100,'layerOrder':lo,'visible':visible,'x':x,'y':y,'size':size,'direction':90,'draggable':False,'rotationStyle':"don't rotate"}
        s.pj['targets'].append(t); s.T[name]=t; return t
    def svar(s,name,val=0):
        for k,v in s.stage['variables'].items():
            if v[0]==name: return k
        k='s21_'+name; s.stage['variables'][k]=[name,val]; return k
    def slist(s,name):
        for k,v in s.stage['lists'].items():
            if v[0]==name: return k
        raise KeyError(name)
    def bc(s,name):
        for k,v in s.stage['broadcasts'].items():
            if v==name: return k
        k='s21_bc_'+name; s.stage['broadcasts'][k]=name; return k
    def finish(s,out):
        for t in s.pj['targets']:
            B=t['blocks']
            for i,b in B.items():
                if isinstance(b,dict):
                    if b.get('next'): B[b['next']]['parent']=i
                    for v in b['inputs'].values():
                        for x in v[1:]:
                            if isinstance(x,str) and x in B: B[x]['parent']=i
        used=set()
        for t in s.pj['targets']:
            for c in t['costumes']+t['sounds']: used.add(c['md5ext'])
        json.dump(s.pj,open(s.d+'/project.json','w'),ensure_ascii=False)
        z=zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED)
        for f in os.listdir(s.d): z.write(s.d+'/'+f,f)
        z.close()
class G:
    """block builder for one target. Expression specs are nested tuples."""
    def __init__(s,P,t,p):
        s.P=P; s.t=t; s.B=t['blocks']; s.p=p
    def b(s,op,inputs=None,fields=None,shadow=False,**x):
        i=s.P.nid(s.p); d={'opcode':op,'next':None,'parent':None,'inputs':inputs or {},'fields':fields or {},'shadow':shadow,'topLevel':False}; d.update(x); s.B[i]=d; return i
    def lvar(s,name,val=0):
        for k,v in s.P.stage['variables'].items():
            if v[0]==name: return k
        for k,v in s.t['variables'].items():
            if v[0]==name: return k
        k=s.P.nid(s.p+'v'); s.t['variables'][k]=[name,val]; return k
    def vref(s,name): return [name,s.lvar(name)]
    def lst(s,name):
        for k,v in s.P.stage['lists'].items():
            if v[0]==name: return [name,k]
        raise KeyError(name)
    # --- expressions
    def n(s,e):   # number-ish input
        if isinstance(e,(int,float)): return [1,[4,str(e)]]
        if isinstance(e,str): return [1,[10,e]]
        return [3,s.r(e),[4,'0']]
    def bo(s,e): return [2,s.r(e)]
    def r(s,e):
        o=e[0]
        if o=='var': nm=e[1]; return s.b('data_variable',{},{'VARIABLE':s.vref(nm)}) if False else None
        raise ValueError
    def rep(s,e):
        raise ValueError
def _mk():
    # attach expression compiler (kept separate for readability)
    def r(s,e):
        o=e[0]; B2=lambda a,c:(s.n(a),s.n(c))
        two={'+':'operator_add','-':'operator_subtract','*':'operator_multiply','/':'operator_divide','mod':'operator_mod'}
        k1={'+':('NUM1','NUM2'),'-':('NUM1','NUM2'),'*':('NUM1','NUM2'),'/':('NUM1','NUM2'),'mod':('NUM1','NUM2')}
        if o in two: return s.b(two[o],{'NUM1':s.n(e[1]),'NUM2':s.n(e[2])})
        if o in('>','<','='): return s.b({'>':'operator_gt','<':'operator_lt','=':'operator_equals'}[o],{'OPERAND1':s.n(e[1]),'OPERAND2':s.n(e[2])})
        if o in('and','or'): return s.b('operator_'+o,{'OPERAND1':s.bo(e[1]),'OPERAND2':s.bo(e[2])})
        if o=='not': return s.b('operator_not',{'OPERAND':s.bo(e[1])})
        if o in('abs','sqrt','floor','sin','cos'): return s.b('operator_mathop',{'NUM':s.n(e[1])},{'OPERATOR':[o,None]})
        if o=='join': return s.b('operator_join',{'STRING1':s.n(e[1]),'STRING2':s.n(e[2])})
        if o=='var': return s.b('data_variable',{},{'VARIABLE':s.vref(e[1])})
        if o=='item': return s.b('data_itemoflist',{'INDEX':s.n(e[2])},{'LIST':s.lst(e[1])})
        if o=='len': return s.b('data_lengthoflist',{},{'LIST':s.lst(e[1])})
        if o=='mx': return s.b('sensing_mousex')
        if o=='my': return s.b('sensing_mousey')
        if o=='mdown': return s.b('sensing_mousedown')
        if o=='timer': return s.b('sensing_timer')
        if o=='xpos': return s.b('motion_xposition')
        if o=='ypos': return s.b('motion_yposition')
        if o=='raw': return e[1]
        raise ValueError(o)
    G.r=r
_mk()
def stmts(self):
    pass
def _stm():
    def setv(s,nm,e): return s.b('data_setvariableto',{'VALUE':s.n(e)},{'VARIABLE':s.vref(nm)})
    def chg(s,nm,e): return s.b('data_changevariableby',{'VALUE':s.n(e)},{'VARIABLE':s.vref(nm)})
    def chain(s,ids):
        ids=[i for i in ids if i]
        for a,c in zip(ids,ids[1:]): s.B[a]['next']=c
        return ids[0] if ids else None
    def if_(s,c,then,els=None):
        inp={'CONDITION':s.bo(c)}
        if then: inp['SUBSTACK']=[2,then]
        if els: inp['SUBSTACK2']=[2,els]
        return s.b('control_if_else' if els else 'control_if',inp)
    def forever(s,body): return s.b('control_forever',{'SUBSTACK':[2,body]})
    def repeat_until(s,c,body): return s.b('control_repeat_until',{'CONDITION':s.bo(c),'SUBSTACK':[2,body]})
    def wait(s,v): return s.b('control_wait',{'DURATION':s.n(v)})
    def wait_until(s,c): return s.b('control_wait_until',{'CONDITION':s.bo(c)})
    def goto(s,x,y): return s.b('motion_gotoxy',{'X':s.n(x),'Y':s.n(y)})
    def setsize(s,v): return s.b('looks_setsizeto',{'SIZE':s.n(v)})
    def show(s): return s.b('looks_show')
    def hide(s): return s.b('looks_hide')
    def front(s): return s.b('looks_gotofrontback',{},{'FRONT_BACK':['front',None]})
    def costume(s,n):
        sh=s.b('looks_costume',{},{'COSTUME':[n,None]},shadow=True); return s.b('looks_switchcostumeto',{'COSTUME':[1,sh]})
    def turn(s,v): return s.b('motion_turnright',{'DEGREES':s.n(v)})
    def setghost(s,v): return s.b('looks_seteffectto',{'VALUE':s.n(v)},{'EFFECT':['GHOST',None]})
    def broadcast(s,name): return s.b('event_broadcast',{'BROADCAST_INPUT':[1,s.b('event_broadcast_menu',{},{'BROADCAST_OPTION':[name,s.P.bc(name)]},shadow=True)]})
    def hat(s,op,fields=None):
        i=s.b(op,{},fields or {}); b=s.B[i]; b['topLevel']=True; b['x']=0; b['y']=len(s.B)*5; return i
    def hat_bc(s,name): return s.hat('event_whenbroadcastreceived',{'BROADCAST_OPTION':[name,s.P.bc(name)]})
    def hat_flag(s): return s.hat('event_whenflagclicked')
    def setitem(s,lst,idx,e): return s.b('data_replaceitemoflist',{'INDEX':s.n(idx),'ITEM':s.n(e)},{'LIST':s.lst(lst)})
    for f in (setv,chg,chain,if_,forever,repeat_until,wait,wait_until,goto,setsize,show,hide,front,costume,turn,setghost,broadcast,hat,hat_bc,hat_flag,setitem): setattr(G,f.__name__,f)
_stm()
