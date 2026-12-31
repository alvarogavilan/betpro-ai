"""Conveniencia en ENTRENO (2012-18) y ELEGIR (2019-22). No toca CIEGO."""
import sys,numpy as np,pandas as pd; sys.path.insert(0,'.')
from comun import *
B=pd.read_pickle(D+'B.pkl'); B=B[B.valida]; e=B.season<=2018; n=0; CC=[c for c in B.columns if c[0]=='C']
def par(k,B=B):
    a=B[k]; return ' | '.join(tx(a[a.season.between(*s)]) for s in((2012,2018),(2019,2022)))
gc=lambda a: f'{a.ok.sum()/a.p.sum():.2f}' if len(a) else '-'
u=B.una==1
for m in (0,70,80):
    print(f'\n##### m {m} (0 = partido entero) · ENTRENO | ELEGIR | control (otras cuentas) ENTRENO, ELEGIR')
    for t,g in(('TODOS',B.m==m),('GRANDES',(B.m==m)&B.top)):
        print('---',t)
        for c in CC:
            k=g&B[c]; ct=B[k&~u]; n+=1; print(f'  {c:4s} {par(k&u)} | control {gc(ct[ct.season<=2018])} {gc(ct[ct.season>2018])}')
print('\n##### Cruces en grandes, C1 C2 C9'); 
for c in('C1','C2','C9'):
    print('\n===',c)
    for m in(0,70,80):
        k=u&B.top&B[c]&(B.m==m); r=np.exp(B.tasa); print(f' m {m}: {par(k)}'); X=[('defensa',B.pos.isin(['CEN','LAT'])),('medio',B.pos.isin(['MCD','MC'])),('delantero/ext',B.pos.isin(['EXT','DEL'])),('portero',B.pos=='POR'),('capitán',B.cap==1),('tasa<.15',r<.15),('.15-.25',(r>=.15)&(r<.25)),('≥.25',r>=.25),('árb flojo',B.arb<-.05),('árb medio',B.arb.between(-.05,.05)),('árb duro',B.arb>.05),('casa',B.casa==1),('fuera',B.casa==0),('j≤12',B.jor<=12),('13-25',B.jor.between(13,25)),('≥26',B.jor>=26)]
        if m: X+=[('perdiendo',B.gd<0),('empate',B.gd==0),('gana de 1',B.gd==1),('gana de 2+',B.gd>=2)]
        for t,q in X: n+=1; print(f'    {t:14s} {par(k&q)}')
print('\n##### Curva por minuto, una amarilla de la sanción')
for t,k in(('C1 grandes',u&B.top&B.C1),('C2 grandes',u&B.top&B.C2),('C9 grandes',u&B.top&B.C9),('C9 todos',u&B.C9),('C6 grandes',u&B.top&B.C6),('a una, todos',u),('control C9 grandes, otras cuentas',~u&B.top&B.C9)):
    print(t); [print(f'   m {m}: {par(k&(B.m==m))}') for m in [0]+MS]
print('\n##### Motivo y tramo en partido entero (reparto de las amarillas, grandes)'); a=B[(B.m==0)&B.top&(B.ok==1)]
for t,k in(('C9 a una',(a.una==1)&a.C9),('otras cuentas',(a.una==0)),('C1 a una',(a.una==1)&a.C1)):
    w=a[k]; mo=w.mot.fillna(''); print(f"  {t:14s} n {len(w)} perder tiempo/protesta/antidep {mo.str.contains('Time wasting|Dissent|Unsporting|delay').mean()*100:.1f} % · perder tiempo {mo.str.contains('Time wasting').mean()*100:.1f} % · falta {mo.str.contains('Foul|foul').mean()*100:.1f} % · min ≤60 {(w.ymin<=60).mean()*100:.0f} % 61-70 {w.ymin.between(61,70).mean()*100:.0f} % 71-80 {w.ymin.between(71,80).mean()*100:.0f} % 81-89 {w.ymin.between(81,89).mean()*100:.0f} % 90+ {(w.ymin>=90).mean()*100:.0f} %")
print('\ncortes mirados',n)
