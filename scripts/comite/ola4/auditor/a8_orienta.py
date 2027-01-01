"""Auditor · qué orientación explica mejor las CARRERAS (2015-26, sin dinero, viento medido ERA5) en los campos dudosos; y comprobación de signo con la etiqueta"""
import gzip,json,numpy as np,pandas as pd
M=[];W={}
for l in gzip.open('/home/user/ag_datos/prim/hockeybeis__primavera.jsonl.gz','rt'):
    r=json.loads(l); M.append(r) if r['q']=='p' else None
def mete(r):
    if r['q'] not in('era5','prev'): return
    W.setdefault((r['lat'],r['lon'],r['temp']),{})[r['q']]=r
for f in('primavera','viento'):
    for l in gzip.open(f'/home/user/ag_datos/prim/hockeybeis__{f}.jsonl.gz','rt'):
        r=json.loads(l)
        if r['q']=='p': continue
        if r['q']=='v': r['q']='era5'
        mete(r)
print('series de viento',len(W)); X=[];cache={}
for m in M:
    if not m['lat'] or m['rl'] is None or m['temp'] in(): continue
    k=(round(m['lat'],2),round(m['lon'],2),m['temp']); q=W.get(k)
    if not q: continue
    q=q.get('era5') or q.get('prev'); ix=cache.setdefault(k,{t:i for i,t in enumerate(q['time'])}); i=ix.get(pd.Timestamp(m['hora']).round('h').strftime('%Y-%m-%dT%H:00'))
    if i is None or q['wind_speed_10m'][i] is None: continue
    v,d=q['wind_speed_10m'][i],np.radians(q['wind_direction_10m'][i]+180); X.append(dict(sede=str(m['sede']),y=m['temp'],tot=m['rl']+m['rv'],u=v*np.sin(d),v=v*np.cos(d),n9=sum(x is not None for x in m['ea'])>=9,lab=m['viento']))
X=pd.DataFrame(X); X=X[X.n9]; X['e']=X.tot-X.groupby(['sede','y']).tot.transform('mean'); print('partidos',len(X),X.groupby('y').size().to_dict())
P=json.load(open('/home/user/betpro-ai/radar-betfair/src/beisbol-primavera.json'))['campos']; A=np.arange(0,360,10)
def pend(q,az):
    w=q.u*np.sin(np.radians(az))+q.v*np.cos(np.radians(az)); w=w-w.groupby(q.y).transform('mean'); b=(w*q.e).sum()/(w**2).sum(); s=(q.e-b*w).std()/np.sqrt((w**2).sum()); return b,b/s
AC={'4309':40,'2532':48,'4629':30}; R={k:0. for k in('motor','mía')}; 
for k,c in P.items():
    q=X[X.sede==k]
    if len(q)<40: print(k,c[0],len(q)); continue
    f=[pend(q,a)[1] for a in A]; b0=pend(q,c[3]); t=f"{k} {c[0][:26]:26s} n {len(q)} motor {c[3]:5.1f}° carreras/mph {b0[0]:+.3f} z {b0[1]:+.2f}"
    if k in AC: b1=pend(q,AC[k]); t+=f" | plano {AC[k]}° {b1[0]:+.3f} z {b1[1]:+.2f}"
    print(t,f"| mejor ángulo por carreras {A[int(np.argmax(f))]}° (z {max(f):.1f})")
Q=X[X.sede.isin(AC)]; 
for n,mp in(('motor',{k:P[k][3] for k in AC}),('plano',AC)):
    a=np.radians(Q.sede.map(mp).astype(float)); w=Q.u*np.sin(a)+Q.v*np.cos(a); w-=w.groupby([Q.sede,Q.y]).transform('mean'); b=(w*Q.e).sum()/(w**2).sum(); s=(Q.e-b*w).std()/np.sqrt((w**2).sum()); print('los tres juntos',n,f'{b:+.3f} ± {s:.3f} z {b/s:.2f}')
T=X[X.sede.isin(P)&~X.sede.isin(AC)]; a=np.radians(T.sede.map({k:v[3] for k,v in P.items()}).astype(float)); w=T.u*np.sin(a)+T.v*np.cos(a); w0=w-w.groupby([T.sede,T.y]).transform('mean'); b=(w0*T.e).sum()/(w0**2).sum(); s=(T.e-b*w0).std()/np.sqrt((w0**2).sum()); print('resto de campos',f'{b:+.3f} ± {s:.3f} z {b/s:.2f}')
T=T.assign(w=w,s=np.where(T.lab.fillna('').str.contains('Out To'),1,np.where(T.lab.fillna('').str.contains('In From'),-1,0))); print('signo: viento hacia fuera medio cuando la etiqueta dice fuera/dentro',T.groupby('s').w.agg(['mean','size']).round(2).to_dict())
