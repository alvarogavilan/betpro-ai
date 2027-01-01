"""Detalles de la prueba: viento por época y a 1,87, descanso por fuente, frío raro por año, azar."""
from prueba import *
def par(n,g,c):
    f=(g.s>=c).values; d,se,_=dif(g.reset_index(drop=True),f); print(f'{n:34s} fuerte {tx(roi(g.u[f],g.cl[f]))} | débil {tx(roi(g.u[~f],g.cl[~f]))} | dif {100*d:+.1f} z {d/se:+.2f}')
C={r[0]:r[1] for r in pd.read_pickle('P.pkl')}; v=T[T.m=='viento'].copy()
g=pd.read_csv('/tmp/claude-0/s/121186258727/scratchpad/nvp/games.csv',low_memory=False).drop_duplicates('game_id').set_index('game_id'); dec=lambda a:np.where(a>0,1+a/100,1-100/a); i=v.id[v.id.isin(g.index)]; o,u=dec(g.over_odds[i].astype(float)),dec(g.under_odds[i].astype(float)); print('margen de nflverse',np.nanmean(1/o+1/u).round(3),'cuota Menos',np.nanmean(u).round(3),'Más',np.nanmean(o).round(3),'por año',pd.Series(u).groupby(v.y[v.id.isin(g.index)].values).mean().round(2).to_dict())
w=v.copy(); z=w.lin-w.pts; w['u']=np.where(z>0,.87,np.where(z<0,-1.,0.))
for n,a,b in(('2006-12 GEFS',2006,2012),('2013-19 GEFS',2013,2019),('2023-26 Open-Meteo',2022,2026)): par('viento '+n+', cuota real',v[v.y.between(a,b)],C['viento']); par('viento '+n+', a 1,87',w[w.y.between(a,b)],C['viento'])
d=T[T.m=='descanso']; par('descanso casas 2015-21',d[d.post&~d.real],C['descanso']); par('descanso Kalshi',d[d.real],C['descanso'])
for m in('raro','contra','suma','primavera','pista','cero'):
    for y,k in T[T.m==m].groupby('y'):
        if len(k)>=16 and m!='pista' and m!='cero': par(f'{m} {y}',k,C[m])
a=T[T.m=='arbitros']; par('árbitros 2018-21',a[a.post&(a.y<2021)],C['arbitros']); par('árbitros 2021-26',a[a.y>=2021],C['arbitros'])
# azar: barajar la fuerza dentro de método y año, 2.000 veces, mismo estadístico
P=T[T.post].reset_index(drop=True); real=conjunta(T,ver=False); rg=np.random.default_rng(1); ix=list(P.groupby(['m','y']).indices.values()); f=(P.s>=P.m.map(C)).values.astype(float); u=P.u.values; mi=P.groupby('m').indices; W={r[0]:1/r[5]**2 for r in real[3]}; sw=sum(W.values())
def st(f): return sum(W[m]*(u[i][f[i]>0].mean()-u[i][f[i]==0].mean()) for m,i in mi.items())/sw
r=st(f); s=[]
for _ in range(2000):
    h=f.copy()
    for i in ix: h[i]=f[rg.permutation(i)]
    s.append(st(h))
print('azar: real %+.1f, media %+.1f, desviación %.1f, lo igualan %.0f %%'%(100*r,100*np.mean(s),100*np.std(s),100*np.mean(np.array(s)>=r)))
