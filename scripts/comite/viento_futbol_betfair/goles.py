"""Mismo efecto medido en GOLES (menos ruido que acertar/fallar). Poisson con la media que implica el cierre. Uso: goles.py <futbol_tiempo.csv.gz> <fd_europa.parquet>"""
import sys,os,io,contextlib
s=open(os.path.dirname(os.path.abspath(__file__))+'/estudio.py').read()
with contextlib.redirect_stdout(io.StringIO()): exec(s[:s.index("print(len(T)")])
from math import exp
L=np.linspace(.3,7,1500); U=np.exp(-L)*(1+L+L*L/2); T['l0']=np.interp(-T.p,-U,L); T['g']=T.gl+T.gv
k=T[T.f!='C']; base=T.groupby(['f']).apply(lambda d:d.g.sum()/d.l0.sum()); T['l0']*=T.f.map(base); V=T.viento   # quita el sesgo general de cada época
print('sesgo general por época',base.round(3).to_dict()); 
def fila(n,d):
    r=[]
    for f in 'ELC':
        q=d[d.f==f]; dif=q.g.sum()/q.l0.sum()-1; r.append(f'{f} {100*dif:+.1f}% (z {(q.g-q.l0).sum()/((q.g-q.l0)**2).sum()**.5:+.2f}, n {len(q)})')
    print(f"{n:26s} goles frente al mercado: {' · '.join(r)} · TODO {100*(d.g.sum()/d.l0.sum()-1):+.1f}% z {(d.g-d.l0).sum()/((d.g-d.l0)**2).sum()**.5:+.2f}")
for n,m in(('viento 0-10',V<10),('10-15',V.between(10,15)),('15-20',V.between(15,20)),('20-25',V.between(20,25)),('25-30',V.between(25,30)),('30-35',V.between(30,35)),('35-40',V.between(35,40)),('≥40',V>=40),('≥30',V>=30),('≥35',V>=35),('lluvia 2-5 mm',T.lluvia.between(2,5)),('lluvia ≥5 mm',T.lluvia>=5),('≥30 y dato de estación <15 km',(V>=30)&(T.dist_est<15)),('≥30 y hora real',(V>=30)&T.hora_ok.astype(bool)),('≥30, invierno (nov-feb)',(V>=30)&T.fecha.dt.month.isin([11,12,1,2])),('≥30, resto',(V>=30)&~T.fecha.dt.month.isin([11,12,1,2]))): fila(n,T[m])
print('\npor país, viento ≥30'); 
for p,d in T[V>=30].groupby('pais'):
    if len(d)>=150: print(f"  {p:12s} n {len(d):4d} {100*(d.g.sum()/d.l0.sum()-1):+.1f}% z {(d.g-d.l0).sum()/((d.g-d.l0)**2).sum()**.5:+.2f}")
W=T[V>=30]; r=T[T.f!='C'][lambda d:d.viento>=30]; m=r.g.sum()/r.l0.sum(); print(f'\nfactor de goles con ≥30 aprendido hasta 06/2022: {m:.3f}')
for ln in(1.5,2.5,3.5):
    kk=int(ln); P=lambda l:sum(np.exp(-l)*l**i/np.math.factorial(i) if hasattr(np,'math') else np.exp(-l)*l**i/__import__('math').factorial(i) for i in range(kk+1)); C=W[W.f=='C']; a,b_=P(C.l0),P(C.l0*m); rl=(C.g<ln).mean()
    print(f'Menos de {ln}: mercado {a.mean():.1%} · con viento previsto {b_.mean():.1%} · real ciego {rl:.1%} · ventaja sobre la justa {100*(b_/a-1).mean():+.1f}% prevista, {100*((C.g<ln)/a-1).mean():+.1f}% real')
B=W[W.qb.notna()]; pv=np.interp(B.l0*m,L,U)
for c in(0,.02,.05): q=neto(B.qb,c); print(f'Betfair real ≥30, comisión {c:.0%}: n {len(B)} esperado {100*(pv*q-1).mean():+.1f}% · real {100*(B.y*q-1).mean():+.1f}% · con EV>0: n {(pv*q>1).sum()} esperado {100*(pv*q-1)[pv*q>1].mean():+.1f}% real {100*(B.y*q-1)[pv*q>1].mean():+.1f}%')
print('horquilla Betfair (suma 1/cuota):',round((1/B['BFEC<2.5']+1/B['BFEC>2.5']).median(),4),'· Bet365:',round((1/W['B365C<2.5']+1/W['B365C>2.5']).median(),4),'· partidos/mes ≥30 en ciego',round(len(W[W.f=='C'])/53,1))
