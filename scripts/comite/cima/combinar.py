"""Búsqueda exhaustiva de todas las combinaciones de estrategias (prueba a ciegas, 100 €/apuesta).
Para cada combinación: beneficio real, esperado (ventaja encogida), % días verdes, meses verdes, días vacíos,
racha sin apuesta, peor bache, y Monte Carlo con la ventaja realista (P mes verde, P año verde)."""
import json, itertools, numpy as np, pandas as pd
M = "../metodo/resultados/"
L = pd.read_csv(M + "ledger.csv.gz", parse_dates=["fecha"])
E = json.load(open(M + "estrategias.json"))["estrategias"]
edge = {k: v["edge_encogido_pct"] / 100 for k, v in E.items()}
G = pd.read_csv("../sin_api/libro_ciego_empates_lgb.csv", parse_dates=["fecha"])
G = pd.DataFrame(dict(fecha=G.fecha, estrategia="GRATIS_EMPATE", cuota=G.cuota_b365_apertura, gano=(G.resultado == "ganada").astype(int),
                      pnl=G.pnl_eur / 100, ev=G.valor, clave=G.partido + G.fecha.astype(str), fase="ciego"))
edge["GRATIS_EMPATE"] = 0.012
L = pd.concat([L, G], ignore_index=True)
L = L[L.fase == "ciego"]
# periodo común: ago-2025 → nov-2026 (donde hay datos de casi todo)
L = L[(L.fecha >= "2025-08-01") & (L.fecha <= "2026-11-30")]
L = L.sort_values("ev", ascending=False).reset_index(drop=True)
EST = sorted(L.estrategia.unique())
dias = pd.date_range("2025-08-01", "2026-11-30"); D = len(dias); di = {d: i for i, d in enumerate(dias)}
meses = dias.to_period("M"); mu = sorted(set(meses)); mi = np.array([mu.index(m) for m in meses])
EIDX = L.estrategia.values; CL = pd.factorize(L.clave)[0]; IX = L.fecha.dt.normalize().map(di).values
PNL = L.pnl.values * 100; CU = L.cuota.values; ED = L.estrategia.map(edge).fillna(0).values
rng = np.random.default_rng(7)
def filas_de(comb):
    m = np.isin(EIDX, comb); idx = np.flatnonzero(m)
    _, first = np.unique(CL[idx], return_index=True)      # una apuesta por partido/mercado (la de más valor)
    return np.sort(idx[first])
def mc(comb, sims=600):
    r = filas_de(comb); cu = CU[r]; ix = IX[r]; p = np.clip((1 + ED[r]) / cu, 0, 0.99)
    W = rng.random((sims, len(r))) < p; pnl = np.where(W, (cu - 1) * 100, -100.0)
    Dm = np.zeros((sims, D))
    for s_ in range(sims): Dm[s_] = np.bincount(ix, pnl[s_], D)
    act = np.bincount(ix, minlength=D) > 0
    Mm = np.stack([Dm[:, mi == k].sum(1) for k in range(len(mu))], 1); tot = Dm.sum(1)
    # P(mes verde) en 12 meses futuros remuestreando meses
    return dict(p_mes_verde=round(100 * (Mm > 0).mean(), 1), p_periodo_verde=round(100 * (tot > 0).mean(), 1),
                dias_verdes_esp=round(100 * (Dm[:, act] > 0).mean(), 1), meses_verdes_esp=round(float((Mm > 0).sum(1).mean()), 1),
                p5=round(float(np.percentile(tot, 5))), p50=round(float(np.percentile(tot, 50))), p95=round(float(np.percentile(tot, 95))),
                bache_p50=round(float(np.median([(np.maximum.accumulate(np.cumsum(x)) - np.cumsum(x)).max() for x in Dm[:200]]))))
GR = [["", "NBA2_K1", "NBA2_K2", "NBA2_K3"], ["", "NBA1"], ["", "NHL_R1", "NHL_R2", "NHL_R3", "NHL_R1+NHL_R2"],
      ["", "F_EMPATE", "GRATIS_EMPATE", "F_EMPATE+GRATIS_EMPATE"], ["", "F_R"], ["", "F_AH"], ["", "F_FAV"], ["", "TENIS_CLV"], ["", "ESPORTS_ELO"]]
filas = []
for ch in itertools.product(*GR):
    comb = [x for c in ch for x in c.split("+") if x]
    if not comb: continue
    r = filas_de(comb); ix = IX[r]
    eur = np.bincount(ix, PNL[r], D); n = np.bincount(ix, minlength=D); esp = np.bincount(ix, ED[r] * 100, D)
    act = n > 0; cum = np.cumsum(eur); dd = float((np.maximum.accumulate(cum) - cum).max())
    Mr = np.bincount(mi, eur, len(mu))
    vac = 0; mv = 0
    for a in act: vac = 0 if a else vac + 1; mv = max(mv, vac)
    filas.append(dict(comb="+".join(comb), k=len(comb), apuestas=int(n.sum()), real=round(eur.sum()), esperado=round(esp.sum()),
        roi_real=round(100 * eur.sum() / (100 * n.sum()), 2), roi_esp=round(100 * esp.sum() / (100 * n.sum()), 2),
        dias_con=int(act.sum()), pct_dias_con=round(100 * act.mean(), 1), vacios_mes=round(30.4 * (1 - act.mean()), 1),
        max_vacio=mv, pct_verde_real=round(100 * (eur[act] > 0).mean(), 1),
        meses_verdes_real=int((Mr > 0).sum()), meses=len(mu), bache=round(dd), ap_dia=round(n.sum() / max(act.sum(), 1), 1)))
F = pd.DataFrame(filas)
# solo combinaciones con ventaja esperada positiva para Monte Carlo (las que tienen sentido)
F = F.sort_values("esperado", ascending=False)
cand = F[F.esperado > 0].copy()
# preselección: top por varios criterios
sel = set(cand.nlargest(80, "esperado").comb) | set(cand.nlargest(40, "pct_dias_con").comb) | set(cand.nlargest(40, "real").comb) \
      | set(cand[cand.vacios_mes <= 4].nlargest(80, "esperado").comb) | set(cand.nlargest(40, "roi_esp").comb) | set(cand[cand.k <= 2].comb)
mcr = {c: mc(c.split("+")) for c in sel}
for c, v in mcr.items():
    for kk, vv in v.items(): F.loc[F.comb == c, kk] = vv
F.to_csv("combinaciones.csv", index=False)
print(len(F), "combinaciones;", len(sel), "con Monte Carlo")
print(F.dropna().sort_values("p_mes_verde", ascending=False).head(15).to_string())
