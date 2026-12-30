"""Uso: estudio.py <descanso.pkl>   Ver PROTOCOLO.md. El CIEGO solo se calcula para lo que pasa ENTRENO+ELEGIR."""
import sys,numpy as np,pandas as pd
D=pd.read_pickle(sys.argv[1]).reset_index(drop=True); D=D[(D.h_j>=10)&(D.a_j>=10)].reset_index(drop=True); T=D.temp.values; F=np.where(T<=2013,1,np.where(T<=2017,2,3)); E=F==1
paga=lambda z:np.where(z>0,.909,np.where(z<0,-1.,0.)); zt,zs=D.zt.values,D.zs.values
def inf(u): return f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std(ddof=1)/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
print('fases',[int((F==k).sum()) for k in(1,2,3)],'| siempre Más',inf(paga(zt[F<3])),'| siempre Menos',inf(paga(-zt[F<3])))
D['p1']=D.h1+D.a1; A=np.c_[np.ones(len(D)),D[['yd','jug','fd']].values]; b=np.linalg.lstsq(A[E],D.p1.values[E],rcond=None)[0]; D['suerte']=D.p1-A@b; D['mar']=(D.h1-D.a1).abs(); D['ass']=D.spc.abs(); D['tocx']=D.toc.fillna(D.toc[E].median()); D['ass']=D.ass.fillna(D.ass[E].median()); D['tov']=D.tov.fillna(0)
X=['jug','yd','suerte','p1','to2','tocx','ass','mar','tov']
def fit(m,l=100.):
    x=D.loc[m,X].values; mu,sd=x.mean(0),x.std(0); x=(x-mu)/sd; y=np.clip(zt[m],-35,35); w=np.linalg.solve(x.T@x+l*np.eye(len(X)),x.T@(y-y.mean())); return (lambda q:y.mean()+((D.loc[q,X].values-mu)/sd)@w),w
p=np.zeros(len(D)); f,w=fit(E); p[~E]=f(~E)
for t in np.unique(T[E]): p[T==t]=fit(E&(T!=t))[0](T==t)
print('modelo',dict(zip(X,w.round(2))),'| corr con lo que sale: ENTRENO',np.corrcoef(p[E],zt[E])[0,1].round(3),'ELEGIR',np.corrcoef(p[F==2],zt[F==2])[0,1].round(3))
q=lambda s,c:np.quantile(np.asarray(s)[E],c); J,S=D.jug.values,D.suerte.values; hi,lo=J>=q(J,.8),J<=q(J,.2); med=D.p1.values>D.tocx.values/2; print('cortes de jugadas (ENTRENO) 10/20/80/90 %',[float(q(J,c)) for c in(.1,.2,.8,.9)])
rec=np.where(D.kid.astype(str)==D.hid.astype(str),1,-1)
P=[('muchas jugadas 20 % → Más',hi,zt),('muchas jugadas 10 % → Más',J>=q(J,.9),zt),('pocas jugadas 20 % → Menos',lo,-zt),('pocas jugadas 10 % → Menos',J<=q(J,.1),-zt)]
Q=[]
for c in(.1,.2): Q+=[(f'S1 suerte alta {c:.0%} → Menos',S>=q(S,1-c),-zt),(f'S1 suerte baja {c:.0%} → Más',S<=q(S,c),zt),(f'S2 modelo alto {c:.0%} → Más',p>=q(p,1-c),zt),(f'S2 modelo bajo {c:.0%} → Menos',p<=q(p,c),-zt)]
Q+=[('S3 pocas jugadas y pocos puntos → Menos',lo&~med,-zt),('S3 muchas jugadas y muchos puntos → Más',hi&med,zt),('S4 muchas jugadas y pocos puntos → Más',hi&~med,zt),('S4 pocas jugadas y muchos puntos → Menos',lo&med,-zt),('S5 margen ≥21 → Menos',D.mar.values>=21,-zt),('S5 margen ≥21 → Más',D.mar.values>=21,zt),('S6 recibe la 2.ª → a favor',D.kid.notna().values,zs*rec)]
for L,zz,t in((P,1.65,'PRINCIPALES'),(Q,2.5,'SECUNDARIAS')):
    print(t,len(L))
    for n,m,z in L:
        u=paga(z); a,b_,j=u[m&(F==1)],u[m&(F==2)],u[m&(F<3)]; k=j.mean()/(j.std(ddof=1)/len(j)**.5); ok=a.mean()>0 and b_.mean()>0 and k>=zz
        print('PASA' if ok else '    ',f'{n:42s}',inf(a),'|',inf(b_),f'| junta {k:+.2f}')
        if ok: c=u[m&(F==3)]; print('       CIEGO 2018-22:',inf(c),'| por año',' '.join(f'{y}:{100*u[m&(T==y)].mean():+.0f}%({(m&(T==y)).sum()})' for y in range(2018,2023)))
