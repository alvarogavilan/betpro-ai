"""Comprueba cada sede contra la ciudad del estadio que da ESPN partido a partido (geonames sin conexión). Uso: <dir datos> <cities500.json>"""
import sys,json,unicodedata,collections,pandas as pd,numpy as np
F=pd.read_pickle(sys.argv[1]+'/partidos.pkl'); C=json.load(open(sys.argv[2]))
q=lambda s:''.join(c for c in unicodedata.normalize('NFKD',str(s).lower()) if c.isalnum())
G=collections.defaultdict(list)
for c in C.values():
    for n in {q(c['name']),*map(q,c.get('alternatenames') or [])}: G[n].append((c['latitude'],c['longitude']))
def km(a,b,c,d):
    a,b,c,d=map(np.radians,(a,b,c,d)); return 12742*np.arcsin(np.sqrt(np.sin((c-a)/2)**2+np.cos(a)*np.cos(c)*np.sin((d-b)/2)**2))
E=F[F.ciudad.notna()&F.lat.notna()].copy(); E['c']=E.ciudad.str.split(',').str[0].str.strip()
r=[]
for (d,l,c,la,lo),g in E.groupby(['div','local','c','lat','lon']):
    k=[km(la,lo,*x) for x in G.get(q(c),[])]; r.append((d,l,c,len(g),min(k) if k else np.nan,g.fecha.min().date(),g.fecha.max().date(),g.sede.mode().iloc[0] if g.sede.notna().any() else ''))
R=pd.DataFrame(r,columns='div local ciudad n km desde hasta estadio'.split())
print('partidos con ciudad ESPN',R.n.sum(),'· a ≤15 km',R.n[R.km<=15].sum(),'· 15-40',R.n[R.km.between(15,40)].sum(),'· >40',R.n[R.km>40].sum(),'· ciudad no encontrada',R.n[R.km.isna()].sum())
print(R[(R.km>25)&(R.n>=4)].sort_values('n',ascending=False).to_string(index=False)); print('\nno encontradas'); print(R[R.km.isna()&(R.n>=15)].sort_values('n',ascending=False).to_string(index=False))
