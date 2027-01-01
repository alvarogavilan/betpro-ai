"""Informativo (elegido DESPUÉS de ver la fase 1): pretemporada de la NFL por separado, los dos lados. No puede aprobar."""
from fase1 import *
d=T[(T.m.str[:2]=='C4')&(T.liga=='pret. NFL')].copy(); h=(d.P>=1).values; l=(d.P<=-1).values; f=lambda x=0.,o=None:g(d,True,x).where(h,g(d,False,x).where(l)); u=f(); k=u.notna()
print('los dos lados',r(u,d.dia),'| medio punto peor',r(f(.5),d.dia),'| punto entero peor',r(f(1.),d.dia)); print({int(y):r(v,d.dia[v.index]) for y,v in u.groupby(d.temp)})
print('2012-17',r(u[d.temp<=2017],d.dia[d.temp<=2017]),'| 2018-26',r(u[d.temp>=2018],d.dia[d.temp>=2018])); q=u.groupby(d.dia).sum().nlargest(5).index; s=u.groupby(d.sede).sum().nlargest(3).index; w=~d.dia.isin(q)&~d.sede.isin(s); print('sin 5 días ni 3 campos',r(u[w],d.dia[w]))
solo=-.1448-.4397*(d.L-d.c)/d.sd*1.749; a=(solo<=-1); b=(solo>=1); print('solo línea',r(g(d,True).where(b,g(d,False).where(a)),d.dia)); print('líneas medias: Menos',d.L[l].mean().round(1),'resultado',d.res[l].mean().round(1),'| Más',d.L[h].mean().round(1),'resultado',d.res[h].mean().round(1),'| todas',d.L.mean().round(1),d.res.mean().round(1))
R=np.random.default_rng(1); G=[i.to_numpy() for i in d.reset_index(drop=True).groupby(d.temp.values).groups.values()]; U,O_=g(d,False).values,g(d,True).values; S=[]
for _ in range(1000):
    p=np.arange(len(d))
    for i in G: p[i]=R.permutation(i)
    S.append(np.nanmean(np.r_[U[l[p]],O_[h[p]]]))
print('azar mismo año: media %.1f%%, lo igualan %.1f%%'%(100*np.mean(S),100*np.mean(np.array(S)>=u.mean())))
