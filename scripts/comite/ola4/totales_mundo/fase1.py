import numpy as np,pandas as pd
T=pd.read_pickle('/home/user/ag_datos/ola4/totales_mundo/d/T.pkl')
def g(d,mas,x=0.,col=None):
    L=(d.L if col is None else d[col])+(x if mas else -x); q=d.qo if mas else d.qu; z=(d.res-L)*(1 if mas else -1); u=np.where(z>0,q-1,np.where(z<0,-1.,0.)); return pd.Series(np.where(q.isna()|L.isna(),np.nan,u),d.index)
def r(u,dia,f=False):
    k=u.notna(); u=u[k]; n=len(u)
    if n<8: return (n,np.nan,np.nan) if f else f'n {n}'
    m=u.mean(); s=(u-m).groupby(dia[k]).sum(); z=m*n/max(np.sqrt((s**2).sum()),1e-9); return (n,m,z) if f else f'n {n} {100*m:+.1f}% z {z:.2f} ac {100*(u>0).sum()/max((u!=0).sum(),1):.0f}%'
def kal(u,q): return u   # Kalshi: 2 céntimos peor
if __name__=='__main__':
    for m,d in T.groupby('m'):
        kalshi=m[:2] in('C5','C7'); ph=d.fase.notna().all()
        if not ph: d=d.assign(fase=np.where(d.t.rank(method='first',pct=True)<=.5,0,1))
        print('\n##',m,'| S-línea media',round(d.L.mean(),1),'| corr P–(res−L) en fases abiertas',round(np.corrcoef(d.P[~d.cerrado&(d.fase<2)],(d.res-d.L)[~d.cerrado&(d.fase<2)])[0,1],3) if not kalshi else '')
        for mas in(False,True):
            k=(d.P>=1) if mas else (d.P<=-1); q=d[k&(d.fase<2)]; u=g(q,mas); a=[r(u[q.fase==f],q.dia[q.fase==f],True) for f in(0,1)]; pasa=all(x[1]>0 and x[2]>=1 for x in a) if ph else None
            print(' ','Más  ' if mas else 'Menos',' | '.join(r(u[q.fase==f],q.dia[q.fase==f]) for f in(0,1)),'| juntas',r(u,q.dia),'| media peor' if not kalshi else '',r(g(q,mas,.5),q.dia) if not kalshi else '','| control todo',r(g(d[d.fase<2],mas),d.dia[d.fase<2]),'' if pasa is None else 'PASA' if pasa else 'no pasa')
            if kalshi: qq=q.qo if mas else q.qu; p=1/qq; print('     2 céntimos peor',r(pd.Series(np.where(u>0,1/(p+.02)-1,u),u.index).where(u.notna()),q.dia))
            if m[:2] in('C4','C5'): print('     por liga',{l:r(u[q.liga==l],q.dia[q.liga==l]) for l in d.liga.unique()})
            if pasa and not (m[:2]=='C2' or 'femenino' in m):
                c=d[k&(d.fase==2)]; uc=g(c,mas); t=d[k]; ut=g(t,mas); print('     CIEGO',r(uc,c.dia),'| media peor',r(g(c,mas,.5),c.dia),'| TOTAL',r(ut,t.dia),'| por año',{int(y):r(v,t.dia[v.index]) for y,v in ut.groupby(t.temp)})
                if m[:2]=='C1': print('     sin lo activo',r(uc[c.act!=True],c.dia[c.act!=True]),'| cierre',r(g(c,mas,0,'cierre'),c.dia))
