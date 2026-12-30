"""GFS de la víspera (12 UTC): temperatura °C, u y v (mph). Uso: previsto.py <partidos.csv: id,t,lat,lon> <salida.json>"""
import sys,json,os,time,threading,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
D=pd.read_csv(sys.argv[1],dtype={'id':str}); C=json.load(open(sys.argv[2])) if os.path.exists(sys.argv[2]) else {}; D=D[~D.id.isin(C)]; t=pd.to_datetime(D.t,utc=True); run=(t-pd.Timedelta(hours=8)).dt.normalize()-pd.Timedelta(hours=12); D['r'],D['f']=run.dt.strftime('%Y%m%d'),((t.dt.round('h')-run)/pd.Timedelta(hours=1)).astype(int); lk=threading.Lock()
def leer(u,g=None):
    for j in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=60).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def una(k):
    (r,f),q=k
    try:
        u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{r}/12/{"atmos/" if r>="20210322" else ""}gfs.t12z.pgrb2.0p25.f{f:03d}'; L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]; Z=[]
        for v,n in(('TMP','2 m above ground'),('UGRD','10 m above ground'),('VGRD','10 m above ground')):
            i=next(i for i,l in enumerate(L) if l[3]==v and l[4]==n); g=ec.codes_new_from_message(leer(u,f'bytes={L[i][1]}-{int(L[i+1][1])-1}')); Z.append(ec.codes_get_values(g).reshape(721,1440)); ec.codes_release(g)
        o={}
        for w in q.itertuples():
            y,x=(90-w.lat)*4,(w.lon%360)*4; m,n=int(y),int(x); p,s=y-m,x-n; a=[float(z[m,n]*(1-p)*(1-s)+z[m+1,n]*p*(1-s)+z[m,(n+1)%1440]*(1-p)*s+z[m+1,(n+1)%1440]*p*s) for z in Z]; o[w.id]=[round(a[0]-273.15,2),round(a[1]*2.23694,2),round(a[2]*2.23694,2)]
        with lk: C.update(o)
    except Exception as e: print('fallo',k[0],repr(e)[:90],flush=True)
K=list(D.groupby(['r','f'])); print('partidos',len(D),'campos',len(K),flush=True); t0=time.time()
with ThreadPoolExecutor(24) as e: list(e.map(una,K))
json.dump(C,open(sys.argv[2],'w')); print('hecho',len(C),round(time.time()-t0),'s')
