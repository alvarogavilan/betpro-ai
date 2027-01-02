# De la jugada a jugada (2012-27): carrera a N, última canasta, primera canasta, triples. NO calcula ganancias.
import pandas as pd,numpy as np,glob
R=[]
for f in sorted(glob.glob('/home/user/ag_datos/ola2_disciplina_basket/dl/discb__pbp_nba_*.parquet')):
    p=pd.read_parquet(f,columns=['game_id','game_play_number','period_number','start_quarter_seconds_remaining','home_score','away_score','scoring_play','score_value','home_team_id','away_team_id'])
    p=p.sort_values(['game_id','game_play_number'],kind='stable')
    for g,x in p.groupby('game_id',sort=False):
        h=x.home_score.to_numpy(float); a=x.away_score.to_numpy(float); q=x.period_number.to_numpy(); s=x.start_quarter_seconds_remaining.to_numpy(float)
        if len(h)<100: continue
        d=dict(id=str(g),fh=h[-1],fa=a[-1],mono=bool((np.diff(h)>=0).all() and (np.diff(a)>=0).all()),ini=max(h[0],a[0]))
        for n in (10,15,20,25,30):
            ih=np.argmax(h>=n) if (h>=n).any() else 10**6; ia=np.argmax(a>=n) if (a>=n).any() else 10**6
            d[f'r{n}']=1 if ih<ia else (0 if ia<ih else np.nan)
        dh=np.diff(h,prepend=0); da=np.diff(a,prepend=0); k=np.nonzero((dh>0)|(da>0))[0]
        if len(k): d['ult']=1 if dh[k[-1]]>0 else 0; d['pri']=1 if dh[k[0]]>0 else 0
        m=h-a; d['maxh']=m.max(); d['maxa']=(-m).max(); R.append(d)
R=pd.DataFrame(R).drop_duplicates('id'); R.to_pickle('J.pkl'); print(len(R),R.mono.mean(),R.describe().T.round(3).to_string())
