from comun import *
c=cfb(); ok=c.tc.notna()&(c.cub!=True)&c.lat.notna()&c.tt; K=Clima(c[ok].assign(alt=c.alt.fillna(0)))
def clim(la,lo,al,x): return K(la.values,lo.values,al.values.astype(float),x.doy.values,x.hl_.values,x.temp.values)
x=c[ok&~c.neu&c.H.notna()&c.fh&c.fa].copy(); x['cv']=clim(x.v_lat,x.v_lon,x.v_alt,x); x['cl']=clim(x.lat,x.lon,x.alt,x); x['Dv']=x.tc-x.cv
print('clima local: error',round((x.tc-x.cl).std(),2),'sesgo',round((x.tc-x.cl).mean(),2),'sin clima',round(x.cv.isna().mean(),3),'n',len(x)); x[['gid','tc','cv','cl']].to_pickle(OU+'clima_cfb.pkl')
def par(P,d):
    F=lambda t,g:(P.tc<=t)&(P.Dv<=g); C=lambda t,g:(P.tc>=t)&(P.Dv>=g)
    regla(d+' frío D≤−10, T≤10 → local hcp',F(10,-10),P.uL,P.D,P.f,P.temp); regla(d+' calor T≥29,4, D≥+8 → local hcp',C(29.4,8),P.uL,P.D,P.f,P.temp)
par(x,'E1 NCAAF')
g=pd.read_csv(AD+'gefs/games.csv',low_memory=False); g=g[(g.season>=2006)&g.home_score.notna()&(g.location=='Home')].reset_index(drop=True)
S=dict(ARI=(33.53,-112.26,330),ATL=(33.75,-84.4,320),BAL=(39.28,-76.62,5),BUF=(42.77,-78.79,180),CAR=(35.23,-80.85,220),CHI=(41.86,-87.62,180),CIN=(39.1,-84.52,150),CLE=(41.51,-81.7,175),DAL=(32.75,-97.09,180),DEN=(39.74,-105.02,1600),DET=(42.34,-83.05,180),GB=(44.5,-88.06,195),HOU=(29.68,-95.41,15),IND=(39.76,-86.16,220),JAX=(30.32,-81.64,3),KC=(39.05,-94.48,270),LA=(33.95,-118.34,30),LAC=(33.95,-118.34,30),LV=(36.09,-115.18,620),MIA=(25.96,-80.24,3),MIN=(44.97,-93.26,260),NE=(42.09,-71.26,90),NO=(29.95,-90.08,1),NYG=(40.81,-74.07,2),NYJ=(40.81,-74.07,2),OAK=(37.75,-122.2,5),PHI=(39.9,-75.17,5),PIT=(40.45,-80.02,220),SD=(32.78,-117.12,20),SEA=(47.6,-122.33,5),SF=(37.4,-121.97,3),STL=(38.63,-90.19,140),TB=(27.98,-82.5,10),TEN=(36.17,-86.77,120),WAS=(38.91,-76.86,60))
HU=dict(ARI=-2,DEN=-2,LV=-3,LA=-3,LAC=-3,OAK=-3,SD=-3,SEA=-3,SF=-3,CHI=-1,DAL=-1,GB=-1,HOU=-1,KC=-1,MIN=-1,NO=-1,STL=-1,TEN=-1)
g['tc']=(g.temp-32)/1.8; d=pd.to_datetime(g.gameday); g['doy']=d.dt.dayofyear; g['hl_']=[int(t[:2])+int(t[3:])/60 if isinstance(t,str) else 13 for t in g.gametime]+g.home_team.map(HU).fillna(0); g['temp']=g.season
v=pd.DataFrame([S[a] for a in g.away_team],columns=['la','lo','al']).astype(float); g['cv']=clim(v.la,v.lo,v.al,g); g['Dv']=g.tc-g.cv
q=np.where(g.home_spread_odds>0,1+g.home_spread_odds/100,1-100/g.home_spread_odds); q=np.where(np.isfinite(q)&(q>1.6)&(q<2.4),q,1.909)
g['uL']=pago((g.home_score-g.away_score-g.spread_line).values.astype(float),q); g['D']=g.gameday; g['f']=np.where(g.season<=2014,1,np.where(g.season<=2019,2,3)); g=g[g.roof.isin(['outdoors','open'])]
print('NFL sin clima',round(g.cv.isna().mean(),3),'n',len(g)); par(g,'E1 NFL'); g[['game_id','season','gameday','home_team','away_team','tc','cv','Dv','uL','D','f']].to_pickle(OU+'nfl_choque.pkl')
print(NV)
