# Unión de lo crudo con las líneas SBR y utilidades propias
import numpy as np,pandas as pd
S='/tmp/claude-0/s/121186258727/scratchpad/aud/'; NCAAB='/home/user/datos_bh/ncaab.pkl'
def datos():
    G,C=pd.read_pickle(S+'crudo.pkl'); P=pd.read_pickle(NCAAB)[['id','temp','to','too','qu','qo','sp','fuente','casa','s_to','e_to','m1']]
    D=P.merge(G,on='id'); D['pts']=D.ph+D.pa; D['sede']=D.sede.where(D.sede.notna()&(D.sede.astype(str)!='None'))
    return D.sort_values(['dia','utc','id']).reset_index(drop=True),C
def liq(pts,linea,cuota): return np.where(pts<linea,cuota-1,np.where(pts>linea,-1.,0.))
def r(u,dias=None):
    u=np.asarray(u,float); n=len(u)
    if n<5: return f'n {n}'
    m=u.mean(); z=m/(u.std(ddof=1)/n**.5); t=f'n {n:5d} acierta {100*(u>0).sum()/max(1,(u!=0).sum()):.1f}% ROI {100*m:+.1f}% z {z:+.2f}'
    if dias is not None:
        e=pd.Series(u-m).groupby(np.asarray(dias)).sum(); t+=f' (z por día {m*n/np.sqrt((e**2).sum()):+.2f})'
    return t
def memoria(D,val,clave,usar,vm=730.,K=10.,ventana=None):
    """media encogida con olvido de `val` en partidos de días ANTERIORES con la misma clave. ventana=(min,max) días de antigüedad."""
    out=np.full(len(D),np.nan); dn=(D.dia-pd.Timestamp('2000-01-01')).dt.days.values; v=val; ok=usar
    for _,ix in pd.Series(np.arange(len(D)))[ok].groupby(clave[ok]):
        ix=ix.values; d=dn[ix]; x=v[ix]
        for i,a in enumerate(ix):
            edad=d[i]-d[:i+0]; m=edad>0
            if ventana: m&=(edad>=ventana[0])&(edad<=ventana[1])
            if m.any(): w=.5**(edad[m]/vm); out[a]=(w*x[:i][m]).sum()/(w.sum()+K)
    return out
