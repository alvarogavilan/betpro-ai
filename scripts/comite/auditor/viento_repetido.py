import pandas as pd,numpy as np,json,gzip
S='/tmp/claude-0/s/121186258727/scratchpad/nvp/'; G=pd.read_csv(S+'games.csv',low_memory=False).set_index('game_id'); rows=[]
for l in gzip.open(S+'runs.jsonl.gz','rt'):
    r=json.loads(l); h=r.get('h') or {}; g=lambda k:(h.get(k) or [None])[0]; rows.append((r['game_id'],g('wind_speed_10m_previous_day2'),g('wind_speed_10m_previous_day1'),g('wind_speed_10m')))
P=pd.DataFrame(rows,columns=['g','d2','d1','d0']).set_index('g').astype(float); print(len(P),list(json.loads(next(gzip.open(S+'runs.jsonl.gz','rt')))['h'])[:9]); X=P.join(G[['season','gameday','total','total_line','roof','location','under_odds','wind']]).dropna(subset=['total','total_line','d2','d1']); X=X[X.roof.isin(['outdoors','open'])&(X.location=='Home')]
def m(n,k,q=1.87,c=0):
    x=X[k]; u=np.where(x.total<x.total_line+c,q-1,np.where(x.total>x.total_line+c,-1,0)); print(f'{n:34s} n {len(x):3d} acierta {100*(u>0).sum()/max(1,(u!=0).sum()):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}',{int(s):f'{100*u[(x.season==s).values].mean():+.0f}({(x.season==s).sum()})' for s in sorted(x.season.unique())})
for c,q in((0,1.87),(3,1.60),(5,1.48)):
    print('línea +',c,'a',q)
    m('primera vez −2 o −1',(X.d2>=10)|(X.d1>=10),q,c); m('−2 ≥10',X.d2>=10,q,c); m('−1 ≥10',X.d1>=10,q,c); m('−2 y −1',(X.d2>=10)&(X.d1>=10),q,c); m('solo −1 (salta tarde)',(X.d2<10)&(X.d1>=10),q,c); m('solo −2 (se cae)',(X.d2>=10)&(X.d1<10),q,c); m('−1 ≥12',X.d1>=12,q,c); m('−1 ≥9 y −2 ≥9',(X.d1>=9)&(X.d2>=9),q,c); m('media −2/−1 ≥10',(X.d1+X.d2)/2>=10,q,c)
