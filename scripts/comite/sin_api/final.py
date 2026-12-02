"""Evaluación final: CLV (valor frente al cierre justo) de todas las configuraciones, detalle ciego de las
elegidas en 2022-24, y libro diario de 100 EUR/apuesta para el periodo ciego.
"""
import json, math, os
import numpy as np, pandas as pd

OUT = os.environ.get("SINAPI_DIR", "/tmp/claude-0/-home-user/38a4373c-1e6e-580e-b798-10ea0fb1552a/scratchpad/sinapi")
HERE = os.path.dirname(os.path.abspath(__file__))
SIDES = ["H", "D", "A", "O", "U", "AHH", "AHA"]
NAME = {"H": "1X2 local", "D": "1X2 empate", "A": "1X2 visitante", "O": "Más de 2,5", "U": "Menos de 2,5",
        "AHH": "Hándicap asiático local", "AHA": "Hándicap asiático visitante"}


def z(x):
    x = np.asarray(x, float); x = x[np.isfinite(x)]
    if len(x) < 2: return np.nan
    return x.mean() / (x.std(ddof=1) / math.sqrt(len(x)))


def main():
    P = pd.read_pickle(f"{OUT}/preds.pkl")
    S = pd.read_pickle(f"{OUT}/sel.pkl"); sel, R = S["sel"], S["R"]
    W = pd.read_csv(f"{HERE}/configs_todas.csv")
    W = W[[c for c in W.columns if not c.startswith(("clv", "z_clv", "n_clv"))]]
    # ---- CLV frente al cierre justo (PS hasta ene-26, BFE después) ----
    clv_rows = []
    for (mdl, s, thr), m in sel.items():
        if mdl == "oracle": continue
        c = P[f"o365{s}"].values * P[f"p_close_{s}"].values - 1
        for per in ("elegir", "ciego"):
            mm = m & (P.periodo.values == per) & np.isfinite(c)
            clv_rows.append(dict(modelo=mdl, lado=s, umbral=thr, periodo=per, n_clv=int(mm.sum()),
                                 clv=100 * np.nanmean(c[mm]) if mm.sum() else np.nan, z_clv=z(c[mm])))
    C = pd.DataFrame(clv_rows).pivot_table(index=["modelo", "lado", "umbral"], columns="periodo",
                                            values=["clv", "z_clv"]).reset_index()
    C.columns = ["_".join([c for c in col if c]) for col in C.columns]
    W = W.merge(C, on=["modelo", "lado", "umbral"], how="left")
    W.to_csv(f"{HERE}/configs_todas.csv", index=False)
    pd.set_option("display.width", 250); pd.set_option("display.max_rows", 300)
    cols = ["modelo", "lado", "umbral", "n_elegir", "roi_elegir", "clv_elegir", "n_ciego", "roi_ciego", "z_ciego", "clv_ciego", "z_clv_ciego"]
    print(W[W.modelo != "oracle"].sort_values("clv_elegir", ascending=False)[cols].head(40).round(2).to_string())
    # ---- base: todas las apuestas posibles en B365 apertura, CLV medio (sin filtro) ----
    base = {}
    for s in SIDES:
        c = P[f"o365{s}"].values * P[f"p_close_{s}"].values - 1
        base[s] = {per: round(100 * np.nanmean(c[P.periodo.values == per]), 2) for per in ("entrenar", "elegir", "ciego")}
    print("CLV medio de apostar todo a B365 apertura:", base)

    # ---- detalle de las elegidas (n>=150, z_elegir>=2) ----
    elegidas = [("ridge", "D", 0.0), ("ps", "D", 0.0), ("ridge", "U", 0.0), ("lgb", "D", 0.0)]
    det = {}
    blind = P.periodo.values == "ciego"
    for key in elegidas:
        m = sel[key] & blind
        s = key[1]
        df = P.loc[m, ["date", "season"]].copy(); df["pnl"] = R[s][m]
        df["clv"] = P.loc[m, f"o365{s}"].values * P.loc[m, f"p_close_{s}"].values - 1
        per_season = df.groupby("season").agg(n=("pnl", "size"), roi=("pnl", lambda x: 100 * x.mean()),
                                              clv=("clv", lambda x: 100 * x.mean())).round(2)
        det["/".join(map(str, key))] = dict(por_temporada=per_season.reset_index().to_dict("records"))
        print(key, "\n", per_season)
    # ---- cartera desplegable: empates lgb ∪ ridge con umbral 0 (lo único que sobrevive y existe tras ene-26) ----
    resumenes = {}
    for tag, mD in (("lgb", sel[("lgb", "D", 0.0)]), ("union", sel[("lgb", "D", 0.0)] | sel[("ridge", "D", 0.0)])):
        resumenes[tag] = libro(P, R, mD, blind, tag)
    json.dump(dict(clv_base=base, elegidas=det, regla_final_ciego=resumenes), open(f"{HERE}/resultados_final.json", "w"), indent=1, default=str)


def libro(P, R, mD, blind, tag):
    for per in ("entrenar", "elegir", "ciego"):
        mm = mD & (P.periodo.values == per)
        pnl = R["D"][mm]
        print(per, "union D: n", mm.sum(), "roi", round(100 * pnl.mean(), 2), "z", round(z(pnl), 2))
    # ---- libro diario (ciego) para la regla final ----
    m = mD & blind
    L = P.loc[m, ["date", "time", "div", "home", "away", "o365D", "p_lgb_D", "p_ridge_D", "p_avg_D", "p_close_D", "csrc", "fthg", "ftag", "season"]].copy()
    L["p_pred"] = L.p_lgb_D if tag == "lgb" else np.maximum(L.p_lgb_D, L.p_ridge_D)
    L["valor"] = L.o365D * L.p_pred - 1
    L["mercado"] = "1X2"; L["seleccion"] = "Empate"; L["stake_eur"] = 100.0
    L["resultado"] = np.where(L.fthg == L.ftag, "ganada", "perdida")
    L["pnl_eur"] = np.where(L.fthg == L.ftag, 100 * (L.o365D - 1), -100.0)
    L["clv_pct"] = 100 * (L.o365D * L.p_close_D - 1)
    L = L.sort_values(["date", "time", "div"])
    L["acumulado_eur"] = L.pnl_eur.cumsum()
    L["fecha"] = L.date.dt.strftime("%Y-%m-%d")
    L["partido"] = L.home + " - " + L.away
    out = L[["fecha", "time", "div", "partido", "mercado", "seleccion", "o365D", "p_pred", "valor", "stake_eur", "fthg", "ftag",
             "resultado", "pnl_eur", "acumulado_eur", "clv_pct", "csrc"]].rename(columns={"o365D": "cuota_b365_apertura", "time": "hora",
                                                                                          "div": "liga", "csrc": "fuente_cierre"})
    out = out.round(4)
    out.to_csv(f"{HERE}/libro_ciego_empates_{tag}.csv", index=False)
    diario = L.groupby("fecha").agg(apuestas=("pnl_eur", "size"), pnl_eur=("pnl_eur", "sum")).reset_index()
    diario["acumulado_eur"] = diario.pnl_eur.cumsum()
    diario.to_csv(f"{HERE}/libro_ciego_diario_{tag}.csv", index=False)
    wk = L.date.dt.to_period("W")
    allwk = pd.period_range(P.date[blind].min(), P.date[blind].max(), freq="W")
    played = P.loc[blind, "date"].dt.to_period("W").unique()
    mon = L.groupby(L.date.dt.to_period("M")).pnl_eur.sum()
    dd = (L.acumulado_eur.cummax() - L.acumulado_eur).max()
    resumen = dict(n=int(len(L)), roi=round(L.pnl_eur.mean(), 2), z=round(z(L.pnl_eur), 2),
                   se_pct=round(L.pnl_eur.std() / math.sqrt(len(L)), 2), clv_medio=round(L.clv_pct.mean(), 2),
                   z_clv=round(z(L.clv_pct), 2), beneficio_eur=round(L.pnl_eur.sum(), 0), max_drawdown_eur=round(dd, 0),
                   meses_verdes=f"{int((mon > 0).sum())}/{len(mon)}", apuestas_semana=round(len(L) / len(allwk), 2),
                   apuestas_semana_con_futbol=round(len(L) / len(played), 2),
                   pct_semanas_con_pick=round(100 * wk.nunique() / len(played), 1), cuota_media=round(L.o365D.mean(), 2),
                   acierto=round(100 * (L.resultado == "ganada").mean(), 1),
                   por_temporada=L.groupby("season").agg(n=("pnl_eur", "size"), roi=("pnl_eur", "mean"), clv=("clv_pct", "mean")).round(2).reset_index().to_dict("records"),
                   por_liga=L.groupby("div").agg(n=("pnl_eur", "size"), roi=("pnl_eur", "mean")).round(1).reset_index().to_dict("records"))
    print(tag, {k: v for k, v in resumen.items() if k != "por_liga"})
    return resumen


if __name__ == "__main__":
    main()
