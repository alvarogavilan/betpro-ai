"""Añade los campos nuevos a radar-betfair/src/beisbol-uni-viento.json con sus normales (GFS de la víspera 2021-26, ventana de 12 días). Antes comprueba que reproduce los que ya están."""
import json,glob,numpy as np
P='/home/user/betpro-ai/'; F=P+'radar-betfair/src/beisbol-uni-viento.json'; d=json.load(open(F)); E={x[0]:x for x in json.load(open(P+'scripts/comite/viento_uni/estadios.json'))}; A=json.load(open(P+'scripts/comite/campos14/az_nuevos.json'))
Z=[np.load(f) for f in sorted(glob.glob('/home/user/ag_datos/vuni/n_*.npz'))]; R=np.concatenate([z['R'] for z in Z]); da,h=(np.concatenate([z[k] for z in Z]) for k in('dia','h')); ix={(round(float(a),2),round(float(b),2)):i for i,(a,b) in enumerate(zip(Z[0]['lat'],Z[0]['lon']))}
import pandas as pd; u=pd.read_pickle('/home/user/ag_datos/trara/uni_x.pkl'); u['hid']=u.hid.astype(str); LL={k:max(g.groupby(['lat','lon']).size().items(),key=lambda z:z[1])[0] for k,g in u[u.hid.isin(A)].groupby('hid')}
def normal(la,lo,az,H):
    k=ix[(round(la,2),round(lo,2))]; r=np.radians(az); w=R[:,1,k]*np.sin(r)+R[:,2,k]*np.cos(r); return [round(float(np.nanmean(w[(abs(da-D)<=12)&(h==H)])),2) for D in range(40,40+144)]
t=[abs(np.array(normal(*v[1:4],H))-np.array(v[i])).max() for v in d.values() if (round(v[1],2),round(v[2],2)) in ix for i,H in((4,19),(5,23))]; print('reproduce',len(t)//2,'campos; diferencia máxima',max(t))
for k,az in A.items():
    print(k,E[k][1:5],az,'ya estaba' if k in d else '')
    if k in d or k=='166': continue   # 166: sede de un torneo, no su casa
    (la,lo)=LL[k]; d[k]=[E[k][2],float(la),float(lo),float(az),normal(la,lo,az,19),normal(la,lo,az,23)]
json.dump(d,open(F,'w'),ensure_ascii=False,separators=(',',':')) if max(t)<.05 else print('NO se escribe'); print(len(d))
