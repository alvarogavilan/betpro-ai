"""Listas de partidos al aire libre 2006-19. Uso: partidos.py <games.csv> <cfb/base.pkl> <dir salida>"""
import sys,os,re,pandas as pd
O=sys.argv[3]; s=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','nfl_viento_plus','datos.py')).read(); EST=eval(re.search(r"EST = (\{.*?\})",s,re.S).group(1))
g=pd.read_csv(sys.argv[1]); g=g[g.season.between(2006,2019)&g.roof.isin(['outdoors','open'])&g.stadium_id.isin(EST)&g.total.notna()&g.gametime.notna()].copy()
g['t']=pd.to_datetime(g.gameday+' '+g.gametime).dt.tz_localize('America/New_York').dt.tz_convert('UTC'); g['lat'],g['lon']=g.stadium_id.map(lambda k:EST[k][0]),g.stadium_id.map(lambda k:EST[k][1]); g['id'],g['dia']=g.game_id,g.gameday
g[['id','t','dia','lat','lon']].to_csv(O+'/nfl.csv',index=False); print('NFL',len(g),g.groupby('season').size().to_dict())
b=pd.read_pickle(sys.argv[2]); b=b[b.temp.between(2007,2019)&(b.cub!=True)&b.lat.notna()&b.tot.notna()].copy(); b['id'],b['dia']=b.gid,b.t.dt.tz_convert('America/New_York').dt.strftime('%Y-%m-%d'); b[['id','t','dia','lat','lon']].to_csv(O+'/cfb.csv',index=False); print('NCAAF',len(b),b.t.dt.hour.value_counts().head(8).to_dict())
