import json,numpy as np,pandas as pd
U=pd.read_pickle('/home/user/ag_datos/ola4/auditor/uni.pkl'); K=[-0.1448,-0.4397,0.5422,1.3194]
k=U.s_ap.notna()&(U.La!=U.s_ap); print('aperturas distintas',U[k].y.value_counts().to_dict(),U[k][['y','ak','cf','La','s_ap','fin','Lc','au','s_qu_','fu','tot']].sample(8,random_state=1).to_string())
q=U[U.s_ap.notna()]; print('marcador igual',(q.tot==q.s_pts).mean().round(4),'entradas',q.per.value_counts().to_dict())
q=q.assign(mv=q.fin-q.s_ap); print('su cuota = la de apertura',(q.s_qu_==q.au).mean().round(3),'| = la final',(q.s_qu_==q.fu).mean().round(3),'| de las que se mueven:',int((q.mv!=0).sum()),'usan la final',((q.s_qu_==q.fu)&(q.s_qu_!=q.au))[q.mv!=0].mean().round(3))
def r(q,x):
    x=x.loc[q.index]; x=x[x.notna()]; q=q.loc[x.index]
    if len(x)<5: return f'n {len(x)}'
    m=x.mean(); s=(x-m).groupby(q.dia).sum(); return f"n {len(x)} {100*m:+.1f}% z {m*len(x)/np.sqrt((s**2).sum()):.2f} ac {100*(x>0).sum()/max((x!=0).sum(),1):.0f}%"
pag=lambda q,l,c:pd.Series(np.where(l.isna()|c.isna(),np.nan,np.where(q.tot<l,c-1,np.where(q.tot==l,0,-1.))),q.index)
B=U[U.s_ap.notna()&U.s_x.notna()&(U.y>=2024)].copy(); B['w']=B.dv.fillna(0).clip(-20,20); par=lambda o,u:(1/o+1/u).between(1,1.15)
B['P']=K[0]+K[1]*(B.s_ap-12.8)+K[2]*B.s_x/5+K[3]*B.w/10
# ajuste propio dejando fuera el año, mismas cuatro piezas, freno 50
def loo(B,l):
    X=np.c_[np.ones(len(B)),l-12.8,B.s_x/5,B.w/10]; e=(B.tot-l).clip(-12,12).values; P=np.full(len(B),np.nan)
    for y in(2024,2025,2026): t=(B.y!=y).values; P[~t]=X[~t]@np.linalg.solve(X[t].T@X[t]+np.diag([0,50,50,50]),X[t].T@e[t])
    return P
B['PL']=loo(B,B.s_ap); ok=par(B.ao,B.au); print('partidos',len(B),'cuota de apertura válida',ok.mean().round(3),'media',B.au[ok].mean().round(3),'| cuota que usan ellos',B.s_qu_.mean().round(3))
Q=B[B.PL<=-1]; su=pag(B,B.s_ap,B.s_qu_); ve=pag(B,B.s_ap,B.au.where(ok&(B.La==B.s_ap))); print('SUYA (línea de apertura, su cuota)',r(Q,su),{y:r(v,su) for y,v in Q.groupby('y')}); print('CON LA CUOTA DE APERTURA DE VERDAD',r(Q,ve),{y:r(v,ve) for y,v in Q.groupby('y')}); i=ve[Q.index].notna(); print('  mismos partidos con su cuota',r(Q[i],su),'| cuota media apertura',B.au[Q.index][i].mean().round(3),'frente a',B.s_qu_[Q.index][i].mean().round(3))
me=pag(B,B.s_ap-.5,B.au.where(ok&(B.La==B.s_ap))); print('  media peor con cuota real',r(Q,me))
act=(B.s_x<=-7.8)|(B.dv<=-10)|((B.dv/10+B.s_x/7.8)<=-1); print('  sin lo que avisan las activas: suya',r(Q[~act[Q.index]],su),'| cuota real',r(Q[~act[Q.index]],ve))
# a la línea final con su cuota final
F=B[B.fin.notna()&par(B.fo,B.fu)].copy(); F['PF']=loo(F,F.fin); fi=pag(F,F.fin,F.fu); q=F[F.PF<=-1]; print('LÍNEA FINAL con cuota final',len(F),r(q,fi),{y:r(v,fi) for y,v in q.groupby('y')}); q2=q[~act[q.index]]; print('  sin activas',r(q2,fi),{y:r(v,fi) for y,v in q2.groupby('y')})
print('ENTRADAS (regla de las 9 / carrera piadosa), su cuota',{int(p):r(v,su) for p,v in Q.groupby('per') if len(v)>=15},'| final',{int(p):r(v,fi) for p,v in q.groupby('per') if len(v)>=15}); print('  reparto de entradas en todos',B.per.value_counts(normalize=True).round(3).head(5).to_dict(),'en elegidos',Q.per.value_counts(normalize=True).round(3).head(5).to_dict())
g=lambda p,a,b:sum(x or 0 for x in p[a:b]); H=B[B.lv.str.len()>=7]; E=[[g(v,*k)+g(l,*k) for v,l in zip(H.lv,H.lh)] for k in((0,3),(3,6),(6,9))]; print('¿directo? corr línea apertura/final con entradas 1-3, 4-6, 7-9:',len(H),[np.corrcoef(H.s_ap,e)[0,1].round(3) for e in E],[np.corrcoef(H.fin.fillna(H.s_ap),e)[0,1].round(3) for e in E])
rg=np.random.default_rng(2); mes=(B.t.dt.strftime('%Y-%m')); ix=list(B.groupby(mes).indices.values()); m=ve.values; kk=((B.PL<=-1)&ve.notna()).values; val=ve.notna().values; obs=m[kk].mean(); s=[]
for _ in range(1000):
    p=np.zeros(len(B),bool)
    for i in ix: j=i[val[i]]; p[j]=kk[rg.permutation(j)]
    s.append(m[p].mean())
print('azar mismo mes, cuota real: media %.1f%% p=%.4f'%(100*np.mean(s),np.mean(np.array(s)>=obs)))
B.to_pickle('/home/user/ag_datos/ola4/auditor/uni_B.pkl')
for n,a in(('raro x≤−7,8',B.s_x<=-7.8),('contra dv≤−10',B.dv<=-10),('suma',((B.dv/10+B.s_x/7.8)<=-1)&(B.s_x>-7.8)&(B.dv>-10))): print('ACTIVA',n,'su cuota',r(B[a],su),'| apertura real',r(B[a],ve),{y:r(v,ve) for y,v in B[a].groupby('y')},'| final con cuota final',r(F[a.loc[F.index]],fi))
