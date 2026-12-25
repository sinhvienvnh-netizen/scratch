import json,zipfile,sys,re
src,dst=sys.argv[1:3]
zi=zipfile.ZipFile(src);pj=json.loads(zi.read('project.json'))
names={t['name'] for t in pj['targets']}
def st(s): return s.split('//')[-1] if isinstance(s,str) and s in names and '//' in s else s
def walk(o):
    if isinstance(o,dict):
        for k,v in list(o.items()):
            if isinstance(v,str): o[k]=st(v)
            else: walk(v)
    elif isinstance(o,list):
        for i,v in enumerate(o):
            if isinstance(v,str): o[i]=st(v)
            else: walk(v)
for t in pj['targets']: walk(t)
zo=zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED)
for i in zi.infolist(): zo.writestr(i, json.dumps(pj,ensure_ascii=False) if i.filename=='project.json' else zi.read(i))
zo.close()
