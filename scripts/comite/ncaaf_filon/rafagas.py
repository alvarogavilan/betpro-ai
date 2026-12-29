"""Examen final de «ráfagas ≥ 30 mph → Menos» y robustez. Uso: rafagas.py <base.pkl> <dir calendario>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from comun import *
D = carga(*sys.argv[1:3]); D = D[D.fbs & D.tot.notna() & (D.cub != True) & D.raf.notna()].reset_index(drop=True); F = D[D.raf >= 30]
fase = lambda d: np.select([d.temp.between(2010, 2011), d.temp <= 2015, d.temp <= 2019], ['0 confirmación 2010-11', '1 entreno 2012-15', '2 elegir 2016-19'], '3 ciego 2020-26')
print('partidos por temporada', D.groupby('temp').size().to_dict(), '\nráfaga ≥30', F.groupby('temp').size().to_dict())
for u in (25, 28, 30, 32, 35):
    x = D[D.raf >= u]; print(f'≥{u}', ' | '.join(f'{k[2:14]} {tx(inf(g.uM))}' for k, g in x.groupby(fase(x))), '| TODO', tx(inf(x.uM)))
print('por temporada', ' '.join(f'{y}:{100*g.uM.mean():+.0f}({len(g)})' for y, g in F.groupby('temp')), '| puntos-línea', round((F.pts - F.tot).mean(), 2))
pe = lambda d, k: pd.Series(np.where(d.pts < d.tot - k, .909, np.where(d.pts > d.tot - k, -1., 0.)), d.index)
for k in (.5, 1, 2): print(f'línea {k} peor: ciego', tx(inf(pe(F[F.temp >= 2020], k))), '| todo', tx(inf(pe(F, k))))
R = F[F.dqu.notna() & F.dtot.notna()]; print('cuota real DK/ESPN BET:', tx(inf(pd.Series(np.where(R.pts < R.dtot, R.dqu - 1, np.where(R.pts > R.dtot, -1., 0.))))))
ds = F.groupby('dia').uM.sum(); nd = F.groupby('dia').size(); print('z por día', round((ds.sum() / np.sqrt((ds ** 2).sum())), 2), 'días', len(ds))
print('viento ≥10 y ráfaga <30', tx(inf(D.uM[(D.v >= 10) & (D.raf < 30)])), '| viento ≥15 y ráfaga <30', tx(inf(D.uM[(D.v >= 15) & (D.raf < 30)])))
rg = np.random.default_rng(7); c = D[D.temp >= 2020]; f = F[F.temp >= 2020]; k = f.groupby('temp').size(); g = {y: c.uM[c.temp == y].dropna().values for y in k.index}
b = [np.concatenate([rg.choice(g[y], n, replace=False) for y, n in k.items()]).mean() for _ in range(2000)]; print('azar en ciego: igualan', (np.array(b) >= f.uM.mean()).mean())
