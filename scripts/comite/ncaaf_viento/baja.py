"""Previsión de la víspera en TODAS las sedes para cada fecha y hora de partido (así sale también lo normal). u, v en mph, T en °C.
Uso: baja.py <dir> gefs|gfs <años a,b,...> . Guarda <dir>/w_<modelo>_<año>.npz: k (n,3: día ordinal, hora válida UTC desde las 00 del día, días de antelación), R (n,3,sedes)."""
import sys,os,json,time,urllib.request,threading,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
O,M=sys.argv[1:3]; P=pd.read_pickle(O+'/p.pkl'); V=json.load(open(O+'/v.json')); la,lo=(np.array([v[i] for v in V],float) for i in(1,2)); y,x=(90-la)*4,(lo%360)*4; m,n=y.astype(int),x.astype(int); p,s=y-m,x-n
def leer(u,g=None):
    for j in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=60).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def campo(b):
    g=ec.codes_new_from_message(b); Z=ec.codes_get_values(g).reshape(ec.codes_get(g,'Nj'),ec.codes_get(g,'Ni')); a=ec.codes_get(g,'latitudeOfFirstGridPointInDegrees'); ec.codes_release(g); Z=Z if a>0 else Z[::-1]
    return Z[m,n]*(1-p)*(1-s)+Z[m+1,n]*p*(1-s)+Z[m,(n+1)%1440]*(1-p)*s+Z[m+1,(n+1)%1440]*p*s
def horas(P,mod):   # hora válida (UTC, contada desde las 00 del día del partido)
    d=pd.to_datetime(P.dia,utc=True); h=(P.t-d)/pd.Timedelta(hours=1); return (((h+1.5)/3).round()*3 if mod=='gefs' else (h+1).round()).astype(int)
CV=dict(gefs=[('ugrd_hgt','10 m above ground'),('vgrd_hgt','10 m above ground'),('tmp_2m','2 m above ground')],gfs=[('UGRD','10 m above ground'),('VGRD','10 m above ground'),('TMP','2 m above ground')])[M]
def una(a):
    (d,k),hs=a; r=pd.Timestamp(d)-pd.Timedelta(days=k); q=r.strftime('%Y%m%d'); o={h:np.full((3,len(V)),np.nan,'f4') for h in hs}
    try:
        for i,(v,z) in enumerate(CV):
            if M=='gefs':
                u=f'https://noaa-gefs-retrospective.s3.amazonaws.com/GEFSv12/reforecast/{q[:4]}/{q}00/c00/Days%3A1-10/{v}_{q}00_c00.grib2'; L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]
            for h in hs:
                f=h+24*k-(12 if M=='gfs' else 0)
                if M=='gfs':
                    u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{q}/12/{"atmos/" if q>="20210322" else ""}gfs.t12z.pgrb2.0p25.f{f:03d}'
                    if (h,'L') not in o: o[h,'L']=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]
                    L=o[h,'L']; j=next(j for j,l in enumerate(L) if l[3]==v and l[4]==z)
                else: j=next(j for j,l in enumerate(L) if l[4]==z and l[5]==f'{f} hour fcst')
                w=campo(leer(u,f'bytes={L[j][1]}-{int(L[j+1][1])-1 if j+1<len(L) else ""}')); o[h][i]=w-273.15 if i==2 else w*2.23694
    except Exception as e: print('fallo',d,k,repr(e)[:90],flush=True)
    return [(d,h,k,o[h]) for h in hs]
P['h']=horas(P,M)
for Y in map(int,sys.argv[3].split(',')):
    F=f'{O}/w_{M}_{Y}.npz'
    if os.path.exists(F): continue
    t0=time.time(); X=P[(P.temp==Y)&((P.dia<'2020-01-01')|(M=='gfs'))]; T={}
    for d,h in X[['dia','h']].drop_duplicates().itertuples(index=False): T.setdefault((d,1),[]).append(h)
    for d,h in X[X.lg=='nfl'][['dia','h']].drop_duplicates().itertuples(index=False): T.setdefault((d,2),[]).append(h)
    with ThreadPoolExecutor(20) as e: Q=[z for w in e.map(una,sorted(T.items())) for z in w]
    np.savez_compressed(F,dia=np.array([z[0] for z in Q]),h=[z[1] for z in Q],k=[z[2] for z in Q],R=np.stack([z[3] for z in Q])); print(M,Y,len(T),'pasadas',len(Q),'horas, huecos',round(float(np.isnan(np.stack([z[3] for z in Q])).mean()),3),round(time.time()-t0),'s',flush=True)
