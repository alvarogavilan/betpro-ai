"""Clima 2000-19 (GEFSv12, pasada 00 UTC, pasos de 3 h) en cada campo, una fecha de cada 5 entre el 25/8 y el 12/1 (fútbol americano). Uso: clima_otono.py <campos.csv: k,lat,lon> <salida.npz> <año inicial> <año final>"""
import sys,time,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
S=pd.read_csv(sys.argv[1]); H=[15,18,21,24,27,30]; F=[d for y in range(int(sys.argv[3]),int(sys.argv[4])+1) for d in [*pd.date_range(f'{y}-08-25',f'{y}-12-28',freq='5D'),*pd.date_range(f'{y}-01-01',f'{y}-01-12',freq='5D')]]; y,x=(90-S.lat.values)*4,(S.lon.values%360)*4; m,n=y.astype(int),x.astype(int); p,s=y-m,x-n; R=np.full((len(F),len(H),len(S)),np.nan,'f4')
def leer(u,g=None):
    for j in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=60).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def una(i):
    try:
        r=F[i].strftime('%Y%m%d'); u=f'https://noaa-gefs-retrospective.s3.amazonaws.com/GEFSv12/reforecast/{r[:4]}/{r}00/c00/Days%3A1-10/tmp_2m_{r}00_c00.grib2'; L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]
        for h,f in enumerate(H):
            j=next(j for j,l in enumerate(L) if l[5]==f'{f} hour fcst'); g=ec.codes_new_from_message(leer(u,f'bytes={L[j][1]}-{int(L[j+1][1])-1}')); la=ec.codes_get(g,'latitudeOfFirstGridPointInDegrees'); z=ec.codes_get_values(g).reshape(721,1440); ec.codes_release(g); assert la==90
            R[i,h]=z[m,n]*(1-p)*(1-s)+z[m+1,n]*p*(1-s)+z[m,(n+1)%1440]*(1-p)*s+z[m+1,(n+1)%1440]*p*s-273.15
    except Exception as e: print('fallo',F[i],repr(e)[:90],flush=True)
t0=time.time()
with ThreadPoolExecutor(12) as e: list(e.map(una,range(len(F))))
np.savez(sys.argv[2],R=R,dia=[d.dayofyear for d in F],H=H,k=S.k.astype(str).values); print('hecho',np.isnan(R).mean().round(4),round(time.time()-t0),'s')
