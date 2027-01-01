import gzip,json,glob,pandas as pd
R=[]
for f in sorted(glob.glob('/home/user/ag_datos/mapa/us/nbaest__espn_ncaab_*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); s=r.get('sede') or {}; R.append((str(r['id']),str(s.get('id') or ''),s.get('nom'),s.get('ciudad'),s.get('estado'),r.get('tipo'),r.get('conf'),r.get('neutral')))
pd.DataFrame(R,columns='id sid sn sc se tipo conf neu2'.split()).drop_duplicates('id').to_pickle('e4_sedes.pkl')
