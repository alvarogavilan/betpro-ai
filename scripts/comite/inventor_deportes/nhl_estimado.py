"""P13: ganancia con cuota ESTIMADA. Para cada caso 2010-26 se pone la línea y la cuota mediana que ESPN BET/DraftKings dieron en 2025-26 a jugadores con la misma media de tiros."""
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('nhl_goles.py').read().replace('h=h[h.n>=30]','h=h[h.n>=15]').replace('h=h[h.season<20262027]','h.loc[h.season==20262027,"rest"]=99'))
T=t[(t.rest>2)].copy(); T['ms']=T.ms.astype(float); T=T[T.oo.between(1.3,3)]
print('calibración: props normales Más',z(r(T)),'Menos',z(r(T,'u')),'n',len(T))
T=T.sort_values('ms').reset_index(drop=True); A=T.ms.values
def linea(m):
    i=np.searchsorted(A,m); q=T.iloc[max(0,i-60):i+60]; L=q.lo.mode()[0]; x=q[q.lo==L]; return L,x.oo.median()
C=h[(h.n>=30)&(h.rest<=2)&(h.ms>=A.min())&(h.c_goals>=14)].copy(); C[['L','c']]=[linea(m) for m in C.ms]; C['g']=np.where(C.shots_on_goal>C.L,C.c-1,-1); C['caso']=C.c_goals.isin([19,29,39,49]); C['y']=C.season//10000+1
F=[('ENTRENO 2010-16',C.y<=2016),('ELEGIR 2017-20',C.y.between(2017,2020)),('CIEGO 2021-26',C.y>=2021),('todo',C.y>0)]
for nom,s in(('3 últimos partidos',C.rest<=2),('solo el último',C.rest==0),('penúltimo y anterior',C.rest.between(1,2))):
    for n,f in F: q=C[s&f&C.caso]; o=C[s&f&~C.caso]; print(f'{nom:22s} {n:16s} a un gol {z(q.g,q.k)} acierto {(q.g>0).mean():.3f} cuota {q.c.mean():.2f} | otros con >=14 goles {z(o.g,o.k)}')
q=C[C.caso&(C.rest<=2)]; print('5 % peor cuota',z(np.where(q.g>0,q.c*.95-1,-1),q.k),'| línea +0,5... acierto con una más',round((q.shots_on_goal>q.L+1).mean(),3)); a=q.groupby('y').g.agg(['size','mean','sum']).round(2); print(a.T.to_string()); print('años positivos',(a['mean']>0).sum(),'de',len(a))
q=q[q.y==2026]; print('abril 2026: n',len(q),'aciertos',(q.g>0).sum(),'€ a 50:',round(50*q.g.sum())); u=q[q.rest==0]; print('  solo último',len(u),(u.g>0).sum(),round(50*u.g.sum()))
R7=t[(t.rest<=2)&t.c_goals.isin([19,29,39,49])]; print('reales: cuota dada',[(n,l,c) for n,l,c in zip(R7.nom,R7.lo,R7.oo)],'\n  estimada para ellos',[linea(m) for m in R7.ms],'€ reales a 50:',round(50*r(R7).sum()))
rng=np.random.default_rng(5); P=C[C.rest<=2]; P=P.reset_index(drop=True); obs=P.g[P.caso].mean(); n=P.caso.sum(); print('azar: medias >= observada en 5000 repartos',np.mean([rng.choice(P.g.values,n,replace=False).mean()>=obs for _ in range(5000)]))
