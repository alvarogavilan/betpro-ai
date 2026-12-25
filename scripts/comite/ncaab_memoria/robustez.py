# Uso: robustez.py <ncaab.pkl> <ncaaw.pkl>
import sys,os; exec(compile(open(os.path.dirname(os.path.abspath(__file__))+'/memoria.py').read().split("if __name__")[0],'m','exec'))
N=D.neu.values.astype(bool); k=s('sede').where(D.neu); D['p']=memo(k,730,10); D['np']=D.groupby('sede').cumcount()
B0=D[D.f<3]; u=np.nanquantile(B0.p,.10); print('umbral',round(u,2),'partidos neutrales con memoria',D.p.notna().sum())
print('antes ',tx(inf(D.uM[(D.f<3)&(D.p<=u)])),'| ciego',tx(inf(D.uM[(D.f==3)&(D.p<=u)])),'| todo',tx(inf(D.uM[D.p<=u])))
for q in(.05,.10,.15,.20,.30,.5): v=np.nanquantile(B0.p,q); print(f'1. {q:.0%} (≤{v:+.2f}) antes {tx(inf(D.uM[(D.f<3)&(D.p<=v)]))} | ciego {tx(inf(D.uM[(D.f==3)&(D.p<=v)]))}')
print('   neutrales sin filtrar',tx(inf(D.uM[N])),'| neutrales sin memoria previa',tx(inf(D.uM[N&D.p.isna()])),'| memoria alta (Más, 10 %)',tx(inf(D.uO[D.p>=np.nanquantile(B0.p,.9)])))
P=D[D.p<=u]; g=P.groupby('sede').uM.agg(['size','sum']).sort_values('sum',ascending=False); print('2. pistas',len(g),'las que más suman',g.head(6).values.tolist(),'peor caso quitando una',round(min((P.uM.sum()-r['sum'])/(len(P)-r['size']) for _,r in g.iterrows())*100,1),'% | quitando las 3 mejores',round(100*P.uM[~P.sede.isin(g.index[:3])].mean(),1),'%')
d=P.groupby('fecha').uM.agg(['sum','size']); m=P.uM.mean(); e=d['sum']-m*d['size']; print('   z agrupando por día',round(m/(np.sqrt((e**2).sum())/len(P)),2),end=' | '); d=P.groupby('sede').uM.agg(['sum','size']); e=d['sum']-m*d['size']; print('por pista',round(m/(np.sqrt((e**2).sum())/len(P)),2))
mes=P.fecha.dt.month
for n,x in(('nov-dic',mes.isin([11,12])),('ene-feb',mes.isin([1,2])),('marzo-abril',mes.isin([3,4]))): print('5.',n,tx(inf(P.uM[x])))
print('   por temporada',' '.join(f'{y}:{100*x.mean():+.0f}%({len(x)})' for y,x in P.uM.groupby(P.temp))); print('   residuo medio',round(P.z.mean(),2),'puntos · acierta con +4',round(100*(P.pts<P.to+4).sum()/(P.pts!=P.to+4).sum(),1),'+2',round(100*(P.pts<P.to+2).sum()/(P.pts!=P.to+2).sum(),1),'· línea 1 punto peor',round(100*np.where(P.pts<P.to-1,.909,np.where(P.pts>P.to-1,-1,0)).mean(),1),'%')
rng=np.random.default_rng(1); I=np.where(N)[0]; X=D.iloc[I].reset_index(drop=True); sem=X.groupby(['temp',X.fecha.dt.month]).ngroup().values; base=X.sede.values.copy(); real=P.uM.mean(); D0=D; peor=0; R=[]
D=X; dia=(D.fecha-pd.Timestamp('2000-01-01')).dt.days.values; zz=D.z.values
import time; t0=time.time()
while len(R)<1000 and time.time()-t0<55:
    q=base.copy()
    for c in np.unique(sem): i=np.where(sem==c)[0]; q[i]=q[rng.permutation(i)]
    p=memo(pd.Series(q).map(str),730,10); w=np.nanquantile(p[D.f<3],.10); R.append(D.uM[p<=w].mean())
print(f'4. azar: {len(R)} repartos, media {100*np.mean(R):+.1f}%, máximo {100*max(R):+.1f}%, iguales o mejores que {100*real:+.1f}%: {sum(r>=real for r in R)}')
