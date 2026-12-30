"""Descriptivo (no decide): escalera y «las dos previsiones» frente a «solo una» con GEFS. Uso: escalera.py <dir gefs>"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import numpy as np,pandas as pd; import examen as X
N=X.N.dropna(subset=['f1','f2']); a,b=N.f2>=10,N.f1>=10
for n,k in(('las dos ≥10',a&b),('solo la de −2',a&~b),('solo la de −1',b&~a),('ninguna',~a&~b)):
    x=N[k]; print(f'\n{n}: puntos − cierre {(x.pts-x.ci).mean():+.2f} · viento medido ≥10 en {(x.wind>=10).mean():.0%}')
    for p,q in((5,1.48),(3,1.60),(0,1.87)):
        y=x.assign(l=x.ci+p); z=x[x.me.notna()].assign(l=x.me+p); print(f'   +{p} a {q}: cierre {X.tx(X.u(y,"l",q))} | hasta 2012 {X.tx(X.u(y[y.y<=2012],"l",q))} | 2013-19 {X.tx(X.u(y[y.y>2012],"l",q))} | línea media {X.tx(X.u(z,"l",q))}')
