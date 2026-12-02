"""Modelos de predicción del cierre justo a partir de la apertura + reglas de apuesta a Bet365 apertura.

Partición estricta:
  entrenar  : temporadas <= 2021-22
  elegir    : 2022-23 .. 2023-24
  ciego     : 2024-25 .. 2026-27 (hasta 30-11-2026)
Salida: <scratch>/sinapi/preds.pkl  y  resultados_modelo.json (precisión del movimiento)
"""
import json, os, warnings
import numpy as np, pandas as pd
from sklearn.linear_model import Ridge
import lightgbm as lgb

warnings.filterwarnings("ignore")
OUT = os.environ.get("SINAPI_DIR", "/tmp/claude-0/-home-user/38a4373c-1e6e-580e-b798-10ea0fb1552a/scratchpad/sinapi")
HERE = os.path.dirname(os.path.abspath(__file__))
TRAIN = lambda s: s <= "2021-2022"
CHOOSE = lambda s: (s >= "2022-2023") & (s <= "2023-2024")
BLIND = lambda s: s >= "2024-2025"


def lg(p):
    p = np.clip(np.asarray(p, float), 1e-4, 1 - 1e-4); return np.log(p / (1 - p))


def sg(x):
    return 1 / (1 + np.exp(-x))


def feats(f):
    """Rasgos disponibles en fixtures.csv + historial de resultados. SIN Pinnacle ni BFE (no existen en todo el periodo)."""
    X = pd.DataFrame(index=f.index)
    for s in "HDA":
        X[f"lavg{s}"] = lg(f[f"qavg{s}"])
        X[f"d365{s}"] = lg(f[f"q365{s}"]) - lg(f[f"qavg{s}"])
        X[f"dmax{s}"] = lg(f[f"qmax{s}"]) - lg(f[f"qavg{s}"])
    X["or365"] = f.or365; X["oravg"] = f.oravg; X["ormax"] = f.ormax
    X["lavgO"] = lg(f.qavgO); X["d365O"] = lg(f.q365O) - lg(f.qavgO); X["dmaxO"] = lg(f.qmaxO) - lg(f.qavgO)
    X["oravgou"] = f.oravgou
    X["ahl"] = f.ahl; X["lavgAHH"] = lg(f.qavgAHH); X["d365AHH"] = lg(f.q365AHH) - lg(f.qavgAHH)
    pe = 1 / (1 + 10 ** (-(f.elo_h + 60 - f.elo_a) / 400))
    X["elo_d"] = (f.elo_h - f.elo_a) / 100
    X["elo_vs_mkt"] = lg(pe) - lg(f.qavgH + 0.5 * f.qavgD)
    for k in ("gf", "ga", "sf", "sa", "pts", "drift"):
        X[f"{k}_h"] = f[f"{k}_h"]; X[f"{k}_a"] = f[f"{k}_a"]
    X["rest_h"] = f.rest_h.clip(0, 30); X["rest_a"] = f.rest_a.clip(0, 30)
    X["np_h"] = f.np_h; X["np_a"] = f.np_a
    X["dow"] = f.dow; X["month"] = f.month; X["hour"] = f.hour
    X["mid"] = f.dow.isin([0, 1, 2, 3]).astype(float)
    return X


DIVS = None


def ridge_mat(X, med, divs):
    Z = X.copy()
    for c in list(X.columns):
        if X[c].isna().any() or c in med:
            Z[c + "_na"] = X[c].isna().astype(float)
        Z[c] = X[c].fillna(med.get(c, 0.0))
    return Z


def fit_market(f, X, targets, base_cols, name, train_mask):
    """targets: dict side->closing fair prob col; base_cols side->opening avg prob col.
    y = logit(close) - logit(avg_open). Devuelve dict side->(ridge_pred, lgb_pred) en logit-delta."""
    res, models = {}, {}
    Xl = X.copy(); Xl["div"] = f["div"].astype("category")
    med = X[train_mask].median().to_dict()
    for s, tc in targets.items():
        y = lg(f[tc]) - lg(f[base_cols[s]])
        m = train_mask & np.isfinite(y) & f[base_cols[s]].notna()
        # winsorizar outliers del objetivo
        yy = y[m].clip(-1.0, 1.0)
        Zr = ridge_mat(X, med, None)
        mu, sd = Zr[m].mean(), Zr[m].std().replace(0, 1)
        Zs = ((Zr - mu) / sd).fillna(0)
        r = Ridge(alpha=50.0).fit(Zs[m], yy)
        pr = r.predict(Zs)
        g = lgb.LGBMRegressor(n_estimators=600, learning_rate=0.02, num_leaves=31, min_child_samples=200,
                              subsample=0.8, subsample_freq=1, colsample_bytree=0.8, reg_lambda=5.0, verbose=-1)
        g.fit(Xl[m], yy)
        pg = g.predict(Xl)
        res[s] = (pr, pg, y)
        models[s] = dict(ridge=dict(cols=list(Zr.columns), mu=mu.tolist(), sd=sd.tolist(), coef=r.coef_.tolist(),
                                    intercept=float(r.intercept_), med={k: (None if pd.isna(v) else float(v)) for k, v in med.items()}),
                         lgb=g)
    return res, models


def main():
    f = pd.read_pickle(f"{OUT}/base.pkl")
    f = f[f.q365H.notna() & f.qavgH.notna() & f.fthg.notna()].reset_index(drop=True)
    X = feats(f)
    tr = TRAIN(f.season)
    P = f[["div", "season", "date", "time", "home", "away", "fthg", "ftag", "ahl", "csrc"]].copy()
    for c in ["o365H", "o365D", "o365A", "o365O", "o365U", "o365AHH", "o365AHA", "omaxH", "omaxD", "omaxA",
              "omaxO", "omaxU", "omaxAHH", "omaxAHA", "c365H", "c365D", "c365A"]:
        P[c] = f[c]
    # ---- 1X2 ----
    r1, m1 = fit_market(f, X, {"H": "cH", "D": "cD", "A": "cA"}, {"H": "qavgH", "D": "qavgD", "A": "qavgA"}, "1x2", tr)
    for kind, idx in (("ridge", 0), ("lgb", 1)):
        raw = {s: sg(lg(f[f"qavg{s}"]) + r1[s][idx]) for s in "HDA"}
        tot = raw["H"] + raw["D"] + raw["A"]
        for s in "HDA":
            P[f"p_{kind}_{s}"] = raw[s] / tot
    # ---- O/U ----
    r2, m2 = fit_market(f, X, {"O": "cO"}, {"O": "qavgO"}, "ou", tr)
    for kind, idx in (("ridge", 0), ("lgb", 1)):
        P[f"p_{kind}_O"] = sg(lg(f.qavgO) + r2["O"][idx]); P[f"p_{kind}_U"] = 1 - P[f"p_{kind}_O"]
    # ---- AH (línea de apertura; objetivo sólo cuando la línea de cierre = apertura) ----
    r3, m3 = fit_market(f, X, {"AHH": "cAHH"}, {"AHH": "qavgAHH"}, "ah", tr)
    for kind, idx in (("ridge", 0), ("lgb", 1)):
        P[f"p_{kind}_AHH"] = sg(lg(f.qavgAHH) + r3["AHH"][idx]); P[f"p_{kind}_AHA"] = 1 - P[f"p_{kind}_AHH"]
    # ---- referencias ingenuas ----
    for s in "HDAO":
        P[f"p_avg_{s}"] = f[f"qavg{s}"]; P[f"p_max_{s}"] = f[f"qmax{s}"]
        P[f"p_ps_{s}"] = f[f"qps{s}"]; P[f"p_bfe_{s}"] = f[f"qbfe{s}"]
        P[f"p_close_{s}"] = f[f"c{s}"]; P[f"p_cps_{s}"] = f.get(f"cps{s}"); P[f"p_cbfe_{s}"] = f.get(f"cbfe{s}")
    for k in ("avg", "max", "ps", "bfe", "close", "cps", "cbfe"):
        P[f"p_{k}_U"] = 1 - P[f"p_{k}_O"]
    P["p_avg_AHH"] = f.qavgAHH; P["p_ps_AHH"] = f.qpsAHH; P["p_bfe_AHH"] = f.qbfeAHH; P["p_close_AHH"] = f.cAHH
    P["p_max_AHH"] = np.nan
    P["p_cps_AHH"] = f.cpsAHH; P["p_cbfe_AHH"] = f.cbfeAHH
    for k in ("avg", "max", "ps", "bfe", "close", "cps", "cbfe"):
        P[f"p_{k}_AHA"] = 1 - P[f"p_{k}_AHH"]

    # ---- precisión del movimiento ----
    per = np.where(TRAIN(f.season), "entrenar", np.where(CHOOSE(f.season), "elegir", "ciego"))
    P["periodo"] = per
    acc = []
    for mk, sides, res in (("1X2", "HDA", r1), ("OU", "O", r2), ("AH", ["AHH"], r3)):
        for s in sides:
            for pname in ("entrenar", "elegir", "ciego"):
                for tgt in ("close", "cps", "cbfe"):
                    yc = lg(P[f"p_{tgt}_{s}"]) - lg(P[f"p_avg_{s}"])
                    m = (per == pname) & np.isfinite(yc)
                    if m.sum() < 200:
                        continue
                    y = yc[m]
                    row = dict(mercado=mk, lado=s, periodo=pname, objetivo=tgt, n=int(m.sum()),
                               sd_mov=float(np.std(y)), mse_0=float(np.mean(y ** 2)))
                    for kind in ("ridge", "lgb"):
                        pk = lg(P[f"p_{kind}_{s}"]) - lg(P[f"p_avg_{s}"])
                        row[f"r2_{kind}"] = float(1 - np.mean((y - pk[m]) ** 2) / np.mean(y ** 2))
                        row[f"corr_{kind}"] = float(np.corrcoef(y, pk[m])[0, 1])
                    for ref in ("ps", "bfe", "max"):
                        pk = lg(P[f"p_{ref}_{s}"]) - lg(P[f"p_avg_{s}"])
                        mm = m & np.isfinite(pk)
                        if mm.sum() > 200:
                            yy = yc[mm]
                            row[f"r2_{ref}"] = float(1 - np.mean((yy - pk[mm]) ** 2) / np.mean(yy ** 2))
                            row[f"n_{ref}"] = int(mm.sum())
                    acc.append(row)
    A = pd.DataFrame(acc)
    pd.set_option("display.width", 250); pd.set_option("display.max_columns", 30)
    print(A.round(3).to_string())
    A.to_csv(f"{HERE}/precision_movimiento.csv", index=False)
    P.to_pickle(f"{OUT}/preds.pkl")
    # importancias
    imp = {}
    for nm, mm in (("1x2", m1), ("ou", m2), ("ah", m3)):
        for s, d in mm.items():
            g = d["lgb"]
            imp[f"{nm}_{s}"] = sorted(zip(g.feature_name_, g.feature_importances_.tolist()), key=lambda t: -t[1])[:12]
    json.dump(imp, open(f"{OUT}/importancias.json", "w"), indent=1)
    import pickle
    pickle.dump(dict(m1=m1, m2=m2, m3=m3), open(f"{OUT}/modelos.pkl", "wb"))


if __name__ == "__main__":
    main()
