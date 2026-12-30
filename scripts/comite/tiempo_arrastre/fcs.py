"""Prueba A. Uso: fcs.py <cfb/base.pkl> <dir fcs_*.json.gz>"""
import sys,glob,gzip,json,numpy as np,pandas as pd
C=pd.read_pickle(sys.argv[1]); W={}
for f in glob.glob(sys.argv[2]+'/fcs_*.json.gz'): W.update(json.load(gzip.open(f,'rt')))
C['id']=C.gid.astype(str); C['fcs']=C.id.isin(W); om=lambda i,k:(((W.get(i) or {}).get('om')) or {}).get(k)
C['V']=np.where(C.fcs,[om(i,'wind_speed_10m') for i in C.id],np.where(C.temp>=2022,C.v,np.nan)).astype(float)*1.609
C=C[C.temp.ge(2021)&(C.cub!=True)&C.V.notna()&C.sid.notna()].drop_duplicates('id').reset_index(drop=True); t=C.t.dt.tz_localize(None); C['dy']=t.dt.dayofyear; n=np.full(len(C),np.nan)
for ix in C.groupby('sid').indices.values():
    y,d,v=C.temp.values[ix],C.dy.values[ix],C.V.values[ix]
    for a,i in enumerate(ix):
        m=(y!=y[a])&(np.minimum(abs(d-d[a]),365-abs(d-d[a]))<=20)
        if m.sum()>=5: n[i]=v[m].mean()
C['dV']=C.V-n; C=C[C.tot.notna()&C.dV.notna()]; g=C.tot-C.pts; gan=lambda g,q:np.where(g>0,q,np.where(g<0,-1.,0.)); C['uU'],C['uO']=gan(g,.909),gan(-g,.909); C['u5']=gan(g-.5,.909)
q=C.dqu.where(C.dqu.between(1.7,2.2)); C['ur']=np.where(C.dtot.notna()&q.notna(),gan(C.dtot-C.pts,q-1),np.nan); C['dia']=(C.t-pd.Timedelta(hours=9)).dt.date
f=lambda u:(lambda u:f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):5.1f}% {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}')(u.dropna())
C[['id','fcs','dV','V','uU','uO','u5','ur','temp','t','lat','lon','tot','pts','dqu','dtot','dia']].to_pickle(sys.argv[1].replace('base.pkl','raro.pkl'))
for nom,d in(('FCS (nuevo)',C[C.fcs]),('FBS 2022-26 (misma fuente)',C[~C.fcs])):
    s=d[d.dV>=10]; print(f'\n== {nom}: {len(d)} partidos; base Menos {f(d.uU)}'); print('REGLA +10 →',f(s.uU),'| medio punto peor',f(s.u5),'| cuota real',f(s.ur)); print('por año',{int(y):f(x.uU) for y,x in s.groupby('temp')})
    for c in(5,8,12,15): print(f'  vecino +{c}',f(d[d.dV>=c].uU))
    ds=s.groupby('dia').uU.sum(); print('  z por día',round(ds.sum()/np.sqrt((ds**2).sum()),2),'| viento medio',round(s.V.mean(),1),'km/h | puntos − línea',round((s.pts-s.tot).mean(),2))
s=C[C.dV>=10]; print('\nJUNTO FBS+FCS',f(s.uU))
