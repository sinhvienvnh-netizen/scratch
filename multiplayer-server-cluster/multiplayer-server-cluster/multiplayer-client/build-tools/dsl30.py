import json
def N(x): return [1,[4,str(x)]]
def T(x): return [1,[10,str(x)]]
class G:
    def __init__(s,prefix,store,stage,locs=None,loclists=None):
        s.p=prefix; s.b=store; s.n=0; s.st=stage; s.locs=locs or {}; s.loclists=loclists or {}
    def new(s,op,inputs=None,fields=None,shadow=False,**kw):
        s.n+=1; i=f'{s.p}{s.n}'
        d=dict(opcode=op,next=None,parent=None,inputs=inputs or {},fields=fields or {},shadow=shadow,topLevel=False); d.update(kw); s.b[i]=d; return i
    def R(s,i): return [3,i,[10,'']]
    def c(s,x):
        if isinstance(x,list): return x
        if isinstance(x,bool): return N(int(x))
        if isinstance(x,(int,float)): return N(x)
        return T(x)
    def VF(s,name):
        if name in s.locs: return [name,s.locs[name]]
        for k,v in s.st['variables'].items():
            if v[0]==name: return [name,k]
        raise KeyError(name)
    def LF(s,name):
        if name in s.loclists: return [name,s.loclists[name]]
        for k,v in s.st['lists'].items():
            if v[0]==name: return [name,k]
        raise KeyError(name)
    # reporters
    def v(s,name): return s.R(s.new('data_variable',fields={'VARIABLE':s.VF(name)}))
    def item(s,l,i): return s.R(s.new('data_itemoflist',{'INDEX':s.c(i)},{'LIST':s.LF(l)}))
    def llen(s,l): return s.R(s.new('data_lengthoflist',fields={'LIST':s.LF(l)}))
    def _o(s,op,a,b,k=('NUM1','NUM2')): return s.R(s.new(op,{k[0]:s.c(a),k[1]:s.c(b)}))
    def add(s,a,b): return s._o('operator_add',a,b)
    def sub(s,a,b): return s._o('operator_subtract',a,b)
    def mul(s,a,b): return s._o('operator_multiply',a,b)
    def div(s,a,b): return s._o('operator_divide',a,b)
    def rnd(s,a,b): return s._o('operator_random',a,b,('FROM','TO'))
    def join(s,*xs):
        r=s.c(xs[-1])
        for x in reversed(xs[:-1]): r=s.R(s.new('operator_join',{'STRING1':s.c(x),'STRING2':r}))
        return r
    def mathop(s,op,x):
        if op=='round': return s.R(s.new('operator_round',{'NUM':s.c(x)}))
        return s.R(s.new('operator_mathop',{'NUM':s.c(x)},{'OPERATOR':[op,None]}))
    def mx(s): return s.R(s.new('sensing_mousex'))
    def my(s): return s.R(s.new('sensing_mousey'))
    # booleans -> [2,id]
    def _b(s,op,a,b): return [2,s.new(op,{'OPERAND1':s.c(a),'OPERAND2':s.c(b)})]
    def eq(s,a,b): return s._b('operator_equals',a,b)
    def lt(s,a,b): return s._b('operator_lt',a,b)
    def gt(s,a,b): return s._b('operator_gt',a,b)
    def AND(s,a,b): return [2,s.new('operator_and',{'OPERAND1':a,'OPERAND2':b})]
    def OR(s,a,b): return [2,s.new('operator_or',{'OPERAND1':a,'OPERAND2':b})]
    def NOT(s,a): return [2,s.new('operator_not',{'OPERAND':a})]
    def key(s,k):
        m=s.new('sensing_keyoptions',fields={'KEY_OPTION':[k,None]},shadow=True); return [2,s.new('sensing_keypressed',{'KEY_OPTION':[1,m]})]
    def mdown(s): return [2,s.new('sensing_mousedown')]
    # statements
    def set(s,n,val): return s.new('data_setvariableto',{'VALUE':s.c(val)},{'VARIABLE':s.VF(n)})
    def chg(s,n,val): return s.new('data_changevariableby',{'VALUE':s.c(val)},{'VARIABLE':s.VF(n)})
    def rep(s,l,i,val): return s.new('data_replaceitemoflist',{'INDEX':s.c(i),'ITEM':s.c(val)},{'LIST':s.LF(l)})
    def addl(s,l,val): return s.new('data_addtolist',{'ITEM':s.c(val)},{'LIST':s.LF(l)})
    def delall(s,l): return s.new('data_deletealloflist',fields={'LIST':s.LF(l)})
    def dellast(s,l): return s.new('data_deleteoflist',{'INDEX':T('last')},{'LIST':s.LF(l)})
    def flat(s,xs):
        if isinstance(xs,str): return [xs]
        o=[]
        for x in xs:
            if x is None: continue
            if isinstance(x,list) and (not x or not isinstance(x[0],int)) : o+=s.flat(x)
            else: o.append(x)
        return o
    def chain(s,xs):
        ids=s.flat(xs)
        for a,c in zip(ids,ids[1:]): s.b[a]['next']=c; s.b[c]['parent']=a
        return ids[0] if ids else None
    def sub1(s,xs):
        f=s.chain(xs); return [2,f] if f else None
    def IF(s,c,*xs):
        i={'CONDITION':c}; f=s.sub1(xs)
        if f: i['SUBSTACK']=f
        return s.new('control_if',i)
    def IFE(s,c,a,b):
        i={'CONDITION':c}; f=s.sub1(a); g=s.sub1(b)
        if f: i['SUBSTACK']=f
        if g: i['SUBSTACK2']=g
        return s.new('control_if_else',i)
    def forever(s,*xs): return s.new('control_forever',{'SUBSTACK':s.sub1(xs)})
    def repeat(s,n,*xs): return s.new('control_repeat',{'TIMES':s.c(n),'SUBSTACK':s.sub1(xs)})
    def wait(s,t): return s.new('control_wait',{'DURATION':s.c(t)})
    def wuntil(s,c): return s.new('control_wait_until',{'CONDITION':c})
    def bc(s,name,w=False):
        bid=[k for k,v in s.st['broadcasts'].items() if v==name][0]
        m=s.new('event_broadcast_menu',fields={'BROADCAST_OPTION':[name,bid]},shadow=True)
        return s.new('event_broadcastandwait' if w else 'event_broadcast',{'BROADCAST_INPUT':[1,m]})
    def bcw(s,name): return s.bc(name,True)
    def hat_bc(s,name):
        bid=[k for k,v in s.st['broadcasts'].items() if v==name][0]
        return s.new('event_whenbroadcastreceived',fields={'BROADCAST_OPTION':[name,bid]})
    def hat_flag(s): return s.new('event_whenflagclicked')
    def showv(s,n,on=True): return s.new('data_showvariable' if on else 'data_hidevariable',fields={'VARIABLE':s.VF(n)})
    def show(s): return s.new('looks_show')
    def hide(s): return s.new('looks_hide')
    def front(s): return s.new('looks_gotofrontback',fields={'FRONT_BACK':['front',None]})
    def goto(s,x,y): return s.new('motion_gotoxy',{'X':s.c(x),'Y':s.c(y)})
    def costume(s,x):
        if isinstance(x,list):
            m=s.new('looks_costume',fields={'COSTUME':['',None]},shadow=True); return s.new('looks_switchcostumeto',{'COSTUME':[3,x[1],m]})
        m=s.new('looks_costume',fields={'COSTUME':[str(x),None]},shadow=True); return s.new('looks_switchcostumeto',{'COSTUME':[1,m]})
    def until(s,c,*xs):
        i={'CONDITION':c}; f=s.sub1(xs)
        if f: i['SUBSTACK']=f
        return s.new('control_repeat_until',i)
    def ghost(s,x): return s.new('looks_seteffectto',{'VALUE':s.c(x)},{'EFFECT':['GHOST',None]})
    def size(s,x): return s.new('looks_setsizeto',{'SIZE':s.c(x)})
    def say(s,txt,secs): return s.new('looks_sayforsecs',{'MESSAGE':s.c(txt),'SECS':s.c(secs)})
    def script(s,hat,xs,y=0):
        s.chain([hat]+list(s.flat(xs))); s.b[hat].update(topLevel=True,x=0,y=y)
    def fix(s):
        for i,b in list(s.b.items()):
            if not i.startswith(s.p): continue
            for k,v in b['inputs'].items():
                for x in v[1:]:
                    if isinstance(x,str) and x in s.b: s.b[x]['parent']=i
