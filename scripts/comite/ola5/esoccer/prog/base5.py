import numpy as np,pandas as pd
from scipy.stats import poisson
SAL='/home/user/ag_datos/ola5/esoccer/sal/'
m=pd.read_pickle('/home/user/ag_datos/esoccer/m.pkl').sort_values(['date','id']).reset_index(drop=True)
H=m[['ht_p1','ht_p2']].values.astype(float);F=m[['ft_p1','ft_p2']].values.astype(float)
bien=((F>=H).all(1)&np.isfinite(F).all(1)&np.isfinite(H).all(1)); m=m[bien].reset_index(drop=True);H=H[bien];F=F[bien];S=F-H
m['h']=m.player1_nick.str.lower();m['a']=m.player2_nick.str.lower();m['dia']=m.date.str[:10];y=m.date.str[:4].astype(int).values
W=1/60;A,Df={},{};g=1.17;n=len(m);L=np.zeros((n,2));N=np.zeros(n)
for i,(h,a) in enumerate(zip(m.h,m.a)):
    ah,dh,nh=A.get(h,(1.,1.,0));aa,da,na=A.get(a,(1.,1.,0));L[i]=g*ah*da,g*aa*dh;N[i]=min(nh,na);x,z=F[i]/2
    wh,wa=max(W,1/(nh+10)),max(W,1/(na+10))
    A[h]=(ah+wh*(x/(g*da)-ah),dh+wh*(z/(g*aa)-dh),nh+1);A[a]=(aa+wa*(z/(g*dh)-aa),da+wa*(x/(g*ah)-da),na+1)
    g+=(.5*(x+z)-g)/1000
ok=N>=30;fa=np.where(y<=2024,0,np.where(y==2025,1,2))
t0=ok&(fa==0);k=S[t0].sum()/L[t0].sum();L0=L*k
# M1: factores por diferencia propia al descanso y por sorpresa de goles, solo ENTRENO
d1=np.clip(H[:,0]-H[:,1],-4,4).astype(int);sor=np.clip(np.round(H.sum(1)-L.sum(1)),-3,4).astype(int)
L1=L0.copy();fac={}
for _ in range(5):
    for j,d in ((0,d1),(1,-d1)):
        pass
    fd={v:(S[t0&(d1==v),0].sum()+S[t0&(d1==-v),1].sum())/(L1[t0&(d1==v),0].sum()+L1[t0&(d1==-v),1].sum()) for v in range(-4,5)}
    L1[:,0]*=np.vectorize(fd.get)(d1);L1[:,1]*=np.vectorize(fd.get)(-d1)
    fs={v:S[t0&(sor==v)].sum()/L1[t0&(sor==v)].sum() for v in range(-3,5)}
    L1*=np.vectorize(fs.get)(sor)[:,None]
    for v in fd: fac[('dif',v)]=fac.get(('dif',v),1)*fd[v]
    for v in fs: fac[('sorpresa',v)]=fac.get(('sorpresa',v),1)*fs[v]
G=11;K=np.arange(G)
def rejilla(L):  # P(2.ª parte = i,j)
    a=poisson.pmf(K[None],L[:,:1]);b=poisson.pmf(K[None],L[:,1:]);P=a[:,:,None]*b[:,None,:];return P/P.sum((1,2),keepdims=True)
