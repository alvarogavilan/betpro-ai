import gzip,json,glob,collections,re
fs=[f for f in glob.glob('/home/user/ag_datos/**/*.jsonl.gz',recursive=True) if not re.search('kalshi|KX|/basket_vivo|recorrido|pbp',f)]
seen=set()
for f in sorted(fs):
    n=f.split('/')[-1]
    if n in seen: continue
    seen.add(n)
    c=collections.Counter(); m=0;N=0; ks=None
    try:
        for i,l in enumerate(gzip.open(f,'rt')):
            if i>3000: break
            try:o=json.loads(l)
            except: continue
            if not isinstance(o,dict): break
            N+=1; ks=ks or list(o)[:14]
            for k in ('od','odds','cuotas','casas','lineas','pc'):
                v=o.get(k)
                if isinstance(v,list):
                    cs=[x.get('c') or x.get('casa') or x.get('prov') or x.get('p') for x in v if isinstance(x,dict)]
                    c.update(map(str,cs)); m+=len(set(map(str,cs)))>1
    except Exception as e: print(f,e)
    if c or 1: print(f[21:],N,'multi',m,dict(c.most_common(7)) if c else ks)
