"""Desglose a posteriori de «3.er enfrentamiento / torneo → Menos» por número de enfrentamiento, mes, pista, temporada y casa. Uso: python3 torneo_detalle.py <ncaab|ncaaw.pkl>"""
import sys,io,contextlib; A_=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/'
sys.path.insert(0,A_); f=sys.argv[1]; sys.argv=['ncaab.py',f]
with contextlib.redirect_stdout(io.StringIO()): exec(compile(open(A_+'ncaab.py').read().replace('os.path.abspath(__file__)',"'"+A_+"x'"),'n','exec'))
import numpy as np, pandas as pd
from motor import est
enf=Z.enf.values; me=m; r=pts-to; pm=P['menos']; neu=D.neu.fillna(False).values.astype(bool)
def li(n,x):
    x=x&L&~np.isnan(r); a=r[x]
    if len(a)<30: return
    e=est(pm[x]); print(f'{n:44s} n{len(a):6d} pts−lín {np.nanmean(a):+5.2f} z{np.nanmean(a)/np.nanstd(a)*len(a)**.5:+5.1f} · menos {100*np.mean(a[a!=0]<0):4.1f}% ROI {e[1]:+5.1f}% z{e[2]:+.2f}')
for k in (0,1,2,3): li(f'enfrentamiento {k+1}',enf==k)
for k in (0,1): li(f'enfr. {k+1} en marzo',(enf==k)&(me==3)); li(f'enfr. {k+1} en feb',(enf==k)&(me==2))
li('3.er, neutral',(enf>=2)&neu); li('3.er, en pista',(enf>=2)&~neu); li('3.er en marzo',(enf>=2)&(me==3)); li('3.er antes de marzo',(enf>=2)&(me<3)|(enf>=2)&(me>10))
li('marzo neutral, enfr 1-2',(enf<2)&(me==3)&neu); li('torneo todos',tor.astype(bool)); li('torneo enfr 1-2',tor.astype(bool)&(enf<2)); li('neutral nov-dic',neu&(me>10))
for y in range(2018,2026): li(f'3.er temp {y}',(enf>=2)&(T==y))
c=D.casa.fillna('?').astype(str).values
for u,n in pd.Series(c[(enf>=2)&L]).value_counts().head(6).items(): li('3.er '+str(u),(enf>=2)&(c==u)); li('  resto '+str(u),(enf<2)&(c==u))
print('con cuota real qu', float(np.mean(np.abs(D.qu.values[(enf>=2)&L]-1.87)>1e-6)), 'media', float(np.nanmean(D.qu.values[(enf>=2)&L])))
too=D.too.values.astype(float); x=(enf>=2)&L&~np.isnan(too); print('con apertura',x.sum(),'cierre−apertura',np.mean((to-too)[x]),'puntos−apertura',np.mean((pts-too)[x]))
med=np.nanmedian(to[(enf>=2)&L]); li('3.er línea alta',(enf>=2)&(to>med)); li('3.er línea baja',(enf>=2)&(to<=med))
