"""GFS 12 UTC de la víspera, válido a las 20 UTC y a las 02 UTC (madrugada siguiente), T 2 m (°C), viento 10 m (mph). Uso: gfs.py <fut|inv>"""
import os,sys,time,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from sedes import V
K=list(V); la=np.array([V[k][0] for k in K]); lo=np.array([V[k][1] for k in K]); y,x=(90-la)*4,(lo%360)*4; m,n=y.astype(int),x.astype(int); p,s=y-m,x-n
q=sys.argv[1]; H=(32,38); F=set()
if q=='inv':
    for a in range(2021,2027): F|={str(d.date()) for d in pd.date_range(f'{a}-12-04',min(pd.Timestamp(f'{a+1}-01-11'),pd.Timestamp('2026-12-31')),freq='3D')}
    F|={str(d.date()) for d in pd.date_range('2026-12-15','2026-12-31')}; H=(38,)
else:
    for a in range(2021,2027): F|={str(d.date()) for d in pd.date_range(f'{a}-03-26',f'{a}-11-22',freq='4D')}
    F|=set(l.strip() for l in open('d/dias_fut.txt'))
F=sorted(F); R=np.full((len(F),len(H),3,len(K)),np.nan,'f4')
def leer(u,g=None):
    for j in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=40).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def una(a):
    i,h=a; r=pd.Timestamp(F[i])-pd.Timedelta(hours=12); U=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{r:%Y%m%d}/12/atmos/gfs.t12z.pgrb2.0p25.f{H[h]:03d}'
    try:
        L=[l.split(':') for l in leer(U+'.idx').decode().splitlines()]
        for k,(v,z) in enumerate((('TMP','2 m above ground'),('UGRD','10 m above ground'),('VGRD','10 m above ground'))):
            if q=='inv' and k: break
            j=next(j for j,l in enumerate(L) if l[3]==v and l[4]==z); g=ec.codes_new_from_message(leer(U,f'bytes={L[j][1]}-{int(L[j+1][1])-1}')); Z=ec.codes_get_values(g).reshape(721,1440); ec.codes_release(g); w=Z[m,n]*(1-p)*(1-s)+Z[m+1,n]*p*(1-s)+Z[m,(n+1)%1440]*(1-p)*s+Z[m+1,(n+1)%1440]*p*s; R[i,h,k]=w-273.15 if k==0 else w*2.23694
    except Exception as e: print('fallo',F[i],repr(e)[:80],flush=True)
t=time.time()
with ThreadPoolExecutor(12) as e: list(e.map(una,[(i,h) for i in range(len(F)) for h in range(len(H))]))
np.savez_compressed(f'd/gfs_{q}.npz',R=R,F=np.array(F),H=np.array(H)); print(q,len(F),'fechas, huecos',np.isnan(R[:,:,0]).mean().round(3),round(time.time()-t),'s')
