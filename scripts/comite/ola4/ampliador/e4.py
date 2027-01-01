import re,numpy as np,pandas as pd; from collections import defaultdict; from comun import *
D=pd.read_pickle('e4_d.pkl').sort_values(['fecha','t']).reset_index(drop=True); nz=lambda s:re.sub('[^a-z0-9]','',str(s or '').lower()); D['f']=pd.to_datetime(D.fecha); D['neu']=D.neu.astype(bool); D['sid']=D.sid.fillna('')
D['k']=np.where(D.sn.notna(),D.sn.map(nz)+'|'+D.sc.map(nz),''); par={}
def raiz(x):
    while par.setdefault(x,x)!=x: x=par[x]
    return x
# unión: mismo nombre+ciudad → misma pista. (Los id se unen entre sí solo por nombre y ciudad exactos)
for s,k in D.loc[(D.sid!='')&(D.k!=''),['sid','k']].drop_duplicates().itertuples(index=False): par[raiz('s'+s)]=raiz('k'+k)
D['uni']=[raiz('s'+s) if s else '' for s in D.sid]
# local fuera de su pista, con lo anterior a ese día
H=defaultdict(list); fu=[]
for d,g in D.groupby('f',sort=True):
    for r in g.itertuples():
        h=[u for (x,u) in H[r.h] if 0<(d-x).days<=400]; c=pd.Series(h).value_counts() if h else {}; fu.append((r.Index,bool(len(c)) and not r.neu and r.uni!='' and c.get(r.uni,0)<3 and max(c)>=3))
    for r in g.itertuples():
        if not r.neu and r.uni: H[r.h].append((d,r.uni))
D['fuera']=pd.Series(dict(fu)); ok=D.to.between(90,220)&(D.pts>=70)
def mem(clave,entra):
    S={}; out=pd.Series(np.nan,D.index)
    for d,g in D[ok&(D[clave]!='')].groupby('f',sort=True):
        for r in g.itertuples():
            k=getattr(r,clave)
            if k in S: s,n,f=S[k]; w=.5**((d-f).days/730); out[r.Index]=s*w/(n*w+10)
        for r in g[g.neu].itertuples():
            k=getattr(r,clave); s,n,f=S.get(k,(0.,0.,d)); w=.5**((d-f).days/730); S[k]=(s*w+max(-45,min(45,r.pts-r.to)),n*w+1,d)
    return out
D['m0']=mem('sid',0); D['m1']=mem('uni',0); D['q']=D.qu.where(D.qu.between(1.5,2.5),1/1.1+1); D['u']=liq(D.pts,D.to,0,D.q); D['up']=liq(D.pts,D.to,0,D.q,.5)
V=D[ok]; A=V[V.neu&(V.m0<=-3.19)]; print('control regla activa',tx(A.u,A.fecha))
a=V[V.neu&(V.m1<=-3.19)&~(V.m0<=-3.19)]; p=V[V.neu&(V.m0<=-3.19)&~(V.m1<=-3.19)]; b=V[V.fuera&(V.m1<=-3.19)]; E=pd.concat([a,b])
print('(a) nuevas por unir números',tx(a.u,a.fecha),'| se perderían',tx(p.u,p.fecha),'\n(b) local fuera de casa sin marcar: partidos',V.fuera.sum(),'todos Menos',tx(V[V.fuera].u,V[V.fuera].fecha),'| señal',tx(b.u,b.fecha)); print('E4 EXAMEN',tx(E.u,E.fecha),'| media línea peor',tx(E.up,E.fecha))
print(' b por temporada',b.groupby('temp').size().to_dict()); print(V[V.fuera].groupby('temp').size().to_dict()); print(b.groupby(['sn','sc']).u.agg(['size','sum']).sort_values('size',ascending=False).head(12).to_string()); D.to_pickle('e4_r.pkl')
