"""Selección diaria definitiva: ¿qué apuestas de cada día conviene hacer para acabar en verde el máximo de días y ganar más?
Compara políticas de selección sobre el calendario real de la prueba a ciegas (ago-2025 → nov-2026), con banca de 400 €.
Monte Carlo con incertidumbre de la ventaja por estrategia (posterior encogida) y ventaja por pick proporcional a su valor."""
import json, numpy as np, pandas as pd
from statistics import NormalDist
M = "../metodo/resultados/"
L = pd.read_csv(M + "ledger.csv.gz", parse_dates=["fecha"])
E = json.load(open(M + "estrategias.json"))["estrategias"]
POST = {k: (v["edge_encogido_pct"] / 100, v["edge_sd_pct"] / 100) for k, v in E.items()}
G = pd.read_csv("../sin_api/libro_ciego_empates_lgb.csv", parse_dates=["fecha"])
G = pd.DataFrame(dict(fecha=G.fecha, estrategia="GRATIS_EMPATE", cuota=G.cuota_b365_apertura, gano=(G.resultado == "ganada").astype(float),
                      pnl=G.pnl_eur / 100, ev=G.valor, clave="G|" + G.partido + G.fecha.astype(str), fase="ciego"))
POST["GRATIS_EMPATE"] = (0.012, 0.008)
T = pd.read_csv("libro_1T_2goles_test.csv", parse_dates=["fecha"])
T = pd.DataFrame(dict(fecha=T.fecha, estrategia="P1T_2GOLES", cuota=T.cuota_liga, gano=T.y.astype(float), pnl=T.pnl_liga, ev=T.val_liga, clave=T.clave, fase="ciego"))
POST["P1T_2GOLES"] = (0.010, 0.025)
L = pd.concat([L, G, T], ignore_index=True)
L = L[(L.fase == "ciego") & (L.fecha >= "2025-08-01") & (L.fecha <= "2026-11-30")].copy()
L["g"] = np.where(L.estrategia.str.startswith("NBA2"), L.estrategia, "otro")
L = L.sort_values("ev", ascending=False).drop_duplicates(["g", "clave"])
BANCA, U = 400, 400 * 0.005                                   # 1 unidad = 2 €
PESOS = {"NBA1": 1.5, "P1T_2GOLES": 1.5, "NBA2_K2": 1, "GRATIS_EMPATE": 0.5, "F_R": 0.5, "TENIS_CLV": 0.5, "NHL_R1": 0.5}
AMPLIA = {**PESOS, "F_EMPATE": 0.5, "ESPORTS_ELO": 0.5, "NHL_R2": 0.5, "F_AH": 0.5}   # todo lo que tiene P(ventaja>0) razonable
B = L[L.estrategia.isin(AMPLIA)].copy().reset_index(drop=True)
B["dia"] = B.fecha.dt.normalize()
# ventaja de cada pick: la de su estrategia, repartida según su valor (media 1 dentro de la estrategia)
r = np.ones(len(B))
for e, ix in B.groupby("estrategia").groups.items():
    v = B.loc[ix, "ev"].astype(float); m = v.mean()
    if m > 0.005: r[ix] = np.clip(v / m, 0.25, 2.5) / np.clip(v / m, 0.25, 2.5).mean()
B["r"] = r
mu = B.estrategia.map(lambda e: POST[e][0]).values
B["edge_pick"] = mu * B.r.values
B["p_gana"] = (1 + B.edge_pick) / B.cuota
dias = pd.date_range("2025-08-01", "2026-11-30"); D = len(dias); di = {d: i for i, d in enumerate(dias)}
B["i"] = B.dia.map(di); mes = dias.to_period("M"); MU = sorted(set(mes)); mi = np.array([MU.index(m) for m in mes]); NM = len(MU)
S = 2000; rng = np.random.default_rng(2026)
EST = sorted(B.estrategia.unique())
ED = {e: rng.normal(POST[e][0], POST[e][1], S) for e in EST}       # incertidumbre de la ventaja (común a todos los picks de la estrategia)
ed = np.stack([ED[e] for e in B.estrategia]).T * B.r.values[None, :]   # S × n
P = np.clip((1 + ed) / B.cuota.values[None, :], 0.001, 0.999)
WIN = rng.random(P.shape) < P

def politica(nombre, sel, stake):
    sel = np.asarray(sel, bool); st = np.where(sel, stake, 0.0)
    pnl = np.where(WIN, B.cuota.values - 1, -1.0) * st[None, :]
    tot = np.zeros((S, D));
    for s in range(S): tot[s] = np.bincount(B.i.values, pnl[s], D)
    act = np.bincount(B.i.values[sel], minlength=D) > 0
    Mm = np.stack([tot[:, mi == j].sum(1) for j in range(NM)], 1)
    real = np.bincount(B.i.values, B.pnl.values * st, D)
    esp = (B.edge_pick.values * st).sum()
    cum = np.cumsum(tot[:400], 1); dd = (np.maximum.accumulate(cum, 1) - cum).max(1)
    out = dict(politica=nombre, apuestas_dia=sel.sum() / max(act.sum(), 1), stake_dia=st.sum() / max(act.sum(), 1),
               dias_con_apuesta=100 * act.mean(), dias_verdes=100 * float((tot[:, act] > 0).mean()), dias_rojos=100 * float((tot[:, act] < 0).mean()),
               meses_verdes=100 * float((Mm > 0).mean()), esperado_mes=esp / NM, mes_p10=float(np.percentile(Mm, 10)), mes_p50=float(np.median(Mm)),
               p_ganar_16m=100 * float((tot.sum(1) > 0).mean()), bache_p90=float(np.percentile(dd, 90)),
               real_total=float(real.sum()), real_dias_verdes=100 * float((real[act] > 0).mean()), real_meses_verdes=int((np.bincount(mi, real, NM) > 0).sum()))
    return out, dict(real=real, act=act, Mm=Mm, tot=tot, st=st)

base_st = B.estrategia.map(AMPLIA).values * U
fiera_sel = B.estrategia.isin(PESOS).values
fiera_st = B.estrategia.map(lambda e: PESOS.get(e, 0)).values * U
ev_eur = B.edge_pick.values * fiera_st
rank = B.assign(v=ev_eur).groupby("i").v.rank(ascending=False, method="first").values
kelly = np.clip(B.edge_pick.values / (B.cuota.values - 1), 0, None); kelly_st = kelly / kelly[fiera_sel].mean() * fiera_st.mean()
kelly_st = np.clip(np.round(kelly_st * 2) / 2, 0.5, 8) * (kelly > 0)
pos = B.edge_pick.values > 0
POL = {
  "1 · Cartera fiera actual (todas)": (fiera_sel, fiera_st),
  "2 · Fiera, máx. 4 al día": (fiera_sel & (rank <= 4), fiera_st),
  "3 · Fiera, máx. 8 al día": (fiera_sel & (rank <= 8), fiera_st),
  "4 · Solo picks con ventaja ≥ media": (fiera_sel & (B.r.values >= 1), fiera_st),
  "5 · Solo cuotas ≤ 2,20 (más aciertos)": (fiera_sel & (B.cuota.values <= 2.2), fiera_st),
  "6 · Fiera con importe según ventaja (Kelly ¼)": (fiera_sel & pos, kelly_st),
  "7 · Amplia: todo lo que tiene ventaja": (B.estrategia.isin(AMPLIA).values, base_st),
  "8 · Amplia con importe según ventaja": (B.estrategia.isin(AMPLIA).values & pos, np.clip(np.round(kelly / kelly[fiera_sel].mean() * fiera_st.mean() * 2) / 2, 0.5, 8) * (kelly > 0)),
}
k8 = POL["8 · Amplia con importe según ventaja"][1]; s8 = POL["8 · Amplia con importe según ventaja"][0]
POL["9 · Amplia por ventaja, sin 1X2 ni tenis (casi sin ventaja)"] = (s8 & ~B.estrategia.isin(["F_R", "TENIS_CLV"]).values, k8)
POL["10 · Amplia por ventaja, solo importes ≥ 1 €"] = (s8 & (k8 >= 1), k8)
POL["11 · Amplia por ventaja, ≥ 1 € y máx. 6 al día"] = (s8 & (k8 >= 1) & (B.assign(v=B.edge_pick.values * k8).groupby("i").v.rank(ascending=False, method="first").values <= 6), k8)
# 12: estudio de fallos (scripts/comite/fallos): los NBA perdidos se concentran en ventaja prevista baja. Umbral elegido
# en la 1ª mitad de la prueba ciega (mediana 0,044) y comprobado en la 2ª: +18,9 % (103 picks) frente a +3,1 % de todos.
nba_flojo = (B.estrategia.values == "NBA2_K2") & (B.ev.values < 0.044)
POL["12 · Política 10 sin NBA de ventaja prevista < 4,4 %"] = (s8 & (k8 >= 1) & ~nba_flojo, k8)
RES, DET = [], {}
for k, (sel, st) in POL.items():
    o, d = politica(k, sel, st); RES.append(o); DET[k] = d; print({a: (round(b, 1) if isinstance(b, float) else b) for a, b in o.items()})
R = pd.DataFrame(RES)
# definitivo: el que más días y meses verdes da sin perder beneficio esperado (puntuación equilibrada)
R["puntos"] = R.dias_verdes + R.meses_verdes + 0.5 * R.p_ganar_16m + 0.05 * R.esperado_mes
best = R.loc[R.puntos.idxmax(), "politica"]; print("DEFINITIVO:", best)
d = DET[best]
# calendario: por mes (esperado sin suerte, P(mes verde), real a ciegas) y día a día (real a ciegas)
cal = []
for j, m in enumerate(MU):
    cal.append(dict(mes=str(m), esperado=round(float(np.median(d["Mm"][:, j])), 1), p_verde=round(100 * float((d["Mm"][:, j] > 0).mean())),
                    p10=round(float(np.percentile(d["Mm"][:, j], 10)), 1), p90=round(float(np.percentile(d["Mm"][:, j], 90)), 1),
                    real=round(float(np.bincount(mi, d["real"], NM)[j]), 1)))
dia = {str(dias[i].date()): [round(float(d["real"][i]), 1), round(100 * float((d["tot"][:, i] > 0).mean()))] for i in range(D) if d["act"][i]}
# qué deporte aporta cada día de la semana (apuestas y € esperados por día)
sel, st = POL[best]; Bs = B[np.asarray(sel, bool)].assign(st=st[np.asarray(sel, bool)])
Bs["dow"] = Bs.dia.dt.dayofweek; Bs["e_eur"] = Bs.edge_pick * Bs.st
sem = Bs.groupby(["dow", "estrategia"]).agg(n=("st", "size"), eur=("e_eur", "sum")).reset_index()
sem["n"] = sem.n / (len(dias) / 7); sem["eur"] = sem.eur / (len(dias) / 7)
semana = {int(k): {e: [round(float(a), 2), round(float(b), 2)] for e, a, b in zip(g.estrategia, g.n, g.eur)} for k, g in sem.groupby("dow")}
estr = []
for e in EST:
    m_, s_ = POST[e]
    estr.append(dict(e=e, n=int((B.estrategia == e).sum()), cuota=float(B[B.estrategia == e].cuota.median()), ventaja=round(100 * m_, 2), sd=round(100 * s_, 2),
                     p_pos=round(100 * (1 - NormalDist(m_, s_).cdf(0))), peso=AMPLIA.get(e, 0), en_fiera=e in PESOS))
json.dump(dict(politicas=R.round(2).to_dict("records"), definitivo=best, calendario=cal, dias=dia, semana=semana, estrategias=estr, banca=BANCA, sims=S),
          open("definitivo.json", "w"), ensure_ascii=False)
pd.set_option("display.width", 250); print(R.round(1).to_string()); print(pd.DataFrame(cal).to_string())
