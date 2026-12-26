"""¿Qué bolas conoce ya la foto del precio? Regresión del cambio de precio entre momentos con lo ocurrido over a over (no usa ganancias)."""
import sys, numpy as np, pandas as pd
P = pd.read_pickle(sys.argv[1]); T = pd.read_pickle(sys.argv[2]).set_index('id'); P = P[P.ok]; lg = lambda p: np.log(p / (1 - p))
for inn, a, b in ((1, 4, 6), (1, 6, 10), (1, 10, 15), (2, 4, 6), (2, 6, 10), (2, 10, 15)):
    x = P[(P.inn == inn) & (P.ov == a)].merge(P[(P.inn == inn) & (P.ov == b)], on='id', suffixes=('a', 'b')); Y = []; X = []
    for r in x.itertuples():
        c = T.at[r.id, f'cum{inn}']; mx = max(c); g = lambda o: c.get(min(o, mx), (0, 0)) if o > 0 else (0, 0); s = 1 if inn == 1 else -1
        if mx < b + 2: continue
        dl = lambda o: (g(o)[0] - g(o - 1)[0] - 7.5 * 1 - 7 * (g(o)[1] - g(o - 1)[1])) * s   # wicket ≈ −7 carreras
        ovs = sorted({a - 1, a, a + 1, b - 1, b, b + 1, b + 2}); med = sum(dl(o) for o in range(a + 2, b - 1))
        Y.append(lg(r.p1b) - lg(r.p1a)); X.append([dl(o) for o in ovs] + [med, 1])
    X, Y = np.array(X), np.array(Y); k, *_ = np.linalg.lstsq(X, Y, rcond=None); e = Y - X @ k; se = np.sqrt(np.diag(np.linalg.pinv(X.T @ X)) * e.var())
    print(f'entrada {inn} overs {a}->{b} n {len(Y)} R2 {1 - e.var() / Y.var():.2f} | ' + ' '.join(f'{n}:{q:+.3f}({q / s:+.1f})' for n, q, s in zip([f'ov{o}' for o in ovs] + ['resto'], k, se)))
