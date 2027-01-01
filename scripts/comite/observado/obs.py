"""Lecturas de aeropuerto (GHCNh) cerca del inicio y 24 h antes. Uso: obs.py <p.pkl> <est.csv> <salida.pkl>
Por partido y para las estaciones a < 25 km: última lectura en [inicio−150, inicio−45] min, y la misma ventana 24 h antes."""
import sys,io,urllib.request,urllib.error,numpy as np,pandas as pd,pyarrow.parquet as pq
from concurrent.futures import ThreadPoolExecutor
D=pd.read_pickle(sys.argv[1]).dropna(subset=['lat','lon']); E=pd.read_csv(sys.argv[2],dtype=str); E.columns=[c.strip() for c in E.columns]; E['la'],E['lo']=E.LATITUDE.astype(float),E.LONGITUDE.astype(float); E=E[E.la.between(18,62)&E.lo.between(-165,-60)]
C=D.groupby(['dep','campo',D.lat.round(3),D.lon.round(3)]).size().reset_index(); V={}
km=lambda a,b,c,d:2*6371*np.arcsin(np.sqrt(np.sin(np.radians(c-a)/2)**2+np.cos(np.radians(a))*np.cos(np.radians(c))*np.sin(np.radians(d-b)/2)**2))
def cerca(la,lo): k=km(la,lo,E.la.values,E.lo.values); i=np.argsort(k)[:14]; return [(E.GHCN_ID.values[j],round(k[j],1)) for j in i if k[j]<25]
D['q']=list(zip(D.lat.round(3),D.lon.round(3))); P={q:cerca(*q) for q in D.q.unique()}; N={}
for q,y in zip(D.q,D.t.dt.year):
    for s,k in P[q]: N.setdefault((s,y),[]).append(q)
print('lugares',len(P),'sin estación',sum(not v for v in P.values()),'ficheros posibles',len(N),flush=True); CO=['DATE','temperature','wind_direction','wind_speed','temperature_Report_Type']
def baja(a):
    s,y=a
    for _ in range(4):
        try:
            b=urllib.request.urlopen(f'https://noaa-ghcnh-pds.s3.amazonaws.com/hourly/access/by-year/{y}/parquet/GHCNh_{s}_{y}.parquet',timeout=90).read(); f=pq.ParquetFile(io.BytesIO(b)); c=[x for x in CO if x in f.schema.names]; x=f.read(columns=c).to_pandas(); x['t']=pd.to_datetime(x.DATE,utc=True,errors='coerce').astype('datetime64[ns, UTC]')
            for q in('temperature','wind_direction','wind_speed'): x[q]=pd.to_numeric(x[q],errors='coerce') if q in x else np.nan
            return x.dropna(subset=['t']).dropna(subset=['temperature','wind_speed'],how='all').sort_values('t')[['t','temperature','wind_direction','wind_speed']]
        except urllib.error.HTTPError as e:
            if e.code in(403,404): return None
        except Exception as e: er=e
    print('fallo',a,repr(er)[:100],flush=True); return None
G={k:x for k,x in D.groupby([D.t.dt.year])}; R=[]
def uno(a):
    x=baja(a)
    if x is None or len(x)<50: return None
    s,y=a; L=set(N[a]); d=G[(y,)] if (y,) in G else G[y]; d=d[d.q.isin(L)]; o=[]; T=x.t.values.astype('datetime64[ns]').astype('int64'); mi=60*10**9
    A=x[['temperature','wind_direction','wind_speed']].values; okT=~np.isnan(A[:,0]); A[:,1]=np.where(A[:,1]>360,np.nan,A[:,1]); okW=~np.isnan(A[:,2])&(A[:,2]<45)&(~np.isnan(A[:,1])|(A[:,2]<=3.7))   # viento variable y flojo: componente 0, velocidad la suya
    for dp,i,t,q in zip(d.dep,d.id,d.t.values.astype('datetime64[ns]').astype('int64'),d.q):
        r=[dp,i,s,dict(P[q])[s]]
        for h in(0,24*60):
            a0,b0=np.searchsorted(T,t-(150+h)*mi),np.searchsorted(T,t-(45+h)*mi,side='right'); iT=np.where(okT[a0:b0])[0]; iW=np.where(okW[a0:b0])[0]
            r+=[A[a0+iT[-1],0]*1.8+32 if len(iT) else np.nan]
            if len(iW): j=a0+iW[-1]; w=A[j,2]*2.23694; g=np.radians(A[j,1]); r+=[*([0.,0.] if np.isnan(g) else [-w*np.sin(g),-w*np.cos(g)]),w,(t-h*mi-T[j])/mi]
            else: r+=[np.nan]*4
        o.append(r)
    return o
with ThreadPoolExecutor(6) as ex:
    for n,o in enumerate(ex.map(uno,sorted(N,key=lambda a:(a[1],a[0])))):
        if o: R+=o
        if n%1000==999: print(n+1,len(R),flush=True)
pd.DataFrame(R,columns=['dep','id','est','km','oT','ou','ov','ow','omin','pT','pu','pv','pw','pmin']).to_pickle(sys.argv[3]); print('filas',len(R))
