"""Común: liquidar, fases, tabla. El CIEGO solo se enseña para las reglas que se piden por nombre."""
import sys,numpy as np,pandas as pd
def liq(mg,q):  # mg>0 gana, 0 nula
    return np.where(np.isnan(mg)|np.isnan(q),np.nan,np.where(mg>0,q-1,np.where(mg<0,-1.,0.)))
def q(s,d=1.909): s=pd.to_numeric(s,errors='coerce'); return s.where(s.between(1.5,2.6),d)
def zd(u,dia):
    g=pd.DataFrame({'u':np.asarray(u,float),'d':np.asarray(dia)}).dropna(); 
    if len(g)<2: return np.nan
    m=g.u.mean(); e=(g.u-m).groupby(g.d).sum(); se=(e**2).sum()**.5/len(g); return m/se if se>0 else np.nan
def res(x): x=x[x.u.notna()]; return len(x),x.u.mean() if len(x) else np.nan,zd(x.u,x.dia)
def tabla(A,abrir=()):
    """A: var, dia, fase (1,2,3), u"""
    P=[]
    for v,x in A.groupby('var',sort=False):
        r=[res(x[x.fase==f]) for f in(1,2,3)]; ok=all(a[0]>=30 and a[1]>0 and a[2]>=1 for a in r[:2]); P+=[v]*ok
        s=f'{v:26s}'+' | '.join(f'{n:5d} {100*m:+6.1f}% z{z:+5.2f}' if n else '    0' for n,m,z in r[:2])
        s+=f' | CIEGO {r[2][0]:5d} {100*r[2][1]:+6.1f}% z{r[2][2]:+5.2f}' if v in abrir else f' | ciego n {r[2][0]} tapado'
        print(s+('  <<< PASA' if ok else ''))
    print('pasan:',P); return P
def junta(D,sH,sA,nom,hcp=True,tot=True,menos=True):
    """D por partido con ph,pa,dia,fase,faseT y precio; sH,sA: señal del local y del visitante. Fuera si los dos."""
    sH=np.asarray(sH,bool); sA=np.asarray(sA,bool); u=sH^sA; out=[]
    if hcp:
        for v,s in((' contra',-1),(' a favor',1)):
            loc=np.where(sH,s>0,s<0); g=np.where(loc,D.uH,D.uA); x=pd.DataFrame(dict(var=nom+v,i=D.index,dia=D.dia,fase=D.fase,u=g,eq=np.where(sH,D.h,D.a)))[u]; out.append(x)
    if menos and tot:
        out.append(pd.DataFrame(dict(var=nom+' Menos',i=D.index,dia=D.dia,fase=D.faseT,u=D.uU,eq=np.where(sH,D.h,D.a)))[u])
    return pd.concat(out)
