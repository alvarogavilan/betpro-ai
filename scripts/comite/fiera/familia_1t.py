"""Familia de reglas de 1ª parte: todas las situaciones (minuto, goles, liga) que ganan en entrenamiento Y validación
con la casa «sin efecto del marcador» (opt), elegidas sin mirar la prueba. Una apuesta por partido (la primera que salte).
Se mide a ciegas con los tres supuestos de mercado."""
import json, sys, numpy as np, pandas as pd
src = open("primera_parte.py").read().split("celdas = []")[0]
sys.argv = ["x", sys.argv[1]]; exec(src)
R = json.load(open("resultados_primera_parte.json"))
D["mid"] = D.f.astype(str) + "|" + D.li.astype(str) + "|" + D.prob.round(5).astype(str)   # identificador de partido
reglas = []
for s in ("opt",):
    for o in R[s]["top"]:
        pass
# reconstruir todas las celdas que pasan train+valid (opt) con tamaño suficiente
import itertools
G = {k: v for k, v in D.groupby(["m", "g"])}
sel = []
for m, g, lgmin, pmin, cmin in itertools.product(MINS, [0, 1, 2, 3], [0, .70, .74], [.45, .55, .62], [1.40, 1.50, 1.70, 2.0]):
    X = G.get((m, g))
    if X is None: continue
    X = X[(X.lg >= lgmin) & (X.p_met >= pmin) & (X.cuota_opt >= cmin)]
    tr, va = X[X.fase == "train"], X[X.fase == "valid"]
    if len(tr) < 300 or len(va) < 80: continue
    a, b = tr.pnl_opt.mean(), va.pnl_opt.mean()
    if a > 0.02 and b > 0.02: sel.append(dict(m=m, g=g, lg=lgmin, p=pmin, c=cmin, tr=a, va=b, n=len(tr)))
print(len(sel), "reglas pasan entrenamiento y validación")
S = pd.DataFrame(sel).sort_values(["m", "g", "tr"], ascending=[True, True, False]).drop_duplicates(["m", "g"])  # la mejor por situación
print(S.to_string())
mask = np.zeros(len(D), bool)
for r in S.itertuples():
    mask |= ((D.m == r.m) & (D.g == r.g) & (D.lg >= r.lg) & (D.p_met >= r.p) & (D.cuota_opt >= r.c)).values
F = D[mask].sort_values(["mid", "m"]).drop_duplicates("mid")          # una apuesta por partido: la primera
out = {"reglas": S.round(4).to_dict("records")}
for fz, X in F.groupby("fase"):
    out[fz] = {s: dict(n=len(X), acierto=round(100 * X.y.mean(), 1), roi=round(100 * X[f"pnl_{s}"].mean(), 2), cuota=round(X[f"cuota_{s}"].mean(), 2)) for s in ("liga", "opt", "dura")}
    print(fz, out[fz])
T = F[F.fase == "test"]
T.assign(clave="1TF|" + T.mid)[["fecha", "clave", "m", "g", "cuota_opt", "cuota_dura", "y", "pnl_opt", "pnl_dura", "val_opt"]].to_csv("libro_1T_familia_test.csv", index=False)
json.dump(out, open("familia_1t.json", "w"), ensure_ascii=False, default=float)
