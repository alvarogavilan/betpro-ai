# Robustez del candidato "Hay tie-break en el partido": casa más lista (logística con torneo y superficie, años previos),
# desglose ATP/WTA, superficie, y detalle por año de la regla fija. Uso: python3 -I tenis_tb_check.py
import pandas as pd, numpy as np, os, json, collections
HERE = os.path.dirname(os.path.abspath(__file__))
d = pd.read_parquet(os.path.join(HERE, 'tenis_senales.parquet'))
d['sig'] = d.f_rtb + d.d_rtb
# tasa TB del torneo en años ANTERIORES (lo que una casa puede saber: velocidad de pista)
tt = d.groupby(['Tournament','year']).tb.agg(['sum','count']).reset_index()
def prior_tour(row_t, row_y):
    pass
acc = {}
for (t, y), g in d.groupby(['Tournament','year']): acc[(t, y)] = (g.tb.sum(), len(g))
gm = d.tb.mean()
def tour_rate(t, y):
    s = n = 0
    for yy in range(y - 3, y):
        if (t, yy) in acc: s += acc[(t, yy)][0]; n += acc[(t, yy)][1]
    return (s + 20 * gm) / (n + 20)
d['tourn_tb'] = [tour_rate(t, y) for t, y in zip(d.Tournament, d.year)]
def feats(x):
    lp = np.log(x.pfav / (1 - x.pfav))
    return np.c_[lp, lp ** 2, (x.tour == 'WTA'), (x.Surface == 'Clay'), (x.Surface == 'Grass'), np.log(x.tourn_tb / (1 - x.tourn_tb)),
                 (x.tour == 'WTA') * lp].astype(float)
def fit(X, y, l2=1.0):
    X = np.c_[np.ones(len(X)), X]; b = np.zeros(X.shape[1])
    for _ in range(30):
        p = 1 / (1 + np.exp(-X @ b)); W = p * (1 - p)
        b += np.linalg.solve(X.T @ (X * W[:, None]) + l2 * np.eye(len(b)), X.T @ (y - p) - l2 * b)
    return b
def pr(X, b): return 1 / (1 + np.exp(-(np.c_[np.ones(len(X)), X] @ b)))
RULES = {'A: ambos histórico TB, n>=25, señal>=p80': (25, 0.8), 'B: n>=25, señal>=p90': (25, 0.9), 'C: n>=15, señal>=p80': (15, 0.8)}
MARG = 0.06
res = {}
for name, (nm, qq) in RULES.items():
    res[name] = {}
    for Y in [2022, 2023, 2024, 2025, 2026]:
        tr = d[(d.year < Y) & (d.year >= 2021)]; te = d[d.year == Y]
        thr = np.nanquantile(tr[tr.nmin >= nm].sig, qq)
        b = fit(feats(tr), tr.tb.values.astype(float))
        sel = te[(te.nmin >= nm) & (te.sig >= thr)]
        q = pr(feats(sel), b); w = sel.tb.values.astype(float); odds = 1 / (q * (1 + MARG))
        ndays = te.Date.nunique()
        r = dict(n=len(sel), por_dia=round(len(sel) / ndays, 2), acierto=round(100 * w.mean(), 1), q_casa_lista=round(100 * q.mean(), 1),
                 puntos=round(100 * (w.mean() - q.mean()), 1), cuota_media_est=round(float(odds.mean()), 2), cuota_min=round(1 / w.mean(), 2),
                 roi_est=round(100 * float((w * odds - 1).mean()), 1), umbral=round(float(thr), 3),
                 roi_cuota_fija_cuota_min_x1_05=round(100 * (w.mean() * 1.05 / w.mean() - 1), 1))
        for tour in ['ATP', 'WTA']:
            m = (sel.tour == tour).values
            if m.sum(): r[tour] = (int(m.sum()), round(100 * w[m].mean(), 1), round(100 * q[m].mean(), 1), round(100 * float((w[m] * odds[m] - 1).mean()), 1))
        for sf in ['Hard', 'Clay', 'Grass']:
            m = (sel.Surface == sf).values
            if m.sum(): r[sf] = (int(m.sum()), round(100 * w[m].mean(), 1), round(100 * q[m].mean(), 1))
        # calibración de la casa lista en todo el año (debe ser ~0 puntos)
        qa = pr(feats(te), b); r['calib_casa_todo_año'] = round(100 * (te.tb.mean() - qa.mean()), 1)
        res[name][Y] = r
        print(name, Y, r)
# ¿la señal es solo "partido igualado"? correlación con pfav
print('corr señal-pfav', round(d[['sig','pfav']].corr().iloc[0, 1], 3))
# jugadores que más aparecen en la regla A (2025-2026), para ver que no es un único jugador
tr = d[(d.year < 2025) & (d.year >= 2021)]; thr = np.nanquantile(tr[tr.nmin >= 25].sig, 0.8)
sel = d[(d.year >= 2025) & (d.nmin >= 25) & (d.sig >= thr)]
c = collections.Counter(list(sel.fav) + list(sel.dog)); print('jugadores más frecuentes', c.most_common(12), 'distintos', len(c))
res['jugadores_frecuentes_2025_26'] = c.most_common(15)
json.dump(res, open(os.path.join(HERE, 'tenis_tb_check.json'), 'w'), ensure_ascii=False, indent=1, default=str)
