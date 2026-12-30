"""Temperatura que el GFS (pasada de las 12 UTC de la VÍSPERA) da en cada campo universitario, hora a hora: el mismo dato, sacado igual, que el examen
de scripts/comite/temperatura_rara. Uso: gfs_campos.py <beisbol-uni-normales.json> <salida.json> [día AAAA-MM-DD, el de juego en EE. UU.]"""
import sys,json,time,urllib.request,datetime as dt,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
C=[(c[0],c[1]) for c in json.load(open(sys.argv[1]))['campos']]
dia=dt.datetime.fromisoformat(sys.argv[3]) if len(sys.argv)>3 else (dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)-dt.timedelta(hours=8)).replace(hour=0,minute=0,second=0,microsecond=0)
run=dia-dt.timedelta(hours=12)
def leer(u,g=None):
    for j in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=30).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def una(f):
    u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{run:%Y%m%d}/12/atmos/gfs.t12z.pgrb2.0p25.f{f:03d}'; L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]
    i=next(i for i,l in enumerate(L) if l[3]=='TMP' and l[4]=='2 m above ground'); g=ec.codes_new_from_message(leer(u,f'bytes={L[i][1]}-{int(L[i+1][1])-1}')); z=ec.codes_get_values(g).reshape(721,1440); ec.codes_release(g); o=[]
    for la,lo in C:
        y,x=(90-la)*4,(lo%360)*4; m,n=int(y),int(x); p,s=y-m,x-n; o.append(round(float(z[m,n]*(1-p)*(1-s)+z[m+1,n]*p*(1-s)+z[m,(n+1)%1440]*(1-p)*s+z[m+1,(n+1)%1440]*p*s)-273.15,2))
    return (run+dt.timedelta(hours=f)).strftime('%Y-%m-%dT%H'),o
with ThreadPoolExecutor(8) as e: H=dict(e.map(una,range(24,46)))   # de 12 UTC del día de juego a 9 UTC del siguiente
json.dump({'pasada':run.strftime('%Y-%m-%dT%H'),'horas':H},open(sys.argv[2],'w'),separators=(',',':')); print('GFS',run,len(H),'horas',len(C),'campos')
