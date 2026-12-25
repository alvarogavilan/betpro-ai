"""Lluvia prevista por GFS (00 UTC del día) en la ventana del partido. Reanudable. Uso: gfs.py <futbol_tiempo.csv.gz> <salida.jsonl> [n_procesos]"""
import sys,json,re,os,time,urllib.request,numpy as np,pandas as pd,concurrent.futures as cf
B='https://noaa-gfs-bdp-pds.s3.amazonaws.com'
def pide(u,r=None):
    for i in range(4):
        try:
            q=urllib.request.Request(u,headers={'Range':f'bytes={r[0]}-{r[1]}'} if r else {}); return urllib.request.urlopen(q,timeout=40).read()
        except urllib.error.HTTPError as e:
            if e.code in(403,404): return None
        except Exception: pass
        time.sleep(1+2*i)
def campo(d,h):   # lluvia acumulada 0→h (mm)
    import eccodes as ec
    if h==0: return 0.
    u=f'{B}/gfs.{d}/00/atmos/gfs.t00z.pgrb2.0p25.f{h:03d}'; x=pide(u+'.idx')
    if not x: return None
    L=x.decode().splitlines(); t=f'0-{h//24} day acc' if h%24==0 else f'0-{h} hour acc'
    c=[i for i,l in enumerate(L) if ':APCP:surface:'+t in l]
    if not c: return None
    i=c[-1]; a=int(L[i].split(':')[1]); n=next((int(l.split(':')[1]) for l in L[i+1:] if int(l.split(':')[1])>a),a+3000000)
    g=pide(u,(a,n-1))
    if not g: return None
    try:
        m=ec.codes_new_from_message(g); v=ec.codes_get_values(m); ec.codes_release(m); return v.reshape(721,1440).astype('f4')
    except Exception as e: print('mapa dañado',d,h,type(e).__name__,flush=True); return None   # ese partido se queda sin previsión
def dia(a):
    d,F=a; C={h:campo(d,h) for h in sorted({x for f in F for x in(f[3],f[3]+1,f[3]+3)})}; o=[]
    for i,la,lo,h in F:
        def p(k,rad=0):
            c=C.get(k)
            if c is None: return None
            if np.isscalar(c): return 0.
            y,x=int(round((90-la)*4)),int(round((lo%360)*4))%1440; return float(c[y,x]) if not rad else c[max(0,y-1):y+2,[(x-1)%1440,x,(x+1)%1440]]
        a0,a1,a3=p(h),p(h+1),p(h+3); v0,v3=p(h,1),p(h+3,1)
        o.append(dict(i=int(i),h=h,ll=None if None in(a0,a3) else round(a3-a0,2),mx=None if v0 is None or v3 is None else round(float(np.max(v3-v0)),2)))
    return d,o
if __name__=='__main__':
    T=pd.read_csv(sys.argv[1],low_memory=False,usecols=['tipo','fecha','hora_ok','inicio_utc','lat','lon','B365C>2.5']); T=T[(T.tipo=='europa')&T.hora_ok.astype(bool)&T.lat.notna()&(T.fecha>='2021-07-01')&T['B365C>2.5'].notna()]
    t=pd.to_datetime(T.inicio_utc,utc=True); T['d']=t.dt.strftime('%Y%m%d'); T['h']=t.dt.hour
    hechos=set(); 
    if os.path.exists(sys.argv[2]): hechos={json.loads(l)['d'] for l in open(sys.argv[2])}
    J=[(d,list(g[['lat','lon','h']].itertuples(name=None))) for d,g in T.groupby('d') if d not in hechos]; print('partidos',len(T),'días por hacer',len(J),flush=True); t0=time.time(); n=0
    with cf.ProcessPoolExecutor(int(sys.argv[3]) if len(sys.argv)>3 else 12) as ex, open(sys.argv[2],'a') as f:
        for d,o in ex.map(dia,J):
            f.write(json.dumps({'d':d,'o':o})+'\n'); f.flush(); n+=1
            if n%100==0: print(n,round(time.time()-t0),flush=True)
