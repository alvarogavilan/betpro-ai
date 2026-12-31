"""Examen único (PROTOCOLO.md). Uso: examen.py <dir normales> <uni_x.pkl> <gfs.json> <dir beis> <salida.pkl>. Mismo cálculo que ../viento_uni/examen.py"""
import sys,json,glob,gzip,numpy as np,pandas as pd
E={x[0]:x for x in json.load(open('../viento_uni/estadios.json'))}; AZ=json.load(open('az_nuevos.json')); C=json.load(open(sys.argv[3])); V=pd.read_pickle(sys.argv[1]+'/x2.pkl'); km=lambda a,b,c,d:(((a-c)*110.5)**2+((b-d)*88)**2)**.5
assert not set(AZ)&set(V.hid.astype(str)); U=pd.read_pickle(sys.argv[2]); U['az']=[AZ.get(str(h),np.nan) if not n and str(h) in E and km(la,lo,*E[str(h)][5:7])<25 else np.nan for h,n,la,lo in zip(U.hid,U.neu.astype(bool),U.lat,U.lon)]; U=U[U.az.notna()].reset_index(drop=True)
Z=[np.load(f) for f in sorted(glob.glob(sys.argv[1]+'/n_*.npz'))]; R=np.concatenate([z['R'] for z in Z]); y,d,h=(np.concatenate([z[k] for z in Z]) for k in('y','dia','h')); ix={(round(float(a),2),round(float(b),2)):i for i,(a,b) in enumerate(zip(Z[0]['lat'],Z[0]['lon']))}; W=[]
for r in U.itertuples():
    g=C.get(r.id); k=ix.get((round(r.lat,2),round(r.lon,2)))
    if g is None or k is None: W.append((np.nan,)*3); continue
    t=r.t; H=t.hour+24*(t.hour<9.5); dia=(t-pd.Timedelta(hours=8)).dayofyear; m=(abs(d-dia)<=12)&(y!=t.year)&(h==(19 if H<21 else 23)); n=np.nanmean(R[m][:,:,k],axis=0); W.append((g[1]-n[1],g[2]-n[2],(g[0]-n[0])*1.8))
U[['wu','wv','dt']]=W; X=U[U.wu.notna()&U.ap.notna()].copy().reset_index(drop=True); X['dd']=(X.t-pd.Timedelta(hours=8)).dt.date; OP={}
dv=lambda az:X.wu*np.sin(np.radians(az))+X.wv*np.cos(np.radians(az)); X['dv']=dv(X.az); X['I']=3*X.dv+.33*X.dt
for a in range(2024,2027):
    for l in gzip.open(f'{sys.argv[4]}/beisuni__{a}.jsonl.gz','rt'):
        g=json.loads(l)
        for o in g['od']: f=lambda s:((o.get('op') or {}).get(s) or {}).get('decimal'); OP.setdefault('u'+str(g['id']),{})[o['c']]=(f('under'),f('over'))
def liq(D,mas,p=0,q=1.87): z=(D.pts-D.ap+p)*(1 if mas else -1); return pd.Series(np.where(z>0,np.asarray(q)-1,np.where(z<0,-1.,0)),D.index)
def tx(D,mas,p=0,q=1.87):
    u=liq(D,mas,p,q)[D.pts.notna()]; n=len(u)
    if n<5: return f'n {n}'
    g=u.groupby(D.dd.astype(str)).agg(['sum','count']); r=u.mean(); return f'n {n:4d} ac {(u>0).sum()/max((u!=0).sum(),1)*100:4.1f}% ROI {r*100:+5.1f}% z {r*n/np.sqrt(((g["sum"]-r*g["count"])**2).sum()):+.2f}'
X.to_pickle(sys.argv[5]); print('campos',X.hid.nunique(),'partidos',len(X),X.y.value_counts().to_dict(),'· desv. viento raro',round(X.dv.std(),1)); e=(X.pts-X.ap).clip(-12,12); [print(f'carreras − línea por unidad de {c}: {np.polyfit(X[c],e,1)[0]:+.3f} (z {np.corrcoef(X[c],e)[0,1]*len(X)**.5:+.2f})') for c in('dv','dt','I')]; print('todos: Más',tx(X,True),'| Menos',tx(X,False))
MA={'123','146','136','110','102','147','274','447','185','140','119','187','90','197'}; rg=np.random.default_rng(7); PA=X.groupby('hid').az.first()
for nom,mas,f,fv in(('V4 viento ≤ −10 → Menos',False,lambda a:dv(a)<=-10,V.dv<=-10),('V1 índice ≥ 29,7 → Más',True,lambda a:3*dv(a)+.33*X.dt>=29.7,V.I>=29.7)):
    k=f(X.az); D=X[k]; T=pd.concat([V[fv],D]); q=pd.Series([OP.get(i,{}).get(c,(None,None))[1 if mas else 0] for i,c in zip(D.id,D.casa)],D.index,dtype=float); q=q.where((q>1.5)&(q<2.6)); b=q.notna()
    print(f'\n{nom}\n CAMPOS NUEVOS {tx(D,mas)}\n total con los 71 de antes {tx(T,mas)} | años del total',{int(a):tx(z,mas) for a,z in T.groupby('y')},'\n nuevos por años',{int(a):tx(z,mas) for a,z in D.groupby('y')}); print(' cuota real de apertura',tx(D[b],mas,0,q[b]),'media',round(q.mean(),3),'| 1,87 donde falte',tx(D,mas,0,q.fillna(1.87))); print(' una carrera peor',tx(D,mas,-1 if mas else 1),'| línea final',tx(D.assign(ap=D.cl.fillna(D.to)),mas))
    print(' girado',{a:tx(X[f(X.az+a)],mas) for a in(90,-90,180)}); u=liq(X,mas); s=[]
    for _ in range(1000): kk=f(X.hid.map(dict(zip(PA.index,rg.permutation(PA.values))))); s.append(u[kk].mean())
    print(' orientaciones barajadas: media',round(np.mean(s)*100,1),'% · igualan o superan',round(np.mean(np.array(s)>=u[k].mean())*100,1),'%'); g=u[k].groupby(X.dd[k]).sum().sort_values(); c=u[k].groupby(X.hid[k]).sum().sort_values(); print(' sin 3 mejores días',tx(D[~D.dd.isin(g.index[-3:])],mas),'| sin 3 mejores campos',tx(D[~D.hid.isin(c.index[-3:])],mas),'| solo emparejados por nombre',tx(D[~D.hid.astype(str).isin(MA)],mas),'| campos',len(c),'en verde',(c>0).sum())
