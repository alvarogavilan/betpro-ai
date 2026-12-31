import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('nhl_goles.py').read())
S=lambda a,b:h.rest.between(a,b); hp=h.sort_values(['game_date','game_id']); 
h2=pd.concat([pd.read_parquet(D+f'sdv/nhl_{y}.parquet',columns=['player_id','game_id','points','assists','toi','position']) for y in range(2010,2028)]); h2=h2[(h2.game_id//10000%100==2)&h2.toi.notna()&(h2.position!='G')]; h2['s']=h2.game_id//1000000; h2=h2.sort_values('game_id'); h2['c_p']=h2.groupby(['s','player_id']).points.cumsum()-h2.points; h=h.merge(h2[['player_id','game_id','c_p']],on=['player_id','game_id'])
for n,m in (('H1 a 2 goles',h.c_goals.isin([18,28,38,48])),('a 1 gol',h.c_goals.isin([19,29,39,49])),('H3 recién llegado 20/30/40/50',h.c_goals.isin([20,30,40,50])),('H2 a 1 punto de 50-100',h.c_p.isin([49,59,69,79,89,99])),('   a 1 punto de 100',h.c_p.eq(99)),('   puntos lejos',h.c_p.isin([44,45,46,54,55,56,64,65,66]))):
    print('NHL',n,'| último',z(h.e[S(0,0)&m],h.k[S(0,0)&m]),'| 2-3 últimos',z(h.e[S(1,2)&m],h.k[S(1,2)&m]),'| 4-6',z(h.e[S(3,5)&m],h.k[S(3,5)&m]))
# por si el equipo se juega algo no hay dato; por puesto y casa
s=S(0,2)&h.c_goals.isin([19,29,39,49]); print('defensas',z(h.e[s&(h.position=='D')]),'delanteros',z(h.e[s&(h.position!='D')])); 
with contextlib.redirect_stdout(io.StringIO()): exec(open('mlb_hitos.py').read())
def z(x,g=None):
    x=np.asarray(x,float); g=np.arange(len(x)) if g is None else np.asarray(g)
    if len(x)<3: return f'n{len(x)}'
    s=pd.Series(x-x.mean()).groupby(g).sum(); v=np.sqrt((s**2).sum())/len(x); return f'n{len(x)} {x.mean():+.3f} z{x.mean()/v:+.1f}'
g=b.groupby(['y','id']); b['c_SB']=g.SB.cumsum()-b.SB; b['ng']=g.cumcount(); x=b[b.tit&(b.ng>=60)]; ms=x.c_SB/x.c_PA*x.PA; e=x.SB-ms; kk=x.y.astype(str)+x.id.astype(str)
for n,m in (('a 1 robo de 20-50',x.c_SB.isin([19,29,39,49,59])),('a 2',x.c_SB.isin([18,28,38,48])),('lejos',(x.c_SB>=14)&~x.c_SB.isin([18,19,28,29,38,39,48,49,59]))):
    for a,bb in((0,4),(5,14),(15,90)): q=m&x.rest.between(a,bb); print('H4 MLB',n,'faltan',a,bb,z(e[q],kk[q]),'roba',round((x.SB>0)[q].mean(),3),'esperado',round((1-np.exp(-ms))[q].mean(),3))
d2=pd.read_csv(D+'pares_mlb.csv.gz',low_memory=False,dtype={'e':str,'quien':str,'prov':str},usecols=['e','t','prov','tipo','quien','lo','oo','ou']); d2=d2[d2.tipo.eq('Total Stolen Bases')]; d2['k']=d2.quien.map(nm).map(N); d2['t']=pd.to_datetime(d2.t,utc=True)
for c in('lo','oo','ou'): d2[c]=pd.to_numeric(d2[c].astype(str).str.replace('+','',regex=False),errors='coerce')
mm=1/d2.oo+1/d2.ou; d2=d2[(mm>1.01)&(mm<1.25)].drop_duplicates(['e','quien']); q=x[x.rest<=4].assign(k=x.nom.map(N),dia=pd.to_datetime(x.t,utc=True)); w=d2.merge(q[['k','dia','SB','c_SB','y','nom']],on='k'); w=w[(w.t-w.dia).abs()<pd.Timedelta('5h')]; w['r']=np.where(w.SB>w.lo,w.oo-1,-1); c=w.c_SB.isin([19,29,39,49,59]); print('H4 CUOTA Más robos 5 últimos, a 1',z(w.r[c]) if c.sum() else 0,'resto',z(w.r[~c]),w[c].groupby('y').r.agg(['size','mean']).round(2).to_dict())
p['cw']=p.groupby(['y','id']).w.cumsum()-p.w; s=s if 0 else None; f=F.merge(p[['pk','id','cw']],on=['pk','id']); c=f.cw.isin([9,14,19]); print('H5 MLB 9/14/19 victorias, última salida: outs − media',z((f.outs-f.mo)[c]),'resto',z((f.outs-f.mo)[~c]),'| cuota Más outs',cuota(f[c],'Total Outs Recorded'))
D3='/home/user/ag_datos/ola2_inventor_deportes/sdv/'; C=['game_id','season','season_type','game_date','athlete_id','team_id','minutes','three_point_field_goals_made','three_point_field_goals_attempted']
n=pd.concat([pd.read_parquet(D3+f'nba_{y}.parquet',columns=C) for y in range(2008,2027)]); n=n[(n.season_type==2)&(n.minutes.fillna(0)>0)].sort_values(['game_date','game_id']); te=n.drop_duplicates(['season','team_id','game_id'])[['season','team_id','game_id']]; te['rest']=te.groupby(['season','team_id']).cumcount(ascending=False); n=n.merge(te,on=['season','team_id','game_id']); n.columns=['g','s','st','gd','a','tm','min','m3','a3','rest']; G=n.groupby(['s','a']); n['ng']=G.cumcount()
for c in('m3','a3'): n['c_'+c]=G[c].cumsum()-n[c]
n=n[(n.ng>=40)&(n.c_m3>=60)]; H=np.array([100,150,200,250,300,350,400]); fa=H[np.searchsorted(H,n.c_m3,side='right')]-n.c_m3; e=n.a3-n.c_a3/n.ng; k3=n.s.astype(str)+n.a.astype(str)
for a,bb in((0,1),(2,6),(7,40)): q=n.rest.between(a,bb); c=fa.between(1,3); print('H6 NBA triples intentados faltan',a,bb,'| a 1-3',z(e[q&c],k3[q&c]),'| lejos',z(e[q&(fa>8)],k3[q&(fa>8)]))
