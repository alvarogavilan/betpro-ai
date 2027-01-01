import pandas as pd,numpy as np
from scipy.stats import poisson
from scipy.optimize import brentq
D='/home/user/ag_datos/ola5/esoccer/datos/yakk/'
o=pd.read_parquet(D+'efootball_odds.parquet').sort_values('captured_at')
s=pd.read_parquet(D+'efootball_scoreboard.parquet').sort_values('captured_at')
o=o[o.market_status.eq('OPEN')&o.selection_status.eq('TRADING')]
rows=[]
for k,g in o.groupby(['match_number','market_id','captured_at']):
    n=g.selection_name.tolist()
    r=dict(m=k[0],t=k[2],prod=g.market_product_id.iloc[0],n=len(g),names='|'.join(n))
    if len(g)==3 and 'Draw' in n:
        i=n.index('Draw');a=[j for j in range(3) if j!=i]
        r.update(tipo='1x2',od=g.odds_decimal.iloc[i],o1=g.odds_decimal.iloc[a[0]],o2=g.odds_decimal.iloc[a[1]],px=g.implied_probability.iloc[i],p1=g.implied_probability.iloc[a[0]],p2=g.implied_probability.iloc[a[1]],l=n[a[0]])
    else: r.update(tipo='ot',od=np.nan,o1=g.odds_decimal.iloc[0],o2=g.odds_decimal.iloc[-1],p1=g.implied_probability.iloc[0])
    rows.append(r)
q=pd.DataFrame(rows).sort_values('t')
sc=s[['match_number','captured_at','home_team','home_score','away_score','period','game_time_s','match_status']].rename(columns={'match_number':'m','captured_at':'t'})
q=pd.merge_asof(q,sc,on='t',by='m')
q.to_pickle('/home/user/ag_datos/ola5/esoccer/datos/casa.pkl')
print(q.tipo.value_counts());print(q[q.tipo=='ot'].head(6).to_string())
x=q[(q.tipo=='1x2')].copy();x['marg']=1/x.od+1/x.o1+1/x.o2-1
print('margen',x.groupby('prod').marg.describe().round(3).to_string())
y=x[(x['prod']==2)&(x.home_score==x.away_score)]
print(y[['m','home_score','period','game_time_s','o1','od','o2','p1','px','p2']].round(3).to_string(index=False))
