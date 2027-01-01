import numpy as np,pandas as pd,json; from comun import *
D=pd.read_pickle('e2_d.pkl'); U=json.load(open('/home/user/betpro-ai/scripts/comite/ncaab_arbitros/coef.json'))['umbral']
D['nr']=D.refs.str.len(); print('temporadas: partidos · con ≥2 árbitros · con línea y hándicap · con trío completo ≥15'); 
for t,g in D.groupby('temp'):
    if t>=2018: a=g.nr>=2; b=a&g.to.notna()&g.sp.notna(); print(t,len(g),a.sum(),b.sum(),(b&(g.nm>=15)).sum(),'| 5-14:',(b&g.nm.between(5,14)).sum(),'0-4:',(b&(g.nm<5)).sum(),'| sin trío',(~a).sum(),'| con total y sin hándicap',(a&g.to.notna()&g.sp.isna()).sum())
V=D[D.p.notna()&D.to.between(90,220)&(D.pts>=70)&(D.fecha>='2018-12-16')].copy(); V['q']=V.qu.where(V.qu.between(1.5,2.5),1/1.1+1); V['u']=liq(V.pts,V.to,0,V.q); B=V[V.p.astype(float)<=U]
print('control: regla activa',tx(B[B.nm>=15].u,B[B.nm>=15].fecha)); E=B[B.nm.between(5,14)]; print('E2 EXAMEN 5-14',tx(E.u,E.fecha),'| medio punto peor',tx(liq(E.pts,E.to,0,E.q,.5),E.fecha),'| todos los Menos con 5-14',tx(V[V.nm.between(5,14)].u,V[V.nm.between(5,14)].fecha))
print(' informativo 0-4',tx(B[B.nm<5].u,B[B.nm<5].fecha)); print(' por año',{t:tx(g.u,g.fecha) for t,g in E.groupby('temp')})
