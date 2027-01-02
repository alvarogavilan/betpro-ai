import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('verif_mia.py').read())
e=P[P.ses<=2025]; c5={m:(g.E.quantile(.05),g.E.quantile(.95)) for m,g in e.groupby('m')}; print('cortes 5 %',{m:tuple(round(float(x),2) for x in v) for m,v in c5.items()})
ex=np.where((q.E>=c5[20][1])|(q.E<=c5[20][0]),5,np.where(s!=0,10,0))
for t in(5,10):
    for d in(0,.5,1.,1.5,2.):
        z=q.e*s-d; u=np.where(z>0,.909,np.where(z==0,0,-1.)); k=ex==t; print('CASAS tramo','0-5 %' if t==5 else '5-10 %',d,'peor',est(u[k],y[k]))
E=p.set_index(['id','m']).E; R['E']=[E[(i,m)] for i,m in zip(R.id,R.m)]; R['f5']=[x>=c5[m][1] or x<=c5[m][0] for x,m in zip(R.E,R.m)]
for n,g in (('Kalshi 0-5 %',R[R.f5]),('Kalshi 5-10 %',R[~R.f5])): print(n,est(g.u,g.d),{int(m):est(x.u,x.d) for m,x in g.groupby('m')},'acierto %.1f%%'%(100*(g.u>0).mean()))
ml=pd.read_parquet('dat/T.parquet',columns=['id','m','liga','ml','fin']); ml=ml[ml.liga=='m'].set_index(['id','m']); R['ml']=[ml.ml.get((i,m),np.nan) for i,m in zip(R.id,R.m)]; R['fa']=(R.tot-R.ml)*R.s
qs=q.e*s
for n,x in (('Kalshi fuerte',R.fa[R.f5]),('Kalshi todo',R.fa),('Kalshi min10 fuerte',R.fa[R.f5&(R.m==10)]),('Kalshi desc fuerte',R.fa[R.f5&(R.m==20)]),('Casas desc fuerte',qs[ex==5]),('Casas desc todo',qs[s!=0])):
    x=x.dropna(); print(f'{n:22s} n {len(x):5d}',' '.join(f'+{g}: {100*(x>-g-.01).mean():.1f}%→{1/(x>-g-.01).mean():.2f}' for g in(0,1,2,3,4,6)))
print('partidos con aviso por día (fuerte)',R[R.f5].groupby('d').size().describe()[['mean','50%','max']].to_dict(),'días',R[R.f5].d.nunique())
