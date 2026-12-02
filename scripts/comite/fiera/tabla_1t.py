"""Tabla de entrada en directo (independiente de la casa): frecuencia REAL del «otro gol antes del descanso»
por minuto, goles y tipo de liga, medida en 2022-2024 y comprobada a ciegas en jul 2025-nov 2026, con la cuota mínima
para entrar (5 % por encima de la justa). Además, libro a ciegas de la regla «2 goles hacia el min 20» del usuario."""
import json, sys, numpy as np, pandas as pd
src = open("primera_parte.py").read().split("celdas = []")[0]
sys.argv = ["x", sys.argv[1]]; exec(src)
D["tipo"] = np.where(D.lg >= .74, "liga goleadora (≥ 74 % con gol en la 1ª parte)", np.where(D.lg >= .68, "liga normal", "liga cerrada (< 68 %)"))
out = []
for (m, g, t), X in D.groupby(["m", "g", "tipo"]):
    a, b = X[X.fase == "train"], X[X.fase == "test"]
    if len(a) < 300 or len(b) < 150: continue
    pa, pb = a.y.mean(), b.y.mean(); se = np.sqrt(pb * (1 - pb) / len(b))
    out.append(dict(m=int(m), g=int(g), tipo=t, n_train=len(a), pct_train=round(100 * pa, 1), n_test=len(b), pct_test=round(100 * pb, 1),
                    dif=round(100 * (pb - pa), 1), estable=bool(abs(pb - pa) < 2.5 * se + .01), cuota_min=round(1.05 / min(pa, pb), 2)))
json.dump(out, open("tabla_1t.json", "w"), ensure_ascii=False)
est = sum(o["estable"] for o in out); print(len(out), "situaciones;", est, "estables entre 2022-24 y la prueba a ciegas")
# libro de la regla 2 goles ~ minuto 20, cuota >= 1.70 (casa que solo mira liga + reloj)
R = D[(D.m == 20) & (D.g == 2) & (D.p_met >= .55) & (D.cuota_liga >= 1.70)]
for fz, X in R.groupby("fase"): print(fz, len(X), round(100 * X.y.mean(), 1), round(100 * X.pnl_liga.mean(), 2), round(100 * X.pnl_dura.mean(), 2))
T = R[R.fase == "test"]
T.assign(clave="1T|" + T.f.astype(str) + "|" + T.li.astype(str) + "|" + T.index.astype(str))[["fecha", "clave", "cuota_liga", "y", "pnl_liga", "val_liga"]].to_csv("libro_1T_2goles_test.csv", index=False)
