"""Cartera final del comité: une las apuestas de la prueba a ciegas de cada deporte en el mismo periodo
(1-jul-2025 a 30-nov-2026) y mide día a día. Unidad = 1 apuesta (stake plano).
Fútbol (cobertura): núcleo = empate con valor sharp ≥ 0, cuota 2.0-4.5; amplia = regla R (1X2 + AH, valor ≥ -1 %, cuota 1.5-4.5).
NBA: totales a la apertura (regla final). NHL: R1 (+R2 en la amplia). Tenis CLV: solo en la amplia (candidato en papel).
Uso: python3 cartera.py <tabla.pkl> <salida.json>"""
import sys, json
import pandas as pd, numpy as np
TAB, OUT = sys.argv[1:3]
A, B = pd.Timestamp("2025-07-01"), pd.Timestamp("2026-11-30")
t = pd.read_pickle(TAB); t = t[(t.fecha >= A) & (t.fecha <= B)]
def futbol(df, lados, lo, hi, tmin, tmax=0.30):
    s = df[df.lado.isin(lados) & (df.v_sharp >= tmin) & (df.v_sharp <= tmax) & (df.cuota >= lo) & (df.cuota < hi)]
    s = s.sort_values("v_sharp", ascending=False).drop_duplicates(["partido", "mercado"])
    return pd.DataFrame(dict(dia=s.fecha.dt.normalize(), deporte="Fútbol", pnl=s.pl, cuota=s.cuota))
print("lados:", sorted(t.lado.unique()))
f_nucleo = futbol(t[t.mercado == "1X2"], ["D"], 2.0, 4.5, 0.0)
lados_R = [l for l in t.lado.unique() if l in ("D", "H", "A") or l.startswith("AH")]
f_amplia = futbol(t[t.mercado.isin(["1X2", "AH"])], lados_R, 1.5, 4.5, -0.01)
nba = pd.read_csv("nba/apuestas_regla_final.csv"); nba["dia"] = pd.to_datetime(nba.date)
nba = pd.DataFrame(dict(dia=nba.dia, deporte="NBA", pnl=nba.pnl, cuota=1.91))
nhl = pd.read_csv("nhl_mlb/apuestas_supervivientes.csv"); nhl["dia"] = pd.to_datetime(nhl.date)
nhl1 = nhl[nhl.regla.str.startswith("R1")]; nhl12 = nhl[nhl.regla.str.match(r"R[12]")].drop_duplicates(["game_id"])
mk = lambda d, n: pd.DataFrame(dict(dia=d.dia, deporte=n, pnl=d.pnl, cuota=d.odds))
ten = pd.read_csv("tenis/picks_clv_test.csv"); ten["dia"] = pd.to_datetime(ten.t).dt.tz_localize(None).dt.normalize()
ten = pd.DataFrame(dict(dia=ten.dia, deporte="Tenis", pnl=np.where(ten.win, ten.odds - 1, -1.0), cuota=ten.odds))
carteras = {"Núcleo (lo más sólido)": [f_nucleo, nba, mk(nhl1, "NHL")],
            "Amplia (más días)": [f_amplia, nba, mk(nhl12, "NHL"), ten]}
res = {}
for nombre, partes in carteras.items():
    P = pd.concat(partes); P = P[(P.dia >= A) & (P.dia <= B)]
    D = P.groupby("dia").pnl.agg(["sum", "count"])
    todos = pd.date_range(A, B); vacios = todos.difference(D.index)
    racha = mx = 0
    for d in todos:
        racha = racha + 1 if d in vacios else 0; mx = max(mx, racha)
    M = P.groupby(P.dia.dt.to_period("M")).pnl.sum()
    cum = P.sort_values("dia").pnl.cumsum(); dd = (cum.cummax() - cum).max()
    r = dict(apuestas=len(P), roi=round(100 * P.pnl.sum() / len(P), 1), unidades=round(P.pnl.sum(), 1),
             acierto=round(100 * (P.pnl > 0).mean(), 1), cuota_media=round(P.cuota.mean(), 2),
             dias_con_apuesta=len(D), dias_totales=len(todos), dias_verdes=int((D["sum"] > 0).sum()), dias_rojos=int((D["sum"] < 0).sum()),
             max_dias_seguidos_sin_apuesta=mx, vacios_por_mes=round(len(vacios) / (len(todos) / 30.4), 1),
             meses_verdes=int((M > 0).sum()), meses=len(M), drawdown_max_u=round(dd, 1), apuestas_por_dia=round(len(P) / len(D), 1),
             por_deporte={k: dict(n=len(g), roi=round(100 * g.pnl.sum() / len(g), 1)) for k, g in P.groupby("deporte")},
             meses_u={str(k): round(v, 1) for k, v in M.items()}, d={str(k.date()): [int(v["count"]), round(v["sum"], 2)] for k, v in D.iterrows()})
    res[nombre] = r
    print(f"\n== {nombre}: {r['apuestas']} ap ({r['apuestas_por_dia']}/día con apuesta) · ROI {r['roi']} % · {r['unidades']} u · acierto {r['acierto']} %")
    print(f"   días con apuesta {r['dias_con_apuesta']}/{r['dias_totales']} · verdes {r['dias_verdes']} · rojos {r['dias_rojos']} · vacíos/mes {r['vacios_por_mes']} · máx seguidos sin apuesta {mx}")
    print(f"   meses verdes {r['meses_verdes']}/{r['meses']} · drawdown {r['drawdown_max_u']} u · {r['por_deporte']}")
    print("  ", r["meses_u"])
json.dump(res, open(OUT, "w"), ensure_ascii=False)
