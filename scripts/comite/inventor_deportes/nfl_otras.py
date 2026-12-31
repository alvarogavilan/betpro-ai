"""P51 sol de Dallas; P5 ex equipo; P4 compañeros; P55 pateadores 2025."""
import pandas as pd,numpy as np,warnings; warnings.filterwarnings('ignore')
D='/home/user/ag_datos/ola2_inventor_deportes/'
def z(x,g=None):
    x=np.asarray(x,float); g=np.arange(len(x)) if g is None else np.asarray(g); s=pd.Series(x-x.mean()).groupby(g).sum(); v=np.sqrt((s**2).sum())/len(x); return f'n{len(x)} {x.mean():+.3f} z{x.mean()/v:+.1f}'
g=pd.read_csv(D+'nfl/games.csv',low_memory=False); g=g[g.total_line.notna()&g.home_score.notna()]; dec=lambda a:np.where(a>0,1+a/100,1+100/-a)
g['cu']=np.where(g.under_odds.notna(),dec(g.under_odds.fillna(-110)),1.909); T=g.home_score+g.away_score; g['r']=np.where(T==g.total_line,0,np.where(T<g.total_line,g.cu-1,-1)); m=pd.to_datetime(g.gameday)
q=g[(g.home_team=='DAL')&(g.season>=2009)&(g.location=='Home')]; tarde=q.gametime.between('16:00','17:00'); mes=m[q.index].dt.month.isin([11,12,1])
print('P51 Dallas sol Menos',z(q[tarde&mes].r),'| Dallas noche/mediodía',z(q[~tarde&mes].r),'| tarde sep-oct',z(q[tarde&~mes].r)); print(q[tarde&mes].groupby('season').r.agg(['size','mean']).T.round(2).to_string())
# P5
C=['player_id','player_display_name','position_group','season','week','season_type','team','opponent_team','attempts','passing_yards','carries','rushing_yards','receptions','targets','receiving_yards']
d=pd.concat([pd.read_parquet(D+f'nfl/w{y}.parquet',columns=C) for y in range(1999,2027)]); d=d[d.season_type=='REG'].sort_values(['player_id','season','week'])
pt=d.groupby(['player_id','season']).team.agg(lambda x:x.iloc[-1]).reset_index(); pt['season']+=1; d=d.merge(pt.rename(columns={'team':'ant'}),on=['player_id','season'],how='left')
d['ex']=(d.opponent_team==d.ant)&(d.team!=d.ant); d['ex1']=d.ex&(d.groupby(['player_id','season']).ex.cumsum()==1)
P=pd.read_pickle(D+'nfl/props_todo.pkl')
for y,v,mn in(('receiving_yards','targets',25),('rushing_yards','carries',25),('passing_yards','attempts',150),('receptions','targets',2.5)):
    q=d[(d[v].fillna(0)>0)].copy(); a=q.groupby(['player_id','season']); q['n']=a.cumcount(); 
    for c in(y,v): q['m_'+c]=(a[c].cumsum()-q[c])/q.n
    q=q[(q.n>=4)&(q['m_'+y]>=mn)&q.ant.notna()&(q.team!=q.ant)]; e=q[y]/q['m_'+y]-1; ev=q[v]/q['m_'+v]-1; c=q.ex1
    print('P5 ex equipo',y,'unid',z(e[c],q.player_id[c]),'vol',z(ev[c],q.player_id[c]),'| control unid %+.3f vol %+.3f'%(e[~c].mean(),ev[~c].mean()))
    A=P[P.est==y].merge(d[d.ex1][['player_id','season','week']],on=['player_id','season','week']); A['L']=A.lo.astype(float); A['r']=np.where(A.y==A.L,0,np.where(A.y>A.L,A.oo.fillna(1.87)-1,-1)); print('    cuota Más: real',z(A[A.oo.notna()].r) if A.oo.notna().sum()>1 else '', '| 2026 a 1,87',z(A[A.oo.isna()].r) if A.oo.isna().sum()>1 else '')
# P4 compañeros
H=pd.read_pickle(D+'nfl/hitos.pkl'); H=H[(H.rest==0)&(H.r>.1)&(H.r<=1.5)&H.est.isin(['recyd','rec'])]; k=H.merge(d[['player_id','season','week','team']],left_on=['p','s','w'],right_on=['player_id','season','week'])[['season','week','team','player_id']].drop_duplicates()
q=d[d.targets.fillna(0)>0].copy(); a=q.groupby(['player_id','season']); q['n']=a.cumcount(); q['mt']=(a.targets.cumsum()-q.targets)/q.n; q=q[(q.n>=6)&(q.mt>=3)&(q.week==np.where(q.season<2021,17,18))]
tm=set(zip(k.season,k.team)); pj=set(zip(k.season,k.player_id)); c=pd.Series([(s,t) in tm and (s,p) not in pj for s,t,p in zip(q.season,q.team,q.player_id)],index=q.index); o=pd.Series([(s,t) not in tm for s,t in zip(q.season,q.team)],index=q.index); e=q.targets/q.mt-1
print('P4 compañeros del que busca marca: balones',z(e[c],q.team[c]+q.season[c].astype(str)),'| equipos sin nadie buscando',z(e[o],q.team[o]+q.season[o].astype(str)))
# P55
pr=pd.read_csv(D+'eeuu/pares_nfl.csv.gz',low_memory=False,dtype={'e':str,'quien':str}); pr=pr[pr.tipo.isin(['Total Kicking Points','Total Field Goals Made'])]; import pickle; R=pickle.load(open(D+'eeuu/res_nfl.pkl','rb')); G=pd.read_csv(D+'nfl/games.csv',low_memory=False); G=G[G.espn.notna()]; G['e']=G.espn.astype(int).astype(str); pr=pr.merge(G[['e','season','week','game_type']],on='e')
pr['y']=[R.get(x) for x in zip(pr.e,pr.quien,pr.tipo)]; pr=pr[pr.y.notna()&(pr.game_type=='REG')]
for c in('lo','oo','ou'): pr[c]=pd.to_numeric(pr[c],errors='coerce')
mm=1/pr.oo+1/pr.ou; pr=pr[(mm>1.01)&(mm<1.2)].drop_duplicates(['e','quien','tipo'])
for t,h in pr.groupby('tipo'):
    for n,u in((' 2025 jorn.1-6',(h.season==2025)&(h.week<=6)),(' 2025 jorn.7-13',(h.season==2025)&(h.week>6)),(' 2024',h.season==2024)): x=h[u]; print('P55',t,n,'Más',z(np.where(x.y==x.lo,0,np.where(x.y>x.lo,x.oo-1,-1)),x.e) if len(x) else 0)
W=pd.concat([pd.read_parquet(D+f'nfl/w{y}.parquet',columns=['season','week','season_type','fg_att','fg_made','fg_made_50_59','fg_made_60_','fg_missed_50_59','fg_missed_60_']) for y in range(2021,2027)]); W=W[W.season_type=='REG']; x=W[W.week<=6].groupby('season').sum(numeric_only=True); x['50+ hechos']=x.fg_made_50_59+x.fg_made_60_; print(x[['fg_att','fg_made','50+ hechos']].T.to_string())
