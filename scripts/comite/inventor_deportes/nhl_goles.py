"""P13 paso 2: NHL jugador en 19/29/39/49 goles, 3 últimos partidos de su equipo → Más tiros a puerta (cuota real ESPN BET/DraftKings 2024-26). Y cuánto dura el efecto a lo largo de la temporada."""
import io,contextlib,pickle,re,unicodedata
exec(open('nba_nhl_hitos.py').read().split('# P13 NHL')[0].split("C=['game_id'")[0]); D='/home/user/ag_datos/ola2_inventor_deportes/'
h=pd.concat([pd.read_parquet(D+f'sdv/nhl_{y}.parquet',columns=['team_abbrev','player_id','player_name','position','goals','points','shots_on_goal','toi','game_id','season','game_date']) for y in range(2010,2028)]); h=h[(h.game_id//10000%100==2)&h.toi.notna()&(h.position!='G')].sort_values(['game_date','game_id'])
te=h.drop_duplicates(['season','team_abbrev','game_id'])[['season','team_abbrev','game_id']]; te['rest']=te.groupby(['season','team_abbrev']).cumcount(ascending=False); te['ng']=te.groupby(['season','team_abbrev']).cumcount(); h=h.merge(te,on=['season','team_abbrev','game_id']); G=h.groupby(['season','player_id']); h['n']=G.cumcount()
for c in('goals','shots_on_goal'): h['c_'+c]=G[c].cumsum()-h[c]
h['min']=h.toi.str.split(':').str[0].astype(float); h['mmin']=(G['min'].cumsum()-h['min'])/h.n; h=h[h.n>=30]; h['ms']=h.c_shots_on_goal/h.n; h['e']=h.shots_on_goal-h.ms; h['k']=h.season.astype(str)+h.player_id.astype(str); h=h[h.season<20262027]; M=h.c_goals.isin([19,29,39,49]); V=h.c_goals.isin([17,27,37,47,16,26,36,46,21,22,31,32])
for a,b in((0,0),(1,1),(2,2),(3,5),(6,10),(11,20),(21,50)): s=h.rest.between(a,b); print('faltan',a,b,'| a un gol',z(h.e[s&M],h.k[s&M]),'min',round((h['min']-h.mmin)[s&M].mean(),2),'| lejos del número',z(h.e[s&V],h.k[s&V]),'min',round((h['min']-h.mmin)[s&V].mean(),2))
for g in(19,29,39,49): s=(h.rest<=2)&(h.c_goals==g); print(' ',g,z(h.e[s],h.k[s]))
print('épocas',{str(e):z(q.e) for e,q in h[(h.rest<=2)&M].groupby(pd.cut(h[(h.rest<=2)&M].season//10000,[2008,2014,2019,2027]))})
d=pd.read_csv(D+'eeuu/pares_nhl.csv.gz',low_memory=False,dtype={'e':str,'quien':str,'prov':str}); print(d.tipo.value_counts().head(12).to_dict()); d=d[d.tipo.isin(['Total Shots on Goal','Total Goals'])]
R=pickle.load(open(D+'eeuu/res_nhl.pkl','rb')); N=lambda s:re.sub(r'[^a-z]','',unicodedata.normalize('NFKD',str(s).lower()).encode('ascii','ignore').decode()); nm=pd.read_csv(D+'eeuu/jug_nhl.csv.gz',dtype=str).drop_duplicates('quien').set_index('quien').nombre
d['y']=[R.get(k) for k in zip(d.e,d.quien,d.tipo)]; d['nom']=d.quien.map(nm).fillna(''); d['k2']=[N(x.split(' ')[0][:1])+N(' '.join(x.split(' ')[1:])) for x in d.nom]; d['f']=(pd.to_datetime(d.t,utc=True)-pd.Timedelta(hours=9)).dt.strftime('%Y-%m-%d')
for c in('lo','oo','ou','lv','vo','vu'): d[c]=pd.to_numeric(d[c].astype(str).str.replace('+','',regex=False),errors='coerce')
m=1/d.oo+1/d.ou; d=d[(m>1.01)&(m<1.2)&d.y.notna()]; d['q']=(d.oo-1.9).abs(); d=d.sort_values(['e','quien','tipo','q']).drop_duplicates(['e','quien','tipo'])
h['k2']=[N(x) for x in h.player_name]; h['f']=h.game_date.astype(str).str[:10]
j=d.merge(h[['k2','f','rest','c_goals','ms','shots_on_goal','goals','season']],on=['k2','f']); print('unidos',len(j),'de',len(d), 'coinciden tiros',np.mean(j.y[j.tipo=='Total Shots on Goal']==j.shots_on_goal[j.tipo=='Total Shots on Goal']))
def r(q,l='o'): return np.where(q.y==q.lo,0,np.where((q.y>q.lo)==(l=='o'),(q.oo if l=='o' else q.ou)-1,-1))
t=j[j.tipo=='Total Shots on Goal']; mm=t.c_goals.isin([19,29,39,49])
for a,b in((0,2),(0,5),(6,20)): s=t.rest.between(a,b); q=t[s&mm]; o=t[s&~mm]; print('Más tiros, faltan',a,'-',b,'| a un gol',z(r(q)),{int(y):z(r(x)) for y,x in q.groupby('season')},'| resto',z(r(o)))
