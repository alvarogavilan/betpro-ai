"""Calibra con football-data (cierre medio/Pinnacle, 2019-07 → 2026-06, sin precios de derivados) la prob. de cada derivado que sale del
modelo de goles: logit(P) = a + b·logit(modelo). Guarda calib.json. Reparto por partes: λ 1.ª parte = c1·λ."""
import sys, os, json, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import modelo as M


def derivados(lh, la, rho, c1):
    """dict nombre → prob. del modelo."""
    P = {}; D, T, I, J = M.D, M.T, M.I, M.J
    ft = M.matriz(lh, la, rho); h1 = M.matriz(lh * c1, la * c1, np.full(len(lh), -.05)); h2 = M.matriz(lh * (1 - c1), la * (1 - c1), np.full(len(lh), -.05))
    s = lambda m, c: (m * c).sum((1, 2))
    for n, m in (('', ft), ('h1', h1), ('h2', h2)):
        P[n + '1'] = s(m, D > 0); P[n + 'X'] = s(m, D == 0); P[n + '2'] = s(m, D < 0); P[n + 'btts'] = s(m, (I > 0) & (J > 0))
        for k in (.5, 1.5, 2.5, 3.5, 4.5, 5.5): P[f'{n}o{k}'] = s(m, T > k)
        for k in (.5, 1.5, 2.5, 3.5): P[f'{n}ho{k}'] = s(m, I > k); P[f'{n}ao{k}'] = s(m, J > k)
        for k in (1.5, 2.5, 3.5): P[f'{n}hs{k}'] = s(m, D > k); P[f'{n}as{k}'] = s(m, D < -k)
        for i in range(4):
            for j in range(4): P[f'{n}cs{i}-{j}'] = m[:, i, j]
    P['csotro'] = 1 - ft[:, :4, :4].sum((1, 2))
    P['fg1'] = lh / (lh + la) * (1 - ft[:, 0, 0]); P['fg2'] = la / (lh + la) * (1 - ft[:, 0, 0]); P['fgX'] = ft[:, 0, 0]
    return P


def reales(H, A, h, a):
    R = {}
    for n, x, y in (('', H, A), ('h1', h, a), ('h2', H - h, A - a)):
        d = x - y; R[n + '1'] = d > 0; R[n + 'X'] = d == 0; R[n + '2'] = d < 0; R[n + 'btts'] = (x > 0) & (y > 0)
        for k in (.5, 1.5, 2.5, 3.5, 4.5, 5.5): R[f'{n}o{k}'] = x + y > k
        for k in (.5, 1.5, 2.5, 3.5): R[f'{n}ho{k}'] = x > k; R[f'{n}ao{k}'] = y > k
        for k in (1.5, 2.5, 3.5): R[f'{n}hs{k}'] = d > k; R[f'{n}as{k}'] = d < -k
        for i in range(4):
            for j in range(4): R[f'{n}cs{i}-{j}'] = (x == i) & (y == j)
    R['csotro'] = (H > 3) | (A > 3); return R


def logit(p): p = np.clip(p, 1e-5, 1 - 1e-5); return np.log(p / (1 - p))


def ajusta(z, y):
    b = np.array([0., 1.])
    X = np.stack([np.ones(len(z)), z], 1)
    for _ in range(30):
        p = 1 / (1 + np.exp(-X @ b)); g = X.T @ (y - p) - np.array([0, 20.]) * (b - [0, 1]); H = (X * (p * (1 - p))[:, None]).T @ X + np.diag([0, 20.]); b = b + np.linalg.solve(H, g)
    return b


if __name__ == '__main__':
    d = pd.read_parquet(sys.argv[1]); d['Date'] = pd.to_datetime(d['Date']); d = d[(d.Date >= '2019-07-01') & (d.Date < '2026-07-01')]
    c = ['AvgCH', 'AvgCD', 'AvgCA', 'AvgC>2.5', 'AvgC<2.5', 'FTHG', 'FTAG', 'HTHG', 'HTAG']
    X = d[c].apply(pd.to_numeric, errors='coerce').dropna(); X = X[(X[c[:5]] > 1).all(axis=1)]
    p = M.sin_margen(X[c[:3]].values); o = M.sin_margen(X[c[3:5]].values)
    lh, la, rho, err = M.ajustar(p[:, 0], p[:, 2], o[:, 0], np.full(len(X), 2.5)); ok = err < .003; X = X[ok]; lh, la, rho = lh[ok], la[ok], rho[ok]
    c1 = (X.HTHG + X.HTAG).sum() / (X.FTHG + X.FTAG).sum(); P = derivados(lh, la, rho, c1); R = reales(*[X[k].values for k in ('FTHG', 'FTAG', 'HTHG', 'HTAG')])
    C = {'c1': c1, 'n': len(X), 'ab': {}}
    for k, y in R.items():
        ab = ajusta(logit(P[k]), y.astype(float)); C['ab'][k] = ab.tolist()
        if k in ('btts', 'h1X', 'h1o0.5', 'h1o1.5', 'h2o1.5', 'h2X', 'cs0-0', 'cs1-1', 'cs0-1', 'cs1-0', 'cs2-1', 'ho1.5', 'ao0.5', 'h1btts', 'o3.5', 'o1.5', 'hs1.5', 'as1.5', 'h1ho0.5', 'h11', 'h12'): print(f'{k:8} modelo {P[k].mean():.4f} real {y.mean():.4f}  a {ab[0]:+.3f} b {ab[1]:.3f}')
    C['c1'] = float(c1); json.dump(C, open(sys.argv[2], 'w')); print('c1', c1, len(X))
