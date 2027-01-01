"""Totales por jugador (cuota real) y líneas que se contradicen. Mismas fases."""
import numpy as np,pandas as pd
D='/home/user/ag_datos/esoccer/'; d=pd.read_pickle(D+'d2.pkl'); X=pd.read_pickle(D+'X.pkl'); F=[]
for i,(cd,gh,ga,dia,s) in enumerate(zip(d.cd,d.GH,d.GA,d.dia,d.src)):
    if gh!=gh: continue
    for q in cd or []:
        g=gh if q[1]==1 else ga; w=(g>q[3]) if q[2]==0 else (g<q[3]); F.append((i,dia,s,q[2],q[3],q[4],q[4]-1 if w else -1))
f=pd.DataFrame(F,columns='i dia s lado L c g'.split()); f['fase']=np.where(f.dia<='2026-12-16',0,np.where(f.dia<='2026-12-23',1,2))
for c in ('mod','h2h','equipos','desig','linea'): f[c]=X[c].values[f.i]
print(f.groupby(['lado','fase']).g.agg(['size','mean']).round(3).unstack().to_string())
def z(g): 
    m=g.g.mean(); s=(g.g-m).groupby(g.dia).sum(); return f'n {len(g)} {100*m:+.1f}% z {g.g.sum()/np.sqrt((s**2).sum()):.2f}'
f['cb']=pd.cut(f.c,[1,1.3,1.5,1.7,1.9,2.2,3,20]); 
for (l,c),g in f.groupby(['lado','cb'],observed=True): print('mas' if l==0 else 'menos',c,' | '.join(z(x) for _,x in g.groupby('fase') if len(x)>5))
for c in ('mod','h2h','equipos'):
    for l in (0,1):
        for q in (.05,.95):
            v=f[f.fase==0][c].quantile(q); g=f[(f.lado==l)&((f[c]<=v) if q<.5 else (f[c]>=v))]; print(c,q,'mas' if l==0 else 'menos',' | '.join(z(x) for _,x in g.groupby('fase') if len(x)>5))
