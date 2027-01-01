"""GFS 12 UTC de la víspera. Partidos: humedad %, presión hPa, racha mph, lluvia mm/h, T, u, v (a la hora t y a t+3 h). Normales 2021-26 (1 fecha de cada 5): humedad, presión, racha a 19 y 23 UTC y u, v a 02 UTC.
Uso: gfs_extra.py partidos|normales <uni_x.pkl> <salida.npz>"""
import sys,time,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
modo,pk,sal=sys.argv[1:]; U=pd.read_pickle(pk); U=U[U.lat.notna()&U.lon.notna()]; S=U[['lat','lon']].round(2).drop_duplicates().reset_index(drop=True); y,x=(90-S.lat.values)*4,(S.lon.values%360)*4; m,n=y.astype(int),x.astype(int); p,s=y-m,x-n
VAR=dict(rh=('RH','2 m above ground'),pr=('PRES','surface'),gu=('GUST','surface'),ll=('PRATE','surface'),t=('TMP','2 m above ground'),u=('UGRD','10 m above ground'),v=('VGRD','10 m above ground'))
if modo=='partidos':
    t=pd.to_datetime(U.t,utc=True); run=(t-pd.Timedelta(hours=8)).dt.normalize()-pd.Timedelta(hours=12); f=((t.dt.round('h')-run)/pd.Timedelta(hours=1)).astype(int); U=U.assign(r=run.dt.strftime('%Y%m%d'),ff=f)
    F=[(r,h) for r,h in U[['r','ff']].drop_duplicates().itertuples(index=False)]; F=[(r,h,('rh','pr','gu','ll')) for r,h in F]+[(r,h+3,('ll','t','u','v')) for r,h in F]
else: F=[((d-pd.Timedelta(hours=12)).strftime('%Y%m%d'),12+h,('rh','pr','gu') if h<24 else ('u','v')) for a in range(2021,2027) for d in pd.date_range(f'{a}-02-12',f'{a}-06-28',freq='5D') for h in(19,23,26)]
def leer(u,g=None):
    for j in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=60).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
R={}
def una(k):
    r,f,vs=k; o={}
    try:
        u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{r}/12/{"atmos/" if r>="20210322" else ""}gfs.t12z.pgrb2.0p25.f{f:03d}'; L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]
        for v in vs:
            a,b=VAR[v]; i=next((i for i,l in enumerate(L) if l[3]==a and l[4]==b and 'ave' not in l[5]),None)
            if i is None: continue
            g=ec.codes_new_from_message(leer(u,f'bytes={L[i][1]}-{int(L[i+1][1])-1}')); Z=ec.codes_get_values(g).reshape(721,1440); ec.codes_release(g); o[v]=(Z[m,n]*(1-p)*(1-s)+Z[m+1,n]*p*(1-s)+Z[m,(n+1)%1440]*(1-p)*s+Z[m+1,(n+1)%1440]*p*s).astype('f4')
    except Exception as e: print('fallo',r,f,repr(e)[:80],flush=True)
    R.setdefault((r,f),{}).update(o)
print(modo,'campos',len(F),flush=True); t0=time.time()
with ThreadPoolExecutor(14) as e: list(e.map(una,F))
K=list(R); np.savez_compressed(sal,r=[k[0] for k in K],f=[k[1] for k in K],lat=S.lat.values,lon=S.lon.values,**{v:np.array([R[k].get(v,np.full(len(S),np.nan,'f4')) for k in K]) for v in VAR}); print('hecho',len(K),round(time.time()-t0),'s')
