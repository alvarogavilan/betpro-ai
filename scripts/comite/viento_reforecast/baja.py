"""Viento a 10 m del reforecast GEFSv12 en cada partido. Uso: baja.py <partidos.csv: id,t,dia,lat,lon> <salida.json> [días antes, por defecto 1,2,6] [tmp: temperatura a 2 m en °F]"""
import sys,json,os,time,urllib.request,threading,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
TM='tmp' in sys.argv; VV='t' if TM else 'uv'
D=pd.read_csv(sys.argv[1],dtype={'id':str}); OUT=sys.argv[2]; KS=[int(x) for x in(sys.argv[3] if len(sys.argv)>3 else '1,2,6').split(',')]
D['t']=pd.to_datetime(D.t,utc=True); D['dia']=pd.to_datetime(D.dia,utc=True); C=json.load(open(OUT)) if os.path.exists(OUT) else {}; T={}; lk=threading.Lock()
for k in KS:
    run=D.dia-pd.Timedelta(days=k); f=((D.t-run)/pd.Timedelta(hours=3)).round().astype(int)*3
    for i,r,h,a,o in zip(D.id,run.dt.strftime('%Y%m%d'),f,D.lat,D.lon):
        if f'{i}|{k}' not in C and r<'20200101': T.setdefault((r,int(h)),[]).append((f'{i}|{k}',a,o))
R={}
for r,h in T: R.setdefault(r,[]).append(h)
print('partidos',len(D),'pasadas',len(R),'campos',2*len(T),flush=True)
def leer(u,g=None):
    for j in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=60).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def una(r):
    try:
        Z={}
        for v in VV:
            u=f'https://noaa-gefs-retrospective.s3.amazonaws.com/GEFSv12/reforecast/{r[:4]}/{r}00/c00/Days%3A1-10/{"tmp_2m" if TM else v+"grd_hgt"}_{r}00_c00.grib2'; L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]
            for h in R[r]:
                j=next(j for j,l in enumerate(L) if l[4]==('2 m above ground' if TM else '10 m above ground') and l[5]==f'{h} hour fcst'); b=leer(u,f'bytes={L[j][1]}-{int(L[j+1][1])-1 if j+1<len(L) else ""}'); g=ec.codes_new_from_message(b)
                Z[v,h]=ec.codes_get_values(g).reshape(ec.codes_get(g,'Nj'),ec.codes_get(g,'Ni')); la0,lo0=ec.codes_get(g,'latitudeOfFirstGridPointInDegrees'),ec.codes_get(g,'longitudeOfFirstGridPointInDegrees'); ec.codes_release(g)
        o={}
        for h in R[r]:
            for i,a,b in T[r,h]:
                y,x=(la0-a)*4,((b-lo0)%360)*4; m,n=int(y),int(x); p,w=y-m,x-n; o[i]=[round(float(Z[v,h][m,n]*(1-p)*(1-w)+Z[v,h][m+1,n]*p*(1-w)+Z[v,h][m,(n+1)%1440]*(1-p)*w+Z[v,h][m+1,(n+1)%1440]*p*w)*(1.8 if TM else 2.23694)-(459.67 if TM else 0),3) for v in VV]
        with lk: C.update(o)
    except Exception as e: print('fallo',r,repr(e)[:120],flush=True)
t0=time.time()
with ThreadPoolExecutor(20) as e:
    for q,_ in enumerate(e.map(una,sorted(R))):
        if q%200==199:
            with lk: json.dump(C,open(OUT+'.p','w')); os.replace(OUT+'.p',OUT)
            print(q+1,round(time.time()-t0),'s',flush=True)
json.dump(C,open(OUT,'w')); print('hecho',len(C),round(time.time()-t0),'s')
