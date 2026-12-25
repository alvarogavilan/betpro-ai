"""NFL: teasers de 6 puntos con viento (medido, estadio abierto). Protocolo escrito antes de mirar (25/12/2026).
Una pata de teaser de 2 a 1,83 (−120) necesita acertar el 73,9 %; a 1,91, 72,4 %; a 1,80, 74,5 %. Patas: Menos +6, Más −6, no favorito +6, favorito −6, Wong (cruza el 3 y el 7).
Viento: <10, ≥10, ≥12, ≥15 mph. ENTRENO 1999-2012 · ELEGIR 2013-20 · CIEGO 2021-26. Pasa si z>1 en los dos primeros a 1,83; en CIEGO se pide z>1,65. Uso: python3 teaser.py games.csv"""
import sys,numpy as np,pandas as pd
g=pd.read_csv(sys.argv[1]); g=g.dropna(subset=['result','total','spread_line','total_line']); g=g[g.roof.isin(['outdoors','open'])].copy(); g['w']=pd.to_numeric(g.wind,errors='coerce'); g=g.dropna(subset=['w'])
g['per']=np.where(g.season<=2012,'ENTRENO',np.where(g.season<=2020,'ELEGIR','CIEGO'))
s=g.spread_line; r=g.result; home=s>0          # spread_line>0: favorito el local
md=np.where(home,s-r,r-s)                       # margen del no favorito respecto a la línea
fav=s.abs(); pat={'Menos +6':g.total_line+6-g.total,'Más −6':g.total-(g.total_line-6),'No favorito +6':md+6,'Favorito −6':-md+6}
pat['Wong no favorito +1,5 a +2,5']=pd.Series(np.where(fav.between(1.5,2.5),md+6,np.nan),index=g.index); pat['Wong favorito −7,5 a −8,5']=pd.Series(np.where(fav.between(7.5,8.5),-md+6,np.nan),index=g.index)
def st(x,D):
    x=pd.Series(np.asarray(x,float)).dropna(); x=x[x!=0]; p=(x>0).mean(); q=D**-.5; return len(x),100*p,100*(D*p*p-1),(p-q)/(q*(1-q)/len(x))**.5 if len(x) else 0
for D in(1.91,1.83,1.80):
    print(f'\n### teaser de 2 patas a {D} (equilibrio {100*D**-.5:.1f} %)' ); ap=[]
    for nom,x in pat.items():
        for lo,hi in((0,10),(10,99),(12,99),(15,99)):
            x_=pd.Series(np.asarray(x,float),index=g.index); R=[st(x_[(g.per==p)&(g.w>=lo)&(g.w<hi)],D) for p in('ENTRENO','ELEGIR','CIEGO')]; ok=R[0][3]>1 and R[1][3]>1; ap.append(ok)
            print(f"  {'✔' if ok else ' '} {nom:30} viento {lo:2}-{hi:2}: "+' · '.join(f'{p} {a[1]:.1f}% n{a[0]:4} ROI {a[2]:+5.1f}% z {a[3]:+.2f}' for p,a in zip(('ENT','ELE','CIE'),R)))
    print('  pasan entreno y elegir:',sum(ap),'de',len(ap))
u=(g.w>=10); a=(pat['Menos +6']>0); b=pd.Series(md+6>0,index=g.index); print('\nMismo partido, viento ≥10: Menos +6 y no favorito +6 a la vez (si la casa lo dejara):',{p:f'{100*(a&b)[u&(g.per==p)].mean():.1f}% (n {int((u&(g.per==p)).sum())}; independientes {100*a[u&(g.per==p)].mean()*b[u&(g.per==p)].mean():.1f}%)' for p in('ENTRENO','ELEGIR','CIEGO')},'· equilibrio a 1,83: 54.6%')
