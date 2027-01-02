import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
u=cargar(); u=u[u.y.notna()&(u.back>60)&(u.ep!='C')&(u.vb>=1)]; u['esp']=1/u.back
g=u.groupby(['dep','tipo']).agg(ev=('ev','nunique'),n=('y','size'),gana=('y','sum'),esperadas=('esp','sum'),q=('back','median'))
g=g[g.ev>=40]; g['ratio']=g.gana/g.esperadas; print(g.sort_values('ratio',ascending=False).round(2).head(12).to_string()); print('total',g.gana.sum(),g.esperadas.sum())
