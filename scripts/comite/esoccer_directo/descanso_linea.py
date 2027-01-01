"""Lo mismo con la media que da la propia casa (diciembre de 2026): 2.ª parte = línea del partido − línea de la 1.ª."""
import numpy as np,pandas as pd
d=pd.read_pickle('/home/user/ag_datos/esoccer/d2.pkl'); d=d[d.mh.notna()&d.mf.notna()]; s=d.R-d.RH; e=d.mf-d.mh; r=s-e; x=d.RH-d.mh
print('n',len(d),'2.ª parte real',s.mean().round(3),'esperada',e.mean().round(3),'correlación 1.ª con 2.ª',np.corrcoef(x,r)[0,1].round(3),'var/media',((r**2).mean()/e.mean()).round(3))
f=np.where(d.dia<='2026-12-16',0,np.where(d.dia<='2026-12-23',1,2))
for lo,hi in ((-9,-2),(-2,-1),(-1,0),(0,1),(1,2),(2,3),(3,20)):
    w=(x>=lo)&(x<hi); print(f'1.ª parte {lo:+d}..{hi:+d}', ' | '.join(f'n {(w&(f==i)).sum()} {r[w&(f==i)].mean():+.2f} goles' for i in range(3)))
