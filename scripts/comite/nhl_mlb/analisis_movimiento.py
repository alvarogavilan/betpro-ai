"""Profundiza en la única familia con señal: predecir el movimiento apertura->cierre y apostar en APERTURA.
- B2c: clasificación (sube >=0.5 / baja <=-0.5 / quieto) del total, LGBM multiclase.
- B1c: clasificación de movimiento grande de prob ML (|mv|>=0.03).
- Re-entreno mensual (walk-forward expansivo) dentro del test, semillas, importancia, % overs.
Umbrales elegidos en ELECCIÓN por ROI implícito (CLV); test ciego."""
import numpy as np, pandas as pd, json, warnings
from experiments import (OUT, split, bets_ml_open, bets_tot_open, summ, fill, ML_FEATS, TOT_FEATS, lgbm_reg)
import lightgbm as lgb
warnings.filterwarnings("ignore")


def clf(seed=0):
    return lgb.LGBMClassifier(n_estimators=200, learning_rate=0.03, num_leaves=8, min_child_samples=40, subsample=0.8, subsample_freq=1,
                              colsample_bytree=0.8, verbose=-1, random_state=seed, n_jobs=1)


def cls_tot(T):
    return np.where(T.mv_total >= 0.5, 2, np.where(T.mv_total <= -0.5, 0, 1))


def cls_ml(T, thr=0.03):
    return np.where(T.mv_prob >= thr, 2, np.where(T.mv_prob <= -thr, 0, 1))


def pred_monthly(F, feats, ycol_fn, kind, seed=0, monthly=True):
    """Predicciones para elección (modelo con train) y test (modelo con todo lo anterior; re-entreno mensual si monthly)."""
    TR = F[F.part == "train"]; CH = F[F.part == "choose"]; TE = F[F.part == "test"]
    mk = (lambda: clf(seed)) if kind == "clf" else (lambda: lgbm_reg(seed).set_params(n_jobs=1))
    m = mk().fit(fill(TR[feats]), ycol_fn(TR))
    out = {}
    P = (lambda mm, X: mm.predict_proba(X)) if kind == "clf" else (lambda mm, X: mm.predict(X))
    out["choose"] = P(m, fill(CH[feats]))
    if not monthly:
        m2 = mk().fit(fill(F[F.part != "test"][feats]), ycol_fn(F[F.part != "test"]))
        out["test"] = P(m2, fill(TE[feats]))
    else:
        res = []
        for mo, g in TE.groupby(TE.date.dt.to_period("M")):
            past = F[F.date < g.date.min()]
            m2 = mk().fit(fill(past[feats]), ycol_fn(past)); res.append(P(m2, fill(g[feats])))
        out["test"] = np.concatenate(res) if kind == "clf" else np.concatenate(res)
    return out


def pick_from_proba(T, pr, thr):
    up, dn = pr[:, 2], pr[:, 0]
    side = np.where(up >= dn, 1, -1); conf = np.maximum(up, dn)
    k = conf >= thr
    return k, side


def run(sport, seeds=(0,), monthly=True):
    F = split(pd.read_parquet(f"{OUT}/features_{sport}.parquet"))
    CH = F[F.part == "choose"]; TE = F[F.part == "test"]
    res = {}
    for fam, feats, yfn, settle in (("B2c_total", TOT_FEATS, cls_tot, bets_tot_open), ("B1c_ml", ML_FEATS, cls_ml, bets_ml_open)):
        for seed in seeds:
            pr = pred_monthly(F, feats, yfn, "clf", seed, monthly)
            grid = []
            for thr in np.arange(0.20, 0.71, 0.05):
                k, s = pick_from_proba(CH, pr["choose"], thr)
                if k.sum() >= 40:
                    b = settle(CH[k], s[k]); grid.append((thr, summ(b)["roi_imp"], int(k.sum())))
            if not grid:
                continue
            thr = max(grid, key=lambda x: x[1])[0]
            k, s = pick_from_proba(TE, pr["test"], thr)
            b = settle(TE[k], s[k])
            ss = summ(b, TE.date)
            ss["umbral_prob"] = round(float(thr), 2); ss["grid_eleccion"] = [(round(a, 2), c, n) for a, c, n in grid]
            if fam.startswith("B2"):
                ss["pct_over"] = round(100 * (b.pick == "Over").mean(), 1)
            res[f"{fam}_seed{seed}"] = ss
            if seed == seeds[0]:
                b.assign(sport=sport, config=fam).to_csv(f"{OUT}/apuestas_test_{sport}_{fam}.csv", index=False)
    # contexto: tasa de over a apertura en test vs implícita
    b_all_over = bets_tot_open(TE, np.ones(len(TE), int))
    res["contexto_test_todos_over_apertura"] = summ(b_all_over)
    b_all_under = bets_tot_open(TE, -np.ones(len(TE), int))
    res["contexto_test_todos_under_apertura"] = summ(b_all_under)
    res["tasa_movimiento_total_test"] = {"sube": round(float((TE.mv_total > 0).mean()), 3), "baja": round(float((TE.mv_total < 0).mean()), 3)}
    # importancia
    m = clf().fit(fill(F[F.part != "test"][TOT_FEATS]), cls_tot(F[F.part != "test"]))
    res["importancia_total"] = dict(sorted(zip(TOT_FEATS, m.feature_importances_.tolist()), key=lambda x: -x[1])[:8])
    return res


if __name__ == "__main__":
    out = {}
    for sp in ("nhl", "mlb"):
        out[sp] = run(sp, seeds=(0, 1, 2, 3, 4))
        out[sp + "_sin_reentreno_mensual"] = run(sp, seeds=(0,), monthly=False)
    json.dump(out, open(f"{OUT}/analisis_movimiento.json", "w"), indent=1, default=str)
    for sp, r in out.items():
        print("=====", sp)
        for k, v in r.items():
            if isinstance(v, dict) and "roi" in v:
                print(f"{k:40s} n={v['n']:4d} roi={v['roi']:6.2f} se={v['se']:5.2f} z={v['z']:5.2f} roi_imp={v['roi_imp']:6.2f} "
                      f"clv={v['clv_mean']:6.3f} clv+={v['clv_pos']:5.1f} m2.5={v['roi_margen25']:6.2f} thr={v.get('umbral_prob')} "
                      f"bpd={v.get('apuestas_por_dia')} meses={v.get('meses_verdes')} over%={v.get('pct_over')}")
            else:
                print(k, v)
