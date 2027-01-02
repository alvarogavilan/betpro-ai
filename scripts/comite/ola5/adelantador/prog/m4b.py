import json,numpy as np,pandas as pd
V=json.load(open('/home/user/betpro-ai/radar-betfair/src/beisbol-primavera.json')); J=V['campos']; F=pd.read_pickle('../m4.pkl'); G=json.load(open('../gfs_pri.json')); D=[]
for r in F.itertuples():
    c=J[r.sede]; T,U,W=G[r.id]; a=np.radians(c[3]); w=U*np.sin(a)+W*np.cos(a); d=pd.Timestamp(r.dd).dayofyear-1-V['dia0']
    nv=c[4][d] if 0<=d<len(c[4]) else None; nt=c[5][d] if 0<=d<len(c[5]) else None; D.append((w-nv,T-nt) if nv is not None and nt is not None else (np.nan,np.nan))
F[['dw','dt']]=D; F['y']=F.dd.str[:4].astype(int); F=F[F.dw.notna()].copy(); print('con normales',len(F),'dw medio',F.dw.mean().round(2),'dt medio',F['dt'].mean().round(2)); p=lambda L:-0.1448-.4397*(L-V['centro'])+.5422*F['dt']/5+1.3194*F.dw.clip(-20,20)/10
def r(d,L,q,e=0):
    x=d.gl+d.gv-L-e; u=pd.Series(np.where(x<0,q.fillna(1.87)-1,np.where(x>0,-1.,0)),d.index)[L.notna()]
    if len(u)<8: return f'n {len(u)}'
    m=u.mean(); return f'n {len(u)} {100*m:+.1f}% z {m*len(u)/np.sqrt((((u-m).groupby(d.dd).sum())**2).sum()):+.2f}'
Q=F[p(F.ap)<=-1]; print('todos Menos',r(F,F.ap,F.au),'\nP1 Bet365 o siguiente',r(Q,Q.ap,Q.au),{y:r(x,x.ap,x.au) for y,x in Q.groupby('y')},'media peor',r(Q,Q.ap,Q.au,-.5),'cierre',r(Q,Q.ci,Q.cu),'mov',(Q.ci-Q.ap).mean().round(2)); x=F[p(F.ap)>=1]; print('P>=1 Más (informativo)',len(x),round(100*np.where(x.gl+x.gv>x.ap,x.ao-1,np.where(x.gl+x.gv<x.ap,-1,0)).mean(),1))
for c in('bet365','draftkings','caesars','betmgm','fanduel'):
    L=F.todas.map(lambda t:(t.get(c) or (np.nan,0))[0]).astype(float).where(lambda s:s.between(5,16)); q=F.todas.map(lambda t:(t.get(c) or (0,None))[1]).astype(float); k=p(L)<=-1; print('  ',c,r(F[k],L[k],q[k]),{y:r(F[k&(F.y==y)],L[k&(F.y==y)],q[k&(F.y==y)]) for y in(2022,2023,2024,2025)})
