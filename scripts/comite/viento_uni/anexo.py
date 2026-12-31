"""Anexo de V2 y V4. Uso: anexo.py <x2.pkl> <dir beis> <dir normales> <gfs.json>"""
import sys,json,gzip,glob,numpy as np,pandas as pd
X=pd.read_pickle(sys.argv[1]).reset_index(drop=True); B=sys.argv[2]; C=json.load(open(sys.argv[4])); OP={}
for y in range(2024,2027):
    for l in gzip.open(f'{B}/beisuni__{y}.jsonl.gz','rt'):
        g=json.loads(l)
        for o in g['od']:
            v=((o.get('op') or {}).get('under') or {}).get('decimal'); w=((o.get('op') or {}).get('over') or {}).get('decimal')
            if v and 1.5<v<2.6: OP.setdefault('u'+str(g['id']),{})[o['c']]=(v,w)
X['q']=[OP.get(i,{}).get(c,(np.nan,0))[0] for i,c in zip(X.id,X.casa)]; q=X.q.fillna(1.87)
Z=[np.load(f) for f in sorted(glob.glob(sys.argv[3]+'/n_*.npz'))]; R=np.concatenate([z['R'] for z in Z]); y,d,h=(np.concatenate([z[k] for z in Z]) for k in('y','dia','h')); ix={(round(float(a),2),round(float(b),2)):i for i,(a,b) in enumerate(zip(Z[0]['lat'],Z[0]['lon']))}; W=[]
for r in X.itertuples():
    k=ix[(round(r.lat,2),round(r.lon,2))]; t=r.t; H=t.hour+24*(t.hour<9.5); dia=(t-pd.Timedelta(hours=8)).dayofyear; m=(abs(d-dia)<=12)&(y!=t.year)&(h==(19 if H<21 else 23)); n=np.nanmean(R[m][:,:,k],axis=0); g=C[r.id]; W.append((g[1]-n[1],g[2]-n[2]))
W=np.array(W); dv=lambda az:W[:,0]*np.sin(np.radians(az))+W[:,1]*np.cos(np.radians(az)); print("diferencia máxima al rehacer el viento",np.abs(dv(X.az)-X.dv).max()); assert np.abs(dv(X.az)-X.dv).max()<.01
liq=lambda l,q=q:np.where(X.pts<l,q-1,np.where(X.pts>l,-1.,0)); u=liq(X.ap); fr=(X.dt<=-14.04).values; reg=X.lat.div(5).round().astype(str)+X.lon.div(8).round().astype(str)
def tx(k,u=u,g=None):
    k=np.asarray(k); v=pd.Series(u[k]); G=(X.dd.astype(str) if g is None else g)[k].values; a=v.groupby(G).agg(['sum','count']); r=v.mean(); return f'n {len(v):4d} ac {(v>0).sum()/max((v!=0).sum(),1)*100:4.1f}% ROI {r*100:+5.1f}% z {r*len(v)/np.sqrt(((a["sum"]-r*a["count"])**2).sum()):+.2f}'
I=lambda az:3*dv(az)+.33*X.dt.values; rg=np.random.default_rng(5); PA=X.groupby('hid').az.first()
for nom,f in(('V4 viento ≤ −10',lambda az:dv(az)<=-10),('V2 índice ≤ −29,7',lambda az:I(az)<=-29.7)):
    k=np.asarray(f(X.az)); print('\n==',nom,'| 0.',tx(k)); kq=k&X.q.notna().values; print('1. cuota real de apertura',tx(kq),'media',round(X.q[kq].mean(),3),'| casas',X.casa[k].value_counts().head(5).to_dict()); print('2. por día y región',tx(k,g=X.dd.astype(str)+reg))
    print('3. girado',{a:tx(np.asarray(f(X.az+a))) for a in(90,-90,180)}); s=[]
    for _ in range(500): p=dict(zip(PA.index,rg.permutation(PA.values))); kk=np.asarray(f(X.hid.map(p).values)); s.append(u[kk].mean())
    print('   barajando orientaciones: media',round(np.mean(s)*100,1),'% · iguala o supera al real',round(np.mean(np.array(s)>=u[k].mean())*100,2),'%'); g=pd.Series(u[k]).groupby(X.dd[k].values).sum().sort_values(); c=pd.Series(u[k]).groupby(X.hid[k].values).sum().sort_values()
    print('4. sin 5 mejores días',tx(k&~X.dd.isin(g.index[-5:]).values),'| sin 3 mejores campos',tx(k&~X.hid.isin(c.index[-3:]).values),'| campos',len(c),'en verde',(c>0).sum(),'| días',len(g),'verdes',(g>0).sum(),'rojos',(g<0).sum()); m=X.groupby([X.y,X.d.str[5:7]]).ngroup().values; s=[]
    for _ in range(3000): s.append(sum(u[rg.choice(np.where(m==i)[0],n,replace=False)].sum() for i,n in zip(*np.unique(m[k],return_counts=True)))/k.sum())
    print('5. azar mismo mes: media',round(np.mean(s)*100,1),'% · supera',round(np.mean(np.array(s)>=u[k].mean())*100,3),'%'); print('6. media carrera peor',tx(k,liq(X.ap-.5)),'| una',tx(k,liq(X.ap-1)),'| línea final',tx(k,liq(X.cl.fillna(X.to))),'| se mueve',round((X.cl-X.ap)[k].mean(),2),'n con cierre',X.cl[k].notna().sum())
    print('7. sin frío raro',tx(k&~fr),'| solapan',(k&fr).sum(),'| frío raro en estos campos',tx(fr)); print('8. vecinos',{a:tx(dv(X.az)<=-a) if nom[1]=='4' else tx(I(X.az)<=-3*a) for a in(6,7,8,9,11,12,14)})
    print('escalera',{p:round((X.pts<X.ap+p)[k].sum()/(X.pts!=X.ap+p)[k].sum()*100,1) for p in(0,1,2,3,4)},'| por mes',{a:tx(k&(X.d.str[5:7]==a).values) for a in sorted(X.d.str[5:7].unique()) if (k&(X.d.str[5:7]==a).values).sum()>9}); print('viento absoluto en contra (dato)',np.round(X.fu[k].describe()[['mean','25%','75%']].values,1),'· por temporada',X.y[k].value_counts().to_dict())
