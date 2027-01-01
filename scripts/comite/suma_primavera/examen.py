import json,numpy as np,pandas as pd
P='/home/user/ag_datos/prim/'; D=pd.read_pickle(P+'tabla.pkl'); G=json.load(open(P+'gfs.json')); O=json.load(open('../primavera_campos/orientaciones.json')); dif=lambda a,b:abs((a-b+180)%360-180); az={}
for k,o in O.items():
    if o['osm'] is not None and o['etiqueta'] is not None and dif(o['osm'],o['etiqueta'])<=30: az[k]=o['osm']
    elif o['deducida'] is not None: az[k]=o['deducida']
g=json.load(open('/home/user/ag_datos/trara/gfs.json')); W=[g.get('p'+str(i),[np.nan]*3) for i in D.id]; D[['T','U','V']]=W; a=D.sede.astype(str).map(az).astype(float); D['w']=D.U*np.sin(np.radians(a))+D.V*np.cos(np.radians(a))
D=D[D.w.notna()&D.uM.notna()&(D.y>2020)].reset_index(drop=True); D['d']=(D.t-pd.Timedelta(hours=8)).dt.dayofyear; D['dia']=(D.t-pd.Timedelta(hours=8)).dt.strftime('%Y-%m-%d'); print('comprobación con el viento de antes: corr',D[['U','u']].corr().iloc[0,1].round(3))
dw=[];dt=[]
for r in D.itertuples():
    h=D[(D.sede==r.sede)&(D.y!=r.y)&((D.d-r.d).abs()<=12)]; ok=len(h)>=8; dw.append(r.w-h.w.mean() if ok else np.nan); dt.append(r.T-h['T'].mean() if ok else np.nan)
D['dw']=dw; D['dt']=dt; D['S']=D.dw/10+D['dt']/7.8; D=D[D.S.notna()]
def r(d,c='uM'):
    if len(d)<5: return f'n {len(d)}'
    x=d[c]; m=x.mean(); s=(x-m).groupby(d.dia).sum(); return f'n {len(d)} ROI {100*m:+.1f}% z {m*len(d)/np.sqrt((s**2).sum()):.2f} acierta {100*(x>0).sum()/max((x!=0).sum(),1):.0f}%'
D['peor']=np.where(D.gl+D.gv<D.to-.5,D.qu-1,np.where(D.gl+D.gv==D.to-.5,0,-1.)); Q=D[D.S<=-1]; print('partidos',len(D),'desv viento',D.dw.std().round(1),'temp',D['dt'].std().round(1)); print('REGLA',r(Q),'| 2021-23',r(Q[Q.y<=2023]),'| 2024-25',r(Q[Q.y>=2024]),'| media peor',r(Q,'peor')); print('control todo Menos',r(D),'| S ≥ 1 Menos',r(D[D.S>=1]),'| S ≥ 1 Más',r(D[D.S>=1],'uO')); print({int(y):r(v) for y,v in Q.groupby('y')})
