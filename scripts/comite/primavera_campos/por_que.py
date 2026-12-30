"""¿Por qué salía +33,8 %? Mismos partidos y orientación con el tiempo guardado de Open-Meteo frente al GFS de la víspera. Uso: por_que.py <tabla.pkl> <primavera.jsonl.gz>"""
import sys,os,json,gzip,numpy as np,pandas as pd
A=os.path.dirname(os.path.abspath(__file__)); D=pd.read_pickle(sys.argv[1]); V=json.load(open(A+'/../hockey_beisbol/orientaciones_primavera.json')); W={}
for l in gzip.open(sys.argv[2],'rt'):
    r=json.loads(l)
    if r['q']!='p': W[(r['q'],round(r['lat'],2),round(r['lon'],2),r['temp'])]=({t:i for i,t in enumerate(r['time'])},r)
D['az']=D.sede.map({k:v['grados_hacia_centro'] for k,v in V.items()}); S=[]; F=[]
for r in D.itertuples():
    x=f=None
    for q in('prev','era5'):
        w=W.get((q,round(r.lat,2) if r.lat else 0,round(r.lon,2) if r.lon else 0,r.y)); t=r.t.strftime('%Y-%m-%dT%H:00')
        if w and t in w[0] and w[1]['wind_speed_10m'][w[0][t]] is not None: i=w[0][t]; x=w[1]['wind_speed_10m'][i]*np.cos(np.radians(w[1]['wind_direction_10m'][i]+180-r.az)); f=q; break
    S.append(np.nan if x is None else x); F.append(f)
D['om'],D['fu']=S,F; a=np.radians(D.az); D['gfs']=D.u*np.sin(a)+D.v*np.cos(a); D=D[D.uM.notna()]
def L(n,x): r=x.uM; z=r.mean()/(r.std()/len(r)**.5) if len(r)>2 else np.nan; print(f'{n:46s} n {len(r):4d}  ROI {r.mean()*100:+6.1f} %  z {z:+.2f}')
print('fuente',D.fu.value_counts(dropna=False).to_dict()); L('tiempo guardado ≤ −6 (todos los años)',D[D.om<=-6]); L('tiempo guardado, sin 2020',D[(D.om<=-6)&(D.y>2020)]); L('GFS víspera ≤ −6',D[D.gfs<=-6])
B=D[D.om.notna()&D.gfs.notna()]; print('correlación',round(B.om.corr(B.gfs),3)); L('los dos ≤ −6',B[(B.om<=-6)&(B.gfs<=-6)]); L('solo tiempo guardado',B[(B.om<=-6)&(B.gfs>-6)]); L('solo GFS víspera',B[(B.om>-6)&(B.gfs<=-6)])
