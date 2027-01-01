"""Examen del HECHO, congelado el 1/01/2027. Uso: bajar virtuales-registro, pasar base.py y senales.py (crea d2.pkl) y ejecutar. Sin cuota del empate no aprueba apuestas.
Regla: Battle 8 min, desde 2/01/2027, índice medio de la pareja >= 1,379 (indice_congelado_20270101.json). Se mira UNA vez, al llegar a 600 partidos.
Se cumple si empate real >= 25 % y límite inferior (95 % una cola, por día) > 22 %. Aparte, total par: se cumple si límite inferior > 52,6 %.
Con cuota anotada (archivo opcional cuotas.csv: t,h,a,cuota_empate,cuota_par tomada ANTES del saque): aprueba si n>=600, ROI>=5 % y z por día>=2,5."""
import json,numpy as np,pandas as pd
D='/home/user/ag_datos/ola5/esoccer/';ix=json.load(open(D+'indice_congelado_20270101.json'))['indice'];d=pd.read_pickle('/home/user/ag_datos/esoccer/d2.pkl')
q=d[(d.src=='esportsbattle')&(d.dur==8)&(d.dia>='2027-01-02')].copy();q['i']=(q.h.str.lower().map(ix)+q.a.str.lower().map(ix))/2;q=q[q.i>=1.379]
if len(q)<600: print('faltan partidos:',len(q),'de 600');raise SystemExit
def li(v,dia): m=v.mean();return m,m-1.645*np.sqrt((pd.Series(v.values-m,index=dia.values).groupby(level=0).sum()**2).sum())/len(v)
g=q[q.GH.notna()];print('empate',li((g.GH==g.GA)*1.,g.dia),len(g));print('par',li((q.R%2==0)*1.,q.dia),len(q))
