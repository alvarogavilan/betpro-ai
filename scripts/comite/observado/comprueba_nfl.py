import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from examen import *
X=pd.read_pickle(sys.argv[1]+'.x.pkl'); X=X[(X.dep=='nfl')&X.pts.notna()&X.cl.notna()]; f2=X.f2.where(X['mod']=='GEFS',X.fW)
k=np.minimum(X.fW,f2)>=10; M=pd.Series(False,X.index); u=liq(X,M)
print('cuotas',X.qu.describe().round(3).to_dict())
print('con f2',(X.f2.notna()).groupby(X.temp).sum().to_dict())
for n,q in(('todos avisos',k),('con sorpresa',k&X.SW.notna()),('sin sorpresa',k&X.SW.isna())): print(n,tx(u[q],X.dia),'| ≤2019',tx(u[q&(X.temp<2020)],X.dia),'| 2021+',tx(u[q&(X.temp>2020)],X.dia))
y=X.assign(u=u)[k].groupby('temp').u.agg(['size','mean']); print({int(a):(int(b),round(c*100)) for a,b,c in y.itertuples()})
v=X.copy(); v['qu']=1.87; print('a 1,87 fijo ≤2019',tx(liq(v,M)[k&(X.temp<2020)],X.dia),'| 2021+',tx(liq(v,M)[k&(X.temp>2020)],X.dia)); print('con corte 10 solo f1 ≤2019',tx(liq(v,M)[(X.fW>=10)&(X.temp<2020)],X.dia))
