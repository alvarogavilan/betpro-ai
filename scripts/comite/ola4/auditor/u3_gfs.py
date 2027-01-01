import json,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
B=pd.read_pickle('uni_B.pkl'); S=B[B.PL<=-1].sample(70,random_state=7); G=json.load(open('/home/user/ag_datos/trara/gfs.json')); out={}
def leer(u,r=None): return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':r} if r else {}),timeout=60).read()
def una(x):
    dia=(x.t-pd.Timedelta(hours=8)).tz_localize(None).normalize(); run=dia-pd.Timedelta(hours=12); v=(x.t.tz_localize(None)+pd.Timedelta(minutes=29)).floor('h'); f=int((v-run)/pd.Timedelta(hours=1)); u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{run:%Y%m%d}/12/atmos/gfs.t12z.pgrb2.0p25.f{f:03d}'; P=[l.split(':') for l in leer(u+'.idx').decode().splitlines()]; o=[]
    for n,lv in(('TMP','2 m above ground'),('UGRD','10 m above ground'),('VGRD','10 m above ground')):
        i=next(i for i,p in enumerate(P) if p[3]==n and p[4]==lv); h=ec.codes_new_from_message(leer(u,f'bytes={P[i][1]}-{int(P[i+1][1])-1}')); z=ec.codes_get_values(h).reshape(721,1440); ec.codes_release(h); y,w=(90-x.s_lat)*4,(x.s_lon%360)*4; i,j=int(y),int(w); a,b=y-i,w-j; o.append(float((1-a)*(1-b)*z[i,j]+a*(1-b)*z[i+1,j]+(1-a)*b*z[i,j+1]+a*b*z[i+1,j+1]))
    return x.id,[o[0]-273.15,o[1]*2.236936,o[2]*2.236936],x.s_Tf,x.y
with ThreadPoolExecutor(8) as e: R=list(e.map(una,S.itertuples()))
d=[]
for i,m,tf,y in R:
    g=next((G[k] for k in('u'+i,'up'+i) if k in G),None); d.append((y,abs(m[0]-tf),*(abs(np.array(m)-np.array(g)) if g else [np.nan]*3)))
D=pd.DataFrame(d,columns='y dTf dT dU dV'.split()); print(len(D),D.describe().loc[['mean','max']].round(3).to_string()); print('partidos con dif T>1:',int((D.dTf>1).sum()))
q=B[B.PL<=-1]; print('coordenadas repetidas por equipo local: desviación de sedes',B.groupby('hid').s_lat.nunique().value_counts().head(4).to_dict())
for (i,m,tf,y) in R:
    if abs(m[0]-tf)>1: x=B[B.id==i].iloc[0]; T=pd.read_pickle('/home/user/ag_datos/trara/uni_x.pkl'); z=T[T.id.str.endswith(i)].iloc[0]; print(i,x.t,z.t,round(m[0],1),tf,round(x.s_lat,2),round(x.s_lon,2))
