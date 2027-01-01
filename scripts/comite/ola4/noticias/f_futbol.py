import sys; sys.path.insert(0,'/home/user/ag_datos/ola4/noticias'); from com import *
from collections import defaultdict
R='/home/user/ag_datos/'; W=R+'ola4/noticias/dat/'; TM=R+'ideas/tm/'
G=pd.read_pickle(R+'ola2_inventor_futbol/w/B2.pkl'); G=G[G.gid.notna()&(G.fecha>='2011-07-01')].copy(); G['gid']=G.gid.astype(int); G=G.drop_duplicates('gid')
g=pd.read_csv(TM+'games.csv.gz',usecols=['game_id','competition_id','season','date','home_club_id','away_club_id','home_club_goals','away_club_goals'],parse_dates=['date']); g=g[g.competition_id.isin(g[g.game_id.isin(G.gid)].competition_id.unique())]
l=pd.read_csv(TM+'game_lineups.csv.gz',usecols=['game_id','club_id','player_id','type']); l=l[(l.type=='starting_lineup')&l.game_id.isin(g.game_id)]; ON=l.groupby(['game_id','club_id']).player_id.agg(set).to_dict()
e=pd.read_csv(TM+'appearances.csv.gz',usecols=['game_id','player_id','player_club_id','goals']); e=e[(e.goals>0)&e.game_id.isin(g.game_id)]; GO=defaultdict(dict)
for a,b,c,d in e.itertuples(index=False): GO[a,c][b]=d
S={}; H=defaultdict(list)
for r in g.sort_values(['date','game_id']).itertuples(index=False):
    for c,gf in((r.home_club_id,r.home_club_goals),(r.away_club_id,r.away_club_goals)):
        on=ON.get((r.game_id,c)); v=H[c,r.competition_id]
        if not on or len(on)<10: continue
        s=dict(F1=0,F2=0,F3=0)
        if len(v)>=8:
            cand=set().union(*[set(x[2]) for x in v[-40:]])
            for p in cand:
                u=max((k for k in range(len(v)) if p in v[k][1]),default=None)
                if u is None or (r.date-v[u][0]).days>60: continue
                w=v[max(0,u-19):u+1]; gt=sum(x[3] for x in w); gp=sum(x[2].get(p,0) for x in w)
                if len(w)<8 or gp<5 or gp<.3*gt or sum(p in x[1] for x in w)<.7*len(w): continue
                aus=len(v)-1-u
                if p not in on: s['F1' if aus==0 else 'F2']=1
                elif aus>=5: s['F3']=1
        S[r.game_id,c]=s; v.append((r.date,on,GO.get((r.game_id,c),{}),gf or 0))
g=g.set_index('game_id'); D=G[(G.fecha>='2012-07-01')].reset_index(drop=True); D['hc']=D.gid.map(g.home_club_id); D['ac']=D.gid.map(g.away_club_id)
def ah(l0,m,o):
    f=lambda x:np.where(m+x>0,o-1,np.where(m+x==0,0.,-1.)); qq=np.isclose((l0*4)%2,1); r=np.where(qq,(f(l0-.25)+f(l0+.25))/2,f(l0)); return np.where(np.isnan(l0)|np.isnan(o),np.nan,r)
real=(D.oL.notna()&D.oV.notna()&D.lnC.notna()).values; lh=np.where(real,D.lnC,D.BbAHh).astype(float); m=(D.gh-D.ga).values.astype(float)
D['uH']=ah(lh,m,np.where(real,D.oL,D.BbAvAHH).astype(float)); D['uA']=ah(-lh,-m,np.where(real,D.oV,D.BbAvAHA).astype(float)); o=D.oU.fillna(D.mU); D['uU']=np.where(o.isna(),np.nan,np.where(D.gh+D.ga<2.5,o-1,-1)); D['dia']=D.fecha; D['fase']=np.where(D.fecha<'2018-07-01',1,np.where(D.fecha<'2022-07-01',2,3)); D['faseT']=D.fase
D['con']=[(a,b) in S and (a,c) in S for a,b,c in zip(D.gid,D.hc,D.ac)]; print('partidos',len(D),'con once',D.con.sum(),'hcp',np.isfinite(D.uH.astype(float)).sum(),'ROI medio local/visit/menos',D[['uH','uA','uU']].mean().round(3).tolist()); D=D[D.con].reset_index(drop=True)
A=[junta(D,[S[a,b][k] for a,b in zip(D.gid,D.hc)],[S[a,b][k] for a,b in zip(D.gid,D.ac)],n) for k,n in dict(F1='F1 goleador fuera, nuevo',F2='F2 goleador sigue fuera',F3='F3 goleador vuelve').items()]; A=pd.concat(A); A.to_pickle(W+'A_fut.pkl'); tabla(A,sys.argv[1:])
