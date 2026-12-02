"""Cartera fiera: reparto del dinero entre deportes (pesos por estrategia) para maximizar días y meses verdes
con beneficio esperado FIABLE. Monte Carlo con incertidumbre de la ventaja (cada simulación saca la ventaja de su
distribución a posteriori) + incertidumbre del resultado. Calendario real de la prueba a ciegas ago-2025 → nov-2026."""
import json, itertools, numpy as np, pandas as pd
M = "../metodo/resultados/"
L = pd.read_csv(M + "ledger.csv.gz", parse_dates=["fecha"])
E = json.load(open(M + "estrategias.json"))["estrategias"]
POST = {k: (v["edge_encogido_pct"] / 100, v["edge_sd_pct"] / 100) for k, v in E.items()}
G = pd.read_csv("../sin_api/libro_ciego_empates_lgb.csv", parse_dates=["fecha"])
G = pd.DataFrame(dict(fecha=G.fecha, estrategia="GRATIS_EMPATE", cuota=G.cuota_b365_apertura, gano=(G.resultado == "ganada").astype(float),
                      pnl=G.pnl_eur / 100, ev=G.valor, clave="G|" + G.partido + G.fecha.astype(str), fase="ciego"))
POST["GRATIS_EMPATE"] = (0.012, 0.008)          # CLV medido 3,6 % (2024) → 1,8 % (2025) → 1,7 % (2026): se toma 1,2 ± 0,8
T = pd.read_csv("libro_1T_2goles_test.csv", parse_dates=["fecha"])
T = pd.DataFrame(dict(fecha=T.fecha, estrategia="P1T_2GOLES", cuota=T.cuota_liga, gano=T.y.astype(float), pnl=T.pnl_liga, ev=T.val_liga, clave=T.clave, fase="ciego"))
POST["P1T_2GOLES"] = (0.010, 0.025)            # +6,8 % si la casa solo mira la liga, −1,8 % si es casi tan lista: 1 ± 2,5 %
L = pd.concat([L, G, T], ignore_index=True)
L = L[(L.fase == "ciego") & (L.fecha >= "2025-08-01") & (L.fecha <= "2026-11-30")].copy()
L = L[L.estrategia != "F_FAV"]
# fútbol y NHL: una apuesta por partido y mercado, para la estrategia de más valor; NBA2 son variantes excluyentes
grupo = np.where(L.estrategia.str.startswith("NBA2"), L.estrategia, "otro")
L["g"] = grupo
L = L.sort_values("ev", ascending=False).drop_duplicates(["g", "clave"])
EST = sorted(L.estrategia.unique()); print(EST)
dias = pd.date_range("2025-08-01", "2026-11-30"); D = len(dias); di = {d: i for i, d in enumerate(dias)}
mes = dias.to_period("M"); MU = sorted(set(mes)); mi = np.array([MU.index(m) for m in mes]); NM = len(MU)
S = 500; rng = np.random.default_rng(11)
X = {}; R = {}; ACT = {}; EXP = {}
for e in EST:
    P = L[L.estrategia == e]; ix = P.fecha.dt.normalize().map(di).values; cu = P.cuota.values
    mu, sd = POST[e]
    ed = rng.normal(mu, sd, S)[:, None]                                  # incertidumbre de la ventaja
    p = np.clip((1 + ed) / cu[None, :], 0.001, 0.999)
    W = rng.random((S, len(cu))) < p
    pnl = np.where(W, cu[None, :] - 1, -1.0)
    Xe = np.zeros((S, D))
    for s in range(S): Xe[s] = np.bincount(ix, pnl[s], D)
    X[e] = Xe.astype(np.float32); R[e] = np.bincount(ix, P.pnl.values, D); ACT[e] = np.bincount(ix, minlength=D) > 0
    EXP[e] = mu * len(cu)
    print(f"{e:14s} n={len(cu):5d} ventaja {100*mu:+.2f} ± {100*sd:.2f} %  P(ventaja>0)={100*(1-__import__('statistics').NormalDist(mu,sd).cdf(0)):.0f} %")
NBA2 = [e for e in EST if e.startswith("NBA2")]; OTR = [e for e in EST if e not in NBA2]
NIV = [0, 0.5, 1, 1.5, 2]
def evalua(w, full=False):
    act = np.zeros(D, bool); tot = np.zeros((S, D), np.float32); real = np.zeros(D); esp = 0
    for e, k in w.items():
        if k <= 0: continue
        tot += k * X[e]; act |= ACT[e]; real += k * R[e]; esp += k * EXP[e]
    if not act.any(): return None
    Mm = np.stack([tot[:, mi == j].sum(1) for j in range(NM)], 1)
    T_ = tot.sum(1)
    vac = 30.4 * (1 - act.mean())
    r = dict(esperado=100 * esp, p50=100 * float(np.median(T_)), p10=100 * float(np.percentile(T_, 10)), p90=100 * float(np.percentile(T_, 90)),
             p_ganar=100 * float((T_ > 0).mean()), p_mes=100 * float((Mm > 0).mean()), dias_verdes=100 * float((tot[:, act] > 0).mean()),
             vacios=vac, real=100 * real.sum(), dias_verdes_real=100 * float((real[act] > 0).mean()), meses_verdes_real=int((np.bincount(mi, real, NM) > 0).sum()),
             apuestas_mes=sum(k * 0 + (L.estrategia == e).sum() for e, k in w.items() if k > 0) / NM, stake_mes=100 * sum(k * (L.estrategia == e).sum() for e, k in w.items()) / NM)
    if full:
        cum = np.cumsum(tot[:200], 1); dd = (np.maximum.accumulate(cum, 1) - cum).max(1)
        r.update(bache_p50=100 * float(np.median(dd)), bache_p90=100 * float(np.percentile(dd, 90)),
                 meses_verdes_p10_50_90=[float(x) for x in np.percentile((Mm > 0).sum(1), [10, 50, 90])],
                 mes_p10_50_90=[100 * float(x) for x in np.percentile(Mm, [10, 50, 90])],
                 d={str(dias[i].date()): round(100 * real[i]) for i in range(D) if act[i]},
                 meses={str(MU[j]): [round(100 * float(np.bincount(mi, real, NM)[j])), round(100 * float(np.median(Mm[:, j])))] for j in range(NM)})
    return r
# búsqueda: subida por coordenadas desde muchos arranques, para varios objetivos; se guarda todo lo evaluado
vistos = {}
def clave(w): return tuple(sorted((e, k) for e, k in w.items() if k > 0))
def ev(w):
    c = clave(w)
    if c not in vistos: vistos[c] = evalua(dict(c))
    return vistos[c]
OBJ = {"mes": lambda r: r["p_mes"] + 0.0 * r["esperado"], "dias": lambda r: r["dias_verdes"] - (5 if r["vacios"] > 4 else 0) * (r["vacios"] - 4),
       "ganar": lambda r: r["p_ganar"], "equilibrio": lambda r: r["p_mes"] + 0.5 * r["dias_verdes"] + 0.5 * r["p_ganar"] - 3 * max(0, r["vacios"] - 4)}
for nombre, f in OBJ.items():
    for arranque in range(25):
        w = {e: float(rng.choice(NIV)) for e in OTR}; nb = rng.choice(["-"] + NBA2)
        for e in NBA2: w[e] = 1.0 if e == nb else 0.0
        mejor = ev(w); mejor = f(mejor) if mejor else -1e9
        for _ in range(6):
            mejora = False
            for e in OTR + ["NBA2"]:
                ops = [{**w, e: k} for k in NIV] if e != "NBA2" else [{**w, **{x: (1.0 if x == y else 0.0) for x in NBA2}} for y in ["-"] + NBA2]
                for w2 in ops:
                    r = ev(w2)
                    if r and f(r) > mejor + 1e-9: mejor, w, mejora = f(r), w2, True
            if not mejora: break
    print(nombre, len(vistos))
F = pd.DataFrame([dict(pesos=" ".join(f"{e}:{k:g}" for e, k in c), **r) for c, r in vistos.items() if r])
F.to_csv("busqueda_pesos.csv", index=False)
print(len(F), "repartos evaluados")
pd.set_option("display.width", 250)
for col in ["p_mes", "dias_verdes", "p_ganar", "esperado"]:
    print("== mejor por", col); print(F[F.vacios <= 4].nlargest(5, col)[["pesos", "esperado", "p50", "p10", "p90", "p_ganar", "p_mes", "dias_verdes", "vacios", "real", "stake_mes"]].round(1).to_string())
