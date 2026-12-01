"""Búsqueda en mercados ANTES del partido con cuotas reales de Bet365 (cierre): más/menos 2.5, 1, X, 2.
Modelo LightGBM con forma de los equipos + lo que dice el mercado. Aprende: 2019-07 a 2025-06.
Elige (umbral de ventaja y cuotas): jul-dic 2025.  Comprueba a ciegas: 2026. Uso: python3 prepartido.py <partidos.pkl> <salida.json>"""
import sys, json, warnings
import numpy as np, pandas as pd, lightgbm as lgb
warnings.filterwarnings("ignore")
D = pd.read_pickle(sys.argv[1]); OUT = sys.argv[2]
D["y_O"] = (D.fthg + D.ftag > 2).astype(int); D["y_U"] = 1 - D.y_O
D["y_H"] = (D.fthg > D.ftag).astype(int); D["y_D"] = (D.fthg == D.ftag).astype(int); D["y_A"] = (D.fthg < D.ftag).astype(int)
CUOTA = {"O": "oO", "U": "oU", "H": "oH", "D": "oD", "A": "oA"}
NOMBRE = {"O": "Más de 2.5", "U": "Menos de 2.5", "H": "Gana local", "D": "Empate", "A": "Gana visitante"}
X = [c for c in D.columns if c.startswith(("l_", "v_", "liga_")) or c in ("pH", "pD", "pA", "pO", "pO_ap", "movO", "movH", "lamT", "fav", "dif", "mes", "dow", "ahh")]
D["divc"] = D["div"].astype("category"); X.append("divc")
tr = D[(D.fecha < 20250701) & (D.l_n >= 5) & (D.v_n >= 5)]; va = D[(D.fecha >= 20250701) & (D.fecha < 20260101)]; te = D[D.fecha >= 20260101]
res = {}
def roi(df, y, o):
    n = len(df)
    if not n: return dict(n=0)
    g = (df[y] * df[o] - 1).sum()
    return dict(n=int(n), acierto=round(100 * df[y].mean(), 1), roi=round(100 * g / n, 1), cuota=round(df[o].mean(), 2))
for t, o in CUOTA.items():
    y = f"y_{t}"
    m = lgb.LGBMClassifier(n_estimators=400, learning_rate=0.02, num_leaves=15, min_child_samples=200, subsample=0.8, subsample_freq=1, colsample_bytree=0.7, verbose=-1)
    m.fit(tr[X], tr[y])
    for df in (va, te): df[f"p_{t}"] = m.predict_proba(df[X])[:, 1]
    # comparación: ¿el modelo predice mejor que el mercado? (log-loss)
    def ll(p, yy): p = np.clip(p, 1e-4, 1 - 1e-4); return float(-(yy * np.log(p) + (1 - yy) * np.log(1 - p)).mean())
    mk = {"O": "pO", "U": None, "H": "pH", "D": "pD", "A": "pA"}[t]
    pm = te[mk] if mk else 1 - te["pO"]
    mejor = None; filas = []
    for e in (0.0, 0.02, 0.04, 0.06, 0.08, 0.10, 0.15):
        for lo, hi in ((1.0, 1.6), (1.6, 2.2), (2.2, 3.5), (3.5, 20), (1.0, 20)):
            f = lambda df: df[(df[f"p_{t}"] * df[o] >= 1 + e) & (df[o] >= lo) & (df[o] < hi)]
            rv, rt = roi(f(va), y, o), roi(f(te), y, o)
            filas.append(dict(ventaja=e, cuotas=[lo, hi], val=rv, test=rt))
            if rv["n"] >= 80 and (mejor is None or rv["roi"] > mejor["val"]["roi"]): mejor = filas[-1]
    res[t] = dict(nombre=NOMBRE[t], logloss_modelo=round(ll(te[f"p_{t}"], te[y]), 4), logloss_mercado=round(ll(pm, te[y]), 4), elegido=mejor, todas=filas,
                  todas_las_apuestas_test=roi(te, y, o))
    print(f"{NOMBRE[t]:15s} logloss modelo {res[t]['logloss_modelo']} vs mercado {res[t]['logloss_mercado']} · elegido en val {mejor['ventaja']} {mejor['cuotas']}: val {mejor['val']} → 2026 {mejor['test']}")
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
