"""Auditor · GFS 0,25° propio: pasada 12 UTC de la víspera del día de juego (hora de Arizona), hora válida más cercana al inicio. Todos los partidos 2021-25 con coordenadas."""
import json,os,sys,time,urllib.request,numpy as np,pandas as pd,eccodes as ec,threading
from concurrent.futures import ThreadPoolExecutor
F=pd.read_pickle('partidos.pkl'); F=F[(F.y<=2025)&F.lat.notna()].copy(); CF='gfs_propio.json'; C=json.load(open(CF)) if os.path.exists(CF) else {}
dia=F.t.dt.tz_convert('America/Phoenix').dt.tz_localize(None).dt.normalize(); run=dia-pd.Timedelta(hours=12); val=(F.t.dt.tz_localize(None)+pd.Timedelta(minutes=29)).dt.floor('h')  # y media exacta → hora en curso
F['run']=run; F['fh']=((val-run)/pd.Timedelta(hours=1)).astype(int); print(F.fh.describe()[['min','50%','max']].to_dict())
lk=threading.Lock()
def leer(u,r=None):
    for j in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':r} if r else {}),timeout=60).read()
        except Exception as e: er=e; time.sleep(1+2*j)
    raise er
def una(k):
    (ru,fh),q=k; q=q[~q.id.isin(C)]
    if not len(q): return
    for sub in('atmos/',''):
        u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{ru:%Y%m%d}/12/{sub}gfs.t12z.pgrb2.0p25.f{fh:03d}'
        try: I=leer(u+'.idx').decode().splitlines(); break
        except Exception as e: I=None
    if not I: print('sin índice',ru,fh,flush=True); return
    P=[l.split(':') for l in I]; G={}
    for n,(v,lv) in dict(T=('TMP','2 m above ground'),U=('UGRD','10 m above ground'),V=('VGRD','10 m above ground')).items():
        i=next(i for i,p in enumerate(P) if p[3]==v and p[4]==lv); b=leer(u,f'bytes={P[i][1]}-{int(P[i+1][1])-1}'); h=ec.codes_new_from_message(b)
        assert ec.codes_get(h,'dataDate')==int(f'{ru:%Y%m%d}') and ec.codes_get(h,'dataTime')==1200 and ec.codes_get(h,'step')==fh
        la0,lo0=ec.codes_get(h,'latitudeOfFirstGridPointInDegrees'),ec.codes_get(h,'longitudeOfFirstGridPointInDegrees'); G[n]=(ec.codes_get_values(h).reshape(721,1440),la0,lo0); ec.codes_release(h)
    for r in q.itertuples():
        o=[]
        for n in'TUV':
            z,la0,lo0=G[n]; y=(la0-r.lat)/.25; x=((r.lon-lo0)%360)/.25; i,j=int(np.floor(y)),int(np.floor(x)); a,b=y-i,x-j; o.append(float((1-a)*(1-b)*z[i,j]+a*(1-b)*z[i+1,j]+(1-a)*b*z[i,(j+1)%1440]+a*b*z[i+1,(j+1)%1440]))
        with lk: C[r.id]=[o[0]-273.15,o[1]*2.236936,o[2]*2.236936]
K=list(F.groupby(['run','fh'])); print('partidos',len(F),'descargas',len(K),flush=True); t0=time.time()
def seg(k):
    if time.time()-t0<1500:
        try: una(k)
        except Exception as e: print('fallo',k[0],repr(e)[:80],flush=True)
with ThreadPoolExecutor(10) as e:
    for n,_ in enumerate(e.map(seg,K)):
        if n%100==0: print(n,round(time.time()-t0),flush=True); 
json.dump(C,open(CF,'w')); print('hecho',len(C),round(time.time()-t0))
