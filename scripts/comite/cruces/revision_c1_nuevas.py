import pandas as pd,numpy as np,json,glob
D=pd.read_pickle('/home/user/ag_datos/cruces/c_kalshi.pkl'); print(D.shape,[c for c in D.columns if c in('z','mas','pj','pm','trio','temp','fecha','linea','L2','total')])
def e(u): u=pd.Series(u).dropna(); return f'n {len(u)}, {100*(u>0).mean():.1f} %, ROI {100*u.mean():+.1f} %, z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>2 else f'n {len(u)}'
a2=(D.trio>=1.79)&(D.pm>=1.54)
S=None
for f in glob.glob('/home/user/ag_datos/cruces/*.pkl'):
    try: x=pd.read_pickle(f)
    except Exception: continue
    if hasattr(x,'columns') and {'pj','z','pm','trio','temp'}<=set(x.columns) and x.temp.dtype!=object and len(x)>5000: S=x; print('SBR',f,len(x))
for c in (2.24,2.42,2.65,3.0):
    m=D.pj>=c; print(f'corte {c}: Kalshi todas {e(D.mas[m])} | nuevas {e(D.mas[m&~a2])} | por temporada nuevas',{t:e(D.mas[m&~a2&(D.temp==t)]) for t in('2025-26','2026-27')})
    if S is not None:
        s=(S.pj>=c)&~((S.trio>=1.79)&(S.pm>=1.54))
        for n,q in (('elegir 2015-17',S.temp.between(2015,2017)),('ciego 2018+',S.temp>=2018)): z=S.z[s&q]; print('     SBR nuevas',n,e(np.where(z>0,1/1.1,np.where(z<0,-1,0))),'| ½ peor',e(np.where(z>.5,1/1.1,np.where(z<.5,-1,0))))
print('activa A2: Kalshi',e(D.mas[a2]),{t:e(D.mas[a2&(D.temp==t)]) for t in('2025-26','2026-27')})
