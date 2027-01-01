"""GFS 12 UTC de la víspera, a las 20 UTC del día de juego (15-16 h del Este), en los campus de lacrosse, todas las fechas con partido 2024-26 y una de cada 3 del resto."""
import os,sys,json,gzip,time,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from lax_campos import C
D='/home/user/ag_datos/ola3_poco_vigilado/'; K=list(C); la=np.array([C[k][0] for k in K]); lo=np.array([C[k][1] for k in K])
F=set()
try:
    for l in gzip.open(D+'pocovig__espn.jsonl.gz','rt'):
        d=json.loads(l)
        if d['l']=='mens-college-lacrosse': F.add(str((pd.Timestamp(d['t'])-pd.Timedelta(hours=8)).date()))
except EOFError: pass
for y in(2024,2025,2026): F|={str(x.date()) for x in pd.date_range(f'{y}-02-01',f'{y}-05-25',freq='3D')}
F=sorted(F); y,x=(90-la)*4,(lo%360)*4; m,n=y.astype(int),x.astype(int); p,s=y-m,x-n; R=np.full((len(F),3,len(K)),np.nan,'f4')
def leer(u,g=None):
    for j in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=40).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def una(i):
    r=pd.Timestamp(F[i])-pd.Timedelta(hours=12); k=r.strftime('%Y%m%d'); U=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{k}/12/atmos/gfs.t12z.pgrb2.0p25.f032'
    try:
        L=[l.split(':') for l in leer(U+'.idx').decode().splitlines()]
        for q,(v,z) in enumerate((('TMP','2 m above ground'),('UGRD','10 m above ground'),('VGRD','10 m above ground'))):
            j=next(j for j,l in enumerate(L) if l[3]==v and l[4]==z); g=ec.codes_new_from_message(leer(U,f'bytes={L[j][1]}-{int(L[j+1][1])-1}')); Z=ec.codes_get_values(g).reshape(721,1440); ec.codes_release(g); w=Z[m,n]*(1-p)*(1-s)+Z[m+1,n]*p*(1-s)+Z[m,(n+1)%1440]*(1-p)*s+Z[m+1,(n+1)%1440]*p*s; R[i,q]=w-273.15 if q==0 else w*2.23694
    except Exception as e: print('fallo',F[i],repr(e)[:80],flush=True)
t=time.time()
with ThreadPoolExecutor(12) as e: list(e.map(una,range(len(F))))
np.savez(D+'lax_gfs.npz',R=R,F=np.array(F),K=np.array(K)); print(len(F),'fechas, huecos',np.isnan(R).mean().round(3),round(time.time()-t),'s')
