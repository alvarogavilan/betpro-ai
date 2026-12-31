"""Situación E: la sanción cae cuando el jugador no iba a jugar. Uso: ausentes.py <dir tm> [ciego]"""
import sys,numpy as np,pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
P=sys.argv[1]; CI='ciego' in sys.argv; A=pd.read_pickle(P+'/A.pkl'); ids=set(A.game_id); A['date']=pd.to_datetime(A.date)
AFR=set("Algeria|Angola|Benin|Botswana|Burkina Faso|Burundi|Cameroon|Cape Verde|Central African Republic|Chad|Comoros|Congo|DR Congo|Cote d'Ivoire|Egypt|Equatorial Guinea|Eritrea|Ethiopia|Gabon|The Gambia|Ghana|Guinea|Guinea-Bissau|Kenya|Liberia|Libya|Madagascar|Malawi|Mali|Mauritania|Morocco|Mozambique|Namibia|Niger|Nigeria|Rwanda|Senegal|Sierra Leone|South Africa|Sudan|Tanzania|Togo|Tunisia|Uganda|Zambia|Zimbabwe".split('|'))
ASI=set("Japan|Korea, South|Korea, North|Iran|Iraq|Australia|Uzbekistan|Saudi Arabia|Qatar|United Arab Emirates|Jordan|Syria|Lebanon|Palestine|China|Vietnam|Thailand|Indonesia|Malaysia|Philippines|Kyrgyzstan|Tajikistan|Turkmenistan|Oman|Bahrain|Kuwait|India|Hongkong".split('|'))
TOR=[(AFR,a,b) for a,b in(('2013-01-19','2013-02-10'),('2015-01-17','2015-02-08'),('2017-01-14','2017-02-05'),('2022-01-09','2022-02-06'),('2024-01-13','2024-02-11'),('2025-12-21','2026-01-18'))]+[(ASI,a,b) for a,b in(('2015-01-09','2015-01-31'),('2019-01-05','2019-02-01'),('2024-01-12','2024-02-10'))]
pa=pd.read_csv(P+'/players.csv.gz',usecols=['player_id','country_of_citizenship','position']).set_index('player_id'); A['pais']=A.player_id.map(pa.country_of_citizenship); A['pos']=A.player_id.map(pa.position).fillna('Missing')
ld=pd.concat([c[c.game_id.isin(ids)] for c in pd.read_csv(P+'/game_lineups.csv.gz',usecols=['game_id','player_id','type'],chunksize=600000)]); ap=pd.read_csv(P+'/appearances.csv.gz',usecols=['game_id','player_id']); esta=set(zip(ld.game_id,ld.player_id))|set(zip(ap.game_id,ap.player_id)); TI=set(zip(ld[ld.type=='starting_lineup'].game_id,ld[ld.type=='starting_lineup'].player_id))
G=pd.read_csv(P+'/games.csv.gz',usecols=['game_id','competition_id','season','date','home_club_id','away_club_id']); G=G[G.competition_id.isin(A.competition_id.unique())]; T=pd.concat([G.assign(club=G.home_club_id,riv=G.away_club_id),G.assign(club=G.away_club_id,riv=G.home_club_id)]).sort_values(['club','date']); T['date']=pd.to_datetime(T.date); g=T.groupby(['club','competition_id','season'])
for n in(1,2,3): T[f'g{n}'],T[f'd{n}']=g.game_id.shift(-n),g.date.shift(-n)
T['r1']=g.riv.shift(-1); A=A.merge(T[['game_id','club','g1','g2','g3','d1','d2','d3','r1']],on=['game_id','club'],how='left')
A['E1']=False
for N,a,b in TOR:
    a,b=pd.Timestamp(a),pd.Timestamp(b); k=A.pais.isin(N)&(A.date<a)&(A.date>=a-pd.Timedelta(days=30))&(A.d2>=a-pd.Timedelta(days=7))&(A.d3<=b+pd.Timedelta(days=3))&(A.d1>=a-pd.Timedelta(days=14)); z=A[k]; ok=[(int(x),p) not in esta and (int(y),p) not in esta for x,y,p in zip(z.g2,z.g3,z.player_id)]; z=z[ok].sort_values('date').drop_duplicates('player_id',keep='last'); A.loc[z.index,'E1']=True
X=pd.read_csv(P+'/transfers.csv.gz',usecols=['player_id','transfer_date','from_club_id','to_club_id']).sort_values('transfer_date'); du={}
for p,z in X.groupby('player_id'):
    v=list(z.itertuples())
    for a,b in zip(v,v[1:]):
        if a.from_club_id==b.to_club_id and a.to_club_id==b.from_club_id and str(b.transfer_date)[5:7]in('06','07') and pd.Timestamp(b.transfer_date)-pd.Timestamp(a.transfer_date)<pd.Timedelta(days=740): du.setdefault(p,[]).append((pd.Timestamp(a.transfer_date),pd.Timestamp(b.transfer_date),a.from_club_id,a.to_club_id))
A['E2']=[any(a<=d<=b and r==f and c==t for a,b,f,t in du.get(p,())) for p,d,r,c in zip(A.player_id,A.date,A.r1,A.club)]
A['tit']=[(a,b) in TI for a,b in zip(A.game_id,A.player_id)]; A['f']=np.select([A.season<=2017,A.season<=2021],['ENTRENO','ELEGIR'],'CIEGO'); r=np.exp(A.tasa)*90
B=pd.concat([A[['tasa','casa','jor']],((A.el-A.er)/100).rename('d'),((A.el-A.er).abs()/100).rename('ad'),A.lleva.clip(upper=9),*[pd.get_dummies(A[c],prefix=c,dtype=float) for c in('competition_id','season','pos')]],axis=1).astype(float)
V=pd.concat([c[(c.type=='Substitutions')&c.game_id.isin(ids)] for c in pd.read_csv(P+'/game_events.csv.gz',usecols=['game_id','type','minute','player_id'],chunksize=400000)]); sal=dict(zip(zip(V.game_id,V.player_id),V.minute)); A['fin']=[sal.get(q,999) for q in zip(A.game_id,A.player_id)]
f=lambda a,y,e:f'n {len(a):4d} real {a[y].sum():3.0f} esp {a[e].sum():5.1f} ×{a[y].sum()/max(a[e].sum(),1e-9):.2f} z {(a[y].sum()-a[e].sum())/np.sqrt(max((a[e]*(1-a[e])).sum(),1e-9)):+.1f} acierto {a[y].mean()*100 if len(a) else 0:.1f}%'
FA=['ENTRENO','ELEGIR']+(['CIEGO'] if CI else [])
for m in(0,70,80):
    K=A[A.tit] if not m else A[A.tit&(A.fin>=m)&~(A.minute<m)]; y=f'y{m}'; K=K.assign(**{y:(K.y==1) if not m else (K.y==1)&(K.minute>=m)}); l=(K.lleva!=4).values; Q=B.loc[K.index].values; s=StandardScaler().fit(Q[l]); K['e']=LogisticRegression(max_iter=300).fit(s.transform(Q[l]),K[y].values[l]).predict_proba(s.transform(Q))[:,1]
    for E in('E1','E2'):
        print(f'\n## {E} {m or "todo"}')
        for c,q in(('todos',K[E]),('grande',K[E]&(K.el>=A.groupby(['competition_id','season']).el.transform(lambda s:s.quantile(.8)).loc[K.index])),('muchas',K[E]&(r.loc[K.index]>=.25))): print(f'  {c:7s}',' | '.join(f(K[q&(K.lleva==4)&(K.f==h)],y,'e') for h in FA))
        print('  testigos',{j:f(K[K[E]&K.lleva.isin(j)&K.f.isin(FA)],y,'e') for j in((0,1),(2,3),(5,6,7))}); print('  por temporada',K[K[E]&(K.lleva==4)].groupby('season').size().to_dict())
