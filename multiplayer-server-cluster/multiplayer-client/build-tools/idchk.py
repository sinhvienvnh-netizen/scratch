import json,sys,zipfile
pj=json.loads(zipfile.ZipFile(sys.argv[1]).read('project.json')) if sys.argv[1].endswith('sb3') else json.load(open(sys.argv[1]))
st=[t for t in pj['targets'] if t['isStage']][0]
bad={}
for t in pj['targets']:
    V={**st['variables'],**t['variables']}; L={**st['lists'],**t['lists']}
    def chk(kind,name,i,blk):
        d=V if kind=='v' else L
        if i not in d or d[i][0]!=name: bad.setdefault((t['name'],kind,name,i),0); bad[(t['name'],kind,name,i)]+=1
    for k,b in t['blocks'].items():
        if not isinstance(b,dict): continue
        for f,v in b['fields'].items():
            if f=='VARIABLE': chk('v',v[0],v[1],k)
            if f=='LIST': chk('l',v[0],v[1],k)
        for iv in b['inputs'].values():
            for x in iv[1:]:
                if isinstance(x,list) and x and x[0] in(12,13): chk('v' if x[0]==12 else 'l',x[1],x[2],k)
for k,c in bad.items(): print(k,c)
print('bad',len(bad))
