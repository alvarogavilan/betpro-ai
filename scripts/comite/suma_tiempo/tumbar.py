import sys; sys.argv=['x']; exec(open('suma.py').read().split("print('partidos'")[0])
m=(S<=-1)&~act; Q=T[m]; print('base',r(Q)); print('1 cuota real',r(Q,q='cu'),'con cuota propia',Q.cu.between(1.6,2.3).sum()); print('1b qu_',r(Q,q='qu_') if T.qu_.dtype!=object else '')
print('2 una carrera peor',r(Q,x=-1)); print('7 línea más baja entre casas',r(Q.assign(op=np.fmin(Q.op,Q.tmin))))
# 3 giro: viento raro (este y norte) recalculado con la previsión y lo normal de cada campo, y proyectado en otra dirección
import json,glob
Z=[np.load(f) for f in sorted(glob.glob(D+'vuni/n_*.npz'))]; N=np.concatenate([z['R'] for z in Z]); ny,nd,nh=(np.concatenate([z[k] for z in Z]) for k in('y','dia','h')); G=json.load(open(D+'trara/gfs.json')); ix={(round(float(a),2),round(float(b),2)):i for i,(a,b) in enumerate(zip(Z[0]['lat'],Z[0]['lon']))}; me={}; W=[]
T=T.reset_index(drop=True); c=T.dt/1.8; S=T.dv/10+c/7.8; act=(T.dv<=-10)|(c<=-7.8); m=(S<=-1)&~act; Q=T[m]
for q in T.itertuples():
    g_=G.get(q.id); k=ix.get((round(q.lat,2),round(q.lon,2)))
    if g_ is None or k is None: W.append((np.nan,)*2); continue
    t=q.t; H=t.hour+24*(t.hour<9.5); dia=(t-pd.Timedelta(hours=8)).dayofyear; cl=(dia,t.year,19 if H<21 else 23)
    if cl not in me: me[cl]=np.nanmean(N[(abs(nd-dia)<=12)&(ny!=t.year)&(nh==cl[2])],axis=0)
    W.append((g_[1]-me[cl][1,k],g_[2]-me[cl][2,k]))
wu,wv=np.array(W).T; az=pd.to_numeric(T.az).values; pr=lambda a:wu*np.sin(np.radians(a))+wv*np.cos(np.radians(a)); ok=~np.isnan(wu); print('   recalculado frente al guardado: corr',np.corrcoef(pr(az)[ok],T.dv[ok])[0,1].round(4),'n',ok.sum())
for a in(0,90,-90,180):
    v=pr(az+a); s=v/10+c/7.8; w=(s<=-1)&(v>-10)&(c>-7.8); print('3 giro',a,r(T[w]),'| sin activas ni verdaderas',r(T[w&~act&~m]))
rg=np.random.default_rng(7); PA=T.groupby('hid').az.first().astype(float); u=g(T).values; real=u[m].mean(); z_=[]
for _ in range(1000): v=pr(T.hid.map(dict(zip(PA.index,rg.permutation(PA.values)))).values); w=((v/10+c/7.8)<=-1)&(v>-10)&(c>-7.8); z_.append(u[w].mean())
print('3b orientaciones barajadas: media %.1f%%, igualan %.1f%%'%(100*np.mean(z_),100*np.mean(np.array(z_)>=real)))
print('4 mismo día, otros campos',r(T[T.dia.isin(Q.dia)&~m&~act&(S>-.5)])); da=set(T[act].dia); print('5 días sin activas',r(Q[~Q.dia.isin(da)]),'| con activas',r(Q[Q.dia.isin(da)]))
x=g(Q); hb=x.groupby(Q.hid).sum().nlargest(3).index; db=x.groupby(Q.dia).sum().nlargest(3).index; print('6 sin 3 campos y 3 días',r(Q[~Q.hid.isin(hb)&~Q.dia.isin(db)]))
for z in(-.7,-.8,-.9,-1.1,-1.2): print('  corte',z,r(T[(S<=z)&~act]))
print('  solo franja -1..-0.7',r(T[(S<=-.7)&(S>-1)&~act])); print('  por mes',{k:r(v) for k,v in Q.groupby(pd.to_datetime(Q.dia).dt.month)}); print('  Brisa sin frío (frío>0)',r(Q[c[Q.index]>0]),'| frío sin viento (dv>0)',r(Q[Q.dv>0]))
print('  +1 carrera',(Q.pts<Q.op+1).mean().round(3),'+2',(Q.pts<Q.op+2).mean().round(3)); v=x.groupby(Q.dia).sum(); print('  días verdes',(v>0).sum(),'rojos',(v<0).sum())
