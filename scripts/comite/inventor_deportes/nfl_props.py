"""Props NFL con cuota real (ESPN BET, Caesars...) unidos a nflverse. Guarda props.pkl: una fila por (partido, jugador, estadística) a la mejor casa disponible (prefiere ESPN BET), línea y cuota de APERTURA y última."""
import pandas as pd,numpy as np,re,pickle
D='/home/user/ag_datos/ola2_inventor_deportes/'; E=D+'eeuu/'
g=pd.read_csv(D+'nfl/games.csv',low_memory=False); g=g[g.espn.notna()]; g['espn']=g.espn.astype(int).astype(str)
d=pd.read_csv(E+'pares_nfl.csv.gz',low_memory=False,dtype={'e':str,'quien':str,'prov':str}); M={'Total Receiving Yards':'receiving_yards','Total Rushing Yards':'rushing_yards','Total Receptions':'receptions','Total Passing Yards':'passing_yards','Total Sacks':'def_sacks','Total Rushing Plus Receiving Yards':'scr','Total Passing Touchdowns':'passing_tds','Total Carries':'carries','Total Pass Completions':'completions','Total Passing Attempts':'attempts'}
d=d[d.tipo.isin(M)].copy(); d['est']=d.tipo.map(M)
for c in('lo','oo','ou','lv','vo','vu'): d[c]=pd.to_numeric(d[c].astype(str).str.replace('+','',regex=False),errors='coerce')
for a,b in(('oo','ou'),('vo','vu')):
    m=1/d[a]+1/d[b]; d.loc[~((m>1.01)&(m<1.2)),[a,b]]=np.nan
d['real']=d.oo.notna()|d.vo.notna(); d=d.merge(g[['espn','season','week','game_type','home_team','away_team']],left_on='e',right_on='espn'); d=d[d.game_type=='REG']
d['pr']=d.prov.map({'58':0,'45':1,'47':2,'48':3}).fillna(4); d['eq']=(d.oo-1.9).abs().fillna(9)
d=d.sort_values(['e','quien','est','pr','eq']).drop_duplicates(['e','quien','est'])
j=pd.read_csv(E+'jug_nfl.csv.gz',dtype=str).drop_duplicates('quien'); d=d.merge(j[['quien','nombre']],on='quien',how='left')
N=lambda s:re.sub(r'(jr|sr|ii|iii|iv)$','',re.sub(r'[^a-z ]','',str(s).lower()).strip()).replace(' ',''); d['k']=d.nombre.map(N)
W=pd.concat([pd.read_parquet(D+f'nfl/w{y}.parquet') for y in range(2023,2027)]); W=W[W.season_type=='REG'].copy(); W['k']=W.player_display_name.map(N); W['scr']=W.rushing_yards.fillna(0)+W.receiving_yards.fillna(0)
if __name__=='__main__':
    W=W.drop_duplicates(['season','week','k','team']); 
    L=W.melt(id_vars=['season','week','k','team','player_id'],value_vars=list(set(M.values())),var_name='est',value_name='y').fillna({'y':0}); L['y']=L.y.astype(float)
    d=d.merge(L,on=['season','week','k','est'],how='left'); d=d[(d.team==d.home_team)|(d.team==d.away_team)]
    print(len(d),d.y.notna().mean()); print(d.groupby(['season','est']).agg(n=('y','size'),real=('real','mean'),sem=('week','max')).unstack(0))
    d.to_pickle(D+'nfl/props.pkl'); print(d[d.week>=17].groupby(['season','week']).agg(n=('y','size'),p=('e','nunique'),real=('real','mean')))
    for s in('o','u'):
        q=d[d.lo.notna()&d.oo.notna()]; w=np.where(q.y==q.lo,0,np.where((q.y>q.lo)==(s=='o'),(q.oo if s=='o' else q.ou)-1,-1)); print(s,pd.Series(w).groupby(q.est.values).agg(['size','mean']).round(3).T)
