"""Elo/Glicko-lite team ratings for CS, Dota2, LoL, Valorant from EsportsBench (results only).
Strict walk-forward: predictions for a day use only ratings from previous days.
  burn-in : < 2024-01-01
  select  : 2024-01-01 .. 2025-06-30  (choose hyperparameters by log loss)
  test    : 2025-07-01 .. 2026-09-30  (blind, evaluated once with the chosen config)
Usage: python3 -I ratings_elo.py <dir with esportsbench parquet files> <outdir>
"""
import sys, math, itertools, json
import numpy as np, pandas as pd

SRC, OUT = sys.argv[1], sys.argv[2]
GAMES = ['counterstrike', 'dota2', 'league_of_legends', 'valorant']
SEL0, SEL1, TEST0 = pd.Timestamp('2024-01-01'), pd.Timestamp('2025-06-30'), pd.Timestamp('2025-07-01')
MIN_N = 5


def run(df, K, boost, init, decay, keep=False):
    """returns arrays p (pre-match prob comp1), n1, n2; and final state."""
    R, N, LAST = {}, {}, {}
    ps = np.empty(len(df)); n1s = np.empty(len(df), int); n2s = np.empty(len(df), int)
    a = df.competitor_1.values; b = df.competitor_2.values; y = df.outcome.values; d = df.dnum.values
    i = 0; L = len(df)
    while i < L:
        j = i
        while j < L and d[j] == d[i]:
            j += 1
        upd = []
        for k in range(i, j):
            t1, t2 = a[k], b[k]
            for t in (t1, t2):
                if t not in R:
                    R[t] = init; N[t] = 0; LAST[t] = d[k]
                elif decay and d[k] - LAST[t] > 30:
                    f = (1 - decay) ** ((d[k] - LAST[t]) / 30.0)
                    R[t] = init + (R[t] - init) * f
                    N[t] = min(N[t], 30)
            p = 1.0 / (1.0 + 10 ** (-(R[t1] - R[t2]) / 400.0))
            ps[k] = p; n1s[k] = N[t1]; n2s[k] = N[t2]
            upd.append((t1, t2, y[k] - p))
        for t1, t2, e in upd:
            k1 = K * (1 + boost * math.exp(-N[t1] / 15.0)); k2 = K * (1 + boost * math.exp(-N[t2] / 15.0))
            R[t1] += k1 * e; R[t2] -= k2 * e
            N[t1] += 1; N[t2] += 1; LAST[t1] = d[i]; LAST[t2] = d[i]
        i = j
    return ps, n1s, n2s, (R, N, LAST)


def metrics(p, y):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    m = y != 0.5
    p, y = p[m], y[m]
    ll = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))
    return dict(n=int(m.sum()), logloss=round(ll, 4), brier=round(np.mean((p - y) ** 2), 4), acc=round(np.mean((p > .5) == (y == 1)), 4))


def calib_slope(p, y):
    """fit y ~ sigmoid(a*logit p) by Newton, no intercept (order of teams is arbitrary)."""
    m = y != 0.5; x = np.log(np.clip(p[m], 1e-6, 1 - 1e-6) / (1 - np.clip(p[m], 1e-6, 1 - 1e-6))); yy = y[m]
    a = 1.0
    for _ in range(30):
        q = 1 / (1 + np.exp(-a * x)); g = np.sum((yy - q) * x); h = np.sum(q * (1 - q) * x * x)
        a += g / h
    return a


out = {}
lines = []
for g in GAMES:
    df = pd.read_parquet(f'{SRC}/{g}.parquet')
    df['date'] = pd.to_datetime(df.date)
    df = df.reset_index(drop=True)
    df['competitor_1'] = df.competitor_1.str.lower().str.strip(); df['competitor_2'] = df.competitor_2.str.lower().str.strip()
    df['dnum'] = (df.date - pd.Timestamp('2000-01-01')).dt.days
    y = df.outcome.values
    sel = ((df.date >= SEL0) & (df.date <= SEL1)).values
    test = (df.date >= TEST0).values
    res = []
    for K, boost, init, decay in itertools.product([16, 24, 32, 48, 64], [0, 1, 2], [1500, 1400, 1300], [0, 0.1]):
        p, n1, n2, _ = run(df, K, boost, init, decay)
        ok = sel & (n1 >= MIN_N) & (n2 >= MIN_N)
        mt = metrics(p[ok], y[ok])
        res.append(dict(K=K, boost=boost, init=init, decay=decay, **mt))
    R = pd.DataFrame(res).sort_values('logloss')
    best = R.iloc[0]
    lines.append(f'\n===== {g}  rows={len(df)}  (configs tried={len(R)})')
    lines.append('Top-5 configs en SELECCION (2024-01..2025-06, ambos equipos >=5 partidos):')
    lines.append(R.head(5).to_string(index=False))
    lines.append('Peor config: ' + R.iloc[-1].to_dict().__repr__())
    p, n1, n2, (Rt, Nt, LAST) = run(df, int(best.K), float(best.boost), float(best.init), float(best.decay))
    oks = sel & (n1 >= MIN_N) & (n2 >= MIN_N)
    a = calib_slope(p[oks], y[oks])
    okt = test & (n1 >= MIN_N) & (n2 >= MIN_N)
    pc = 1 / (1 + np.exp(-a * np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))))
    lines.append(f'Pendiente de calibracion (en seleccion) a={a:.3f}')
    lines.append('TEST ciego 2025-07..2026-09 raw : ' + str(metrics(p[okt], y[okt])))
    lines.append('TEST ciego calibrado            : ' + str(metrics(pc[okt], y[okt])))
    # baseline: always 0.5 and 'competitor_1 listed first' (not usable vs odds)
    lines.append('Base 0.5 logloss=0.6931; frecuencia comp1 gana en test=%.3f' % np.mean(y[okt][y[okt] != .5]))
    # calibration table in test (symmetrised to favourite)
    pt, yt = pc[okt], y[okt]; m = yt != .5; pt, yt = pt[m], yt[m]
    pf = np.where(pt >= .5, pt, 1 - pt); yf = np.where(pt >= .5, yt, 1 - yt)
    bins = pd.cut(pf, [.5, .6, .7, .8, .9, 1.0])
    tab = pd.DataFrame({'bin': bins, 'p': pf, 'y': yf}).groupby('bin', observed=True).agg(n=('y', 'size'), p_media=('p', 'mean'), gana=('y', 'mean'))
    lines.append('Calibracion TEST (favorito del modelo):\n' + tab.round(3).to_string())
    out[g] = dict(K=int(best.K), boost=float(best.boost), init=float(best.init), decay=float(best.decay), calib_a=float(a))
    rr = pd.DataFrame({'team': list(Rt.keys()), 'rating': list(Rt.values())})
    rr['n'] = rr.team.map(Nt); rr['last_day'] = rr.team.map(LAST).map(lambda x: str((pd.Timestamp('2000-01-01') + pd.Timedelta(days=int(x))).date()))
    rr.sort_values('rating', ascending=False).to_csv(f'{OUT}/ratings_final_{g}.csv', index=False, float_format='%.1f')
    print('\n'.join(lines[-12:]), flush=True)

json.dump(out, open(f'{OUT}/elo_params.json', 'w'), indent=1)
open(f'{OUT}/ratings_salida.txt', 'w').write('\n'.join(lines))
