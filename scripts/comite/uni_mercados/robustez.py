"""Pruebas de la regla 9 en el ciego. Uso: robustez.py <tabla.pkl>"""
import sys,numpy as np,pandas as pd
from examen import U,liq,st,tx
c=U.fase==3; r=U.dpr>=8; f=lambda m,**k:tx(st(liq(U,'Menos',**k)[m],U.dd)); nt=~((U.dv<=-10)|(U.x<=-7.8))
print('ciego',f(c&r),'| años',{y:f(c&r&(U.y==y)) for y in(2024,2025,2026)}); print('sin V4 ni frío raro',f(c&r&nt),'| resto de partidos',f(c&~r),'| cuota −3 %',f(c&r,q=.97),'| media carrera peor',f(c&r,peor=.5),'| última',f(c&r,s='u'),'| cuota real',f(c&r&(U.real_a==True)))
print('cortes',{k:f(c&(U.dpr>=k)) for k in(4,6,10,12)})
u=liq(U,'Menos')[c].dropna(); q=r[u.index]; mes=U.y.astype(str)[u.index]+U.t.dt.month.astype(str)[u.index]; g=np.random.default_rng(1); a=q.values; v=u.values; ix=[np.where(mes==m)[0] for m in mes.unique()]; z=[]
for _ in range(2000):
    b=a.copy()
    for i in ix: b[i]=g.permutation(a[i])
    z.append(v[b].mean())
print('azar del mismo mes: lo iguala',np.mean(np.array(z)>=v[a].mean()).round(4)); w=u[q]; d=w.groupby(U.dd).sum().sort_values().index[-3:]; print('sin los 3 mejores días',tx(st(w[~U.dd[w.index].isin(d)],U.dd)))
for y in(2024,2025,2026): print(y,'€ con 50 por apuesta',round(50*liq(U,'Menos')[r&(U.y==y)].sum()),'n',int((r&(U.y==y)).sum()))
