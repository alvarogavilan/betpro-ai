"""Comprueba en los datos con qué número de amarillas se pierde el partido siguiente. No mira si se fuerzan tarjetas.
Uso: reglas_datos.py <dir tm>"""
import sys,pandas as pd,numpy as np
P=sys.argv[1]; C=['CL','EL','UCOL','CLQ','ELQ','ECLQ','CDR','CIT','DFB','FAC','CGB','NLP','SFA','DKP','GRP','RUP','UKRP','POCP','FIWC','AFCN','COPA']
G=pd.read_csv(P+'/games.csv.gz',usecols=['game_id','competition_id','season','round','date','home_club_id','away_club_id']); G=G[G.competition_id.isin(C)]
T=pd.concat([G.assign(club=G.home_club_id),G.assign(club=G.away_club_id)]).sort_values(['club','competition_id','season','date','game_id']); g=T.groupby(['club','competition_id','season']); T['sig']=g.game_id.shift(-1); T['sig_ronda']=g['round'].shift(-1)
L=pd.concat([c[c.game_id.isin(G.game_id)] for c in pd.read_csv(P+'/game_lineups.csv.gz',usecols=['game_id','player_id','club_id'],chunksize=600000)]); con=set(L.game_id); L=set(zip(L.game_id,L.player_id))
V=pd.concat([c[c.game_id.isin(G.game_id)&(c.type=='Cards')] for c in pd.read_csv(P+'/game_events.csv.gz',usecols=['game_id','type','player_id','club_id','description'],chunksize=400000)])
rojo=set(zip(*V[~V.description.str.contains('ellow card',na=False)][['game_id','player_id']].values.T)); V=V[V.description.str.contains(r'^\d+\. Yellow',na=False)]; V['n']=V.description.str.extract(r'^(\d+)')[0].astype(int); V=V.drop_duplicates(['game_id','player_id'])
V=V.merge(T[['game_id','club','competition_id','season','round','sig','sig_ronda']],left_on=['game_id','club_id'],right_on=['game_id','club']); V=V[V.sig.isin(con)]
V=V[[ (a,b) not in rojo for a,b in zip(V.game_id,V.player_id)]]; V['falta']=[(int(s),p) not in L for s,p in zip(V.sig,V.player_id)]; V['ep']=pd.cut(V.season,[2000,2013,2017,2020,2023,2030],labels=['≤13','14-17','18-20','21-23','24+'])
V['n']=V.n.clip(upper=6); t=V.groupby(['competition_id','ep','n'],observed=True).falta.agg(['mean','size']); t=t[t['size']>=8]; t['x']=t['mean'].mul(100).round(0).astype(int).astype(str)+'%('+t['size'].astype(str)+')'; print('Falta en la convocatoria del partido siguiente de la misma competición, según la amarilla que acaba de ver'); print(t.x.unstack().fillna('-').to_string())
k=V[V.competition_id.isin(['CL','EL','UCOL'])&V['round'].str.lower().str.contains('quarter|semi|last 16 2')]; t=k.groupby(['competition_id',k['round'].str.lower(),'ep','n'],observed=True).falta.agg(['mean','size']); t=t[t['size']>=4]; t['x']=t['mean'].mul(100).round(0).astype(int).astype(str)+'%('+t['size'].astype(str)+')'; print(t.x.unstack().fillna('-').to_string())
