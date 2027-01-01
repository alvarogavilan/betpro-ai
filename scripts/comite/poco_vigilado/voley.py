"""Voleibol universitario femenino (Kalshi, otoño de 2026): V1 carga en 48 h y V2 altura; además, sin dinero, 2025-26 con ESPN."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from reglas import *; from calibra import ficha
G=espn('womens-college-volleyball','pocovig__voley.jsonl.gz').drop_duplicates('id').sort_values('t').reset_index(drop=True); G['gh'],G['ga']=pd.to_numeric(G.gh),pd.to_numeric(G.ga); G['w']=G.gh>G.ga; print('ESPN',len(G),'neutrales',G.neu.mean().round(3),'sede',G.sede.notna().mean().round(2),'sets del local al ganar',G.gh.max())
ALT=['Colorado Buffaloes','Colorado State','Air Force','Wyoming','Utah Utes','Utah State','BYU','New Mexico Lobos','Denver Pioneers','Northern Colorado','Weber State','Utah Valley','Southern Utah','Northern Arizona','Montana State']; MED=['Nevada Wolf','Boise','Idaho State','Montana Griz','UTEP','New Mexico State','Texas Tech']
es=lambda s,L:s.map(lambda n:any(n.startswith(a) for a in L) and not n.startswith('Utah Tech'))
P=collections.defaultdict(list)
for r in G.itertuples(): P[r.h].append(r.t); P[r.a].append(r.t)
carga=lambda e,t:sum(1.5<(t-q).total_seconds()/3600<=50 for q in P[e])
G['ch']=[carga(r.h,r.t) for r in G.itertuples()]; G['ca']=[carga(r.a,r.t) for r in G.itertuples()]
# nivel simple: diferencia media de sets de la temporada sin este partido
G['y']=G.t.dt.year; a=pd.concat([pd.DataFrame(dict(y=G.y,e=G.h,s=G.gh-G.ga)),pd.DataFrame(dict(y=G.y,e=G.a,s=G.ga-G.gh))]); g=a.groupby(['y','e']).s; n=g.transform('count'); a['m']=np.where(n>=8,(g.transform('sum')-a.s)/(n-1),np.nan); G['ed']=a.m.values[:len(G)]-a.m.values[len(G):]
x=G[G.ed.notna()]; X=np.c_[x.ed,(~x.neu.fillna(False).astype(bool)).astype(float),((x.ca>=2)&(x.ch<2)).astype(float)-((x.ch>=2)&(x.ca<2)).astype(float),(es(x.h,ALT)&~es(x.a,ALT)&~es(x.a,MED)&~x.neu.fillna(False).astype(bool)).astype(float)]; y=x.w.astype(float).values; b=np.zeros(4)
for _ in range(30): q=1/(1+np.exp(-X@b)); H=np.linalg.inv((X*(q*(1-q))[:,None]).T@X); b=b+H@(X.T@(y-q))
print('sin dinero (logit, %d partidos): nivel %.2f, casa %.2f (z %.1f), rival cargado %.2f (z %.1f, n %d), altura %.2f (z %.1f, n %d)'%(len(x),b[0],b[1],b[1]/H[1,1]**.5,b[2],b[2]/H[2,2]**.5,(X[:,2]!=0).sum(),b[3],b[3]/H[3,3]**.5,X[:,3].sum()))
K=kalshi(['KXNCAAWVMATCH'],G); ficha(K,'voleibol univ.'); dt_=K.t.dt.month; ficha(K[dt_==9],'  septiembre'); ficha(K[dt_>=10],'  octubre-diciembre')
c1=(K.ca>=2)&(K.ch<2); c2=(K.ch>=2)&(K.ca<2); lad=pd.Series(np.where(c1,'h',np.where(c2,'a',None)),index=K.index)
regla('V1 rival con >=2 partidos en 48 h -> el menos cargado',K,lad,{'el cargado':lad.map({'h':'a','a':'h'})})
al=es(K.h,ALT)&~es(K.a,ALT)&~es(K.a,MED)&~K.neu.fillna(False).astype(bool); regla('V2 altura -> local',K,S(K,al,'h'),{'local sin altura':S(K,~al&~K.neu.fillna(False).astype(bool),'h')})
