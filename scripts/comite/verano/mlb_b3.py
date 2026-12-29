"""Anexo B3: 2022-23 al cierre y campos de techo móvil abierto. Uso: python3 mlb_b3.py <mlb_ap.pkl>"""
import sys,numpy as np,pandas as pd
J=pd.read_pickle(sys.argv[1]); G=pd.read_pickle(sys.argv[1]+'.todos'); CO=J[J.f==1].pm.quantile(.95); X=lambda o,t:np.c_[np.ones(len(o)),o,t]; b,_,_,_=np.linalg.lstsq(X(J.out,J.ta),J.pm,rcond=None); print('coef',b.round(5),'corte',CO.round(4),'→ con viento 0 hacen falta',((CO-b[0])/b[2]).round(1),'°F sobre lo normal')
def inf(u): u=np.asarray(u,float); u=u[~np.isnan(u)]; return f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):4.1f}% {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)} {u.sum():+.1f}'
U=lambda d,l,q:np.where(d.runs>l,q-1,np.where(d.runs<l,-1.,0))
G=G[(G.tipo=='R')&~G.cubierto&~(G.sched_ent==7)]
def nor(D):   # normal de estadio y mes con años anteriores, techo abierto
    g=D.groupby(['venue','mes','temp']).w_temp.agg(['sum','count']).reset_index(); o=[]
    N={}
    for (v,m),x in g.groupby(['venue','mes']):
        for y in range(2010,2027): p=x[x.temp<y]; N[v,m,y]=p['sum'].sum()/p['count'].sum() if p['count'].sum()>=15 else np.nan
    return np.array([N.get(k,np.nan) for k in zip(D.venue,D.mes,D.temp)])
A=G[G.ab].copy(); A=A[A.temp.isin([2022,2023])&A.linea.between(5,16)].copy(); A['pmx']=X(A.fc_out,A.fc_temp_f-(A.tf-A.ta))@b; print('2022-23 con previsión',A.pmx.notna().groupby(A.temp).sum().to_dict()); s=A.pmx>=CO
print('2022-23 AL CIERRE',inf(U(A[s],A[s].linea,A[s].c_mas.fillna(1.9))),{int(y):inf(U(x,x.linea,x.c_mas.fillna(1.9))) for y,x in A[s].groupby('temp')},'casas',A[s].espn_prov.value_counts().head(4).to_dict(),'| base Más',inf(U(A,A.linea,A.c_mas.fillna(1.9))))
R=G[G.techo_movil].copy(); R['pmx']=X(np.where(R.temp>=2022,R.fc_out,R.of_out),np.where(R.temp>=2022,R.fc_temp_f,R.w_temp)-nor(R))@b; s=R.pmx>=CO; o=s&R.ap.between(5,16); q=R.qo.fillna(1.89)
print('TECHO MÓVIL ABIERTO, apertura',inf(U(R[o],R[o].ap,q[o])),{f'{a}-{z}':inf(U(R[o&R.temp.between(a,z)],R[o&R.temp.between(a,z)].ap,q[o&R.temp.between(a,z)])) for a,z in((2011,2015),(2016,2021),(2024,2026))},'| base',inf(U(R[R.ap.between(5,16)],R[R.ap.between(5,16)].ap,q[R.ap.between(5,16)])))
c=s&R.temp.isin([2022,2023])&R.linea.between(5,16); print('  2022-23 cierre',inf(U(R[c],R[c].linea,R[c].c_mas.fillna(1.9)))); print(R[o].groupby('loc').size().to_dict())
