"""Bloque 2 (modelo conjunto) y bloque 3 (precio temprano). Uso: python3 -I conjunto.py <dir trabajo>"""
import sys,os
import numpy as np,pandas as pd
P=pd.read_pickle(sys.argv[1]+'/M.pkl'); Mm,G,Z,U,Ub,F1,F2=(P[k] for k in('Mm','G','Z','U','Ub','F1','F2')); T=G.fecha
def inf(u): u=u[~np.isnan(u)]; return (len(u),100*u.mean(),u.mean()/(u.std()/len(u)**.5)) if len(u)>20 else (len(u),0.,0.)
tx=lambda r:f'n {r[0]:5d} {r[1]:+6.1f}% z {r[2]:+.2f}'; anos=lambda u,w:' '.join(f'{y}:{100*a:+.0f}' for y,a in pd.Series(u[w]).groupby(T[w].dt.year.values).mean().items())
print('BLOQUE 2: modelo conjunto')
def pred(k,cor):  # ridge ajustada solo con lo anterior a cada fase
    X=np.column_stack([np.nan_to_num(np.where(q[:,k]>=5,r[:,k],0)) for r,q in Mm.values()]); y=Z.values[:,k]; o=np.full(len(G),np.nan); ini=pd.Timestamp('2008-07-01')
    for a,b in zip(cor,cor[1:]+['2030-01-01']):
        tr=(T>=ini)&(T<a)&~np.isnan(y); te=(T>=a)&(T<b); Xt=X[tr]; s=Xt.std(0)+1e-9; A=Xt/s; w=np.linalg.solve(A.T@A+3000*np.eye(A.shape[1]),A.T@(y[tr]-y[tr].mean())); o[te]=(X[te]/s)@w
        v=te&~np.isnan(y); print(f'   {Z.columns[k]} desde {a}: r {"(ciego, no se enseña)" if b=="2030-01-01" else round(np.corrcoef(o[v],y[v])[0,1],4)}')
    return o
from math import e
g=pred(0,['2019-07-01','2022-07-01','2024-07-01']); lp=(G.lam+g).clip(.3,8); pO=1-np.exp(-lp)*(1+lp+lp*lp/2); ah=pred(1,['2019-07-01','2022-07-01','2024-07-01']); c1=['2012-07-01','2018-07-01','2022-07-01']; h,d,a=(pred(k,c1) for k in(2,3,4))
q=lambda c:G['o'+c].fillna(G['s'+c]); pl=(1/G.oL)/(1/G.oL+1/G.oV)
EV={'Más':(pO*G.oO-1,F1),'Menos':((1-pO)*G.oU-1,F1),'AH local':((pl+.24*ah)*G.oL-1,F1),'AH visitante':((1-pl-.24*ah)*G.oV-1,F1),'Local':((G.pH+h)*q('H')-1,F2),'Empate':((G.pD+d)*q('D')-1,F2),'Visitante':((G.pA+a)*q('A')-1,F2)}
for s,(ev,F) in EV.items():
    for c in(0,.03):
        b=[inf(U[s].values[(F==f)&(ev>c)]) for f in(1,2)]; pa=all(x[2]>1 and x[0]>=60 for x in b); w=(F==3)&(ev>c); print(f'  {s:13s} EV>{c}',tx(b[0]),'|',tx(b[1]),'| CIEGO '+tx(inf(U[s].values[w]))+' Betfair '+tx(inf(Ub[s].values[w]))+' '+anos(U[s].values,w) if pa else '')
print('\nBLOQUE 3: precio temprano de Bet365')
D=pd.read_pickle(sys.argv[1]+'/T.pkl'); k=pd.MultiIndex.from_frame(G[['div','fecha','h','a']]); D=D.reindex(k).reset_index(drop=True); m=(G.gh-G.ga).values; go=(G.gh+G.ga).values
gana=lambda c,q:np.where(np.isnan(q),np.nan,np.where(c,q-1,-1.))
def pagah(x,q):
    u=lambda v:np.where(v>1e-9,q-1,np.where(v<-1e-9,-1.,0)); fr=np.abs(np.round(x*4))%2==1; return np.where(np.isnan(x)|np.isnan(q),np.nan,np.where(fr,.5*u(x-.25)+.5*u(x+.25),u(x)))
V={'Más':gana(go>2.5,D.O.values),'Menos':gana(go<2.5,D.U.values),'AH local':pagah(m+D.ln.values,D.L.values),'AH visitante':pagah(-m-D.ln.values,D.V.values),'Local':gana(m>0,D.H.values),'Empate':gana(m==0,D.D.values),'Visitante':gana(m<0,D.A.values)}
F3=np.select([T<'2008-07-01',T<'2014-07-01',T<'2020-07-01'],[0,1,2],3); LA={'Más':(0,1),'Menos':(0,-1),'AH local':(1,1),'AH visitante':(1,-1),'Local':(2,1),'Empate':(3,1),'Visitante':(4,1)}; n=ev=pp=0; R=[]
for s in V: F=F1 if LA[s][0]<2 else F3; print('  todo',s,*[tx(inf(V[s][F==f])) for f in(1,2)])
for (nom,vm),(r,qq) in Mm.items():
    for s,(kk,sg) in LA.items():
        F=F1 if kk<2 else F3; x=np.where((qq[:,kk]>=8)&~np.isnan(V[s]),r[:,kk]*sg,np.nan) if kk>=2 else np.where(qq[:,kk]>=8,r[:,kk]*sg,np.nan)
        for ct in(.9,.97):
            n+=1; um={f:np.nanquantile(x[F==f],ct) if (~np.isnan(x[F==f])).sum()>300 else np.nan for f in(0,1,2)}
            if np.isnan(um[0]): um[0]=um[1]
            b=[inf(V[s][(F==f)&(x>=um[f-1])]) for f in(1,2)]
            if min(b[0][0],b[1][0])<60: continue
            ev+=1; R.append((min(b[0][2],b[1][2]),nom,vm,s,ct,*b))
            if b[0][2]>1 and b[1][2]>1: pp+=1; w=(F==3)&(x>=um[2]); print(f'  {nom} vm {vm:.0f} {s} {ct}:',tx(b[0]),'|',tx(b[1]),'| CIEGO',tx(inf(V[s][w])),anos(V[s],w))
print('variantes',n,'evaluables',ev,'pasan',pp,'por azar',round(ev*.0253,1)); [print('   casi:',x[1:]) for x in sorted(R,key=lambda x:x[0],reverse=True)[:8]]
