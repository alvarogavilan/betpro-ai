"""Lista única de partidos con previsión y líneas. Uso: partidos.py <ag_datos> <salida.pkl>
Columnas: dep,id,t,lat,lon,campo,az,temp,mes,pts,cl,qo,qu (última línea y cuotas),ap,aqo,aqu (apertura),mod,Tp (°F),u,v (mph), rarezas dw,dt"""
import sys,os,json,re,numpy as np,pandas as pd
A,O=sys.argv[1:3]; H=os.path.dirname(os.path.abspath(__file__)); R=[]
g=json.load(open(O+'.gfs.json')) if os.path.exists(O+'.gfs.json') else {}
# MLB
P=pd.read_pickle(A+'/verano/mlb_ap.pkl.todos'); P=P[(P.tipo=='R')&P.ab&(P.sched_ent!=7)&P.v_azimut.notna()].copy(); F=pd.read_pickle(A+'/trara/f1.pkl').set_index('pk')
T0={k.split('|')[0]:v[0] for k,v in json.load(open(A+'/gefs/mlb1.json')).items()}; W0={k.split('|')[0]:v for k,v in json.load(open(A+'/trara/mlb_uv.json')).items()}; W1={k:[v[0]*1.8+32,v[1],v[2]] for k,v in json.load(open(A+'/trara/mlb_n.json')).items()}
def prev(k,y):
    if y<2020: return [T0.get(k,np.nan),*W0.get(k,[np.nan]*2)]
    return W1.get(k) or g.get('mlb|'+k,[np.nan]*3)
P=P[(P.temp>=2010)&(P.temp!=2020)]; M=pd.DataFrame(dict(dep='mlb',id=P.pk.astype(str),t=P.t,lat=P.v_lat,lon=P.v_lon,campo=P.venue.astype(str),az=P.v_azimut,temp=P.temp,mes=P.mes,pts=P.runs,cl=P.ci.fillna(P.linea),qo=P.c_mas,qu=P.c_menos,ap=P.ap,aqo=P.qo,aqu=P.qu,ofi=P.of_out,ofT=P.w_temp))
M['mod']=np.where(M.temp<2020,'GEFS','GFS'); M[['Tp','u','v']]=[prev(k,y) for k,y in zip(M.id,M.temp)]; M['dw'],M['dt']=[M.id.astype(int).map(F[c]) for c in('dw','dt')]; R.append(M)
# universitario
X=pd.read_pickle(A+'/vuni/x2.pkl'); C=json.load(open(A+'/trara/gfs.json')); w=[C[i] for i in X.id]
R.append(pd.DataFrame(dict(dep='uni',id=X.id,t=X.t,lat=X.lat,lon=X.lon,campo=X.hid.astype(str),az=X.az,temp=X.y,mes=X.t.dt.month,pts=X.pts,cl=X.to,qo=X.co,qu=X.cu,ap=X.ap,aqo=X.qo_,aqu=X.qu_,ofi=np.nan,ofT=np.nan,mod='GFS',Tp=[q[0]*1.8+32 for q in w],u=[q[1] for q in w],v=[q[2] for q in w],dw=X.dv,dt=X.x*1.8)))
# NFL
G=pd.read_csv(A+'/gefs/games.csv'); EST=eval(re.search(r"EST = (\{.*?\})",open(H+'/../nfl_viento_plus/datos.py').read(),re.S).group(1)); G=G[G.season.between(2006,2026)&(G.season!=2020)&G.roof.isin(['outdoors','open'])&G.stadium_id.isin(EST)&G.total.notna()&G.gametime.notna()].copy(); G['t']=pd.to_datetime(G.gameday+' '+G.gametime).dt.tz_localize('America/New_York').dt.tz_convert('UTC')
fa=json.load(open(A+'/trara/fa.json')); dec=lambda q:np.where(q.isna(),np.nan,np.where(q>0,1+q/100,1+100/q.abs().clip(lower=1))); s=pd.read_csv(A+'/gefs/sbr_nfl.csv').drop_duplicates('game_id').set_index('game_id').to_o; nw,cw=json.load(open(A+'/gefs/nfl.json')),json.load(open(A+'/gefs/cfb.json'))
def pa(d,k,y,W): 
    if y<2020: return [fa.get(k+'|1',[np.nan])[0],*W.get(k+'|1',[np.nan]*2)]
    return g.get(d+'|'+k,[np.nan]*3)
def am(d,i,t,la,lo,ca,y,pts,cl,qo,qu,ap,W,of=np.nan,oT=np.nan):
    Z=pd.DataFrame(dict(dep=d,id=i,t=t,lat=la,lon=lo,campo=ca,az=np.nan,temp=y,pts=pts,cl=cl,qo=qo,qu=qu,ap=ap,aqo=np.nan,aqu=np.nan,ofi=of,ofT=oT)); Z['mes']=pd.to_datetime(Z.t,utc=True).dt.month; Z['mod']=np.where(Z.temp<2020,'GEFS','GFS'); Z[['Tp','u','v']]=[pa(d,k,q,W) for k,q in zip(Z.id,Z.temp)]; Z['dw']=Z['dt']=np.nan; Z['f2']=[np.hypot(*W[k+'|2']) if k+'|2' in W else np.nan for k in Z.id]; return Z
R.append(am('nfl',G.game_id,G.t,G.stadium_id.map(lambda k:EST[k][0]),G.stadium_id.map(lambda k:EST[k][1]),G.stadium_id,G.season,G.total,G.total_line,dec(G.over_odds),dec(G.under_odds),G.game_id.map(s),nw,G.wind,G.temp))
# NCAAF
B=pd.read_pickle(A+'/cfb/base.pkl'); B=B[B.temp.between(2007,2026)&(B.temp!=2020)&(B.cub!=True)&B.lat.notna()&B.tot.notna()&B.pts.notna()]; sc=pd.read_csv(A+'/gefs/sbr_cfb.csv',dtype={'id':str}).drop_duplicates('id').set_index('id').to_o; i=B.gid.astype(str)
R.append(am('cfb',i,B.t,B.lat,B.lon,B.sid.astype(str),B.temp,B.pts,B.dtot.fillna(B.tot),B.dqo,B.dqu,i.map(sc).fillna(B.otot),cw))
D=pd.concat(R,ignore_index=True); D['t']=pd.to_datetime(D.t,utc=True); D=D.drop_duplicates(['dep','id']); D.to_pickle(O); print(D.assign(k=D.Tp.notna()&D.u.notna(),c=D.cl.notna(),q=D.qu.notna(),a=D.ap.notna()).groupby(['dep','temp'])[['id','k','c','q','a']].agg({'id':'size','k':'sum','c':'sum','q':'sum','a':'sum'}).to_string())
