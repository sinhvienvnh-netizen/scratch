import json,zipfile,sys
def load(p): return {t['name']:t for t in json.loads(zipfile.ZipFile(p).read('project.json'))['targets']}
def badp(t):
    B={k:v for k,v in t['blocks'].items() if isinstance(v,dict)}; bad=[]
    for k,b in B.items():
        p=b['parent']
        if p:
            if p not in B: bad.append((k,'noparent')); continue
            pb=B[p]
            ok= pb['next']==k or any(isinstance(v,list) and k in [z for z in v[1:] if isinstance(z,str)] for v in pb['inputs'].values())
            if not ok: bad.append((k,p))
        elif not b['topLevel']: bad.append((k,'orphan'))
    return bad
a=load('/mnt/user-data/outputs/FREE_FIRE_BOT_PHASE_1_BALO.sb3'); b=load(sys.argv[1])
for n,t in b.items():
    nb=len(badp(t)); ob=len(badp(a[n])) if n in a else 0
    if nb!=ob or n not in a and nb: print(n,'base',ob,'new',nb,badp(t)[:6])

def refs(t):
    B={k:v for k,v in t['blocks'].items() if isinstance(v,dict)}; c={}
    for k,b in B.items():
        if b['next']: c[b['next']]=c.get(b['next'],0)+1
        for v in b['inputs'].values():
            for z in v[1:]:
                if isinstance(z,str) and z in B and not B[z].get('shadow'): c[z]=c.get(z,0)+1
    return [k for k,n in c.items() if n>1]
for n,t in b.items():
    d=refs(t)
    if d and (n not in a or len(d)>len(refs(a[n]))): print('MULTI-REF',n,d[:8])
print('parent check done')
