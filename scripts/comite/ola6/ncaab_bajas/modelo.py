"""Etapa 2 (sin mirar líneas): valor de cada jugador en el total y en el margen. Uso: modelo.py m|w|wnba [probar]"""
import numpy as np,pandas as pd,numba as nb,sys,time
t0=time.time(); L=sys.argv[1]; MINH=10.
P=pd.read_pickle(f'datos/P_{L}.pkl'); Z=np.load(f'datos/Z_{L}.npy').astype('float32'); G=pd.read_pickle(f'datos/G0_{L}.pkl')
ok2=(G.groupby('g').g.transform('size')==2).values
k=ok2[P.gi.values]; P=P[k].reset_index(drop=True); Z=Z[k]; ng=np.cumsum(ok2)-1; P['gi']=ng[P.gi.values]; G=G[ok2].reset_index(drop=True)
ix=np.arange(len(G))^1; assert (G.g.values==G.g.values[ix]).all()
H=np.where(G.casa,1.,-1.)
if L!='wnba':
    D=pd.read_pickle('/home/user/datos_bh/%s.pkl'%{'m':'ncaab','w':'ncaaw'}[L]); neu=set(D.id[D.neu].astype('int64')); H=np.where(G.g.isin(neu),0.,H)
mt=np.where(G.ok,(G.mt/5).clip(40,65),40.); Y0=np.where(G.ok,G.pt.values*40/mt,np.nan); P['mi']=P.mi.clip(0,65)
av=np.where(P.gp>0,P.am,np.where(P.ag>0,P.ag,8.)); P['av']=av; n=len(G); gi=P.gi.values
# minutos esperados: de hoy (habituales solo si juegan) y del equipo completo (quien faltó ≤ 10 partidos cuenta como presente)
freq=np.where(P.gp>=1,P.gp/np.maximum(P.gp+P.falt,1),.5); reg=P.gp>0
em=np.where(av>=MINH,np.where(P.ju,av,0),np.where(P.falt<=10,av*freq,0)); emn=np.where(reg&(P.falt<=10),np.where(av>=MINH,av,av*freq),0.)
def norma(x):
    for _ in range(4): s=np.bincount(gi,x,n); x=np.clip(x*(200/np.maximum(s,1))[gi],0,38)
    return x
em=norma(em); emn=norma(emn)
F0=np.c_[Z,np.clip(av,0,36)/30-.6,300/(300+P.M.values)].astype('float32'); nz=F0.shape[1]
F=np.stack([np.bincount(gi,em/40*F0[:,q],n) for q in range(nz)],1)
lg=pd.Series(Y0).ffill().ewm(halflife=3000).mean().shift(1).bfill().values; Y=Y0-lg
X=np.c_[F,F[ix],H]; te=G.temp.values.astype(int); y0=te.min(); val=np.isfinite(Y)&(G.index.values>1500 if L!='wnba' else G.index.values>300)
PB=np.full(n,np.nan); co={}; sd=X[val].std(0)+1e-9
for y in range(y0+1,te.max()+1):
    tr=val&(te<y)&(te>=y-8); mu=X[tr].mean(0); A=(X[tr]-mu)/sd; c=np.linalg.solve(A.T@A+300*np.eye(A.shape[1]),A.T@(Y[tr]-Y[tr].mean()))/sd; q=te==y; PB[q]=(X[q]-mu)@c+Y[tr].mean(); co[y]=c
co[y0]=co[y0+1]; CO=np.array([co[y] for y in range(y0,te.max()+1)]); iy=te[gi]-y0
bo=np.einsum('ij,ij->i',F0,CO[iy][:,:nz]); bd=np.einsum('ij,ij->i',F0,CO[iy][:,nz:2*nz])
ini=np.searchsorted(gi,np.arange(n+1)); pj=pd.factorize(P.j)[0]; nj=pj.max()+1; w_=P.mi.values.astype(float)
@nb.njit
def filtro(ini,J,em,mi,mt,PB,Y,te,v0,R,qs,nj,dec):
    n=len(ini)-1; O=np.zeros(nj);D=np.zeros(nj);VO=np.full(nj,v0);VD=np.full(nj,v0); o=np.zeros(len(J)); d=np.zeros(len(J)); adj=np.zeros(n); ya=te[0]
    for g in range(0,n,2):
        if te[g]!=ya: ya=te[g]; O*=dec; D*=dec; VO=np.minimum(VO+qs,v0); VD=np.minimum(VD+qs,v0)
        for k in(g,g+1):
            r=k^1
            for x in range(ini[k],ini[k+1]): o[x]=O[J[x]]; d[x]=D[J[x]]; adj[k]+=em[x]/40*o[x]
            for x in range(ini[r],ini[r+1]): adj[k]+=em[x]/40*D[J[x]]
        for k in(g,g+1):
            if not(Y[k]==Y[k] and PB[k]==PB[k]): continue
            r=k^1; e=Y[k]-PB[k]; s=R
            for x in range(ini[k],ini[k+1]): w=mi[x]/mt[k]; e-=w*o[x]; s+=w*w*VO[J[x]]
            for x in range(ini[r],ini[r+1]): w=mi[x]/mt[k]; e-=w*d[x]; s+=w*w*VD[J[x]]
            for x in range(ini[k],ini[k+1]):
                w=mi[x]/mt[k]
                if w>0: j=J[x]; K=w*VO[j]/s; O[j]+=K*e; VO[j]*=1-K*w
            for x in range(ini[r],ini[r+1]):
                w=mi[x]/mt[k]
                if w>0: j=J[x]; K=w*VD[j]/s; D[j]+=K*e; VD[j]*=1-K*w
    return o,d,adj
def corre(v0,dec=.8): return filtro(ini,pj,em,w_,mt,PB,Y,te,float(v0),130.,v0/3.,nj,dec)
h=np.flatnonzero(G.casa.values); r=ix[h]
def nota(a,k0,k1):
    k=(te[h]>=k0)&(te[h]<=k1)&np.isfinite(Y[h]+Y[r]+a[h]+a[r]); f=lambda y,x:(round(np.corrcoef(y,x)[0,1],4),round(np.std(y-np.polyval(np.polyfit(x,y,1),x)),3),round(np.polyfit(x,y,1)[0],2)); a_,b_=a[h][k],a[r][k]; return f(Y[h][k]-Y[r][k],a_-b_),f(Y[h][k]+Y[r][k],a_+b_)
E0={'m':(2008,2015),'w':(2017,2021),'wnba':(2014,2021)}[L]
if len(sys.argv)>2:
    print('caja sola',nota(PB,*E0))
    for v0 in(.5,2,5,12,30,60): print(v0,nota(PB+corre(v0)[2],*E0))
    sys.exit()
V0={'m':(12,12),'w':(12,12),'wnba':(5,5)}[L]
import json,os
if os.path.exists('datos/v0.json'): V0=json.load(open('datos/v0.json'))[L]
for nm,v in(('m',V0[0]),('t',V0[1])):
    o,d,adj=corre(float(v)); a,b=bo+o,bd+d; val_=a-b if nm=='m' else a+b; P['v'+nm]=val_; G['adj_'+nm]=PB+adj
    tot=np.bincount(gi,emn*val_,n)/np.maximum(np.bincount(gi,emn,n),1); P['ef_'+nm]=emn/40*(val_-tot[gi])   # puntos que aporta frente a la media de su equipo
P['emn']=emn; P['em']=em; G['lg']=lg; G['Y']=Y; G['H']=H
pos=pd.read_pickle(f'datos/pos_{L}.pkl').set_index('athlete_id').athlete_position_abbreviation; P['pos']=P.j.map(pos)
P.drop(columns=['M','ag','p']).to_pickle(f'datos/V_{L}.pkl'); G.to_pickle(f'datos/G_{L}.pkl'); print(L,nota(G.adj_m.values,*E0)[0],nota(G.adj_t.values,*E0)[1],time.time()-t0)
