"""Informativo, tras abrir el CIEGO de la única que pasó (señal E 10 % extremo, primer momento). No cambia el veredicto."""
import sys; sys.argv=['x']
import runpy,pandas as pd,numpy as np,pickle; from importlib.machinery import SourceFileLoader
sys.path[:0]=['/home/user/betpro-ai/scripts/comite/ola4/directo','/home/user/ag_datos/ola6/nba_directo/prog']
import examen as X; from examen import est,S,CUT,MM,lado,pay
tx=lambda u,d:'n%4d %+6.1f%% z%+5.2f'%est(u,d)
def regla(q=(2,3),col='2',S=S,juega=None,ms=MM,corte=None):
    j=S.juega if juega is None else juega; a=S[j&S.m.isin(ms)].copy(); lo=a.m.map(lambda m:(corte or CUT)[m]['E'][q[0]]); hi=a.m.map(lambda m:(corte or CUT)[m]['E'][q[1]]); a['s']=np.where(a.E>=hi,1,np.where(a.E<=lo,-1,0)); a=a[a.s!=0].sort_values(['id','w']).drop_duplicates('id'); y=(a.fin>a.L)*1.
    a['u']=np.where(a.s>0,pay(a['a'+col]/100,y),pay(1-a['b'+col]/100,1-y)); return a
a=regla(); f3=lambda a:' | '.join(tx(a.u[a.fa==k],a.dia[a.fa==k]) for k in (1,2,3))+' || todo '+tx(a.u,a.dia)
print('regla             ',f3(a)); 
b=a.copy(); y=(b.fin>b.L)*1.; b['u']=np.where(b.a3.notna()&b.b3.between(1,99)&b.a3.between(1,99),np.where(b.s>0,pay(b.a3/100,y),pay(1-b.b3/100,1-y)),np.nan); print('comprando ≥210 s  ',f3(b))
print('horquilla ≤3      ',f3(regla(juega=S.juega&(S.a2-S.b2<=3))));
print('cortes 25 %       ',f3(regla((0,1))))
for s,n in ((1,'Más'),(-1,'Menos')): print('lado',n.ljust(13),f3(a[a.s==s]))
for m in MM: print('momento',m.ljust(10),f3(a[a.m==m]))
c=a[a.fa==3]; d=c.dia.sort_values().iloc[len(c)//2]; print('ciego mitades',tx(c.u[c.dia<d],c.dia[c.dia<d]),'|',tx(c.u[c.dia>=d],c.dia[c.dia>=d])); g=a.groupby('dia').u.sum().sort_values(); z=a[~a.dia.isin(g.index[-3:])]; print('sin los 3 mejores días',tx(z.u,z.dia)); print('por mes',a.groupby(a.dia.str[:7]).u.agg(['size','mean']).round(3).T.to_string())
x=a[a.ML.notna()]; e=x.s*(x.fin-(x.pts*0+x.ML)); print('puntos a favor frente a la línea media viva en c1: %.2f ± %.2f'%(e.mean(),e.std()/len(e)**.5)); lin=np.floor(x.ML)+.5
for k in (0,.5,1,2): w=x.s*(x.fin-x.ML)-k; print(f'  línea {k} peor: acierta {100*(w>0).mean():.1f} %  a 1,83 {100*((w>0).mean()*1.83-1):+.1f} %')
r=np.random.default_rng(1); J=S[S.juega].copy(); J['mes']=J.dia.str[:7]; t=[]
for i in range(1000):
    J['E']=S.E[J.index].groupby([J.m,J.mes]).transform(lambda v:r.permutation(v.values)); t.append(regla(S=J).u.mean())
print('azar barajado dentro de mes y momento: media %.1f %%, iguala o supera %.1f %%'%(100*np.mean(t),100*np.mean(np.array(t)>=a.u.mean())))
h=S[S.juega&(S.fa<3)]; print('\nSOLO ENTRENO+ELEGIR. Comprar siempre:',' · '.join(f"{m} Más {100*h[h.m==m].mas2.mean():+.1f} % Menos {100*h[h.m==m].men2.mean():+.1f} % (n {(h.m==m).sum()})" for m in MM))
def ols(y,d,g):
    M=np.c_[np.ones(len(d)),d.values.astype(float)]; XX=np.linalg.inv(M.T@M); b=XX@M.T@y; e=(y-M@b)[:,None]*M; q=pd.DataFrame(e).groupby(np.asarray(g)).sum().values; V=XX@(q.T@q)@XX; return [f'{c} {x:+.2f}(±{v:.2f})' for c,x,v in zip(['cte',*d.columns],b,np.sqrt(np.diag(V)))]
for m in MM:
    k=S[(S.m==m)&(S.fa<3)&S.ML.notna()]; c=['rit','d_fta','s3','s2','d_q','tf','am']
    print(m,'n',len(k),'\n   final − línea viva:            ',' '.join(ols((k.fin-k.ML).values,k[c],k.dia))); print('   precio − previsión del modelo: ',' '.join(ols((k.ML-k.Fm).values,k[c],k.dia))); print('   final − línea viva sobre E:   ',ols((k.fin-k.ML).values,k[['E']],k.dia)[1],'y sobre G',ols((k.fin-k.ML).values,k[['G']].fillna(0),k.dia)[1])
T=X.T; T=T[T.id.isin(h.id)]; T['tr']=pd.cut(T.a2,[0,10,20,35,50,65,80,90,99]); T['mas']=pay(T.a2/100,T.yy); T['men']=pay(1-T.b2/100,1-T.yy); print(T[T.m.isin(MM)].groupby(['m','tr']).agg(n=('mas','size'),partidos=('id','nunique'),mas=('mas',lambda v:round(100*v.mean(),1)),men=('men',lambda v:round(100*v.mean(),1))).unstack(0)[['partidos','mas','men']].to_string())
