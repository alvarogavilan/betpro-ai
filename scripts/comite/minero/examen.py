"""ELEGIR siempre; CIEGO solo con --ciego (una vez). Uso: examen.py <x.pkl> <dir> [--ciego]"""
import sys, numpy as np, pandas as pd
D = pd.read_pickle(sys.argv[1]); CI = '--ciego' in sys.argv; ok = lambda q: np.where((q >= 1.7) & (q <= 2.3), q, 1.87)
def paga(z, q, k=0): return np.where(z > k, q - 1, np.where(z < k, -1., 0.))
def e(u): return (len(u), 100 * u.mean(), u.mean() / (u.std(ddof=1) / len(u) ** .5) if len(u) > 5 and u.std() > 0 else 0)
tx = lambda r: f'n {r[0]:5d} {r[1]:+6.1f} % z {r[2]:+.2f}'
F = []
for T, qa, qb in (('zt', 'qo', 'qu'), ('zs', 'qh', 'qa'), ('zo', None, None)):
    P = pd.read_pickle(f'{sys.argv[2]}/p_{T}.pkl'); B = D.loc[P.index]
    for L in sorted(B.liga.unique()):
        b = B[B.liga == L]; ts = sorted(b.temp.unique()); el = b.temp <= 2022
        if T == 'zo' or L == 'college-baseball' or not el.any() or el.all(): s = np.sort(b.t.values); el = b.t.values <= s[len(s) // 2]
        el = np.asarray(el)
        for m in P.columns:
            v = P.loc[b.index, m].values; print(f'{T} {L:17s} {m:6s} correlación ELEGIR {np.corrcoef(v[el], b[T + "n"].values[el])[0, 1]:+.4f} n {el.sum()}', '| ', end='')
            for p in (.10, .05, .02):
                c = np.quantile(np.abs(v[el]), 1 - p); s = np.abs(v) >= c; d = np.sign(v); z = d * b[T].values; q = np.where(d > 0, ok(b[qa].values.astype(float)), ok(b[qb].values.astype(float))) if qa else np.full(len(b), 1.87)
                u = paga(z, q); r = e(u[s & el]); pasa = r[1] > 0 and r[2] >= 1.5 and r[0] >= 80; print(f'{p:.0%}: {tx(r)}{" PASA" if pasa else ""}', end=' | ')
                if pasa: F.append((T, L, m, p, b[s & ~el].assign(u=u[s & ~el], u5=paga(z, q, .5)[s & ~el], lado=d[s & ~el])))
            print()
print('\nPASAN', len(F), [(a, b, c, p, len(x)) for a, b, c, p, x in F])
if CI:
    for T, L, m, p, x in F:
        ds = x.groupby('dia').u.sum().sort_values(); y = x[~x.dia.isin(ds.index[-3:])]; r = e(x.u); print(f'CIEGO {T} {L} {m} {p:.0%}: {tx(r)} | ½ peor {tx(e(x.u5))} | sin 3 días {100 * y.u.mean():+.1f} % |', {int(t): (len(g), round(100 * g.u.mean())) for t, g in x.groupby("temp")}, '| Más/local', tx(e(x.u[x.lado > 0])), 'Menos/visit', tx(e(x.u[x.lado < 0])), 'APRUEBA' if r[1] > 0 and r[2] >= 2.5 and r[0] >= 100 and x.u5.mean() > 0 and y.u.mean() > 0 else '')
