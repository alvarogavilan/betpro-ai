"""Segunda confirmación de «ráfaga ≥ 30 mph → Menos» (un intento). Uso: rafagas_confirma.py <base.pkl> <dir calendario>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from comun import *
D = carga(*sys.argv[1:3]); D = D[D.tot.notna() & (D.cub != True) & D.raf.notna()]; D['g'] = np.where(D.fbs & (D.temp <= 2009), 'FBS 2006-09', np.where(~D.fbs & (D.temp >= 2021), 'con FCS 2021-26', '')); D = D[D.g != '']; F = D[D.raf >= 30]
print('base (todo viento) Menos', ' | '.join(f'{k} {tx(inf(g.uM))}' for k, g in D.groupby('g')))
for k, g in F.groupby('g'): print(k, tx(inf(g.uM)), ' '.join(f'{y}:{100*x.uM.mean():+.0f}({len(x)})' for y, x in g.groupby('temp')))
print('JUNTOS', tx(inf(F.uM))); R = F[F.dqu.notna() & F.dtot.notna()]; print('cuota real DK/ESPN BET', tx(inf(pd.Series(np.where(R.pts < R.dtot, R.dqu - 1, np.where(R.pts > R.dtot, -1., 0.))))))
for u in (25, 28, 32, 35): print('solo informativo ≥', u, tx(inf(D.uM[D.raf >= u])))
