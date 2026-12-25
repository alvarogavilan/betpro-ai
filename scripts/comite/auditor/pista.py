import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
from math import comb
D,C=datos(); D['f']=np.where(D.temp<=2015,1,np.where(D.temp<=2019,2,3)); D['q']=D.qu.where(D.qu.between(1.6,2.3),1.909); val=D.to.between(90,220)&(D.pts>=70)
D['z']=(D.pts-D.to).clip(-45,45); D['u']=liq(D.pts,D.to,D.q); us=(val&D.neu.astype(bool)&D.sede.notna()).values
D['m']=memoria(D,D.z.values,D.sede.astype(str).values,us); P=D[D.m<=-3.19]; c=P.f==3
print('a) réplica',r(P.u,P.dia),'\n   antes',r(P.u[~c]),'| 2020-26',r(P.u[c],P.dia[c]))
D.to_pickle(S+'pista.pkl')
print('d) cuota real en',f'{(P.qu!=1.909).mean():.0%}','fuentes',P.fuente.value_counts().to_dict(),'| a 1,909 fija',r(liq(P.pts,P.to,1.909)),'| cuota media ciego',round(P.q[c].mean(),3)); print(P.groupby('fuente').q.describe()[['count','mean','min','max']])
# b) línea contaminada
for n,g in (('neutrales',D[us]),('regla',P),('todos',D[val])):
    for fu in('sbr','espn'):
        x=g[(g.fuente==fu)&g.too.notna()&(g.too.between(90,220))]; 
        if len(x)<30: continue
        a=x.to-x.too; b=x.pts-x.too; s=np.cov(a,b)[0,1]/a.var(); print(f'b) {n:9s} {fu:4s} n {len(x)} pendiente resultado~movimiento {s:.2f} ± {np.sqrt((b-s*a).var()/a.var()/len(x)):.2f} · movimiento medio {a.mean():+.2f} · |mov|>8: {(a.abs()>8).mean():.1%}')
x=D[val&D.s_to.notna()&D.e_to.notna()]; print('   SBR y ESPN a la vez',len(x),'dif media',(x.s_to-x.e_to).mean().round(2) if len(x) else '','|dif|>2',(x.s_to.sub(x.e_to).abs()>2).mean() if len(x) else '')
# c) marca neutral
N=D[us]; casa=D[~D.neu.astype(bool)].groupby(['h','temp']).sede.agg(lambda s:s.mode().iat[0] if len(s.mode()) else None); k=pd.Series(list(zip(P.h,P.temp)),P.index).map(casa); print('c) neutrales en la pista habitual del local (regla)',(k==P.sede).mean().round(3),r(P.u[k==P.sede]),'| resto',r(P.u[k!=P.sede]))
S2=D[val&~D.neu.astype(bool)&D.sede.isin(P.sede)]; print('   en esas sedes, partidos NO marcados neutral',len(S2))
# e) apertura y casas
x=P[P.too.between(90,220)]; print('e) apertura',r(liq(x.pts,x.too,1.909),x.dia),'| 2020-26',r(liq(x.pts,x.too,1.909)[x.f==3]),'| movimiento',(x.to-x.too).mean().round(2),'| mismos al cierre',r(x.u))
CC=C[C.id.isin(P.id)&C.ou.between(90,220)&~C.casa.isin(['accuscore','teamrankings','numberfire','consensus','Titanbets','betegy'])&~C.casa.str.contains('Live')].merge(P[['id','pts','dia','to']],on='id'); CC['u']=liq(CC.pts,CC.ou,CC.qu.where(CC.qu.between(1.6,2.3),1.909))
for h,g in CC.groupby('casa'):
    if len(g)>40: print('   ',h,r(g.u),'dif con cierre',(g.ou-g.to).mean().round(2))
g=CC.groupby('id'); pe=g.apply(lambda y:pd.Series(dict(pts=y.pts.iat[0],mn=y.ou.min(),md=y.ou.median(),mx=y.ou.max(),n=len(y))),include_groups=False); pe=pe[pe.n>=2]; print('   varias casas: peor línea',r(liq(pe.pts,pe.mn,1.909)),'| mediana',r(liq(pe.pts,pe.md,1.909)),'| mejor',r(liq(pe.pts,pe.mx,1.909)))
# f) de dónde sale la memoria
for n,w in(('mismo torneo (≤30 días)',(1,30)),('temporadas anteriores (>200 días)',(200,99999)),('año anterior (200-500)',(200,500)),('más viejo (>500)',(501,99999))):
    m=memoria(D,D.z.values,D.sede.astype(str).values,us,ventana=w); D['mm']=m
    for v in(-3.19,):
        a=D[(D.mm<=v)]; print(f'f) memoria solo {n} ≤{v}',r(a.u[a.f<3]),'| 2020-26',r(a.u[a.f==3]),'| r',np.round([np.corrcoef(D.mm[us&~np.isnan(m)&(D.f==k)],D.z[us&~np.isnan(m)&(D.f==k)])[0,1] for k in(1,2,3)],3))
# h) regresión sin escoger cola
for n,k in(('≤2019',D.f<3),('2020-26',D.f==3)):
    x=D[us&D.m.notna()&k]; s=np.cov(x.m,x.z)[0,1]/x.m.var(); a=x.z.mean()-s*x.m.mean(); se=np.sqrt((x.z-a-s*x.m).var()/x.m.var()/len(x)); co=x[x.m<=-3.19]; print(f'h) {n}: n {len(x)} pendiente {s:.2f} ± {se:.2f}, constante {a:+.2f}; en la cola memoria media {co.m.mean():.2f} → esperado {a+s*co.m.mean():+.2f} puntos, real {co.z.mean():+.2f} ± {co.z.std()/len(co)**.5:.2f}; desv {co.z.std():.1f}')
# i) esta temporada
x=P[P.temp==2026]; g=int((x.u>0).sum()); n=int((x.u!=0).sum())
for p in(.592,.56,.54,.50): print(f'i) P(≤{g} de {n} | {p:.0%}) = {sum(comb(n,i)*p**i*(1-p)**(n-i) for i in range(g+1)):.3f}',end=' · ')
print(); print(x.groupby('pista').agg(n=('u','size'),u=('u','sum'),z=('z','mean')).to_string()); print('temporadas ciego',P[c].groupby('temp').u.agg(['size','mean']).round(3).T.to_string())
