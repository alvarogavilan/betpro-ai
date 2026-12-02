"""Búsqueda exhaustiva de situaciones en directo con walk-forward estricto.
Aprendizaje <= 2024-06-30 | elección 2024-07..2025-06 | ciego 2025-07..2026-11.
Familias de reglas (celda -> se entra si la cuota >= cuota mínima = 1.05 / p_celda):
  F1 (minuto, goles)                         minuto 5..40, goles 0,1,2,3+
  F2 (minuto, goles, liga)                   minuto 10,15,...,40
  F3 (minuto, goles, tendencia equipos, expectativa mercado)  terciles calculados en aprendizaje
Mercados: otro1T (otro gol antes del descanso), over15HT (con 0-0), prox10 (gol en los próximos 10 min, m<=35).
Universos: A (ligas con cuota O/U Bet365 real), B (todas; mercado = modelo prepartido de liga+equipos).
Variantes del mercado en directo: ingenuo, estricto (F[k,m]), estrictoLiga (estricto + ajuste 1T por liga, solo A).
Uso: python3 -I busqueda.py <base.pkl> <salida.json>"""
import sys, json, numpy as np, collections
sys.path.insert(0, __file__.rsplit("/", 1)[0])
from nucleo import *
D = cargar(sys.argv[1]); P = ajustar(D); OUT = sys.argv[2]
RESTO = P["RESTO"]; per = D["per"]; li = D["li"]; NL = len(D["ligas"])
FECHAS_T = (20250701, 20261130)

def lam_universo(U, var):
    lam = P["lamA"] if U == "A" else P["lamB"]; msk = P["A"] if U == "A" else P["B"]
    lam = np.where(msk, lam, np.nan)
    if var == "estrictoLiga":
        L = msk & (per == 0); obs = np.bincount(li[L], D["g1"][L], NL); esp = np.bincount(li[L], lam[L], NL); n = np.bincount(li[L], minlength=NL)
        f = np.where(n > 0, (obs + 150) / (esp + 150), 1.0)
        lam = lam * f[li]
    return lam, msk

CACHE = {}
def mercado_prob(U, var, mkt, m):
    key = (U, var, mkt)
    if key not in CACHE:
        lam, msk = lam_universo(U, var)
        F = None if var == "ingenuo" else factor_F(D, lam, RESTO, msk & (per == 0), "prox10" if mkt == "prox10" else "otro")
        CACHE[key] = (lam, msk, F)
    lam, msk, F = CACHE[key]
    return precios(lam, RESTO, F, m, D["K"][:, m], mkt), msk

# terciles (aprendizaje) para F3
tend = D["s1"] - D["lg1"]
def terc(x, msk):
    q = np.nanquantile(x[msk & (per == 0)], [1 / 3, 2 / 3]); return np.where(np.isnan(x), -1, (x > q[0]).astype(int) + (x > q[1]).astype(int))

def evaluar(keys, valid, Y, odds, minN):
    """keys: entero por partido; devuelve dict key -> métricas por periodo."""
    out = {}
    k_all = keys[valid]; ks = np.unique(k_all)
    idx = {k: i for i, k in enumerate(ks)}; kk = np.full(len(keys), -1); kk[valid] = [idx[k] for k in k_all]
    G = len(ks)
    def p_hat(mask):
        s = mask & valid; n = np.bincount(kk[s], minlength=G); w = np.bincount(kk[s], Y[s], G); return n, w
    nL, wL = p_hat(per == 0); nLC, wLC = p_hat(per <= 1)
    res = {}
    for etapa, (n0, w0) in (("eleccion", (nL, wL)), ("ciego", (nLC, wLC))):
        p = np.where(n0 >= minN, w0 / np.maximum(n0, 1), np.nan)
        cmin = 1.05 / p
        cm = np.full(len(keys), np.nan); cm[valid] = cmin[kk[valid]]
        bet = valid & np.isfinite(cm) & (odds >= cm)
        ret = np.where(bet, Y * odds - 1, 0.0)
        pers = (0, 1) if etapa == "eleccion" else (2,)
        for pp in pers:
            s = bet & (per == pp)
            nb = np.bincount(kk[s], minlength=G); pr = np.bincount(kk[s], ret[s], G); hit = np.bincount(kk[s], Y[s], G); od = np.bincount(kk[s], odds[s], G)
            res[(etapa, pp)] = (nb, pr, hit, od)
        res[(etapa, "p")] = (p, n0)
    for i, k in enumerate(ks):
        r = {}
        for pp, nm in ((0, "L"), (1, "C")):
            nb, pr, hit, od = (a[i] for a in res[("eleccion", pp)])
            r[nm] = [int(nb), round(100 * pr / nb, 1) if nb else None, round(100 * hit / nb, 1) if nb else None]
        nb, pr, hit, od = (a[i] for a in res[("ciego", 2)])
        r["T"] = [int(nb), round(100 * pr / nb, 1) if nb else None, round(100 * hit / nb, 1) if nb else None, round(od / nb, 2) if nb else None]
        p, n0 = res[("eleccion", "p")]; r["pL"] = [round(float(p[i]), 4) if np.isfinite(p[i]) else None, int(n0[i])]
        p, n0 = res[("ciego", "p")]; r["pLC"] = [round(float(p[i]), 4) if np.isfinite(p[i]) else None, int(n0[i])]
        out[int(k)] = r
    return out, kk, ks

resultados = []; n_celdas = 0
for U in ("A", "B"):
    lamTer = terc(P["lamA"] if U == "A" else P["lamB"], P["A"] if U == "A" else P["B"]); tT = terc(tend, np.isfinite(tend))
    for var in (("ingenuo", "estricto", "estrictoLiga") if U == "A" else ("ingenuo", "estricto")):
        for mkt in ("otro1T", "over15HT", "prox10"):
            for m in range(5, 41):
                if mkt == "prox10" and m > 35: continue
                pm, msk = mercado_prob(U, var, mkt, m)
                odds = 1 / (pm * MARGEN); Y = resultado(D, m, mkt); k = np.minimum(D["K"][:, m], 3)
                valid = msk & np.isfinite(odds)
                if mkt == "over15HT": valid &= (k == 0)
                fams = [("F1", k, 150)]
                if m % 5 == 0:
                    fams += [("F2", k * 1000 + li, 40), ("F3", k * 100 + (tT + 1) * 10 + (lamTer + 1), 80)]
                for fam, keys, minN in fams:
                    v = valid & (keys >= 0)
                    if fam == "F3": v &= (tT >= 0) & (lamTer >= 0)
                    out, _, _ = evaluar(keys, v, Y, odds, minN)
                    for key, r in out.items():
                        if r["pL"][0] is None: continue
                        n_celdas += 1
                        r.update(U=U, var=var, mkt=mkt, m=m, fam=fam, key=key, k=key // {"F1": 1, "F2": 1000, "F3": 100}[fam])
                        if fam == "F2": r["liga"] = D["ligas"][key % 1000]
                        if fam == "F3": r["tend"] = (key % 100) // 10 - 1; r["lamT"] = key % 10 - 1
                        resultados.append(r)
print("celdas evaluadas (con muestra mínima en aprendizaje):", n_celdas)
json.dump(dict(n_celdas=n_celdas, K=P["K"], RESTO=P["RESTO"].tolist(), res=resultados), open(OUT, "w"))
