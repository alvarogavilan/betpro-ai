"""P10, P11, P12 NBA (2008-2026) y P13 NHL (2010-2026): paso 1."""
import pandas as pd,numpy as np,warnings; warnings.filterwarnings('ignore')
D='/home/user/ag_datos/ola2_inventor_deportes/sdv/'
def z(x,g=None):
    x=np.asarray(x,float); g=np.arange(len(x)) if g is None else np.asarray(g); s=pd.Series(x-x.mean()).groupby(g).sum(); v=np.sqrt((s**2).sum())/len(x); return f'n{len(x)} {x.mean():+.3f} z{x.mean()/v:+.1f}' if len(x)>2 else f'n{len(x)}'
C=['game_id','season','season_type','game_date','athlete_id','athlete_display_name','team_id','minutes','points','rebounds','assists','field_goals_attempted','did_not_play','starter']
d=pd.concat([pd.read_parquet(D+f'nba_{y}.parquet',columns=C) for y in range(2008,2028)]); d=d[(d.season_type==2)&d.athlete_id.notna()].copy(); d['game_date']=pd.to_datetime(d.game_date)
te=d.drop_duplicates(['season','team_id','game_id'])[['season','team_id','game_id','game_date']].sort_values('game_date'); te['rest']=te.groupby(['season','team_id']).cumcount(ascending=False); n=te.groupby(['season','team_id']).game_id.transform('size'); te['nt']=n; te=te[(n>=60)&(te.season<2027)]
d=d.merge(te[['season','team_id','game_id','rest','nt']],on=['season','team_id','game_id'])
p=d[d.minutes.fillna(0)>0].sort_values('game_date'); g=p.groupby(['season','athlete_id']); p['n']=g.cumcount()
for c in('points','rebounds','assists','minutes','field_goals_attempted'): p['c_'+c]=g[c].cumsum()-p[c]; p['m_'+c]=p['c_'+c]/p.n
p=p[(p.n>=40)&(p.m_minutes>=20)]; f=p[p.rest<=1]; f=f.assign(k=f.athlete_id.astype(str)+f.season.astype(str))
for y,H in(('points',[500,1000,1500,2000,2500]),('rebounds',[500,1000]),('assists',[500,1000,250])):
    H=np.array(sorted(H)); m=f['m_'+y]; j=np.searchsorted(H,f['c_'+y],side='right'); fa=pd.Series(np.where(j<len(H),H[np.minimum(j,len(H)-1)],np.nan),index=f.index)-f['c_'+y]; r=fa/m; c=(r>.1)&(r<=1.5)&(m>=4); o=~c&(m>=4)
    print('P10 total',y,'casos',z((f[y]/m-1)[c],f.k[c]),'min',z((f.minutes-f.m_minutes)[c],f.k[c]),'| resto',z((f[y]/m-1)[o],f.k[o]),'min',z((f.minutes-f.m_minutes)[o],f.k[o]),'| llega',round(np.mean(f[y][c]>=fa[c]),3),'con fallo',round(np.mean((f[y][o]/m[o]).values>=np.random.default_rng(1).choice(r[c].values,o.sum())),3))
u=f.m_points; c=(u%5>=4.5)&(u>=14); c2=c; o=(u>=14)&~c
print('P11 media de puntos a punto de 15/20/25/30',z((f.points/u-1)[c],f.k[c]),'min',z((f.minutes-f.m_minutes)[c],f.k[c]),'| resto',z((f.points/u-1)[o],f.k[o]))
c=(f.m_rebounds.between(9.5,9.999)&(f.m_points>=10))|(f.m_assists.between(9.5,9.999)); x=np.where(f.m_rebounds.between(9.5,9.999),f.rebounds/f.m_rebounds,f.assists/f.m_assists)-1; print('P11 doble-doble de media a tiro',z(x[c],f.k[c]))
# P12: 65 partidos (desde 2023-24)
a=d.copy(); a['jug']=(a.minutes.fillna(0)>=20)*1; a=a.sort_values('game_date'); G=a.groupby(['season','athlete_id']); a['j65']=G.jug.cumsum()-a.jug; mm=p.groupby(['season','athlete_id']).m_minutes.last(); a=a.join(mm.rename('mm'),on=['season','athlete_id']); a=a[(a.mm>=30)]; a['quedan']=a.rest+1; a['hacen']=65-a.j65
for nom,s in(('2009-19',a.season<=2019),('2022-23',a.season.isin([2022,2023])),('2024-26 (norma)',a.season>=2024)):
    x=a[s&(a.quedan<=12)]; j=lambda m:f'{x.jug[m].mean():.3f} (n{m.sum()})'; print('P12',nom,'juega: justo (margen 0-2)',j((x.hacen>0)&(x.quedan-x.hacen).between(0,2)),'| holgado (3-8)',j((x.hacen>0)&(x.quedan-x.hacen).between(3,8)),'| ya tiene 65',j(x.hacen<=0),'| imposible',j(x.hacen>x.quedan))
# P13 NHL
h=pd.concat([pd.read_parquet(D+f'nhl_{y}.parquet',columns=['team_abbrev','player_id','player_name','position','goals','assists','points','shots_on_goal','toi','game_id','season','game_date']) for y in range(2010,2027)]); h=h[(h.game_id//10000%100==2)&h.toi.notna()&(h.position!='G')].sort_values(['game_date','game_id'])
te=h.drop_duplicates(['season','team_abbrev','game_id'])[['season','team_abbrev','game_id']]; te['rest']=te.groupby(['season','team_abbrev']).cumcount(ascending=False); h=h.merge(te,on=['season','team_abbrev','game_id']); G=h.groupby(['season','player_id']); h['n']=G.cumcount()
for c in('goals','points','shots_on_goal'): h['c_'+c]=G[c].cumsum()-h[c]
h=h[(h.rest<=2)&(h.n>=50)]; ms=h.c_shots_on_goal/h.n; e=h.shots_on_goal-ms; k=h.season.astype(str)+h.player_id.astype(str)
for nom,c in(('19/29/39/49 goles',h.c_goals.isin([19,29,39,49])),('39/49',h.c_goals.isin([39,49])),('99/98 o 49 puntos',h.c_points.isin([99,98]))): print('P13 NHL',nom,'tiros − media',z(e[c],k[c]),'goles − media',z((h.goals-h.c_goals/h.n)[c],k[c]))
o=(h.c_goals>=15)&~h.c_goals.isin([19,29,39,49]); print('   resto con >=15 goles',z(e[o],k[o]),z((h.goals-h.c_goals/h.n)[o],k[o]))
