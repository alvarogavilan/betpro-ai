"""Lista de candidatos. Uso: candidatos.py nfl [semana] | candidatos.py nhl
NFL: metas_nfl_2026.csv (primas publicadas; ampliar a mano) + actas de nflverse → lo que le falta y la cuota mínima para «X o más» justo en su número.
NHL: jugadores a UN gol de 20/30/40/50 cuando a su equipo le quedan <= 3 partidos → «Más tiros a puerta» de la línea más cercana a su media."""
import sys,re,io,urllib.request,datetime; import pandas as pd,numpy as np
baja=lambda u:pd.read_parquet(io.BytesIO(urllib.request.urlopen(u,timeout=60).read()))
N=lambda s:re.sub(r'(jr|sr|ii|iii|iv)$','',re.sub(r'[^a-z ]','',str(s).lower()).strip()).replace(' ','')
hoy=datetime.date.today(); t=hoy.year if hoy.month>=8 else hoy.year-1
if sys.argv[1]=='nfl':
    w=baja(f'https://github.com/nflverse/nflverse-data/releases/download/stats_player/stats_player_week_{t}.parquet'); w=w[w.season_type=='REG']; w['scr']=w.rushing_yards.fillna(0)+w.receiving_yards.fillna(0); w['td']=w.rushing_tds.fillna(0)+w.receiving_tds.fillna(0); w['k']=w.player_display_name.map(N)
    S=int(sys.argv[2]) if len(sys.argv)>2 else w.week.max()+1; w=w[w.week<S]; R=[]
    for x in pd.read_csv('metas_nfl_2026.csv').itertuples():
        q=w[w.k==N(x.jugador)]; v=q[x.est].fillna(0).astype(float)
        if not len(q): print('sin datos',x.jugador); continue
        f=x.meta-v.sum(); p=(np.sum(v>=f)+.5)/(len(v)+1); R.append([x.jugador,q.team.iloc[-1],x.est,x.meta,v.sum(),f,round(v.mean(),1),round(p,2),('PAPEL si cuota >= %.2f' if S==18 else 'solo mirar (no es la 18); cuota justa %.2f')%(max(1/p,1.25) if S==18 else 1/p) if 0<f<=1.5*v.mean() and x.est!='def_sacks' else 'ya cobrada' if f<=0 else 'lejos o sack: no'])
    print('Semana',S,'(la regla es SOLO para la última, la 18)'); print(pd.DataFrame(R,columns='jugador eq estadistica meta lleva faltan media prob_propia regla'.split()).to_string(index=False))
else:
    h=baja(f'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/nhl_player_boxscores/player_box_{t+1}.parquet'); h=h[(h.game_id//10000%100==2)&(h.position!='G')&h.toi.notna()]
    eq=h.groupby('team_abbrev').game_id.nunique(); PT=84 if t>=2026 else 82; g=h.sort_values('game_id').groupby('player_id').agg(n=('player_name','last'),eq=('team_abbrev','last'),pj=('game_id','size'),goles=('goals','sum'),tiros=('shots_on_goal','sum')); g['quedan']=PT-g['eq'].map(eq); g['media']=(g.tiros/g.pj).round(2)
    q=g[g.goles.isin([19,29,39,49])]; print(q.sort_values('quedan').to_string()); print('Entran cuando quedan <= 3; el mejor momento es quedan = 1.')
