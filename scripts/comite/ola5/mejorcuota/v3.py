import gzip,json,collections
for f in ['/home/user/datos/nvp/espn_odds.jsonl.gz','/home/user/datos/mlb/espn_odds.jsonl.gz','/home/user/datos/arb__nhl_espn_cuotas.jsonl.gz']:
    C=collections.defaultdict(collections.Counter);ex=None
    for l in gzip.open(f,'rt'):
        o=json.loads(l); y=str(o.get('fecha') or o.get('t') or o.get('season') or '?')[:4]
        od=o.get('odds') or o.get('od') or []
        C[y]['N']+=1
        if isinstance(od,list):
            s={(x.get('provider') or {}).get('name') or x.get('c') for x in od if isinstance(x,dict)};C[y]['multi']+=len(s)>1;C[y].update(s); 
            if od and not ex: ex=json.dumps(o)
    print(f,(ex or '')[:900])
    for y in sorted(C): print(y,dict(C[y].most_common(16)))
