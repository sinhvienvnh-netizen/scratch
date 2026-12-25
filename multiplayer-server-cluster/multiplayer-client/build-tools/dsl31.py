from dsl30 import *
class H(G):
    def pointdir(s,d): return s.new('motion_pointindirection',{'DIRECTION':s.c(d)})
    def move(s,n): return s.new('motion_movesteps',{'STEPS':s.c(n)})
    def turn(s,n): return s.new('motion_turnright',{'DEGREES':s.c(n)})
    def xpos(s): return s.R(s.new('motion_xposition'))
    def ypos(s): return s.R(s.new('motion_yposition'))
    def dirr(s): return s.R(s.new('motion_direction'))
    def timer(s): return s.R(s.new('sensing_timer'))
    def mod(s,a,b): return s._o('operator_mod',a,b)
    def tcolor(s,col): return [2,s.new('sensing_touchingcolor',{'COLOR':[1,[9,col]]})]
    def touchobj(s,name):
        m=s.new('sensing_touchingobjectmenu',fields={'TOUCHINGOBJECTMENU':[name,None]},shadow=True)
        return [2,s.new('sensing_touchingobject',{'TOUCHINGOBJECTMENU':[1,m]})]
    def wall(s): return s.OR(s.tcolor('#9966ff'),s.tcolor('#ff0000'))
    def delclone(s): return s.new('control_delete_this_clone')
    def sound(s,name): return s.new('sound_play',{'SOUND_MENU':[1,s.new('sound_sounds_menu',fields={'SOUND_MENU':[name,None]},shadow=True)]})
    def proc_def(s,code,body,y=0):
        mut=dict(tagName='mutation',children=[],proccode=code,argumentids='[]',argumentnames='[]',argumentdefaults='[]',warp='true')
        p=s.new('procedures_prototype',shadow=True,mutation=mut); d=s.new('procedures_definition',{'custom_block':[1,p]})
        s.script(d,body,y); return d
    def call(s,code):
        return s.new('procedures_call',mutation=dict(tagName='mutation',children=[],proccode=code,argumentids='[]',warp='true'))
    def andl(s,*xs):
        r=xs[-1]
        for x in reversed(xs[:-1]): r=s.AND(x,r)
        return r
    def mn(s,a,b): # min via arithmetic-free: use if semantics not available -> operator trick
        return s.R(s.new('operator_mathop',{'NUM':s.c(s.sub(a,s.mul(s.mathop('abs',s.sub(a,b)),0.5)))},{'OPERATOR':['abs',None]})) if False else None
    def cp(s,x):
        # deep copy of a reporter/boolean reference [k,id,...]
        if not (isinstance(x,list) and len(x)>1 and isinstance(x[1],str) and x[1] in s.b): return x
        def rec(i):
            b=s.b[i]; s.n+=1; ni=f'{s.p}{s.n}'
            d=dict(b); d['inputs']={}; d['fields']={k:list(v) for k,v in b['fields'].items()}; d['parent']=None; d['next']=None
            s.b[ni]=d
            for k,v in b['inputs'].items():
                nv=list(v)
                for j in range(1,len(nv)):
                    if isinstance(nv[j],str) and nv[j] in s.b: nv[j]=rec(nv[j])
                d['inputs'][k]=nv
            return ni
        y=list(x); y[1]=rec(x[1]); return y
    def hd(s,vx,vy):
        vy2=s.cp(vy)
        return s.add(s.mathop('atan',s.div(vx,s.add(vy,0.001))),s.mul(s.lt(s.add(vy2,0.001),0),180))
