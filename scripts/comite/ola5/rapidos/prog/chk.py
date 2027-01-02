import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
u=cargar(); u['ysx']=u.y.isna()
for n in (1,2,3): print(n,u[u.nsel==n].groupby('mid').res.apply(lambda s:'|'.join(sorted(map(str,s)))).value_counts().head(7).to_dict())
print('sin liquidar',u.groupby('dep').ysx.mean().round(3).to_dict()); print(u[u.ysx].res.value_counts().to_dict())
print(u[u.ysx&(u.dep=='tennis_match')].groupby('tipo').size().sort_values(ascending=False).head(6).to_dict())
