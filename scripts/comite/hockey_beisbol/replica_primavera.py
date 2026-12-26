"""Comprobación aparte (26/12) de «viento hacia dentro → Menos» en primavera: etiqueta oficial del estadio y tramos de viento. Uso: python3 replica_primavera.py <prim2_v.pkl>"""
import pandas as pd,numpy as np,glob,sys
D=pd.read_pickle(sys.argv[1]); print(D.shape,list(D.columns)); r=lambda u:(lambda u:f'n {len(u):4d} acierta {100*(u>0).sum()/max(1,(u!=0).sum()):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}')(np.asarray(u,float)[~np.isnan(np.asarray(u,float))])
# señal independiente: etiqueta oficial del estadio (no usa orientación ni previsión)
for u in (3,5,8,10):
    k=D.o<=-u; print(f'etiqueta oficial hacia dentro ≥{u} → Menos',r(D.uM[k]),'| 2024-25',r(D.uM[k&(D.temp>=2024)]),'| por año',{int(y):(len(x),round(100*x.uM.mean())) for y,x in D[k].groupby('temp')})
k=(D.s<=-6); print('previsto y oficial de acuerdo',r(D.uM[k&(D.o<0)]),'| oficial lo contradice',r(D.uM[k&(D.o>0)]),'| sin etiqueta o cruzado',r(D.uM[k&~(D.o.abs()>0)]))
q=D[D.s.notna()&D.z.notna()]; b=[-99,-10,-6,-3,0,3,6,10,99]; g=q.groupby(pd.cut(q.s,b)); print(pd.DataFrame(dict(n=g.size(),dif=g.z.mean().round(2),err=(g.z.std()/g.size()**.5).round(2),linea=g.to.mean().round(2) if 'to' in q else 0,menos=(g.uM.mean()*100).round(1),mas=(g.uO.mean()*100).round(1))).to_string())
x=D[k]; print('cuota real del Menos',x.qu.describe().round(2).to_dict() if 'qu' in x else ''); print('zona',{a:r(D.uM[k&(D.lig==a)]) for a in ('AZ','FL')})
for m in (0,1,2,3): z=x.z-m; print(f'+{m}: acierta {(z<0).sum()/(z!=0).sum():.3f} (resto {((q.z[q.s.abs()<6]-m)<0).sum()/((q.z[q.s.abs()<6]-m)!=0).sum():.3f})')
