# MP09: seamless time-based matrix rain. 1 cycle = 17 s (H=960.75px), covers the whole stage until loading ends.
# usage: patch_matrix.py in.sb3 out.sb3
import json,sys,zipfile,hashlib,io
from PIL import Image
src,dst=sys.argv[1:3]
zi=zipfile.ZipFile(src);pj=json.loads(zi.read('project.json'));T={t['name']:t for t in pj['targets']}
t=T['matrix_loading'];c=t['costumes'][0]
im=Image.open(io.BytesIO(zi.read(c['md5ext']))).convert('RGB').resize((1600,1800),Image.LANCZOS)   # 3200x3600@res2 -> 1600x1800@res1 (same on-screen size)
tall=Image.new('RGB',(1600,3600));tall.paste(im,(0,0));tall.paste(im,(0,1800))                     # periodic tile x2 -> no gap while scrolling
buf=io.BytesIO();tall.save(buf,'PNG',optimize=True);data=buf.getvalue();md5=hashlib.md5(data).hexdigest()
c.update(assetId=md5,md5ext=md5+'.png',bitmapResolution=1,rotationCenterX=800,rotationCenterY=1800,dataFormat='png')
B=t['blocks'];H='960.75'
def rep(i,op,**kw):
    b=dict(opcode=op,next=None,parent=None,inputs={},fields={},shadow=False,topLevel=False);b.update(kw);B[i]=b;return b
def build(tag,first,ifb,after):
    # y = H/2 - ((timer - PL_T0) mod 17)/17*H
    p=f'mx{tag}'
    rep(p+'t','sensing_timer');
    rep(p+'v','data_variable',fields={'VARIABLE':['PL_T0',[k for k,v in pj['targets'][0]['variables'].items() if v[0]=='PL_T0'][0]]})
    rep(p+'s','operator_subtract',inputs={'NUM1':[3,p+'t',[4,'0']],'NUM2':[3,p+'v',[4,'0']]})
    rep(p+'m','operator_mod',inputs={'NUM1':[3,p+'s',[4,'0']],'NUM2':[1,[4,'17']]})
    rep(p+'d','operator_divide',inputs={'NUM1':[3,p+'m',[4,'0']],'NUM2':[1,[4,'17']]})
    rep(p+'x','operator_multiply',inputs={'NUM1':[3,p+'d',[4,'0']],'NUM2':[1,[4,H]]})
    rep(p+'y','operator_subtract',inputs={'NUM1':[1,[4,'480.375']],'NUM2':[3,p+'x',[4,'0']]})
    for k in 'tvsmdxy': B[p+k]['parent']=p+{'t':'s','v':'s','s':'m','m':'d','d':'x','x':'y','y':first}[k]
    b=B[first];b['opcode']='motion_sety';b['inputs']={'Y':[3,p+'y',[4,'0']]};b['next']=after;B[after]['parent']=first
    del B[ifb]
    for k in list(B):
        if B[k].get('parent')==ifb and k!=after: del B[k]
build('a','G~','cK',',;'); build('b','HA','cO','-c')
for n in ('G~','HA'): B[n]['parent']=B[n]['parent']
zo=zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED)
for i in zi.infolist():
    if i.filename==c['md5ext'] and False: pass
    if i.filename=='project.json': zo.writestr(i,json.dumps(pj,ensure_ascii=False))
    else: zo.writestr(i,zi.read(i.filename))
zo.writestr(md5+'.png',data);zo.close();print('ok',md5)
