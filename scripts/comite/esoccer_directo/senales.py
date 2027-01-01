"""Señales de cada partido con lo que se sabía al hacer la foto (partidos acabados antes)."""
import numpy as np,pandas as pd,collections,bisect
from scipy.stats import poisson
from scipy.optimize import brentq
D='/home/user/ag_datos/esoccer/'; d=pd.read_pickle(D+'d.pkl'); d=d[(d.t-d.foto)>=60].sort_values('foto').reset_index(drop=True)
FIN=900
mu_lin={}
def mu(L,o,u):
    k=(L,o,u)
    if k not in mu_lin:
        try:
            p=(1/o)/(1/o+1/u); mu_lin[k]=brentq(lambda m:poisson.sf(np.floor(L),m)/(poisson.sf(np.floor(L),m)+poisson.cdf(np.ceil(L)-1,m))-p,.2,25)
        except Exception: mu_lin[k]=np.nan
    return mu_lin[k]
d['mf']=[mu(*x) if x[1] and x[2] else np.nan for x in zip(d.L,d.o,d.u)]; d['mh']=[mu(*x) if x[1]==x[1] and x[1] and x[2] else np.nan for x in zip(d.LH,d.oh,d.uh)]
# historial por jugador, pareja y liga: (hora de fin, residuo total, residuo 1ª, goles a favor, en contra)
H=collections.defaultdict(list)
ev=d.sort_values('t'); R=ev.R-ev.mf; RH=ev.RH-ev.mh
for t,s,c,h,a,r,rh,gh,ga,m in zip(ev.t,ev.src,ev.comp,ev.h,ev.a,R,RH,ev.GH,ev.GA,ev.mf):
    f=t+FIN
    for k,x,y in ((('j',s,h),gh,ga),(('j',s,a),ga,gh)): H[k].append((f,r,rh,x,y,m))
    for k in (('s',s),('c',s,c),('p',s,*sorted((h,a)))): H[k].append((f,r,rh,0,0,m))
T={k:[x[0] for x in v] for k,v in H.items()}; A={k:np.array(v,float) for k,v in H.items()}
def past(k,t,n=None,seg=None):
    i=bisect.bisect_right(T.get(k,[]),t); j=0
    if n: j=max(0,i-n)
    if seg: j=max(j,bisect.bisect_left(T.get(k,[]),t-seg))
    return A[k][j:i] if k in A else np.empty((0,6))
m=lambda x,k=0:np.nansum(x)/(np.isfinite(x).sum()+k) if np.isfinite(x).sum() else np.nan
X=[]
for s,c,h,a,t,f,L,LH,mf,mh,F,Z,n,cd,o,oh in zip(d.src,d.comp,d.h,d.a,d.t,d.foto,d.L,d.LH,d.mf,d.mh,d.f,d.hz,d.n,d.cd,d.o,d.oh):
    J=[past(('j',s,x),f) for x in (h,a)]; h2=[past(('j',s,x),f,seg=7200) for x in (h,a)]; u5=[past(('j',s,x),f,5) for x in (h,a)]
    F=[x for x in F if x is not None and x>=0]; Z=[x for x in Z if x is not None and x>=0]
    sg=past(('s',s),f,60); cg=past(('c',s,c),f,20); pg=past(('p',s,*sorted((h,a))),f)
    tot=collections.defaultdict(dict)
    for q in cd or []: tot[(q[1],q[3])][q[2]]=q[4]
    eq=[mu(k[1],v[0],v[1]) for k,v in tot.items() if 0 in v and 1 in v]; eqs=sum(eq) if len(eq)==2 else np.nan
    atk=[m(x[:,3]) for x in J]; dfn=[m(x[:,4]) for x in J]
    X.append(dict(h2h=np.mean(F)-mf if len(F)>=5 else np.nan, h2h3=np.mean(F[-3:])-mf if len(F)>=3 else np.nan, ult=F[-1]-mf if F else np.nan, pen=F[-2]-mf if len(F)>1 else np.nan, sdf=np.std(F)/np.sqrt(mf) if len(F)>=6 else np.nan,
      hz=np.mean(Z)-mh if len(Z)>=5 else np.nan, hz3=np.mean(Z[-3:])-mh if len(Z)>=3 else np.nan, ulz=Z[-1]-mh if Z else np.nan, razon=mh/mf, n=n,
      jug=m(np.r_[J[0][:,1],J[1][:,1]],20), jugh=m(np.r_[J[0][:,2],J[1][:,2]],20), hoy=m(np.r_[h2[0][:,1],h2[1][:,1]]), hoyh=m(np.r_[h2[0][:,2],h2[1][:,2]]), u5=m(np.r_[u5[0][:,1],u5[1][:,1]]),
      cansa=max(len(h2[0]),len(h2[1])), cansmin=min(len(h2[0]),len(h2[1])), liga=m(sg[:,1]), ligah=m(sg[:,2]), torneo=m(cg[:,1]), par=m(pg[:,1],3),
      mod=(atk[0]+dfn[1]+atk[1]+dfn[0])/2-mf if len(J[0])>=10 and len(J[1])>=10 else np.nan, desig=abs(atk[0]-dfn[0]-atk[1]+dfn[1]) if len(J[0])>=10 and len(J[1])>=10 else np.nan,
      equipos=eqs-mf, linea=mf, cuota=o, cuotah=oh, hora=(t%86400)/3600, antel=(t-f)/60))
X=pd.DataFrame(X); X.to_pickle(D+'X.pkl'); d.to_pickle(D+'d2.pkl'); print(X.describe().T[['count','mean','10%' if 0 else '25%','50%','75%']].round(2).to_string())
g=d.dropna(subset=['R','mf']); print('goles - línea', (g.R-g.mf).mean(), (d.RH-d.mh).mean(), 'correl con resultado:'); r=d.R-d.mf; rh=d.RH-d.mh
E=(d.dia<='2026-12-16').values
print(pd.DataFrame({'partido':X[E].corrwith(r[E]),'primera':X[E].corrwith(rh[E])}).round(3).T.to_string())
