"""Prueba C. Uso: arbitros.py <mapa/base.pkl>"""
import sys,numpy as np,pandas as pd
from statistics import NormalDist
from collections import defaultdict,deque
def inf(u):
    u=np.asarray(u,float); u=u[~np.isnan(u)]; n=len(u); return (n,100*u.mean(),u.mean()/(u.std(ddof=1)/n**.5)) if n>=20 else (n,0.,0.)
fm=lambda x:f'{x[0]:5d} {x[1]:+6.1f}% z{x[2]:+.2f}'
B=pd.read_pickle(sys.argv[1]); P=[]; tot=0
for L in('ncaab','ncaaw','nba','wnba'):
    d=B[(B.liga==L)&B.ph.notna()].sort_values('t').drop_duplicates('id').reset_index(drop=True); d['dia']=(d.t-pd.Timedelta(hours=9)).dt.date; z=(d.ph+d.pa-d.to).clip(-40,40).values
    S=defaultdict(float); N=defaultdict(int); H=defaultdict(lambda:deque(maxlen=5)); o={k:np.full(len(d),np.nan) for k in('ar','pi')}; arb=[[str(x) for x in a] if hasattr(a,'__len__') and not isinstance(a,str) else [] for a in d.arb]; ven=[('v',v) if isinstance(v,str) and v else None for v in d.ven.astype(object).where(d.ven.notna(),None).map(lambda v:str(v) if v is not None else None)]
    dn=pd.to_datetime(d.dia).values.astype('datetime64[D]').astype(int); sc=lambda k:S[k]/(N[k]+20) if N[k] else 0.
    for _,g in d.groupby('dia',sort=True):
        ix=g.index; me={}
        for i in ix:
            m={'ar':[],'pi':[]}
            for e in(d.h[i],d.a[i]):
                b=[x for x in H[e] if dn[i]-x[0]<=60]
                for j,k in enumerate(('ar','pi')): v=[x[1+j] for x in b if x[1+j]==x[1+j]]; m[k].append(np.mean(v) if len(v)>=3 else np.nan)
            for k in m: o[k][i]=np.mean(m[k])
            me[i]=(dn[i],sum(sc(a) for a in arb[i]) if len(arb[i])>=2 else np.nan,sc(ven[i]) if ven[i] else np.nan)
        for i in ix:
            for e in(d.h[i],d.a[i]): H[e].append(me[i])
            if z[i]==z[i]:
                for k in arb[i]+([ven[i]] if ven[i] else []): S[k]+=z[i]; N[k]+=1
    d['ar'],d['pi']=o['ar'],o['pi']; q=lambda c:c.where(c.between(1.7,2.2),1.909); g=d.ph+d.pa-d.to; d['uO']=np.where(g>0,q(d.qo)-1,np.where(g==0,0,-1.)); d['uU']=np.where(g<0,q(d.qu)-1,np.where(g==0,0,-1.)); d=d[d.to.notna()].reset_index(drop=True)
    for k in('ar','pi'):
        x=d[d[k].notna()&(d[k]!=0)].reset_index(drop=True); n=len(x)
        if n<2000: print(L,k,'pocos',n); continue
        e=np.where(np.arange(n)<n*.5,1,np.where(np.arange(n)<n*.75,2,3)); print(f'\n=== {L} {k} n {n}, ENTRENO hasta {x.dia[int(n*.5)]}, CIEGO desde {x.dia[int(n*.75)]}; base Más {fm(inf(x.uO[e==1]))} Menos {fm(inf(x.uU[e==1]))}')
        for alto,u in((1,'uU'),(0,'uO')):
            for pc in(.10,.05):
                c=x[k][e==1].quantile(1-pc if alto else pc); m=(x[k]>=c if alto else x[k]<=c).values; r=[inf(x[u][m&(e==j)]) for j in(1,2,3)]; ok=r[0][0]>=100 and r[0][1]>0 and r[0][2]>=1 and r[1][1]>0; tot+=1
                print(f'{"PASA" if ok else "    "} {"alto" if alto else "bajo"} {int(pc*100):2d} % {u} | {fm(r[0])} | {fm(r[1])}'+(f' | CIEGO {fm(r[2])}' if ok else ''))
                if ok: P.append((L,k,'alto' if alto else 'bajo',pc,u,r[2]))
c=max(1.65,NormalDist().inv_cdf(1-.05/max(1,len(P)))); print(f'\nPasan {len(P)} de {tot}; corte z ≥ {c:.2f}')
for p in P: r=p[-1]; print('APRUEBA' if r[0]>=100 and r[1]>=3 and r[2]>=c else 'no     ',*p[:-1],fm(r))
