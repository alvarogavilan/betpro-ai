"""Tiempo PREVISTO de verdad (pasada archivada, con su hora de emisión) en la celda del campo, bilineal 0,25°.
2012-2019 GEFSv12 reforecast (control) · 2020-ene→22-sep GEFS operativo 1°/0,5° (sin racha) · 23-sep-2020→22-mar-2021 GEFS 0,25° · desde 23-mar-2021 GFS 0,25° (todo NOAA, público en S3).
Dos previsiones por partido: A = última pasada 00 UTC al menos 6 h antes del inicio; B (Europa) = 00 UTC del viernes (vie-lun) o martes (mar-jue), cuando football-data anota la cuota previa.
Además, lluvia de las primeras 24 h de las pasadas de los dos días anteriores a A (campo pesado).  Uso: previsto.py <dir datos> [procesos]   → previsto.jsonl (reanudable)"""
import sys,os,json,time,urllib.request,collections,concurrent.futures as cf
import numpy as np,pandas as pd
D=sys.argv[1]; SAL=D+'/previsto.jsonl'
def pide(u,r=None):
    for i in range(5):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':f'bytes={r[0]}-{r[1]}'} if r else {}),timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code in(403,404): return None
        except Exception: pass
        time.sleep(1+2*i)
V={'u':('UGRD','10 m above ground'),'v':('VGRD','10 m above ground'),'g':('GUST','surface'),'t':('TMP','2 m above ground'),'p':('APCP','surface')}
RF={'u':'ugrd_hgt','v':'vgrd_hgt','g':'gust_sfc','t':'tmp_2m','p':'apcp_sfc'}
def fuente(d): return 'rf' if d<'20200101' else 'g1' if d<'20200923' else 'gs' if d<'20210323' else 'gfs'
def url(d,x,s):
    f=fuente(d)
    if f=='rf': return f'https://noaa-gefs-retrospective.s3.amazonaws.com/GEFSv12/reforecast/{d[:4]}/{d}00/c00/Days%3A1-10/{RF[x]}_{d}00_c00.grib2'
    if f=='g1': return f'https://noaa-gefs-pds.s3.amazonaws.com/gefs.{d}/00/pgrb2a/gec00.t00z.pgrb2af{s:02d}'
    if f=='gs': return f'https://noaa-gefs-pds.s3.amazonaws.com/gefs.{d}/00/atmos/pgrb2sp25/gec00.t00z.pgrb2s.0p25.f{s:03d}'
    return f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{d}/00/atmos/gfs.t00z.pgrb2.0p25.f{s:03d}'
def trabajo(a):
    import eccodes as ec
    d,Q,L24=a; IDX={}; ex=cf.ThreadPoolExecutor(8)
    def idx(u):
        x=pide(u+'.idx'); return [l.split(':') for l in x.decode().splitlines()] if x else []
    need=set()
    G1=fuente(d)=='g1'; r6=lambda s:max(6,6*round(s/6))   # ese archivo solo trae pasos de 6 h: se usa el más cercano
    for k,la,lo,s in Q:
        if G1: need|={(x,r6(s)) for x in 'uvtp'}; continue
        need|={(x,s) for x in 'uvgt'}|({('p',s+3)} if s%6==3 else {('p',s),('p',s-3),('p',s+3)})
    if L24: need|={('p',h) for h in(6,12,18,24)}
    us=sorted({url(d,x,s) for x,s in need}); IDX=dict(zip(us,ex.map(idx,us)))
    def baja(xs):
        x,s=xs
        if s<=0 or (x=='g' and fuente(d)=='g1'): return xs,None
        u=url(d,x,s); L=IDX[u]; s0=6*((s-1)//6); q=f'{s0}-{s} hour acc fcst' if x=='p' else f'{s} hour fcst'
        c=[i for i,l in enumerate(L) if l[3]==V[x][0] and l[4]==V[x][1] and l[5]==q]
        if not c: return xs,None
        i=c[0]; a0=int(L[i][1]); n=next((int(l[1]) for l in L[i+1:] if int(l[1])>a0),None)
        return xs,pide(u,(a0,(n-1) if n else a0+5000000))
    M={}
    for xs,b in ex.map(baja,sorted(need)):
        if not b: continue
        try:
            m=ec.codes_new_from_message(b); ny,nx=ec.codes_get(m,'Nj'),ec.codes_get(m,'Ni')
            assert ec.codes_get(m,'dataDate')==int(d) and abs(ec.codes_get(m,'latitudeOfFirstGridPointInDegrees')-90)<1e-6 and ec.codes_get(m,'longitudeOfFirstGridPointInDegrees')==0
            M[xs]=ec.codes_get_values(m).reshape(ny,nx).astype('f4'); ec.codes_release(m)
        except Exception as e: print('mapa dañado',d,xs,repr(e)[:80],flush=True)
    ex.shutdown()
    def pt(xs,la,lo):
        c=M.get(xs)
        if c is None: return None
        ny,nx=c.shape; y=(90-la)*(ny-1)/180; x=(lo%360)*nx/360; i,j=int(y),int(x); fy,fx=y-i,x-j; i2,j2=min(i+1,ny-1),(j+1)%nx
        return float((1-fy)*((1-fx)*c[i,j%nx]+fx*c[i,j2])+fy*((1-fx)*c[i2,j%nx]+fx*c[i2,j2]))
    o=[]
    for k,la,lo,s in Q:
        if G1: S=s; s=r6(s)
        r={x:pt((x,s),la,lo) for x in 'uvgt'}; p=[pt(('p',h),la,lo) for h in(s-3,s,s+3)]
        if G1: ll=p[1]; s=S
        elif s%6==3: ll=p[2]
        else: ll=None if None in p[1:] or (p[0] is None and s>3) else p[1]-(p[0] or 0)+p[2]
        o.append([k,s]+[None if r[x] is None else round(r[x],2) for x in 'uvgt']+[None if ll is None else round(max(ll,0),2)])
    o24=[]
    for c in L24:
        p=[pt(('p',h),*c) for h in(6,12,18,24)]; o24.append([*c,None if None in p else round(sum(p),2)])
    return dict(d=d,q=o,l24=o24)
def plan():
    F=pd.read_pickle(D+'/partidos.pkl'); F=F[F.lat.notna()&~F.excl]
    W=collections.defaultdict(dict); L=collections.defaultdict(set)
    for r in F.itertuples():
        A=(r.ini-pd.Timedelta(hours=6)).normalize(); wd=r.fecha.dayofweek; runs=[A]
        if r.tipo=='europa': runs.append(r.fecha-pd.Timedelta(days={4:0,5:1,6:2,0:3,1:0,2:1,3:2}[wd]))
        for x in runs:
            s=max(3,3*int(round(((r.ini-x).total_seconds()/3600+1)/3)))
            if s<=108: W[x.strftime('%Y%m%d')][(round(r.lat,3),round(r.lon,3),s)]=1
        for k in(1,2): L[(A-pd.Timedelta(days=k)).strftime('%Y%m%d')].add((round(r.lat,3),round(r.lon,3)))
    return [(d,[(f'{a}|{b}|{s}',a,b,s) for a,b,s in W.get(d,{})],sorted(L.get(d,()))) for d in sorted(set(W)|set(L))]
if __name__=='__main__':
    h={json.loads(l)['d'] for l in open(SAL)} if os.path.exists(SAL) else set(); J=[j for j in plan() if j[0] not in h and j[0]>='20120629']
    print('pasadas por hacer',len(J),'consultas',sum(len(j[1]) for j in J),flush=True); t=time.time()
    if len(sys.argv)>3: J=J[::len(J)//int(sys.argv[3])]
    with cf.ProcessPoolExecutor(int(sys.argv[2])) as ex, open(SAL,'a') as f:
        for n,x in enumerate(ex.map(trabajo,J),1):
            f.write(json.dumps(x)+'\n'); f.flush()
            if n%50==0 or len(J)<50: print(n,x['d'],round(time.time()-t),flush=True)
