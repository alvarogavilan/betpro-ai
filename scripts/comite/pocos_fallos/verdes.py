"""¿Qué parte del pago anticipado sin cubrir falla menos? Uso: verdes.py <sincub.pkl>. Importe igual en todas. Días = días con apuesta."""
import sys,numpy as np,pandas as pd
R=pd.read_pickle(sys.argv[1]); T=R['temprana']; T=T[(T.fecha>='2012-07-01')].copy(); print(T.columns.tolist(),T.per.value_counts().to_dict())
# limpieza ya fijada el 23/12 para el examen: Betfair con 1/cuota entre 0,995 y 1,03 -> aquí se descarta EV > 15 % (precio sin dinero detrás)
T=T[T.ev<.15]
def l(n,z):
    if len(z)<60: print(f'{n:42s} n {len(z)}'); return
    d=z.groupby(z.fecha.dt.date).pn.sum(); m=z.groupby(z.fecha.dt.to_period('M')).pn.sum(); zz=z.pn.mean()/z.pn.std()*len(z)**.5
    print(f'{n:42s} n {len(z):6d} ({len(z)/len(m):5.1f}/mes) cuota {z.O.mean():.2f} acierta {z.cobra.mean():.1%} EV {100*z.ev.mean():+.1f}% real {100*z.pn.mean():+.1f}% z {zz:+.2f} | días verdes {(d>0).mean():.0%} meses {(m>0).mean():.0%}')
for a,b in((1,1.4),(1,1.6),(1.4,1.8),(1,2),(2,3),(3,12)):
    for e in(0,.01,.02):
        q=T[(T.O>a)&(T.O<=b)&(T.ev>=e)]
        for p in('ENTRENO','ELEGIR','EXAMEN'): l(f'cuota {a}-{b} EV≥{e:.0%} {p}',q[q.per==p])
print('\nLAS MEJORES DEL DÍA, cuota ≤ 2 y EV ≥ 0: máximo k al día, por mayor probabilidad de cobrar')
T['pc']=T.p+T.pm; q=T[(T.O<=2)&(T.ev>=0)].sort_values(['fecha','pc'],ascending=[True,False]); q['k']=q.groupby(q.fecha.dt.date).cumcount()
for k in(1,2,3,5): l(f'top {k} al día',q[q.k<k])
print('\nCONTROL sin ventaja: cuota ≤ 1,6 y EV < 0'); l('control',T[(T.O<=1.6)&(T.ev<0)])
