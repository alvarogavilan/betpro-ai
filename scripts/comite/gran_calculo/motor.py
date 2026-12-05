"""Motor común del gran cálculo para cualquier deporte (dos o tres salidas).
Entrada: DataFrame con una fila por evento y columnas
  f (fecha), t (temporada entera), y (índice de la selección ganadora; -1 = nula/devolución),
  q_<s> (cuota a la que se apuesta), p_<s> (probabilidad justa del mercado de referencia), X_* (rasgos previos al evento).
Modelos: M0 = mercado de referencia · M1 = logística (mercado + rasgos) · M2 = gradient boosting.
Entrena con temporadas anteriores (walk-forward), elige umbral de valor y cuota máxima en ELEGIR y examina en CIEGO."""
import math, itertools, warnings
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import HistGradientBoostingClassifier
warnings.filterwarnings('ignore')
lg = lambda p: np.log(np.clip(p, 1e-4, 1 - 1e-4) / (1 - np.clip(p, 1e-4, 1 - 1e-4)))

def stats(b):
    if len(b) == 0: return dict(n=0)
    r = np.where(b.y == -1, 0.0, np.where(b.gana == 1, b.q - 1, -1.0)); roi = r.mean(); sd = r.std(ddof=1) if len(r) > 1 else 1
    dia = pd.Series(r).groupby(pd.to_datetime(b.f).dt.date.values).sum(); tmp = pd.Series(r).groupby(b.t.values).sum()
    return dict(n=int(len(r)), roi=round(100 * roi, 2), z=round(roi / (sd or 1) * math.sqrt(len(r)), 2), cuota=round(float(b.q.mean()), 2),
                acierto=round(100 * float(b.gana.mean()), 1), dias_verdes=round(100 * float((dia > 0).mean()), 1), dias=int(len(dia)),
                temporadas_verdes=f'{int((tmp > 0).sum())}/{len(tmp)}', beneficio_100=int(round(100 * r.sum())))

def predecir(X, sels, feats, t_min_train=3, min_train=2000, log=print, nombre=''):
    filas = []; ts = sorted(X.t.unique())
    for t in ts[t_min_train:]:
        tr, te = X[X.t < t], X[X.t == t]
        tr = tr[tr.y >= 0]
        if len(tr) < min_train or len(te) == 0: continue
        def F(Z): return np.column_stack([lg(Z['p_' + s]) for s in sels[:-1]] + [Z[c].astype(float) for c in feats]) if feats else np.column_stack([lg(Z['p_' + s]) for s in sels[:-1]])
        Ft, Fe = F(tr), F(te); y = tr.y.values.astype(int)
        pr = {'M0': np.column_stack([te['p_' + s] for s in sels])}
        Fm = lambda A: np.column_stack([np.nan_to_num(A), np.isnan(A).astype(float)])
        try:
            m1 = LogisticRegression(C=0.3, max_iter=3000).fit(Fm(Ft), y); pr['M1'] = m1.predict_proba(Fm(Fe))
            m2 = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.04, max_leaf_nodes=15, min_samples_leaf=max(50, len(tr) // 200), l2_regularization=1.0).fit(Ft, y)
            pr['M2'] = m2.predict_proba(Fe)
        except Exception as e: log(f'  {nombre} {t}: {e}')
        for j, s in enumerate(sels):
            for tipo, p in pr.items():
                filas.append(pd.DataFrame({'sel': s, 'modelo': tipo, 't': t, 'f': te.f.values, 'y': te.y.values, 'q': te['q_' + s].values,
                                           'p': p[:, j], 'ev': p[:, j] * te['q_' + s].values - 1, 'gana': (te.y.values == j).astype(int)}))
        log(f'  {nombre} temporada {t}: entreno {len(tr)} · prueba {len(te)}')
    return pd.concat(filas, ignore_index=True) if filas else pd.DataFrame()

def examinar(Pr, elegir, ciego, nombre, log=print, U=(0.0, 0.02, 0.04, 0.06, 0.08, 0.10, 0.15), CM=(1.6, 2.5, 4, 7, 15), nmin=150):
    res = {}
    if Pr.empty: return res
    for (sel, mod), g in Pr.groupby(['sel', 'modelo']):
        g = g.dropna(subset=['q', 'p']); g = g[g.q > 1]
        el = g[(g.t >= elegir[0]) & (g.t <= elegir[1])]; ci = g[g.t >= ciego]
        cand = []
        for u, cm in itertools.product(U, CM):
            s = stats(el[(el.ev >= u) & (el.q <= cm)])
            if s['n'] >= nmin: cand.append((s['z'], u, cm, s))
        if not cand: continue
        z, u, cm, se = max(cand, key=lambda x: x[0]); sc = stats(ci[(ci.ev >= u) & (ci.q <= cm)])
        k = f'{nombre}|{sel}|{mod}'; res[k] = dict(umbral=u, cuota_max=cm, elegir=se, ciego=sc)
        log(f'  {k:34s} EV≥{u:.2f} cuota≤{cm:<4} elegir {se["roi"]:+.1f}% z {se["z"]:+.2f} n={se["n"]} → CIEGO {sc.get("roi", 0):+.1f}% z {sc.get("z", 0):+.2f} n={sc["n"]} días verdes {sc.get("dias_verdes", 0)}% temp. {sc.get("temporadas_verdes", "-")}')
    return res

def aprueba(v):
    c = v['ciego']
    if c.get('n', 0) < 100: return False
    a, b = map(int, c['temporadas_verdes'].split('/'))
    return c['z'] >= 2 and v['elegir']['z'] >= 1.5 and 2 * a > b
