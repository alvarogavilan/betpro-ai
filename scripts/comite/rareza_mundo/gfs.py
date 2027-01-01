"""Previsión de la víspera en todos los sitios del mundo. GFS 0,25° ORIGINAL (S3 público de NOAA), pasada de las 12 UTC del día ANTERIOR (fecha UTC del partido), una lectura por hora.
Hora leída = múltiplo de 3 más cercano a inicio + 1 h. T (°C), U, V (m/s) a esa hora; lluvia (mm) = acumulado de 6 h que acaba en el múltiplo de 6 siguiente o igual.
Uso: gfs.py <sitios.csv lat,lon> <horas.csv dia,h> <carpeta> <año>   (reanudable: un npz por mes)"""
import sys,os,time,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
S=pd.read_csv(sys.argv[1]); H=pd.read_csv(sys.argv[2],parse_dates=['dia']); D=sys.argv[3]; H=H[H.dia.dt.year==int(sys.argv[4])]
y,x=(90-S.lat.values)*4,(S.lon.values%360)*4; m,n=np.minimum(y.astype(int),719),x.astype(int)%1440; p,q=y-m,x-n; n2=(n+1)%1440
def leer(u,g=None):
    for j in range(5):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=40).read()
        except urllib.error.HTTPError as e:
            er=e
            if e.code in(403,404): break
        except Exception as e: er=e
        time.sleep(1+j)
    raise er
def una(a):
    d,h=a; f=12+h; k=(d-pd.Timedelta(days=1)).strftime('%Y%m%d'); o=np.full((4,len(S)),np.nan,'f4'); E=6*int(np.ceil(f/6))
    U=lambda f:f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{k}/12/{"atmos/" if k>="20210322" else ""}gfs.t12z.pgrb2.0p25.f{f:03d}'
    try:
        X={}
        for i,(v,z,g,t) in enumerate((('TMP','2 m above ground',f,f'{f} hour fcst'),('UGRD','10 m above ground',f,f'{f} hour fcst'),('VGRD','10 m above ground',f,f'{f} hour fcst'),('APCP','surface',E,f'{E-6}-{E} hour acc fcst'))):
            if g not in X: X[g]=[l.split(':') for l in leer(U(g)+'.idx').decode().splitlines()]
            L=X[g]; j=next(j for j,l in enumerate(L) if l[3]==v and l[4]==z and l[5]==t); c=ec.codes_new_from_message(leer(U(g),f'bytes={L[j][1]}-{int(L[j+1][1])-1}'))
            assert ec.codes_get(c,'dataDate')==int(k); Z=ec.codes_get_values(c).reshape(721,1440); ec.codes_release(c)
            w=Z[m,n]*(1-p)*(1-q)+Z[m+1,n]*p*(1-q)+Z[m,n2]*(1-p)*q+Z[m+1,n2]*p*q; o[i]=w-273.15 if i==0 else w
    except Exception as e: print('fallo',d.date(),h,repr(e)[:80],flush=True)
    return o
for mes,g in H.groupby(H.dia.dt.month):
    F=f'{D}/g_{sys.argv[4]}{mes:02d}.npz'
    if os.path.exists(F): continue
    t=time.time(); A=list(g[['dia','h']].itertuples(index=False,name=None))
    with ThreadPoolExecutor(10) as e: R=np.stack(list(e.map(una,A)))
    np.savez(F,R=R.astype('f2'),dia=g.dia.dt.strftime('%Y-%m-%d').values.astype('U10'),h=g.h.values); print(F[-10:-4],len(A),'huecos',round(float(np.isnan(R).mean()),3),round(time.time()-t),'s',flush=True)
