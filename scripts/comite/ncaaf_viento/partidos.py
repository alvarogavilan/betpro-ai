"""Partidos al aire libre y sedes. Uso: partidos.py <cfb/base.pkl> <gefs/sbr_cfb.csv> <gefs/games.csv> <dir salida>"""
import sys,os,re,json,numpy as np,pandas as pd
A=os.path.dirname(os.path.abspath(__file__)); O=sys.argv[4]; S=json.load(open(A+'/sedes.json')); ok={x[0]:x for x in S}
EST=eval(re.search(r"EST = (\{.*?\})",open(A+'/../nfl_viento_plus/datos.py').read(),re.S).group(1))
b=pd.read_pickle(sys.argv[1]); b=b[b.tot.notna()&(b.cub!=True)&b.temp.ge(2007)&b.sid.notna()].copy(); b['sede_id']=b.sid.astype(int).astype(str); b=b[b.sede_id.isin(ok)]; b['id']=b.gid.astype(str)
c=pd.read_csv(sys.argv[2]).drop_duplicates('id'); c['id']=c.id.astype(str); b=b.merge(c[['id','to_o','to_c']],on='id',how='left')
b['lg']='cfb'; b['L']=np.where(b.dtot.notna(),b.dtot,np.where(b.to_c.notna(),b.to_c,b.tot)); b['ap']=np.where(b.otot.notna(),b.otot,b.to_o); b['q']=np.where(b.dtot.notna()&b.dqu.between(1.7,2.2),b.dqu,1.909); b['real']=b.dtot.notna()&b.dqu.between(1.7,2.2)
l=pd.read_pickle(os.path.dirname(sys.argv[1])+'/lin.pkl').hl; b['hl']=np.where(b.dhl.notna(),b.dhl,np.where(b.chl.notna(),b.chl,b.gid.map(l[~l.index.duplicated()]))); b['pts']=b.ph+b.pa; b['dia']=(b.t-pd.Timedelta(hours=9)).dt.strftime('%Y-%m-%d'); print('hándicap', b[['dhl','chl','hl']].count().to_dict(),'signo: corr con ph-pa',b.hl.corr(b.ph-b.pa))
g=pd.read_csv(sys.argv[3]); g=g[g.season.ge(2007)&g.roof.isin(['outdoors','open'])&g.stadium_id.isin(EST)&g.total.notna()&g.gametime.notna()&g.total_line.notna()].copy()
g['t']=pd.to_datetime(g.gameday+' '+g.gametime).dt.tz_localize('America/New_York').dt.tz_convert('UTC'); g['lg'],g['id'],g['sede_id'],g['L'],g['pts'],g['temp'],g['dia'],g['noml'],g['nomv'],g['ph'],g['pa']='nfl',g.game_id,g.stadium_id,g.total_line,g.total,g.season,g.gameday,g.home_team,g.away_team,g.home_score,g.away_score; g['q']=1.87
P=pd.concat([b,g])[['lg','id','t','dia','temp','sede_id','noml','nomv','h','a','ph','pa','pts','L','ap','q','real','hl','neu','sem','hconf','aconf','dqh','dqa']].drop_duplicates(['lg','id']).reset_index(drop=True); P.to_pickle(O+'/p.pkl')
V=[[x[0],x[3],x[4]] for x in S]+[[k,EST[k][0],EST[k][1]] for k in sorted(EST)]; json.dump(V,open(O+'/v.json','w')); print(P.groupby(['temp','lg']).agg(n=('id','size'),ap=('ap','count'),real=('real','sum')).unstack().to_string()); print(len(V),'sedes')
