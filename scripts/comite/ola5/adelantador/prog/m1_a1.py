"""A1: modelo B de apertura_mlb, coeficientes y corte 2011-15, en 2022-23 con apertura de Bet365. argv1 = 'nuevo' (solo 2022-23) | 'bet365' (también 2021, 24, 25 con Bet365)"""
import sys,io,contextlib,numpy as np,pandas as pd
modo=sys.argv[1]; G0=pd.read_pickle('/home/user/ag_datos/verano/mlb_ap.pkl.todos').reset_index(drop=True); p=pd.read_pickle('../sbr_mlb/prin.pkl').set_index('pk')
ys=[2022,2023] if modo=='nuevo' else [2021,2022,2023,2024,2025]; k=G0.temp.isin(ys)&(G0.tipo=='R')
for a,b in(('ap','ap'),('ci','ci'),('qo','ao'),('qu','au')): G0.loc[k,a]=G0.pk[k].map(p[b])
G0.to_pickle('/tmp/claude-0/g0.pkl') if False else None
src=open('/home/user/betpro-ai/scripts/comite/apertura_mlb/estudio.py').read()
src=src.replace("G=pd.read_pickle(sys.argv[1])","G=G0.copy()").replace("2019,2021,2024","2019,2021,2022,2023,2024").split("P={}; PC=[.1]")[0]
with contextlib.redirect_stdout(io.StringIO()): exec(src)
Z=X[F].astype(float); mu,sd=Z[X.f==1].mean(),Z[X.f==1].std(); Z=((Z-mu)/sd).fillna(0).clip(-4,4); Z['c']=1.
y=(X.runs-X.ap).clip(-12,12); T=(X.f==1)&y.notna(); w=np.linalg.solve(Z[T].T@Z[T]+50*np.eye(11),Z[T].T@y[T]); s=pd.Series(Z.values@w,index=X.index); c=s[T].quantile(.1); X['s']=s; print('coef',np.round(w,3),'corte',round(c,3))
def r(d,l='ap',q='qn',e=0):
    L=d[l]+e; u=np.where(d.runs<L,d[q]-1,np.where(d.runs>L,-1.,0)); u=pd.Series(u,d.index)[L.notna()]; 
    if len(u)<10: return f'n {len(u)}'
    m=u.mean(); z=m*len(u)/np.sqrt((((u-m).groupby(d.d).sum())**2).sum()); return f'n {len(u):4d} ROI {100*m:+5.1f}% z {z:+.2f}'
S=X[s<=c]; S=S.assign(qc=S.pk.map(p.cu).fillna(1.89))
N=S[S.temp.isin([2022,2023])] if modo=='nuevo' else S
print('CONTROL 2011-15',r(S[S.f==1]),'| 2016-21',r(S[S.f==2])); 
if modo=='nuevo':
    print('EXAMEN A1 2022-23',r(N),{t:r(N[N.temp==t]) for t in(2022,2023)},'\n media peor',r(N,e=-.5),'| cierre',r(N,'ci','qc'),'| todos a Menos',r(X[X.temp.isin([2022,2023])]),'| mov medio',(N.ci-N.ap).mean().round(3)); print(' sin 5 mejores días',r(N[~N.d.isin(pd.Series(np.where(N.runs<N.ap,N.qn-1,np.where(N.runs>N.ap,-1,0)),N.index).groupby(N.d).sum().nlargest(5).index)]))
else: print('CON BET365',{t:(r(S[S.temp==t]),'cierre',r(S[S.temp==t],'ci','qc')) for t in ys})
