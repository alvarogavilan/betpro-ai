import io,contextlib,numpy as np,pandas as pd
src=open('/home/user/betpro-ai/scripts/comite/suelo_cero/estudio.py').read().split("lo,hi=")[0]
with contextlib.redirect_stdout(io.StringIO()): exec(src)
Z=pd.read_pickle('/home/user/ag_datos/trara/uni_x.pkl'); t=pd.read_pickle('/home/user/ag_datos/ola3_uni_mercados/t.pkl').set_index('id'); u['dd']=u.d.astype(str); u['dv']=u.id.map(t.dv); u['dvx']=u.id.map(t.x if 'x' in t else u.x)
X=u[u.ap>=13].copy(); x=g(X,False); print('total',r(x,X.dd),'acierta',round(100*(X.pts<X.ap).sum()/(X.pts!=X.ap).sum(),1))
Y=u[(u.cl>=13)]; Y=Y.assign(ap=Y.cl); print('1 cierre',r(g(Y,False),Y.dd),{y:r(g(Y[Y.y==y],False),Y.dd) for y in(2024,2025,2026)})
act=(X.x<=-7.8)|(X.dv<=-10)|((X.dv/10+X.x/7.8)<=-1); W=X[~act]; print('2 sin lo activo',r(g(W,False),W.dd),{y:r(g(W[W.y==y],False),W.dd) for y in(2024,2025,2026)},'| lo activo',r(g(X[act],False),X.dd))
for k in(.5,1): print('3 línea',k,'peor',r(g(X.assign(ap=X.ap-k),False),X.dd))
print('   línea +1, +2 acierta',[round(100*(X.pts<X.ap+k).sum()/(X.pts!=X.ap+k).sum(),1) for k in(0,1,2)],'| todas',[round(100*(u.pts<u.ap+k).sum()/(u.pts!=u.ap+k).sum(),1) for k in(0,1,2)])
print('4',{k:r(x[X.casa==k],X.dd) for k,n in X.casa.value_counts().items() if n>=100}); db=x.groupby(X.dd).sum().nlargest(5).index; hb=x.groupby(X.hid).sum().nlargest(3).index; w=~X.dd.isin(db)&~X.hid.isin(hb); print('5',r(x[w],X.dd))
for y in(2024,2025,2026): q=u[u.y==y]; e=(q.pts-q.ap).clip(-12,12); b,a=np.polyfit(q.ap,e,1); se=np.std(e-b*q.ap-a)/np.std(q.ap)/len(q)**.5; print('6',y,'pendiente',round(b,3),'z',round(b/se,2))
q=u.copy(); q['e']=(q.pts-q.ap).clip(-12,12); q['pk']=q.groupby('hid').ap.transform('mean'); M=np.c_[np.ones(len(q)),q.pk-12.8,q.ap-q.pk,q.x,q.Tf-20]; b=np.linalg.lstsq(M,q.e,rcond=None)[0]; s2=np.var(q.e-M@b); se=np.sqrt(np.diag(np.linalg.inv(M.T@M))*s2); print('7 z: línea media del campo %.2f (%.1f) | línea fuera de lo normal del campo %.2f (%.1f) | rareza temp %.2f (%.1f) | temp %.2f (%.1f)'%tuple(v for i in(1,2,3,4) for v in(b[i],b[i]/se[i])))
V=Z[(Z.y==2023)&(Z.to>=13)&Z.pts.notna()].copy(); V['ap']=V.to; V['dd']=V.d.astype(str); print('8 2023 línea final',r(g(V,False),V.dd)); print('meses',{int(m):r(x[pd.to_datetime(X.d).dt.month==m],X.dd) for m in range(2,7)}); print('apuestas por temporada',X.groupby('y').size().to_dict(),'sin lo activo',W.groupby('y').size().to_dict())
d=x.groupby(X.dd).sum(); print('días verdes',int((d>0).sum()),'rojos',int((d<0).sum()))
