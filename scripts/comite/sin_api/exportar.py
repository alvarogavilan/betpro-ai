"""Exporta el modelo (entrenado con temporadas <= 2021-22, el mismo que se validó a ciegas) a JSON para Node,
más vectores de referencia para los tests de picks_gratis_borrador.mjs.

Salidas (en esta carpeta):
  modelo_gratis.json           árboles LightGBM compactos (1X2 H/D/A) + ridge + parámetros de rasgos + regla
  referencia_autotest.json     filas reales del periodo ciego: rasgos X, p_lgb_D, p_ridge_D (Python)
  historia_sintetica.json      historial pequeño + rasgos esperados (Elo/forma) calculados con construir.historia
"""
import json, os, pickle, sys
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import construir as C
import modelar as Mo

OUT = Mo.OUT


def r6(x):
    return float(f"{x:.7g}")


def compact_tree(node, feat_names):
    """[feature_idx, threshold|cats, default_left, missing_type, left, right] o hoja [valor]."""
    if "leaf_value" in node:
        return r6(node["leaf_value"])
    if node["decision_type"] == "==":
        thr = [int(t) for t in str(node["threshold"]).split("||")]
    else:
        thr = float(node["threshold"])
    return [node["split_feature"], thr, 1 if node["default_left"] else 0, node["missing_type"],
            compact_tree(node["left_child"], feat_names), compact_tree(node["right_child"], feat_names)]


def main():
    M = pickle.load(open(f"{OUT}/modelos.pkl", "rb"))
    model = dict(version="sin_api_v1", entrenado_hasta="2021-2022",
                 nota="Prediccion del cierre justo 1X2 (logit-delta sobre media de apertura). Regla: empate Bet365 apertura si valor>=0.",
                 elo=dict(K=C.ELO_K, HFA=C.ELO_HFA, INIT=C.ELO_INIT, NEW=C.ELO_NEW), ew=C.EW, lados={})
    for s in "HDA":
        g = M["m1"][s]["lgb"]; b = g.booster_; d = b.dump_model()
        feats = list(d["feature_names"])
        cats = b.pandas_categorical[0]
        rd = M["m1"][s]["ridge"]
        model["lados"][s] = dict(
            lgb=dict(features=feats, div_categorias=cats, arboles=[compact_tree(t["tree_structure"], feats) for t in d["tree_info"]]),
            ridge=dict(cols=rd["cols"], mu=[r6(v) for v in rd["mu"]], sd=[r6(v) for v in rd["sd"]],
                       coef=[r6(v) for v in rd["coef"]], intercept=r6(rd["intercept"]),
                       med={k: (None if v is None else r6(v)) for k, v in rd["med"].items()}))
    model["regla"] = dict(mercado="1X2", lado="D", umbral=0.0, modelo="lgb", alternativa="union lgb|ridge",
                          ligas=model["lados"]["D"]["lgb"]["div_categorias"])
    js = json.dumps(model, separators=(",", ":"))
    open(f"{HERE}/modelo_gratis.json", "w").write(js)
    print("modelo_gratis.json", len(js) / 1e6, "MB")

    # ---- referencia: filas reales del ciego ----
    f = pd.read_pickle(f"{OUT}/base.pkl")
    f = f[f.q365H.notna() & f.qavgH.notna() & f.fthg.notna()].reset_index(drop=True)
    P = pd.read_pickle(f"{OUT}/preds.pkl")
    X = Mo.feats(f)
    idx = P.index[(P.periodo == "ciego") & P.p_lgb_D.notna()]
    rng = np.random.RandomState(7)
    pick = list(rng.choice(idx, 40, replace=False))
    # incluir algunos picks reales
    pk = P.index[(P.periodo == "ciego") & (P.o365D * P.p_lgb_D - 1 >= 0)]
    pick += list(pk[:10])
    ref = []
    for i in pick:
        row = {c: (None if pd.isna(v) else float(v)) for c, v in X.loc[i].items()}
        ref.append(dict(div=f.loc[i, "div"], fecha=str(f.loc[i, "date"].date()), home=f.loc[i, "home"], away=f.loc[i, "away"],
                        X=row, qavg=[float(f.loc[i, f"qavg{s}"]) for s in "HDA"],
                        o365D=float(f.loc[i, "o365D"]),
                        p_lgb=[float(P.loc[i, f"p_lgb_{s}"]) for s in "HDA"],
                        p_ridge=[float(P.loc[i, f"p_ridge_{s}"]) for s in "HDA"]))
    json.dump(ref, open(f"{HERE}/referencia_autotest.json", "w"), indent=0)

    # ---- historia sintética para probar Elo/forma en JS ----
    rs = np.random.RandomState(3)
    teams = ["Alfa", "Beta", "Gamma", "Delta", "Eps", "Zeta"]
    rows = []
    day = pd.Timestamp("2025-07-26")
    for k in range(40):
        h, a = rs.choice(teams, 2, replace=False)
        hasavg = k % 3 != 0
        rows.append(dict(Div="E1", Season="2025-2026" if day.month >= 7 or day.year == 2025 else "2025-2026", Date=day, Time="15:00",
                         HomeTeam=h, AwayTeam=a, FTHG=float(rs.poisson(1.5)), FTAG=float(rs.poisson(1.1)),
                         HST=float(rs.poisson(4)) if k % 5 else np.nan, AST=float(rs.poisson(3)),
                         AvgH=2.1 if hasavg else np.nan, AvgD=3.3 if hasavg else np.nan, AvgA=3.6 if hasavg else np.nan,
                         AvgCH=2.0 if hasavg else np.nan, AvgCD=3.4 if hasavg else np.nan, AvgCA=3.9 if hasavg else np.nan))
        day += pd.Timedelta(days=int(rs.choice([0, 1, 3, 4])))
    d = pd.DataFrame(rows).sort_values(["Date", "Time", "Div", "HomeTeam"]).reset_index(drop=True)
    H = C.historia(d)
    out = []
    for i, r in d.iterrows():
        out.append(dict(partido=dict(Div=r.Div, Date=r.Date.strftime("%d/%m/%Y"), Time=r.Time, HomeTeam=r.HomeTeam, AwayTeam=r.AwayTeam,
                                     FTHG=r.FTHG, FTAG=r.FTAG, HST=None if pd.isna(r.HST) else r.HST, AST=r.AST,
                                     AvgH=None if pd.isna(r.AvgH) else r.AvgH, AvgD=None if pd.isna(r.AvgD) else r.AvgD,
                                     AvgA=None if pd.isna(r.AvgA) else r.AvgA, AvgCH=None if pd.isna(r.AvgCH) else r.AvgCH,
                                     AvgCD=None if pd.isna(r.AvgCD) else r.AvgCD, AvgCA=None if pd.isna(r.AvgCA) else r.AvgCA),
                        esperado={c: (None if pd.isna(v) else float(v)) for c, v in H.loc[i].items()}))
    json.dump(out, open(f"{HERE}/historia_sintetica.json", "w"), indent=0)


if __name__ == "__main__":
    main()
