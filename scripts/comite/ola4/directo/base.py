import numpy as np, pandas as pd, math
RES=[]
def paga(z,q=1.909):
    z=np.asarray(z,float); return np.where(np.isnan(z),np.nan,np.where(z>0,q-1,np.where(z<0,-1.,0.)))
def est(u,dia):
    """n, ROI, z agrupada por día"""
    u=np.asarray(u,float); dia=np.asarray(dia).astype(str); k=~np.isnan(u); u,dia=u[k],dia[k]; n=len(u)
    if n<6: return n,np.nan,0.
    m=u.mean(); g=pd.Series(u-m).groupby(dia).sum(); se=math.sqrt((g**2).sum()*len(g)/max(1,len(g)-1))/n
    return n,100*m,m/se if se>0 else 0.
tx=lambda e:'n%5d %+6.1f%% z%+5.2f'%e
def reg(nom,u,f,dia,nmin=30,abrir=False,anyo=None):
    u=np.asarray(u,float); f=np.asarray(f); dia=np.asarray(dia).astype(str)
    a,b=est(u[f==1],dia[f==1]),est(u[f==2],dia[f==2]); ok=min(a[0],b[0])>=nmin and a[1]>0 and b[1]>0 and a[2]>=1 and b[2]>=1
    t=f"{'>>' if ok else '  '} {nom:62s} ENT {tx(a)} | ELE {tx(b)} | ciego n{int((~np.isnan(u[f==3])).sum())}"
    if ok and abrir:
        c=est(u[f==3],dia[f==3]); t+=f' | CIEGO {tx(c)}'
        if anyo is not None: t+=' '+str({str(y):(int((~np.isnan(u[(f==3)&(anyo==y)])).sum()),round(100*np.nanmean(u[(f==3)&(anyo==y)]),1)) for y in sorted(set(anyo[f==3]))})
    print(t,flush=True); RES.append((nom,a,b,ok)); return ok
def fin(): print(f'\nvariantes {len(RES)} · pasan {sum(r[3] for r in RES)}')
