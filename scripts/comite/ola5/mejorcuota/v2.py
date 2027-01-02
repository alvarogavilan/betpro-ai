import gzip,json,collections,glob
def go(pat,key):
    c=collections.defaultdict(collections.Counter);ex={}
    for f in glob.glob(pat):
        try:
            for l in gzip.open(f,'rt'):
                o=json.loads(l);k=key(o);v=o.get('od') or o.get('odds') or o.get('l') or []
                if not isinstance(v,list): v=[]
                c[k]['N']+=1;s={str(x.get('c') or x.get('casa') or (x.get('provider') or {}).get('name')) for x in v if isinstance(x,dict)}
                c[k]['multi']+=len(s)>1;c[k].update(s)
                if v and k not in ex: ex[k]=json.dumps(o)[:500]
        except EOFError: pass
    for k in sorted(c,key=str): print(k,dict(c[k].most_common(12)))
    print(list(ex.values())[:1])
go('/home/user/ag_datos/ola2_altitud_paises/altpaises__*.gz',lambda o:(o.get('s'),o.get('l')) if o.get('s')!='soccer' else 'soccer')
go('/home/user/ag_datos/prim/hockeybeis__espn.jsonl.gz',lambda o:(o['id'][:5]))
go('/home/user/ag_datos/sbr/k*/apertura__ncaab_*.gz',lambda o:str(o.get('fecha') or o.get('t'))[:4])
