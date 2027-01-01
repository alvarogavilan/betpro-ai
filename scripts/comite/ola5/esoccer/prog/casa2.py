import pandas as pd,numpy as np
from scipy.stats import skellam
from scipy.optimize import least_squares
q=pd.read_pickle('/home/user/ag_datos/ola5/esoccer/datos/casa.pkl');x=q[q.tipo=='1x2'].copy()
h=x.l==x.home_team; x['d']=np.where(h,x.home_score-x.away_score,x.away_score-x.home_score); x.loc[x['prod']==1,'d']=0
inv=1/x.o1+1/x.o2+1/x.od; x['f1']=1/x.o1/inv;x['fx']=1/x.od/inv
out=[]
for r in x.itertuples():
    if np.isnan(r.d): continue
    f=lambda z:[skellam.sf(-r.d,np.exp(z[0]),np.exp(z[1]))-r.f1,skellam.pmf(-r.d,np.exp(z[0]),np.exp(z[1]))-r.fx]
    s=least_squares(f,[0.5,0.5]); l=np.exp(s.x)
    fr=1.0 if r.prod==1 else 1-r.game_time_s/5400
    out.append((r.m,r.prod,r.d,0 if r.prod==1 else r.game_time_s,fr,r.fx,l.sum(),l.sum()/fr if fr>0 else np.nan,s.cost))
z=pd.DataFrame(out,columns='m prod d seg resto fx total_impl total90 cost'.split());z=z[(z.cost<1e-6)&(z.resto>.08)]
print('previa: total Poisson que explica el X de la casa');print(z[z['prod']==1].total90.describe().round(2).to_string())
v=z[z['prod']==2];v=v.assign(b=pd.cut(v.resto,[0,.3,.5,.7,1]),empate=v.d==0)
print(v.groupby(['b','empate'],observed=True).agg(n=('m','size'),part=('m','nunique'),t90=('total90','median'),q1=('total90',lambda a:a.quantile(.25)),q3=('total90',lambda a:a.quantile(.75))).round(2).to_string())
