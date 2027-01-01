"""PM2,5 previsto la víspera: GEFS-Aerosols (noaa-gefs-pds), pasada 00 UTC de cada día, horas 36/42/48/54, en los sitios de S.pkl (µg/m³). Uso: pm_baja.py año"""
import sys,time,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
O='/home/user/ag_datos/ola3_estudios_mundo/'; y=int(sys.argv[1]); S=pd.read_pickle(O+'S.pkl'); H=[36,42,48,54]
D=pd.date_range(max(pd.Timestamp(f'{y}-01-01'),pd.Timestamp('2020-09-27')),min(pd.Timestamp(f'{y}-12-31'),pd.Timestamp('2026-12-29'))); F=[(d,h) for d in D for h in H]; R=np.full((len(F),len(S)),np.nan,'f4'); iy,ix=S.iy.values,S.ix.values; err={}
def leer(u,g=None):
    for j in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=40).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def una(i):
    d,h=F[i]; U=f'https://noaa-gefs-pds.s3.amazonaws.com/gefs.{d:%Y%m%d}/00/chem/pgrb2ap25/gefs.chem.t00z.a2d_0p25.f{h:03d}.grib2'
    try:
        L=[l.split(':') for l in leer(U+'.idx').decode().splitlines()]; j=next(j for j,l in enumerate(L) if l[3]=='PMTF' and 'total aerosol' in ':'.join(l).lower())
        g=ec.codes_new_from_message(leer(U,f'bytes={L[j][1]}-{int(L[j+1][1])-1 if j+1<len(L) else ""}')); Z=ec.codes_get_values(g).reshape(721,1440); ec.codes_release(g); R[i]=Z[iy,ix]
    except Exception as e: err[repr(e)[:40]]=err.get(repr(e)[:40],0)+1
t=time.time()
with ThreadPoolExecutor(12) as e: list(e.map(una,range(len(F))))
np.savez(O+f'pm_{y}.npz',R=R,d=np.array([f'{d:%Y-%m-%d}' for d,h in F]),h=[h for d,h in F]); print(y,'huecos',np.isnan(R).mean().round(3),'mediana',np.nanmedian(R).round(1),'p99',np.nanpercentile(R,99).round(1),round(time.time()-t),'s',err)
