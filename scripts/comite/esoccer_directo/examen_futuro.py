"""Examen de la única pista viva, congelada el 1/01/2027: pareja irregular (sdf ≥ 0,97) y un jugador con 7 o más partidos en las 2 h anteriores (cansa ≥ 7) → Más goles del partido.
Solo cuenta partidos desde el 2/01/2027. Aprueba: n ≥ 600, ROI ≥ 5 % y z por día ≥ 2,5. En diciembre: +7,2 %, +4,6 % y +4,5 % (z 1,44 en el ciego).
Uso: base.py y senales.py con los datos nuevos de la rama virtuales-registro, y después este."""
import numpy as np,pandas as pd
D='/home/user/ag_datos/esoccer/'; d=pd.read_pickle(D+'d2.pkl'); X=pd.read_pickle(D+'X.pkl'); w=(X.sdf>=.97)&(X.cansa>=7)&(d.dia>='2027-01-02')&d.mf.notna()
q=d[w]; g=np.where(q.R>q.L,q.o-1,np.where(q.R==q.L,0,-1.))
if len(q)>20: m=g.mean(); print('n',len(q),'ROI %.1f%%'%(100*m),'z %.2f'%(g.sum()/np.sqrt((pd.Series(g-m).groupby(q.dia.values).sum()**2).sum())))
else: print('pocos partidos todavía:',len(q))
