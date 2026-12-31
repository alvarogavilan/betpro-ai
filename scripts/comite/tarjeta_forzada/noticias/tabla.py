"""Prepara la tabla de tarjetas con marcador, puesto y partidos siguientes. Uso: tabla.py <dir tm> <salida.pkl>"""
import sys,numpy as np,pandas as pd
P=sys.argv[1]
G=pd.read_csv(P+'/games.csv.gz',usecols=['game_id','competition_id','season','round','date','home_club_id','away_club_id','home_club_goals','away_club_goals','home_club_name','away_club_name'])
V=pd.read_csv(P+'/game_events.csv.gz',usecols=['type','description','game_id','player_id','minute','club_id'])
C=V[(V.type=='Cards')].copy(); O=V[V.type=='Goals']
C['orden']=C.description.str.extract(r'^(\d+)\.')[0].astype(float); C['motivo']=C.description.str.split(',').str[-1].str.strip(); C['clase']=np.where(C.description.str.contains('Second',na=False),'2a',np.where(C.description.str.contains('ellow',na=False),'am','roja'))
o=O.merge(G[['game_id','home_club_id']],on='game_id'); o['h']=(o.club_id==o.home_club_id).astype(int); og={k:(v.minute.values,v.h.values) for k,v in o.groupby('game_id')}
X=pd.concat([G.rename(columns={'home_club_id':'club_id','away_club_name':'riv','home_club_name':'eq'}).assign(casa=1),G.rename(columns={'away_club_id':'club_id','home_club_name':'riv','away_club_name':'eq'}).assign(casa=0)])[['game_id','competition_id','season','round','date','club_id','eq','riv','casa']].sort_values('date')
g=X.groupby(['club_id','competition_id','season'])
for n in (1,2): X[f'sig{n}'],X[f'f{n}']=g.riv.shift(-n),g.date.shift(-n)
C=C.merge(X,on=['game_id','club_id'],how='inner')
def m(r):
    a=og.get(r.game_id)
    if a is None: return '0-0'
    q=a[0]<r.minute; h=int(a[1][q].sum()); w=int(q.sum())-h; return f'{h}-{w}' if r.casa else f'{w}-{h}'
C['marc']=[m(r) for r in C.itertuples()]
p=pd.read_csv(P+'/players.csv.gz',usecols=['player_id','name','sub_position']); C=C.merge(p,on='player_id',how='left')
C.drop(columns=['type','description']).to_pickle(sys.argv[2]); print(len(C),C.clase.value_counts().to_dict(),C.motivo.value_counts().head(12).to_dict())
