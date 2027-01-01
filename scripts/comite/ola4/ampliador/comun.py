import numpy as np,pandas as pd
def liq(pts,L,mas,q,p=0): z=(np.asarray(pts,float)-np.asarray(L,float)+p)*(1 if mas else -1); return np.where(z>0,np.asarray(q,float)-1,np.where(z<0,-1.,0))
def tx(u,d):
    u=pd.Series(np.asarray(u,float)); d=pd.Series(np.asarray(d)).astype(str); k=u.notna(); u,d=u[k],d[k]; n=len(u)
    if n<5: return f'n {n} suma {u.sum():+.2f}'
    g=u.groupby(d).agg(['sum','count']); r=u.mean(); return f'n {n:4d} ac {100*(u>0).sum()/max((u!=0).sum(),1):4.1f}% ROI {100*r:+5.1f}% z {r*n/np.sqrt(((g["sum"]-r*g["count"])**2).sum()):+.2f}'
