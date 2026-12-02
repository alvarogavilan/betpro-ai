"""Familia F4: modelo logístico por encima del mercado simulado + vigilancia (1 apuesta por partido y mercado).
Rasgos: logit(P_mercado), goles hasta ahora (dummies), minuto, residuo de liga (% gol 1T liga - media),
residuo de equipos (temporada y últimos 10 vs liga), log(lambda equipos / lambda mercado) en A.
Entrenado en aprendizaje; umbral de valor (p*cuota >= u) elegido en elección; ciego intacto.
Uso: python3 -I modelo.py <base.pkl> <salida.json>"""
import sys, json, numpy as np
sys.path.insert(0, __file__.rsplit("/", 1)[0])
from nucleo import *
from sklearn.linear_model import LogisticRegression
import busqueda_util as BU
D = cargar(sys.argv[1]); P = ajustar(D); per = D["per"]; RESTO = P["RESTO"]
UMB = [1.00, 1.03, 1.05, 1.08, 1.10, 1.15, 1.20, 1.30]
out = {}
for U in ("A", "B"):
    for var in ("ingenuo", "estricto"):
        lam = (P["lamA"] if U == "A" else P["lamB"]); msk = (P["A"] if U == "A" else P["B"])
        lam = np.where(msk, lam, np.nan)
        for mkt in ("otro1T", "over15HT", "prox10"):
            F = None if var == "ingenuo" else factor_F(D, lam, RESTO, msk & (per == 0), "prox10" if mkt == "prox10" else "otro")
            mins = range(5, 36 if mkt == "prox10" else 41)
            filas = []
            for m in mins:
                k = D["K"][:, m]; pm = precios(lam, RESTO, F, m, k, mkt); Y = resultado(D, m, mkt)
                v = msk & np.isfinite(pm) & (pm > 0.01) & (pm < 0.99)
                if mkt == "over15HT": v &= k == 0
                X = BU.rasgos(D, P, U, pm, k, m)
                v &= np.isfinite(X).all(1)
                filas.append((m, v, X, Y, pm))
            # entrenamiento: aprendizaje, cada 3 minutos para reducir dependencia
            Xtr = np.vstack([X[v & (per == 0)] for m, v, X, Y, pm in filas if m % 3 == 0]); Ytr = np.concatenate([Y[v & (per == 0)] for m, v, X, Y, pm in filas if m % 3 == 0])
            lr = LogisticRegression(C=0.5, max_iter=2000).fit(Xtr, Ytr)
            # vigilancia: primer minuto con p*cuota >= u
            n = len(D["d"]); probs = np.full((n, len(filas)), np.nan); odds = np.full((n, len(filas)), np.nan); Ys = np.zeros((n, len(filas)))
            for j, (m, v, X, Y, pm) in enumerate(filas):
                pr = np.full(n, np.nan); pr[v] = lr.predict_proba(X[v])[:, 1]; probs[:, j] = pr; odds[:, j] = 1 / (pm * MARGEN); Ys[:, j] = Y
            # calibración del modelo en ciego (todas las filas)
            res = {}
            for u in UMB:
                val = probs * odds >= u
                first = np.where(val.any(1), val.argmax(1), -1)
                b = first >= 0; idx = np.arange(n)[b]; jj = first[b]
                y = Ys[idx, jj]; o = odds[idx, jj]; pp = per[idx]; dd = D["d"][idx]
                r = {}
                for q, nm in ((0, "L"), (1, "C"), (2, "T")):
                    s = pp == q
                    r[nm] = [int(s.sum()), round(100 * (y[s] * o[s] - 1).mean(), 1) if s.sum() else None, round(100 * y[s].mean(), 1) if s.sum() else None, round(float(np.median(o[s])), 2) if s.sum() else None]
                r["T_extra"] = BU.cobertura(dd[pp == 2], (y * o - 1)[pp == 2])
                res[str(u)] = r
            best = max(UMB, key=lambda u: (res[str(u)]["C"][1] or -99) if res[str(u)]["C"][0] >= 100 else -99)
            out[f"{U}|{var}|{mkt}"] = dict(coef=lr.coef_.round(3).tolist(), umbralElegido=best, elegido=res[str(best)], todos=res)
            e = res[str(best)]
            print(f"{U} {var:9} {mkt:9} u={best:.2f}  L {e['L']}  C {e['C']}  T {e['T']}")
json.dump(out, open(sys.argv[2], "w"), default=float)
