"""Intento de tumbar «cuota ≤ 2, EV ≥ 1 %». Uso: tumbar.py <sincub.pkl> <fd_europa.parquet>"""
import sys,numpy as np,pandas as pd
R=pd.read_pickle(sys.argv[1]); F=pd.read_parquet(sys.argv[2])
import re,os
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../pago_anticipado/partido_a_partido.py')).read(); DIV=None
T=R['temprana'].copy(); T=T[T.fecha>='2012-07-01']; C=R['cierre'][['partido','lado','ev','O']].rename(columns={'ev':'evc','O':'Oc'}); T=T.merge(C,on=['partido','lado'],how='left')
def limpia(T):   # examen: 1/cuota de Betfair suma 0,995-1,03 (fijado el 23/12)
    F2=F.reset_index(drop=True); s=(1/F2[['BFEH','BFED','BFEA']].astype(float)).sum(axis=1,skipna=False)
    if 'partido' in F2: s.index=F2.partido
    v=T.partido.map(s) if T.partido.isin(s.index).mean()>.9 else None
    return v
def z(q,c='pn'):
    g=q.groupby(q.fecha.dt.date)[c].agg(['sum','size']); m=q[c].mean(); return m/(((g['sum']-m*g['size'])**2).sum()**.5/len(q))
def l(n,q): print(f'{n:34s} n {len(q):5d} cuota {q.O.mean():.2f} acierta {q.cobra.mean():.1%} (previsto {(q.p+q.pm).mean():.1%}) real {100*q.pn.mean():+.2f}% z por día {z(q):+.2f} · sin la oferta {100*q.pn0.mean():+.2f}% · EV al cierre {100*((1+q.evc)/q.Oc*q.O-1).mean():+.2f}%')
B=T[(T.O<=2)&(T.ev>=.01)]
for t,e in(('tal cual',9),('EV<15 %',.15),('EV<10 %',.10),('EV<6 %',.06)):
    print(t); q=B[B.ev<e]
    for p in('ENTRENO','ELEGIR','EXAMEN'): l('  '+p,q[q.per==p])
    l('  TODO',q)
s=limpia(T); print('suma Betfair disponible',None if s is None else s.notna().mean())
if s is not None:
    q=B[(B.per!='EXAMEN')|s.reindex(B.index).between(.995,1.03)]; l('limpieza oficial EXAMEN',q[q.per=='EXAMEN']); l('limpieza oficial TODO',q)
q=B[B.ev<.10]; q=q.assign(tem=np.where(q.fecha.dt.month>=7,q.fecha.dt.year,q.fecha.dt.year-1)); g=q.groupby('tem').agg(n=('pn','size'),real=('pn','mean'),ac=('cobra','mean')); g['real']*=100; print(g.round(3).T.to_string()); print('temporadas en verde',(g.real>0).sum(),'de',len(g))
l('local',q[q.lado=='local']); l('visitante',q[q.lado!='local']); g=q.groupby('Div').pn.agg(['size','mean']); print('ligas en verde',(g['mean']>0).sum(),'de',len(g))
