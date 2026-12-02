"""Calendarios verde/rojo a 100 € por apuesta, con lo que pasó de verdad (prueba a ciegas) y lo esperable (ventaja
encogida del matemático del comité). Uso: python3 calendarios.py  → calendarios.json y calendarios.html"""
import json, pandas as pd, numpy as np, itertools
M = "../metodo/resultados/"
L = pd.read_csv(M + "ledger.csv.gz", parse_dates=["fecha"])
E = json.load(open(M + "estrategias.json"))["estrategias"]
edge = {k: v["edge_encogido_pct"] / 100 for k, v in E.items()}
STAKE = 100
CART = {
    "Recomendada (lo más sólido)": ["NBA2_K2", "NBA1", "F_EMPATE", "F_AH", "NHL_R1", "NHL_R2"],
    "Máximos días verdes con ventaja": ["NBA2_K1", "NBA1", "F_EMPATE", "NHL_R1"],
    "Solo NBA (1 diaria)": ["NBA2_K1"],
    "Solo NBA (2 diarias)": ["NBA2_K2"],
    "Solo empates con valor": ["F_EMPATE"],
    "Todo junto (incluye tenis y esports)": ["NBA2_K2", "NBA1", "F_EMPATE", "F_AH", "NHL_R1", "NHL_R2", "TENIS_CLV", "ESPORTS_ELO"],
}
def calc(estr, fase=("ciego",)):
    P = L[L.estrategia.isin(estr) & L.fase.isin(fase)].copy()
    P = P.sort_values("ev", ascending=False).drop_duplicates(["clave"])          # un partido/mercado, una apuesta
    P["dia"] = P.fecha.dt.normalize(); P["eur"] = P.pnl * STAKE
    P["esp"] = P.estrategia.map(edge).fillna(0) * STAKE
    D = P.groupby("dia").agg(n=("eur", "size"), g=("gano", "sum"), eur=("eur", "sum"), esp=("esp", "sum"))
    todos = pd.date_range(P.dia.min(), P.dia.max())
    M_ = P.groupby(P.dia.dt.to_period("M")).agg(eur=("eur", "sum"), esp=("esp", "sum"), n=("eur", "size"))
    cum = P.sort_values("fecha").eur.cumsum(); dd = float((cum.cummax() - cum).max())
    roja = mr = 0
    for d in todos:
        v = D.eur.get(d)
        roja = roja + 1 if (v is not None and v < 0) else (0 if v is not None and v > 0 else roja); mr = max(mr, roja)
    meses_n = len(M_)
    return dict(apuestas=len(P), cuota=round(P.cuota.mean(), 2), acierto=round(100 * P.gano.mean(), 1),
                real=round(P.eur.sum()), roi_real=round(100 * P.pnl.mean(), 1), esperado=round(P.esp.sum()),
                roi_esperado=round(100 * P.esp.sum() / (STAKE * len(P)), 2), esperado_mes=round(P.esp.sum() / meses_n),
                real_mes=round(P.eur.sum() / meses_n),
                dias=len(D), dias_cal=len(todos), verdes=int((D.eur > 0).sum()), rojos=int((D.eur < 0).sum()),
                pct_verde=round(100 * (D.eur > 0).mean(), 1), meses_verdes=int((M_.eur > 0).sum()), meses=meses_n,
                peor_racha_roja=mr, peor_bache=round(dd), mejor_dia=round(D.eur.max()), peor_dia=round(D.eur.min()),
                por_estrategia={k: dict(n=int(len(g)), real=round(g.eur.sum()), roi=round(100 * g.pnl.mean(), 1), edge=round(100 * edge.get(k, 0), 2)) for k, g in P.groupby("estrategia")},
                meses_eur={str(k): [round(v.eur), round(v.esp), int(v.n)] for k, v in M_.iterrows()},
                d={str(k.date()): [int(v.n), int(v.g), round(v.eur)] for k, v in D.iterrows()})
R = {k: calc(v) for k, v in CART.items()}
G = pd.read_csv("../sin_api/libro_ciego_empates_lgb.csv", parse_dates=["fecha"])
G = pd.DataFrame(dict(fecha=G.fecha, estrategia="GRATIS_EMPATE", cuota=G.cuota_b365_apertura, gano=(G.resultado == "ganada").astype(int), pnl=G.pnl_eur / 100, ev=G.valor, clave=G.partido + G.fecha.astype(str), fase="ciego"))
edge["GRATIS_EMPATE"] = 0.012   # mitad del CLV medido a ciegas (+2,46 %), por prudencia
L = pd.concat([L, G], ignore_index=True)
R["Picks gratis sin API (empates a la apertura)"] = calc(["GRATIS_EMPATE"])
R["Empates 2019-2026 (histórico largo)"] = calc(["F_EMPATE"], ("pre", "ciego"))
for k, r in R.items():
    print(f"{k:40s} {r['apuestas']:5d} ap · real {r['real']:+7d} € ({r['roi_real']:+.1f} %) · esperado {r['esperado']:+6d} € ({r['roi_esperado']:+.2f} %) · "
          f"días verdes {r['pct_verde']} % ({r['verdes']}/{r['dias']}) · meses {r['meses_verdes']}/{r['meses']} · bache {r['peor_bache']} € · racha roja {r['peor_racha_roja']}")
json.dump(R, open("calendarios.json", "w"), ensure_ascii=False)
