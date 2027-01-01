"""Lluvia prevista (mm) entre −3 y +3 h de la mitad del partido, misma pasada de la víspera, solo donde el viento es raro (rV ≥ 4). Uso: lluvia.py <dir>"""
import sys,json,time,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
O=sys.argv[1]; P=pd.read_pickle(O+'/m.pkl'); V=json.load(open(O+'/v.json')); la,lo=(np.array([v[i] for v in V],float) for i in(1,2)); y,x=(90-la)*4,(lo%360)*4; m,n=y.astype(int),x.astype(int); p,s=y-m,x-n
Q=P[(P.rV>=4)&(P.lg=='cfb')]; T={}
for i,M,d,h,k in zip(Q.index,Q['mod'],Q.dia,Q.hv,Q.s): T.setdefault((M,d),{}).setdefault(h,[]).append((i,k))
def leer(u,g=None):
    for j in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':g} if g else {}),timeout=60).read()
        except Exception as e: er=e; time.sleep(1+j)
    raise er
def campo(u,L,j):
    g=ec.codes_new_from_message(leer(u,f'bytes={L[j][1]}-{int(L[j+1][1])-1 if j+1<len(L) else ""}')); Z=ec.codes_get_values(g).reshape(ec.codes_get(g,'Nj'),ec.codes_get(g,'Ni')); ec.codes_release(g); return Z[m,n]*(1-p)*(1-s)+Z[m+1,n]*p*(1-s)+Z[m,(n+1)%1440]*(1-p)*s+Z[m+1,(n+1)%1440]*p*s
def una(a):
    (M,d),hs=a; q=(pd.Timestamp(d)-pd.Timedelta(days=1)).strftime('%Y%m%d'); o={}
    try:
        for h,L_ in hs.items():
            if M=='gfs':
                w=[]
                for f in(h+9,h+15):
                    u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{q}/12/{"atmos/" if q>="20210322" else ""}gfs.t12z.pgrb2.0p25.f{f:03d}'; L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]; J=[j for j,l in enumerate(L) if l[3]=='APCP' and l[5].startswith('0-')]; w.append(campo(u,L,J[-1]))
                r=w[1]-w[0]
            else:
                u=f'https://noaa-gefs-retrospective.s3.amazonaws.com/GEFSv12/reforecast/{q[:4]}/{q}00/c00/Days%3A1-10/apcp_sfc_{q}00_c00.grib2'; L=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]; B={l[5].split(' ')[0]:j for j,l in enumerate(L)}; f=h+24
                if f%6==0: r=campo(u,L,B[f'{f-6}-{f}'])-campo(u,L,B[f'{f-6}-{f-3}'])+campo(u,L,B[f'{f}-{f+3}'])
                else: r=campo(u,L,B[f'{f-3}-{f+3}'])
            for i,k in L_: o[i]=max(float(r[k]),0)
    except Exception as e: print('fallo',M,d,repr(e)[:90],flush=True)
    return o
R={}
with ThreadPoolExecutor(20) as e:
    for o in e.map(una,T.items()): R.update(o)
pd.DataFrame(dict(ll=pd.Series(R))).to_pickle(O+'/lluvia.pkl'); z=pd.Series(R); print(len(Q),'pedidos',len(z),'con lluvia; ≥2 mm',(z>=2).sum(),'media',z.mean().round(2))
