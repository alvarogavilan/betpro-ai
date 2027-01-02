# réplica del descanso y tabla única. Mismos argumentos que cruce.py
import sys,os
F_='/home/user/betpro-ai/scripts/comite/basket_vivo/cruce.py'; sys.path.insert(0,os.path.dirname(F_))
exec(compile(open(F_).read().split("print('\\nKalshi, precio real")[0].replace('__file__','F_'),'c','exec'))
S='/home/user/ag_datos/ola6/baloncesto/datos/'; import json
B['l2_']=B.l2; c=['id','fecha','temp','to','sp','z','pm','trio']+list(dict.fromkeys(F1)); c=list(dict.fromkeys(c)); b=B[c].copy(); b['muestra']=np.where(b.temp<2018,'casas 2010-17','casas 2018-20')
def casas(i,k):   # línea justa −k: precio de compra de «Más» interpolado entre vecinas (con comisión)
    L,q,Y=Q[(i,60)]; ok=~np.isnan(q).any(1)&(q[:,1]-q[:,0]<=12)&(q[:,1]<100)&(q[:,1]>0); L,q=L[ok],q[ok]; o=np.argsort(L); return L[o],q[o,1]/100
def coste(i,linea):
    L,p=casas(i,0); j=np.searchsorted(L,linea)
    if len(L)<2 or j==0 and L[0]!=linea or j>=len(L): return np.nan
    c=p[j] if L[j]==linea else p[j-1]+(linea-L[j-1])/(L[j]-L[j-1])*(p[j]-p[j-1]); return c+.07*c*(1-c)
D['base']=np.ceil(D.ml-.5)+.5
for k in(0,2,4): D[f'c{k}']=[coste(i,x-k) for i,x in zip(D.id,D.ml)]; D[f'b{k}']=[coste(i,x-k) for i,x in zip(D.id,D.base)]
x=[compra(i,60,1) for i in D.id]; D['cu']=[y[0] if y else np.nan for y in x]; D['ugan']=[y[2] if y else np.nan for y in x]; D['tot']=D.real+D.p1
D['sp']=D.id.map(U.sp); D['muestra']='Kalshi 2025-26'; D.to_pickle(S+'kal.pkl'); b.to_pickle(S+'casas.pkl')
json.dump(dict(alto=float(alto),corte=float(q0[1]),aj_f1={v:[float(b[b.temp<2015][v].quantile(.01)),float(b[b.temp<2015][v].quantile(.99))] for v in F1},todo_f1={v:[float(b[v].quantile(.01)),float(b[v].quantile(.99))] for v in F1}),open(S+'cortes.json','w'))
# modelo de casas topado: misma regresión, variables en el borde 1-99 % del ajuste
g,_=ridge(E,F1); t=B.copy()
for v in F1: l,h=E[v].quantile([.01,.99]); t[v]=t[v].clip(l,h)
pt=g(t); 
for y in E.temp.unique(): k=(B.temp==y).values; pt[k]=ridge(E[E.temp!=y],F1)[0](t[k])
pd.DataFrame(dict(id=B.id,pt=pt)).to_pickle(S+'topado_casas.pkl')
t=D.copy()
for v in F1: l,h=b[v].quantile([.01,.99]); t[v]=t[v].clip(l,h)
pd.DataFrame(dict(id=D.id,pt=M['m']+((t[M['F']].values.astype(float)-M['mu'])/M['sd'])@np.array(M['b']))).to_pickle(S+'topado_kal.pkl')
s=(B.trio>=alto)&(B.pm>=q0[1]); u=pg(B.z.values); print('réplica casas',ff(u[s]),'| 2010-17',ff(u[s&(B.temp<2018)]),'| 2018-20',ff(u[s&(B.temp>=2018)]))
s=(D.trio>=alto)&(D.pm>=q0[1]); print('réplica Kalshi',ff(D.ugan[s].dropna().values),'señales',s.sum())
