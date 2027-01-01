import json,glob,gzip,sys,numpy as np,pandas as pd
from comun import *
A='/home/user/ag_datos/'; X=pd.read_pickle('e1.pkl'); X=X[X.az.notna()&X.ap.notna()&X.pts.notna()].reset_index(drop=True); C=json.load(open(A+'trara/gfs.json'))
Z=[np.load(f) for f in sorted(glob.glob(A+'vuni/n_*.npz'))]; R=np.concatenate([z['R'] for z in Z]); y,d,h=(np.concatenate([z[k] for z in Z]) for k in('y','dia','h')); la,lo=Z[0]['lat'],Z[0]['lon']; W=[]
for r in X.itertuples():
    g=C.get(r.id); s=np.hypot((la-r.lat)*110.5,(lo-r.lon)*111.3*np.cos(np.radians(r.lat))); k=int(s.argmin())
    if g is None or s[k]>25: W.append((np.nan,)*4); continue
    t=r.t; H=t.hour+24*(t.hour<9.5); dia=(t-pd.Timedelta(hours=8)).dayofyear; m=(abs(d-dia)<=12)&(y!=t.year)&(h==(19 if H<21 else 23))
    if not m.any(): W.append((np.nan,)*4); continue
    n=np.nanmean(R[m][:,:,k],axis=0); W.append((g[1]-n[1],g[2]-n[2],g[0]-n[0],s[k]))
X[['wu','wv','dtc','kmn']]=W; print('con previsión y normal',X.wu.notna().sum(),'de',len(X),X[X.wu.isna()].groupby('sn').size().sort_values(ascending=False).head(8).to_dict()); X=X[X.wu.notna()].copy()
a=np.radians(X.az); X['dv']=X.wu*np.sin(a)+X.wv*np.cos(a); X['S']=X.dv/10+X.dtc/7.8; X['dd']=(X.t-pd.Timedelta(hours=8)).dt.date; OP={}
for an in range(2023,2027):
    for l in gzip.open(f'{A}beis/beisuni__{an}.jsonl.gz','rt'):
        g=json.loads(l)
        for o in g['od']: OP.setdefault('u'+str(g['id']),{})[o['c']]=((o.get('op') or {}).get('under') or {}).get('decimal')
q=pd.Series([OP.get(i,{}).get(c) for i,c in zip(X.id,X.casa)],X.index,dtype=float); X['qr']=q.where((q>1.5)&(q<2.6)); X['q']=X.qr.fillna(1.87); X['u']=liq(X.pts,X.ap,0,X.q); X['raro']=X.x<=-7.8
k=(X.dv<=-10)|(X.S<=-1); print('todos los de estas sedes, Menos',tx(X.u,X.dd),'| señal total',k.sum()); E=X[k&~X.raro]
print('E1 EXAMEN (sin los de RARO)',tx(E.u,E.dd),'| media carrera peor',tx(liq(E.pts,E.ap,0,E.q,.5),E.dd),'| cuota real',E.qr.notna().sum(),round(E.qr.mean(),3)); print(' con RARO',tx(X[k].u,X[k].dd),'| contra',tx(E[E.dv<=-10].u,E[E.dv<=-10].dd),'| solo suma',tx(E[E.dv>-10].u,E[E.dv>-10].dd))
for c in('y','o_tipo','casa'): print(' ',c,{a:tx(g.u,g.dd) for a,g in E.groupby(c)})
print(' por mes de 2024-25',E[E.y.isin([2024,2025])].groupby(E.t.dt.month).size().to_dict()); print(E[['d','hn','an','sn','ap','pts','dv','dtc','q','u']].round(2).to_string()); X.to_pickle('e1_r.pkl')
print('pendiente carreras−línea por mph raro hacia fuera',np.polyfit(X.dv,(X.pts-X.ap).clip(-12,12),1)[0].round(3),'(universitario activo ~ +0,13) n',len(X))
