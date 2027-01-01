import re,sys
src=open('/home/user/ag_datos/ola5/mesa/prog/a_vivo.py').read()
# reutiliza carga y compra; sustituye el bucle de señales
ini=src.index('for r in R:\n    T=r'); g={'__name__':'x'}; sys.argv=['x',sys.argv[1] if len(sys.argv)>1 else '10']; exec(src[:ini],g)
stf=src[src.index('def st(x)'):src.index("if __name__")]; exec('import pandas as pd,numpy as np\n'+stf,g)
import numpy as np
B=g['B'];R=g['R'];q_=g['q_'];compra=g['compra'];C1,C2=g['C1'],g['C2']
for r in R:
    T=r['t']
    if len(T)<5: continue
    q=q_(r); m=(T-r['ini'])/60; ep=0 if r['ini']<C1 else 1 if r['ini']<C2 else 2; v=np.where((m>=2)&(T<r['fin']))[0]
    for l in (0,1):
        z=q if l==0 else 1-q
        for M in (.8,.85,.9):
            mx=0; 
            for i in v:
                mx=max(mx,z[i])
                if mx>=.96: break
                if m[i]>=6 and mx>=M and mx-z[i]>=.10 and .58<=z[i]<=.80:
                    j=np.searchsorted(T,T[i]+60,'right')-1
                    if .58<=z[j]<=.80:
                        for s,n in ((l,'líder'),(1-l,'rival')):
                            p=compra(r,T[i]+60,s)
                            if p is not None: B[f'D máx>={M} {n}'].append((ep,int(r['ini']//86400),p,r['y'] if s==0 else 1-r['y'],'',r['ev']))
                    break
for v,x in sorted(B.items()):
    e=[g['st']([z for z in x if z[0]==i]) for i in (0,1)]; print(v,' | '.join(f'n {a[0]} ROI {a[1]:+.1f} z {a[2]:+.2f} paga {a[3]:.3f} gana {a[4]:.3f}' for a in e))
