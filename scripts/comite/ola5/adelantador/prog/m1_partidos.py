# Casa los partidos de la MLB 2022-23 con la colección de SBR. NO calcula ganancias.
import json,pandas as pd,numpy as np,re
G=pd.read_pickle('/home/user/ag_datos/verano/mlb_ap.pkl.todos'); G=G[(G.tipo=='R')&G.temp.between(2021,2025)].copy()
d=json.load(open('../sbr_mlb/mlb_odds_dataset.json')); dec=lambda a:np.nan if a in(None,0) else (1+100/-a if a<0 else 1+a/100)
R=[]
for f,L in d.items():
    for k,g in enumerate(L):
        v=g['gameView']
        for o in (g.get('odds') or {}).get('totals') or []:
            a,c=o.get('openingLine') or {},o.get('currentLine') or {}
            R.append(dict(g=f'{f}_{k}',dia=f,ini=v['startDate'],tipo=v.get('gameType'),h=v['homeTeam']['fullName'],a=v['awayTeam']['fullName'],ph=v['homeTeamScore'],pa=v['awayTeamScore'],est=v['gameStatusText'],casa=o['sportsbook'],ap=a.get('total'),ao=dec(a.get('overOdds')),au=dec(a.get('underOdds')),ci=c.get('total'),co=dec(c.get('overOdds')),cu=dec(c.get('underOdds'))))
R=pd.DataFrame(R); R.to_pickle('../sbr_mlb/tot.pkl'); print(len(R),R.g.nunique(),R[['ap','ao','au','ci']].describe().round(2).to_string()); print(G[['loc_n','vis_n','fecha','hora','dh']].head(3).to_string()); print(sorted(set(R[R.tipo=='R'].h)-set(G.loc_n)))
