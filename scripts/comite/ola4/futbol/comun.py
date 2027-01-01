import numpy as np,pandas as pd
from math import exp
O='/home/user/ag_datos/ola4/futbol/'
def potencia(*q):
    """probabilidades sin margen (método de potencia). Devuelve lista; nan si margen fuera de 0-15 %"""
    P=np.stack([1/np.asarray(x,float) for x in q],1);s=P.sum(1);ok=(s>1.0)&(s<1.15)&(P<1).all(1)
    lo=np.ones(len(s));hi=np.full(len(s),3.0)
    for _ in range(45):
        k=(lo+hi)/2;v=(P**k[:,None]).sum(1);lo=np.where(v>1,k,lo);hi=np.where(v>1,hi,k)
    R=P**k[:,None];R[~ok]=np.nan
    return [R[:,i] for i in range(R.shape[1])]
_l=np.linspace(.3,7,1341);_o=1-np.exp(-_l)*(1+_l+_l**2/2)
def lam(po):
    po=np.asarray(po,float);return np.where(np.isfinite(po),np.interp(po,_o,_l),np.nan)
def ah(m,h,q):
    """ganancia por 1 € al equipo con margen m y hándicap h"""
    m,h,q=[np.asarray(x,float) for x in(m,h,q)]
    c=np.abs(h*4-np.round(h*4))<1e-3;cu=(np.round(h*4).astype('float')%2==1)
    def g(x):return np.where(x>1e-9,q-1,np.where(x<-1e-9,-1.,0.))
    r=np.where(cu,.5*g(m+h-.25)+.5*g(m+h+.25),g(m+h))
    return np.where(c&np.isfinite(h)&np.isfinite(q),r,np.nan)
def sup(h,ph):return -np.asarray(h,float)+(np.asarray(ph,float)-.5)*3.8
def est(f,r):
    r=np.asarray(r,float)
    if len(r)<2:return len(r),np.nan,np.nan
    g=pd.Series(r).groupby(np.asarray(f)).agg(['sum','size']);m=r.mean();e=g['sum']-m*g['size'];G=len(g)
    se=np.sqrt((e**2).sum()*G/max(G-1,1))/len(r);return len(r),m,m/se if se>0 else np.nan
FASES={'F1':('2015-07-01','2020-07-01'),'F2':('2019-07-01','2023-07-01'),'F3':('2022-07-01','2024-07-01'),'F4':('2018-01-01','2022-01-01'),'F5':('2024-07-01','2025-08-01')}
REG=[];GUARDA={}
def prueba(nom,fas,f,r,extra=None):
    """enseña ENTRENO y ELEGIR; guarda el CIEGO sin enseñarlo"""
    b=pd.DataFrame({'f':pd.to_datetime(np.asarray(f)),'r':np.asarray(r,float)})
    if extra is not None:
        for k,v in extra.items():b[k]=np.asarray(v)
    b=b[b.r.notna()];a,c=map(pd.Timestamp,FASES[fas]);b['fase']=np.where(b.f<a,'T',np.where(b.f<c,'E','C'))
    t=est(b.f[b.fase=='T'],b.r[b.fase=='T']);e=est(b.f[b.fase=='E'],b.r[b.fase=='E'])
    ok=t[0]>=50 and e[0]>=50 and t[1]>0 and e[1]>0 and t[2]>=1 and e[2]>=1
    print(f"{'PASA ' if ok else '     '}{nom:62s} T n{t[0]:6d} {100*t[1]:+6.1f}% z{t[2]:+5.2f} | E n{e[0]:6d} {100*e[1]:+6.1f}% z{e[2]:+5.2f}",flush=True)
    REG.append((nom,fas,*t,*e,ok));GUARDA[nom]=b;return ok
def cierra(tag):
    pd.DataFrame(REG,columns='nom fas nt rt zt ne re ze ok'.split()).to_csv(O+f'var_{tag}.csv',index=False);pd.to_pickle(GUARDA,O+f'guarda_{tag}.pkl')
    print(len(REG),'variantes,',sum(x[-1] for x in REG),'pasan')
