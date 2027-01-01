"""Lo normal de cada sitio y la rareza de cada partido, solo con previsiones GFS (SIN resultados). Uso: clima.py <carpeta con lista.pkl, sitios.csv, gfs/>
Normal = media de las previsiones de la víspera en ese sitio, misma hora UTC (tramo de 3 h), otros años, ±12 días de calendario, mínimo 8 fechas."""
import sys,glob,numpy as np,pandas as pd
D=sys.argv[1]; A=pd.read_pickle(D+'/lista.pkl').reset_index(drop=True); S=pd.read_csv(D+'/sitios.csv').round(2); ix={k:i for i,k in enumerate(zip(S.lat,S.lon))}
F=sorted(glob.glob(D+'/gfs/g_*.npz')); Z=[np.load(f) for f in F]; R=np.concatenate([z['R'] for z in Z]).astype('f4'); dia=pd.to_datetime(np.concatenate([z['dia'] for z in Z])); h=np.concatenate([z['h'] for z in Z])
X=np.stack([R[:,0],np.hypot(R[:,1],R[:,2])*2.23694,R[:,3]],1); del R   # T °C, viento mph, lluvia mm/6 h
doy=dia.dayofyear.values; an=dia.year.values; fila={k:i for i,k in enumerate(zip(dia,h))}
i=np.array([fila.get(k,-1) for k in zip(A.dia,A.h)]); j=np.array([ix[k] for k in zip(A.lat.round(2),A.lon.round(2))]); v=np.array([ix.get((round(a,2),round(b,2)),-1) if a==a else -1 for a,b in zip(A.vla.astype(float),A.vlo.astype(float))])
print('partidos',len(A),'sin previsión',(i<0).sum()); O=np.full((len(A),13),np.nan,'f4'); U=pd.Series(range(len(A)))[i>=0].groupby(i[i>=0]).indices; pos=np.where(i>=0)[0]
for f,q in U.items():
    q=pos[q]; dd=np.abs(doy-doy[f]); dd=np.minimum(dd,365-dd); m=(h==h[f])&(dd<=12)&(an!=an[f]); C=X[m]; n=(~np.isnan(C[:,0])).sum(0); J=j[q]; O[q,:3]=X[f][:,J].T; nn=n[J]; O[q,12]=nn
    if m.sum()<8: continue
    O[q,3:6]=np.nanmean(C[:,:,J],0).T; O[q,6]=np.nanmean(C[:,2][:,J]>=2,0); O[q,7]=np.nanmean(C[:,2][:,J]>=5,0); O[q,8]=np.nanstd(C[:,1][:,J],0)
    k=v[q]; O[q,9]=np.where(k>=0,np.nanmean(C[:,0][:,k],0),np.nan)
for c,nm in enumerate(['T','V','L','nT','nV','nL','f2','f5','sV','nTvis']): A[nm]=O[:,c]
A['n']=O[:,12]; m=an>0; A['anual']=np.nanmean(X[:,0],0)[j]; A.loc[A.n<8,['nT','nV','nL','f2','f5','sV','nTvis']]=np.nan
A['dT'],A['dV']=A['T']-A.nT,A.V-A.nV; A.to_pickle(D+'/clima.pkl')
p=lambda s:s.quantile([.01,.025,.05,.1,.5,.9,.95,.975,.99]).round(1).tolist()
for g,a in A.groupby('src'): print(g,len(a),'con normal',a.nT.notna().sum(),'dV',p(a.dV),'dT',p(a.dT),'nV',p(a.nV))
a=A[A.nT.notna()]; print('todos dV P95',a.dV.quantile(.95),'P97.5',a.dV.quantile(.975))
print('calor: dT>=8',(a.dT>=8).sum(),'y T>=22',((a.dT>=8)&(a['T']>=22)).sum(),'y T>=25',((a.dT>=8)&(a['T']>=25)).sum(),'dT>=6 y T>=25',((a.dT>=6)&(a['T']>=25)).sum()); w=a[a.nT>=20]; print('sitio-fecha cálido nT>=20',len(w),'dT',p(w.dT)); w=a[a.anual>=20]; print('sitio cálido anual>=20',len(w),'dT',p(w.dT))
for f in ('f2','f5'):
    for c in (.03,.05,.1): print('lluvia rara',f,c,'L>=2',((a[f]<=c)&(a.L>=2)).sum(),'L>=5',((a[f]<=c)&(a.L>=5)).sum(),'partidos',(a[f]<=c).sum())
print('visita templada: dT>=8,T>=22 y normal visitante <= T-10',((a.dT>=8)&(a['T']>=22)&(a.nTvis<=a['T']-10)).sum())
