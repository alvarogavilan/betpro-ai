import json,pandas as pd
J=json.load(open('/home/user/betpro-ai/radar-betfair/src/beisbol-primavera.json'))['campos']
AL={'Peoria Sports Complex':'2530','Roger Dean Stadium':'2520','CenturyLink Sports Complex':'2862','The Ballpark of the Palm Beaches':'5000','FITTEAM Ballpark of the Palm Beaches':'5000'}; AL.update({v[0]:k for k,v in J.items()})
d=json.load(open('../sbr_mlb/mlb_odds_dataset.json')); dec=lambda a:None if a in(None,0) else (1+100/-a if a<0 else 1+a/100); O=['bet365','draftkings','caesars','betmgm','fanduel','bet_rivers_ny']; F=[]
for f,L in d.items():
    for k,g in enumerate(L):
        v=g['gameView']
        if v.get('gameType')!='S' or not v['gameStatusText'].startswith('Final') or v.get('venueName') not in AL: continue
        o={x['sportsbook']:x for x in (g.get('odds') or {}).get('totals') or []}
        for c in O:
            a=(o.get(c) or {}).get('openingLine') or {}
            if a.get('total') and 5<=a['total']<=16 and a.get('underOdds'): break
        else: continue
        cl=o[c].get('currentLine') or {}; i=AL[v['venueName']]; F.append(dict(id=f's{f}_{k}',t=v['startDate'],lat=J[i][1],lon=J[i][2],sede=i,h=v['homeTeam']['fullName'],a=v['awayTeam']['fullName'],gl=v['homeTeamScore'],gv=v['awayTeamScore'],casa=c,ap=a['total'],au=dec(a['underOdds']),ao=dec(a['overOdds']),ci=cl.get('total'),cu=dec(cl.get('underOdds')),todas={c2:(x['openingLine'].get('total'),dec(x['openingLine'].get('underOdds'))) for c2,x in o.items() if x.get('openingLine')}))
F=pd.DataFrame(F); P=pd.read_pickle('/home/user/ag_datos/trara/pri.pkl'); P['dd']=(P.t-pd.Timedelta(hours=8)).dt.strftime('%Y-%m-%d'); F['tt']=pd.to_datetime(F.t,utc=True); F['dd']=(F.tt-pd.Timedelta(hours=8)).dt.strftime('%Y-%m-%d'); k=set(zip(P.dd,P.sede.astype(str),P.gl,P.gv))|set(zip(P.dd,P.h,P.gl,P.gv)); F['visto']=[(a,b,x,y) in k or (a,h,x,y) in k for a,b,h,x,y in zip(F.dd,F.sede,F.h,F.gl,F.gv)]; print(len(F),F.groupby([F.dd.str[:4],'visto']).size().unstack()); F.to_pickle('../m4.pkl'); F[['id','t','lat','lon']].to_csv('../gfs_pri.csv',index=False)
