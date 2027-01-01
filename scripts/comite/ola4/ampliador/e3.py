import json,numpy as np,pandas as pd; from comun import *
P=pd.read_pickle('/home/user/ag_datos/verano/mlb_ap.pkl.todos'); P=P[(P.tipo=='R')&P.v_nombre.isin(['Miller Park','Safeco Field','Rogers Centre'])&P.ap.notna()].copy()
T0={k.split('|')[0]:v[0] for k,v in json.load(open('e3_t.json')).items()}; W0={k.split('|')[0]:v for k,v in json.load(open('e3_uv.json')).items()}; W1=json.load(open('e3_gfs.json'))
def f(r):
    k=str(r.pk)
    if r.temp<=2019: return [T0.get(k,np.nan),*W0.get(k,[np.nan]*2)]
    v=W1.get(k,[np.nan]*3); return [v[0]*1.8+32,v[1],v[2]]
P[['Tp','u_','v_']]=[f(r) for r in P.itertuples()]; P=P[P.Tp.notna()&P.u_.notna()]; P['per']=np.where(P.temp<=2019,'2011-19','2021-26'); a=np.radians(P.v_azimut); P['fu']=P.u_*np.sin(a)+P.v_*np.cos(a); P['mes']=pd.to_datetime(P.fecha_l).dt.month
def raro(G,c):
    s=G.groupby(['v_nombre','mes','temp'])[c].agg(['sum','count']); m=s.groupby(['v_nombre','mes']).sum(); k=pd.MultiIndex.from_frame(G[['v_nombre','mes']]); k2=pd.MultiIndex.from_frame(G[['v_nombre','mes','temp']]); x=m.reindex(k).values-s.reindex(k2).values; return G[c]-np.where(x[:,1]>=15,x[:,0]/np.maximum(x[:,1],1),np.nan)
P=pd.concat([g.assign(dw=raro(g,'fu'),dt=raro(g,'Tp')) for _,g in P.groupby('per')]); P=P[P.dw.notna()&(P.temp>2010)&P.ap.between(5,16)&P.runs.notna()].copy()
P['I']=3*P.dw+.33*P.dt; P['C']=-.04668+.00156*P.fu+.01414*P['dt']; P['q']=P.qo.where(P.qo.between(1.5,2.6)).fillna(1.89); P['u']=liq(P.runs,P.ap,1,P.q); P['up']=liq(P.runs,P.ap,1,P.q,-.5); P['dd']=P.fecha_l.astype(str)
k=(P.I>=29.7)|(P.C>=.1522); E=P[k]; print('partidos',len(P),'abiertos',(~P.cubierto.astype(bool)).sum(),'corr viento previsto-oficial (abiertos)',round(P[~P.cubierto.astype(bool)].fu.corr(P.of_out),2),'| todos Más',tx(P.u,P.dd))
print('E3 EXAMEN',tx(E.u,E.dd),'| media peor',tx(E.up,E.dd),'| cuota real',E.qo.notna().sum(),round(E.qo.mean(),3))
ab=~E.cubierto.astype(bool)
for n,z in(('abiertos',E[ab]),('cerrados',E[~ab]),('vuelo',E[E.I>=29.7]),('vuelo abiertos',E[(E.I>=29.7)&ab]),('calor',E[E.C>=.1522]),('calor abiertos',E[(E.C>=.1522)&ab]),('solo calor sin vuelo',E[E.I<29.7])): print('  ',n,tx(z.u,z.dd))
for c in('v_nombre','per','mes'): print('  ',{x:tx(g.u,g.dd) for x,g in E.groupby(c)})
print('por año',E.groupby('temp').size().to_dict()); P.to_pickle('e3_r.pkl')
