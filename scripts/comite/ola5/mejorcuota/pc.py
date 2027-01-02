import gzip,json,collections,glob
for liga in ['ncaab','nba','ncaaw','wnba']:
  for f in sorted(glob.glob(f'/home/user/ag_datos/mapa/us/nbaest__espn_{liga}_20*.gz')):
    c=collections.Counter();n=m=0;ex=None
    for l in gzip.open(f,'rt'):
        o=json.loads(l);n+=1;pc=o.get('pc') or [];
        s=set()
        for x in pc:
            nm=x.get('provider') or x.get('casa') or x.get('prov') or x.get('nom'); nm=nm.get('name') if isinstance(nm,dict) else nm
            s.add(str(nm)); ex=ex or x
        c.update(s);m+=len(s)>1
    print(f[-12:-9],liga,n,'multi',m,dict(c.most_common(9)))
    if f.endswith(('2016.jsonl.gz','2026.jsonl.gz')): print(json.dumps(ex)[:700])
n=0
for l in gzip.open('/home/user/ag_datos/cfb/espn/2016.jsonl.gz','rt'):
    o=json.loads(l)
    if o.get('pc') and n<1: print(json.dumps(o['pc'])[:800]);n+=1
