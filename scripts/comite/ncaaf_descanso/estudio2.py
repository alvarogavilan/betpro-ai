"""Uso: estudio2.py <descanso.pkl>   Segunda parte de PROTOCOLO.md (viento y hándicap)"""
import sys,numpy as np,pandas as pd
D=pd.read_pickle(sys.argv[1]).reset_index(drop=True); D=D[(D.h_j>=10)&(D.a_j>=10)].reset_index(drop=True); T=D.temp.values; F=np.where(T<=2013,1,np.where(T<=2017,2,3)); E=F==1
paga=lambda z:np.where(z>0,.909,np.where(z<0,-1.,0.)); zt,zs=D.zt.values,D.zs.values
def inf(u): return f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std(ddof=1)/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
ab=~(D['cub'].fillna(False).astype(bool)).values; v=D.v.values; print('viento conocido',round(np.isfinite(v).mean(),2),'abiertos',round(ab.mean(),2),'media',round(np.nanmean(v),1),'| ≥10 mph',int((ab&(v>=10)).sum()))
D['p1']=D.h1+D.a1; med=D.p1.values>D.toc.values/2; m=(D.h1-D.a1).values; sp=D.spc.values; fav=np.where(sp<0,1,-1); gana=m*fav; dy=(D.h_yd-D.a_yd).values; df=(D.h_fd-D.a_fd).values; dt=(D.h_tov-D.a_tov).fillna(0).values
A=np.c_[np.ones(len(D)),dy,df]; b=np.linalg.lstsq(A[E],m[E],rcond=None)[0]; lu=m-A@b
X=np.c_[m,lu,dy,dt,np.nan_to_num(sp),D.sp2.values]
def fit(k,l=100.):
    x=X[k]; mu,sd=x.mean(0),x.std(0); x=(x-mu)/sd; y=np.clip(zs[k],-35,35); w=np.linalg.solve(x.T@x+l*np.eye(X.shape[1]),x.T@(y-y.mean())); return lambda q:y.mean()+((X[q]-mu)/sd)@w
p=np.zeros(len(D)); f=fit(E); p[~E]=f(~E)
for t in np.unique(T[E]): p[T==t]=fit(E&(T!=t))(T==t)
c=np.median(p[E]); d=p-c; q=lambda s,k:np.quantile(np.abs(s)[E],1-k); lid=np.sign(m)
G=np.isfinite(sp)&(np.abs(sp)>=21)&(gana>=21); H=np.isfinite(sp)&(np.abs(sp)>=7)&(gana<=0)
L=[('V1 viento ≥10 → Menos',ab&(v>=10),-zt),('V2 viento ≥15 → Menos',ab&(v>=15),-zt),('V3 viento ≥10 y muchos puntos → Menos',ab&(v>=10)&med,-zt),('V4 viento ≥10 y pocos puntos → Menos',ab&(v>=10)&~med,-zt),
('T1 favorito ≥21 gana de ≥21 → contra él',G,-zs*fav),('T2 lo mismo → a favor',G,zs*fav),('T3 lo mismo → Menos',G,-zt),('T4 lo mismo → Más',G,zt),('T5 gana de ≥28 → contra él',np.abs(m)>=28,-zs*lid),('T6 gana de ≥28 → a favor',np.abs(m)>=28,zs*lid),
('H1 favorito ≥7 no gana → a favor',H,zs*fav),('H2 y con más yardas → a favor',H&(dy*fav>0),zs*fav)]
for k in(.1,.2): L+=[(f'M1 suerte extrema {k:.0%} → contra',np.abs(lu)>=q(lu,k),-zs*np.sign(lu)),(f'M2 modelo hándicap {k:.0%}',np.abs(d)>=q(d,k),zs*np.sign(d))]
print('variantes',len(L))
for n,k,z in L:
    u=paga(z); a,b_,j=u[k&(F==1)],u[k&(F==2)],u[k&(F<3)]; g=j.mean()/(j.std(ddof=1)/len(j)**.5); ok=a.mean()>0 and b_.mean()>0 and g>=2.5
    print('PASA' if ok else '    ',f'{n:40s}',inf(a),'|',inf(b_),f'| junta {g:+.2f}')
    if ok: print('       CIEGO 2018-22:',inf(u[k&(F==3)]),'| por año',' '.join(f'{y}:{100*u[k&(T==y)].mean():+.0f}%({(k&(T==y)).sum()})' for y in range(2018,2023)))
