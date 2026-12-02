"""¿La forma predice SIN mirar la cuota? (para mostrar que la información existe pero ya está en el precio)
Modelos sin mercado: solo temporada actual / solo anterior / reciente / toda la forma; comparados con el mercado.
Ajuste <=2024-06, parada temprana 2024-25, prueba 2025-07..2026-11. Ligas europeas (22). Uso: python3 forma_sin_mercado.py datos.pkl"""
import sys, warnings, numpy as np, pandas as pd, lightgbm as lgb
from comun import *
warnings.filterwarnings("ignore")
D = cargar(sys.argv[1]); D = D[~D.warm & D.main & D.pO.notna() & D.l_mj.notna() & D.y1.notna()].copy()
_t = D[D.periodo == "fit"]; lo, hi = .2, .8
for _ in range(40):
    K = (lo + hi) / 2; lo, hi = (K, hi) if (1 - np.exp(-K * _t.lamT)).mean() < _t.y1.mean() else (lo, K)
D["p1"] = 1 - np.exp(-K * D.lamT)
cols = D.columns
act = [c for c in cols if c.startswith(("l_tem", "v_tem", "d_tem", "l_temsede", "v_temsede")) or c in ("l_mj", "v_mj", "jornada", "fase", "l_pos", "v_pos", "d_pos")]
ant = [c for c in cols if c.startswith(("l_prev", "v_prev", "d_prev")) or c in ("l_ascendido", "v_ascendido", "l_descendido", "v_descendido")]
rec = [c for c in cols if c.startswith(("l_r5", "v_r5", "l_r10", "v_r10", "l_ew", "v_ew", "l_st_")) or c in ("l_elo", "v_elo", "d_elo")]
tr, ca, te = D[D.periodo == "fit"], D[D.periodo == "sel"], D[D.periodo == "test"]
for y, pm in (("yH", "pH"), ("yD", "pD"), ("yO", "pO"), ("y1", "p1")):
    const = ll(np.full(len(te), tr[y].mean()), te[y].values).mean()
    line = f"{y}: constante={const:.4f}"
    if pm: line += f" mercado={ll(te[pm].values, te[y].values).mean():.4f}"
    for nom, f in (("actual", act), ("anterior", ant), ("actual+anterior", act + ant), ("reciente", rec), ("toda", act + ant + rec)):
        m = lgb.LGBMClassifier(n_estimators=1500, learning_rate=0.02, num_leaves=15, min_child_samples=300, subsample=0.8, subsample_freq=1, colsample_bytree=0.5, verbose=-1, n_jobs=2)
        m.fit(tr[f], tr[y], eval_set=[(ca[f], ca[y])], callbacks=[lgb.early_stopping(100, verbose=False)])
        p = m.predict_proba(te[f])[:, 1]
        line += f" | {nom}={ll(p, te[y].values).mean():.4f}"
        if nom == "toda" and pm: line += f" (corr con mercado {np.corrcoef(p, te[pm])[0,1]:.2f})"
    # por fase: anterior vs actual al inicio
    print(line, flush=True)
