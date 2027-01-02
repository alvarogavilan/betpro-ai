import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
u=cargar(); u=u[(u.nsel==2)&u.back.notna()]; net=1+(u.back-1)*(1-COM); u['c']=1/net
m=u.groupby('mid').agg(dep=('dep','first'),tipo=('tipo','first'),ev=('ev','first'),c=('c','sum'),vb=('vb','min'),n=('c','size')); m=m[m.n==2]
b=m.sort_values('c').groupby(['ev','tipo','dep']).head(1); g=b.groupby(['dep','tipo']).agg(ev=('ev','nunique'),coste=('c','median'),vb=('vb','median')); g=g[g.ev>=40].reset_index().sort_values('coste')
g['coste']=(1-1/g.coste).round(3); g.to_csv('/home/user/ag_datos/ola5/rapidos/salidas/coste.csv',index=False); print(g.head(14).to_string()); print(g.groupby('dep').head(1).to_string())
