"""Viento previsto (mph, 10 m) a la hora del saque con el GFS ORIGINAL: pasadas de las 12 UTC de la víspera y de la antevíspera (S3 público de NOAA). Uso: gfs_nfl.py <games.csv> <salida.json>"""
import sys,json,re,datetime as dt,urllib.request,time,numpy as np,pandas as pd,eccodes as ec,os
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../nfl_viento_plus/datos.py')).read(); EST=eval(re.search(r'EST = (\{.*?\})\n',src,re.S).group(1))
g=pd.read_csv(sys.argv[1],low_memory=False); g=g[(g.season>=2023)&g.gametime.notna()]; print(g.groupby(['season','roof'],dropna=False).size().to_dict()); print('sin coordenadas',g[~g.stadium_id.isin(EST)].groupby(['stadium_id','stadium','roof'],dropna=False).size().to_dict())
g=g[g.stadium_id.isin(EST)&~g.roof.isin(['dome','closed'])].copy(); hoy=pd.Timestamp('2026-12-31')
g=g[pd.to_datetime(g.gameday)<hoy]; g['t']=[dt.datetime.fromisoformat(f'{a} {b}').replace(tzinfo=ZoneInfo('America/New_York')).astimezone(dt.timezone.utc).replace(tzinfo=None) for a,b in zip(g.gameday,g.gametime)]
def leer(u,r=None):
    for j in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':r} if r else {}),timeout=40).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def punto(z,la,lo):
    y,x=(90-la)*4,(lo%360)*4; m,n=int(y),int(x); p,s=y-m,x-n; return float(z[m,n]*(1-p)*(1-s)+z[m+1,n]*p*(1-s)+z[m,(n+1)%1440]*(1-p)*s+z[m+1,(n+1)%1440]*p*s)
def una(a):
    (t,k),ids=a; dia=(t-dt.timedelta(hours=8)).replace(hour=0,minute=0); run=dia-dt.timedelta(days=k)+dt.timedelta(hours=12); f=round((t-run).total_seconds()/3600); u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{run:%Y%m%d}/12/atmos/gfs.t12z.pgrb2.0p25.f{f:03d}'
    try:
        L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]; Z=[]
        for v in('UGRD','VGRD'):
            i=next(i for i,l in enumerate(L) if l[3]==v and l[4]=='10 m above ground'); h=ec.codes_new_from_message(leer(u,f'bytes={L[i][1]}-{int(L[i+1][1])-1}')); Z.append(ec.codes_get_values(h).reshape(721,1440)); ec.codes_release(h)
        return {(i,k):round(float(np.hypot(*(punto(z,*EST[s]) for z in Z)))*2.23694,2) for i,s in ids}
    except Exception as e: print('falla',run,f,repr(e)[:80]); return {}
T={}
for r in g.itertuples():
    for k in(1,2): T.setdefault((r.t.replace(minute=0),k),[]).append((r.game_id,r.stadium_id))
print(len(g),'partidos',len(T),'descargas'); O={}
with ThreadPoolExecutor(6) as e:
    for x in e.map(una,T.items()):
        for (i,k),v in x.items(): O.setdefault(i,{})[k]=v
json.dump(O,open(sys.argv[2],'w')); print('hecho',len(O))
