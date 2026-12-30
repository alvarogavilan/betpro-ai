"""Uso: estudio.py <futbol-tiempo/T.pkl> <cruces/nfl_base.pkl>"""
import sys,math,numpy as np,pandas as pd
from statistics import NormalDist
def inf(u):
    u=np.asarray(u,float); u=u[~np.isnan(u)]; n=len(u)
    return (n,100*u.mean(),u.mean()/(u.std(ddof=1)/n**.5)) if n>=20 else (n,0.,0.)
fm=lambda x:f'{x[0]:5d} {x[1]:+6.1f}% z{x[2]:+.2f}'
def normales(d,cols):
    """media de partidos anteriores misma sede, otros años, ±20 días del calendario"""
    o={c:np.full(len(d),np.nan) for c in cols}; doy=d.f.dt.dayofyear.values; t=d.f.values.astype('datetime64[D]').astype(int)
    for ix in d.groupby('k').indices.values():
        if len(ix)<9: continue
        a,b=doy[ix],t[ix]; dd=np.abs(a[:,None]-a[None,:]); dd=np.minimum(dd,365-dd); M=(dd<=20)&(b[None,:]<b[:,None]-200)
        for c in cols:
            v=d[c].values[ix].astype(float); ok=~np.isnan(v); K=M&ok[None,:]; n=K.sum(1); s=np.where(ok,v,0)
            o[c][ix]=np.where(n>=8,(K*s[None,:]).sum(1)/np.maximum(n,1),np.nan)
    return o
def corre(nom,d,conds,mercs):
    print(f'\n=== {nom}: {len(d)} partidos, con normal {int(d["n_T"].notna().sum())}; base',{m:fm(inf(d.loc[d.e==3,m])) for m in mercs}); P=[]
    for c,s in conds.items():
        for m in mercs:
            r=[inf(d.loc[s&(d.e==e),m]) for e in(1,2,3)]; pasa=r[0][0]>=100 and r[0][1]>0 and r[0][2]>=1 and r[1][1]>0
            if pasa: P.append((c,m,r))
            print(f'{"PASA" if pasa else "    "} {c:22s} {m:10s} ENTRENO {fm(r[0])} | ELEGIR {fm(r[1])}'+(f' | CIEGO {fm(r[2])}' if pasa else ''))
    return [(nom,)+x for x in P]
T=pd.read_pickle(sys.argv[1]); T['f']=pd.to_datetime(T.fecha); T=T[~T.techo.fillna(False).astype(bool)&~T.excl.fillna(False).astype(bool)].copy(); T['k']=T.lat.round(2).astype(str)+'_'+T.lon.round(2).astype(str)
T['T']=T.tA; T['V']=T.vA; T['L2']=(T.rA>=2).astype(float); T=T.sort_values('f').reset_index(drop=True)
for c,v in normales(T,['T','V','L2']).items(): T['n_'+c]=v
T['e']=np.where(T.f<'2019-07-01',1,np.where(T.f<'2023-01-01',2,3)); dT,dV=T['T']-T.n_T,T.V-T.n_V
C={'temp ≥ normal +5':dT>=5,'temp ≥ normal +8':dT>=8,'temp ≤ normal −5':dT<=-5,'temp ≤ normal −8':dT<=-8,'viento ≥ normal +10':dV>=10,'viento ≥ normal +15':dV>=15,'lluvia rara ≥2 mm':(T.L2==1)&(T.n_L2<.15)}
P=corre('FÚTBOL',T,C,['p:mas','p:menos','p:ah_loc','p:ah_vis','p:empate','p:fav','p:nofav'])
N=pd.read_pickle(sys.argv[2]); N['f']=pd.to_datetime(N.gameday); N=N[N.aire.astype(bool)&N.temp.notna()&(N.location=='Home')].copy(); N['k']=N.stadium_id; N['T']=(N.temp-32)/1.8; N['V']=N.wind*1.609; N=N.sort_values('f').reset_index(drop=True)
for c,v in normales(N,['T','V']).items(): N['n_'+c]=v
N['e']=np.where(N.season<=2014,1,np.where(N.season<=2018,2,3)); am=lambda q:np.where(q>0,q/100,100/np.abs(q))
def liq(g,q): q=q.fillna(-110); return np.where(g>0,am(q),np.where(g==0,0,-1.))
N['mas']=liq(N.total-N.total_line,N.over_odds); N['menos']=liq(N.total_line-N.total,N.under_odds); N['loc']=liq(N.result-N.spread_line,N.home_spread_odds); N['vis']=liq(N.spread_line-N.result,N.away_spread_odds)
N.loc[N.total_line.isna(),['mas','menos']]=np.nan; dT,dV=N['T']-N.n_T,N.V-N.n_V; print('NFL temporadas',N.season.min(),N.season.max())
P+=corre('NFL',N,{k:v for k,v in {'temp ≥ normal +5':dT>=5,'temp ≥ normal +8':dT>=8,'temp ≤ normal −5':dT<=-5,'temp ≤ normal −8':dT<=-8,'viento ≥ normal +10':dV>=10,'viento ≥ normal +15':dV>=15}.items()},['mas','menos','loc','vis'])
z=max(1.65,NormalDist().inv_cdf(1-.05/max(1,len(P)))); print(f'\nPasan {len(P)} de 73; corte ciego z ≥ {z:.2f}')
for p in P: r=p[3][2]; print('APRUEBA' if r[0]>=100 and r[1]>=3 and r[2]>=z else 'no     ',*p[:3],fm(r))
