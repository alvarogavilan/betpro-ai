# Uso: afinado.py <dir espn> <ncaab.pkl> <dir papel>   (reutiliza la carga de examen.py)
import sys,os,io,contextlib,numpy as np,pandas as pd
aqui=os.path.dirname(os.path.abspath(__file__)); src=open(aqui+'/examen.py').read().split("c1,c2,c3=")[0].rsplit('\n',1)[0]
exec(compile(src,'carga','exec'))
c2=pd.Timestamp('2018-12-16'); c3=pd.Timestamp('2021-08-01')
# tendencia de cada equipo en la temporada (sus partidos anteriores): TL y faltas del partido sobre la media de la liga
L=pd.concat([D[['fecha','temp','id','h','r_fta','r_fou']].rename(columns={'h':'e'}),D[['fecha','temp','id','a','r_fta','r_fou']].rename(columns={'a':'e'})]).sort_values(['fecha','id'])
g=L.groupby(['temp','e']); 
for m in('r_fta','r_fou'):
    s=L[m].fillna(0); n=L[m].notna().astype(float); L['S']=s; L['N']=n; cs=L.groupby(['temp','e']).S.cumsum()-s; cn=L.groupby(['temp','e']).N.cumsum()-n; L['e_'+m]=cs/(cn+6)
E=L.groupby('id')[['e_r_fta','e_r_fou']].sum(); D=D.join(E,on='id')
for c in('r_fta_rec','r_fou_rec','r_fta_car','r_fou_car'): D[c]=T[c].values
V=D[ok&D.to.between(90,220)&(D.pts>=70)&D.r_fta_rec.notna()&D.sp.notna()].copy()
F=['r_fta_rec','r_fou_rec','r_fta_car','r_fou_car','e_r_fta','e_r_fou','to','abs_sp','x1','x2']; V['abs_sp']=V.sp.abs(); V['x1']=V.r_fta_rec*V.e_r_fta; V['x2']=V.r_fou_rec*V.e_r_fou; V['z']=V.pts-V.to
def fit(a,l=200.):
    X=a[F].values; mu,sd=X.mean(0),X.std(0); X=(X-mu)/sd; y=a.z.clip(-45,45).values; b=np.linalg.solve(X.T@X+l*np.eye(len(F)),X.T@(y-y.mean())); return lambda q:y.mean()+((q[F].values-mu)/sd)@b,b
def inf(x,c='u'):
    u=x[c].values; return f'n {len(u):5d} acierta {100*(u>0).sum()/max((u!=0).sum(),1):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std(ddof=1)/len(u)**.5):.2f}'
A=V[V.fecha<c2].copy(); B=V[V.fecha>=c2].copy(); A['p']=np.nan
for t in sorted(A.temp.unique()): m=A.temp==t; f,_=fit(A[~m]); A.loc[m,'p']=f(A[m])
def bajo(x,q): return x.p<=x.groupby('temp').p.transform(lambda s:s.quantile(q))
R={q:inf(A[A.p<=A.p.quantile(q)]) for q in(.05,.10)}; print('validación cruzada <2018',R)
roi={q:A[A.p<=A.p.quantile(q)].u.mean() for q in R}; q=max(roi,key=roi.get); u=A.p.quantile(q); print('elegido',q,'umbral',round(u,2))
f,b=fit(A); print(dict(zip(F,b.round(2)))); B['p']=f(B); P=B[B.p<=u]
print('EXAMEN Menos',inf(P)); d=P.groupby('fecha').u.agg(['sum','size']); m=P.u.mean(); e=d['sum']-m*d['size']; print('z por días',round(m/(np.sqrt((e**2).sum())/len(P)),2)); print('18-21',inf(P[P.fecha<c3]),'| 21-26',inf(P[P.fecha>=c3])); print(' '.join(f"{t}:{100*g.u.mean():+.0f}%({len(g)})" for t,g in P.groupby('temp')))
up=A.p.quantile(1-q); M=B[B.p>=up]; print('espejo, Más con predicción alta (informativo) antes',inf(A[A.p>=up],'o'),'| después',inf(M,'o'))
for nom,x in (('entreno+elegir',A),('después',B)): print('informativo',nom,'los dos ≤10%',inf(x[(x.p_r_fta<=.1)&(x.p_r_fou<=.1)]),'| solo TL',inf(x[x.p_r_fta<=.1]),'| solo faltas',inf(x[x.p_r_fou<=.1]))
cost={0:.534,2:.582,4:.631,6:.685,8:.720}; print('precio real Kalshi:',' '.join(f'+{k}: acierta {100*(P.pts<P.to+k).sum()/(P.pts!=P.to+k).sum():.1f}% ROI {100*((P.pts<P.to+k).sum()/(P.pts!=P.to+k).sum()/c-1):+.1f}% |' for k,c in cost.items()))
