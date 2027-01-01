"""GFS 0,25° de la víspera (12 UTC) a la hora del partido: T 2 m (°F), u y v 10 m (mph). Uso: gfs.py <p.pkl> [salida = p.pkl.gfs.json]"""
import sys,os,json,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ProcessPoolExecutor
D=pd.read_pickle(sys.argv[1]); out=sys.argv[1]+'.gfs.json'; O=json.load(open(out)) if os.path.exists(out) else {}
D=D[(D['mod']=='GFS')&D.u.isna()].copy(); D['k']=D.dep+'|'+D.id; D=D[~D.k.isin(O)]
D['run']=np.where(D.dep=='mlb',D.t.dt.normalize(),(D.t-pd.Timedelta(hours=8)).dt.normalize()); D['run']=pd.to_datetime(D.run,utc=True)-pd.Timedelta(hours=12); D['f']=((D.t.dt.round('h')-D.run).dt.total_seconds()//3600).astype(int)
def leer(u,r=None): return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':r} if r else {}),timeout=60).read()
def campo(a):
    run,f,q=a
    for d in('atmos/','')*2:
        try:
            u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{run:%Y%m%d}/12/{d}gfs.t12z.pgrb2.0p25.f{f:03d}'; L=leer(u+'.idx').decode().splitlines(); Z=[]
            for n in(':TMP:2 m above',':UGRD:10 m above',':VGRD:10 m above'):
                i=next(i for i,l in enumerate(L) if n in l); m=ec.codes_new_from_message(leer(u,f"bytes={L[i].split(':')[1]}-{int(L[i+1].split(':')[1])-1}")); Z.append(ec.codes_get_values(m).reshape(721,1440)); ec.codes_release(m)
            o={}
            for k,la,lo in q:
                Y,X=(90-la)*4,(lo%360)*4; i,j=int(Y),int(X); p,w=Y-i,X-j; J=(j+1)%1440; g=[float(z[i,j]*(1-p)*(1-w)+z[i+1,j]*p*(1-w)+z[i,J]*(1-p)*w+z[i+1,J]*p*w) for z in Z]
                o[k]=[round((g[0]-273.15)*1.8+32,2),round(g[1]*2.23694,3),round(g[2]*2.23694,3)]
            return o
        except Exception as e: pass
    return {}
K=[(r,f,list(zip(x.k,x.lat,x.lon))) for (r,f),x in D.groupby(['run','f'])]; print('partidos',len(D),'campos',len(K),flush=True); fa=0
with ProcessPoolExecutor(8) as ex:
    for n,o in enumerate(ex.map(campo,K,chunksize=4)):
        O.update(o); fa+=not o
        if n%400==399: json.dump(O,open(out+'.t','w')); os.replace(out+'.t',out); print(n+1,len(O),'fallos',fa,flush=True)
json.dump(O,open(out,'w')); print('hecho',len(O),'fallos',fa)
