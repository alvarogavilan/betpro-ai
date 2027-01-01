"""Centro de cada liga, normales de temperatura (GFS, 02 UTC) por campo para 1-ene a 15-feb y pendiente línea/resultado en los 126 partidos ya vistos. Salida invierno.json"""
import json,urllib.request,time,sys,numpy as np,pandas as pd
from concurrent.futures import ThreadPoolExecutor
sys.argv=['x','inv']; src=open('gfs.py').read().split("t=time.time()\nwith")[0]
src=src.replace("F=sorted(F); R=","F=sorted({str(d.date()) for a in range(2022,2027) for d in pd.date_range(f'{a}-01-01',f'{a}-02-20',freq='3D')}); R="); exec(src)
with ThreadPoolExecutor(12) as e: list(e.map(una,[(i,0) for i in range(len(F))]))
dy=pd.to_datetime(F).dayofyear.values; R=R[:,0,0]; T=pd.read_pickle('d/T.pkl'); w=T[(T.m.str[:2]=='C5')&(T.liga!='Clásico Mundial')]
N={k[1]:dict(lat=V[k][0],lon=V[k][1],normal=[round(float(np.nanmean(R[np.abs(dy-d)<=12,i])),2) for d in range(1,47)]) for i,k in enumerate(K) if k[0]=='i'}
json.dump(dict(regla='P = -0.1448 - 0.4397*(linea - centro) + 0.5422*(C raros/5); P <= -1 -> Menos',centro={l:round(float(g.L.mean()),3) for l,g in w.groupby('liga')},dia0='01-01',campos=N),open('invierno.json','w'),ensure_ascii=False,indent=0); print('huecos',np.isnan(R).mean(),{l:round(float(g.L.mean()),2) for l,g in w.groupby('liga')})
