import numpy as np,pandas as pd
def pago(w,n,c): return np.where(w,np.asarray(c,float)-1,np.where(n,-1.,0.))      # w gana, n no nulo
def m(w,n,c):
    w=np.asarray(w,bool); n=np.asarray(n,bool)
    if len(w)<5: return f'n {len(w):4d}'+' '*33
    u=pago(w,n,c); return f'n {len(w):4d} {100*w.sum()/max(1,n.sum()):.1f}% ROI {100*u.mean():+5.1f}% z {u.mean()/(u.std(ddof=1)/len(u)**.5):+.2f}'
def racha(u): s=np.r_[0,np.cumsum(u)]; return (np.maximum.accumulate(s)-s).max()
def seguidas(u):
    k=b=0
    for x in u: k=k+1 if x<0 else 0 if x>0 else k; b=max(b,k)
    return b
def ficha(u,dia):
    u=np.asarray(u,float); d=pd.Series(u).groupby(np.asarray(dia)).sum(); me=pd.Series(u).groupby(pd.to_datetime(pd.Series(np.asarray(dia))).dt.strftime('%Y-%m').values).sum()
    e=pd.Series(u-u.mean()).groupby(np.asarray(dia)).sum(); return f'ROI {100*u.mean():+5.1f}% z {u.mean()/(u.std(ddof=1)/len(u)**.5):+.2f} (por día {u.sum()/np.sqrt((e**2).sum()):+.2f}) peor racha {racha(u):4.1f} importes, {seguidas(u)} fallos seguidos, días verdes {100*(d>0).mean():.0f}% de {len(d)}, meses {100*(me>0).mean():.0f}% de {len(me)}'
GR=[('hcp <10',lambda x:x.s<10),('hcp 10-18',lambda x:(x.s>=10)&(x.s<18)),('hcp 18-25',lambda x:(x.s>=18)&(x.s<25)),('hcp >=25',lambda x:x.s>=25),('hcp <18',lambda x:x.s<18),('hcp >=18',lambda x:x.s>=18),
    ('nov-dic',lambda x:x.mes.isin([11,12])),('ene-abr',lambda x:x.mes.isin([1,2,3,4])),('total <130',lambda x:x.to<130),('total 130-140',lambda x:(x.to>=130)&(x.to<140)),('total 140-150',lambda x:(x.to>=140)&(x.to<150)),('total >=150',lambda x:x.to>=150)]
