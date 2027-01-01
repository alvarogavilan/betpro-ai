import re,unicodedata,json,numpy as np,pandas as pd; from collections import Counter; from comun import *
D=pd.read_pickle('e2_d.pkl'); nz=lambda s:re.sub(r'\b(jr|sr|ii|iii|iv)\b','',re.sub('[^a-z ]','',unicodedata.normalize('NFD',s).encode('ascii','ignore').decode().lower())).replace(' ','')
C=Counter(x for r in D.refs for x in r); G={}
for x,n in C.items(): G.setdefault(nz(x),[]).append((x,n))
d={k:sorted(v,key=lambda a:-a[1]) for k,v in G.items() if len(v)>1}; print('árbitros',len(C),'con varias escrituras',len(d)); print([v for v in d.values()][:12]); print('escritura secundaria con <15 partidos',sum(1 for v in d.values() for x in v[1:] if x[1]<15))
T=D[D.temp>=2023]; C2=Counter(x for r in T.refs for x in r); m={x for v in d.values() for x,_ in v[1:]}; print('partidos 2023-26 con alguna escritura secundaria',sum(any(x in m for x in r) for r in T.refs),'de',len(T))
U=json.load(open('/home/user/betpro-ai/scripts/comite/ncaab_arbitros/coef.json'))['umbral']; V=D[D.p.notna()&D.to.between(90,220)&(D.pts>=70)&(D.fecha>='2018-12-16')].copy(); V['q']=V.qu.where(V.qu.between(1.5,2.5),1/1.1+1); V['u']=liq(V.pts,V.to,0,V.q); B=V[(V.p.astype(float)<=U)&(V.nm<15)]
print('informativo, todos los <15 juntos',tx(B.u,B.fecha),'| medio punto peor',tx(liq(B.pts,B.to,0,B.q,.5),B.fecha),'| dos peor',tx(liq(B.pts,B.to,0,B.q,2),B.fecha)); print(B.groupby('temp').size().to_dict()); x=B[B.nm<5]; print({t:tx(g.u,g.fecha) for t,g in x.groupby('temp')}); print('por mes',B.groupby(B.fecha.dt.month).size().to_dict())
r=B[B.nm<5]; print([[ (z,C[z]) for z in q] for q in r.refs.tail(8)])
