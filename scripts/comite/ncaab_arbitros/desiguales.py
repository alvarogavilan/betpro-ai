# Uso: desiguales.py <espn> <ncaab.pkl> <papel>   ¿Falla la regla en los partidos muy desiguales?
import os
a=os.path.dirname(os.path.abspath(__file__)); exec(compile(open(a+'/afinado.py').read().replace("aqui=os.path.dirname(os.path.abspath(__file__))","aqui=a"),'af','exec'))
print('\n=== DESIGUALES'); C={0:.534,2:.582,4:.631}
def m(x,k=4):
    if len(x)<5: return f'n {len(x)}'
    w=(x.pts<x.to+k); n=(x.pts!=x.to+k); r=np.where(w,1/C[k]-1,np.where(n,-1.,0.)); return f'n {len(x):4d} acierta {100*w.sum()/n.sum():.1f}% ROI {100*r.mean():+5.1f}% z {r.mean()/(r.std()/len(r)**.5):+.2f}'
A['s']=A.abs_sp; B['s']=B.abs_sp; X=A[F].values; mu,sd=X.mean(0),X.std(0); i=F.index('abs_sp')
print('hándicap al ajustar: media',mu[i].round(1),'percentiles 90/95/99/máx',np.percentile(A.s,[90,95,99,100]))
P=B[B.p<=u].copy(); P['ptope']=P.p-b[i]*(P.s-P.s.clip(upper=18))/sd[i]; P['solo']=P.ptope>u
TR=(('<10',0,10),('10-18',10,18),('18-25',18,25),('>=25',25,99),('<18',0,18),('>=18',18,99))
for nom,g in (('2018-26',P),('2018-21',P[P.fecha<c3]),('2021-26',P[P.fecha>=c3])):
    print('--',nom,'total +0:',m(g,0),'| +4:',m(g))
    for t,l,h in TR: z=g[(g.s>=l)&(g.s<h)]; print(f'   {t:6s} línea {m(z,0)} | +2 {m(z,2)} | +4 {m(z)}')
    print('   entra SOLO por el hándicap: ',m(g[g.solo],0),'| +4',m(g[g.solo])); print('   con tope 18 sigue entrando: ',m(g[~g.solo],0),'| +4',m(g[~g.solo]))
print('todos los partidos del periodo, Menos +4, por hándicap:'); [print('  ',t,m(B[(B.s>=l)&(B.s<h)])) for t,l,h in TR]
g=P[P.fecha>='2023-08-01']; print('por temporada, <18 | >=18 (+4):'); [print('  ',t,m(x[x.s<18]),'|',m(x[x.s>=18])) for t,x in P.groupby('temp')]
P[['id','fecha','temp','to','sp','s','pts','p','ptope','solo','u','q']].to_pickle(PAP+'/P.pkl'); B[['id','fecha','temp','to','sp','s','pts','p','u']].to_pickle(PAP+'/B.pkl')
print('\n=== ESCALÓN (<18 puntos de hándicap)   antes de dic-2018 = validación cruzada')
def rachas(x,k,c): 
    w=np.where(x.pts<x.to+k,c-1,np.where(x.pts==x.to+k,0,-1.)); s=w.cumsum(); return (np.maximum.accumulate(np.r_[0,s])-np.r_[0,s]).max()
MIN={0:1.87,2:1.70,4:1.57}
Q=A[A.p<=u]
for nom,g in (('antes 2018',Q),('2018-21',P[P.fecha<c3]),('2021-26',P[P.fecha>=c3]),('2018-26',P)):
    g=g[g.s<18].sort_values('fecha')
    for k in (0,2,4):
        w=(g.pts<g.to+k).values; n=(g.pts!=g.to+k).values; r=np.where(w,MIN[k]-1,np.where(n,-1.,0)); d=pd.Series(r).groupby(g.fecha.values).sum(); me=pd.Series(r).groupby(g.fecha.dt.strftime('%Y-%m').values).sum()
        print(f'  {nom:10s} +{k} precio real {m(g,k)} | a la cuota MÍNIMA {MIN[k]}: ROI {100*r.mean():+.1f}% z {r.mean()/(r.std()/len(r)**.5):+.2f} peor racha {rachas(g,k,MIN[k]):.1f} importes, días verdes {100*(d>0).mean():.0f}%, meses {100*(me>0).mean():.0f}%')
