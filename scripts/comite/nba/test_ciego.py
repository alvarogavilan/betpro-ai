"""Test ciego: modelos re-entrenados con TODO 2024-25 (fijos) y con re-ajuste mensual (solo pasado).
Prueba en 2025-26 (temporada completa) y 2026-27 oct-nov (misma ventana que el tweet)."""
import numpy as np, pandas as pd, json, itertools, os
__file__ = os.path.abspath(__file__)
from modelo import d, fit_predict, settle, summarize, select_side, OUT
pd.set_option("display.width", 250); pd.set_option("display.max_columns", 40)
S1 = d[d.season == "2024-25"]; TEST = {"2025-26": d[d.season == "2025-26"], "2026-27 oct-nov": d[d.season == "2026-27"]}
game_days = {k: sorted(v.date.unique()) for k, v in TEST.items()}
tr_in = S1[S1.date < "2025-02-01"]; va_in = S1[S1.date >= "2025-02-01"]
rows = []; store = {}

def rolling_pred(test_all, model, market, kind):
    """re-ajuste al inicio de cada mes con todos los datos anteriores al mes."""
    out = pd.Series(index=test_all.index, dtype=float)
    for mth, g in test_all.groupby("month"):
        tr = d[d.date < g.date.min()]
        out.loc[g.index] = fit_predict(tr, g, model, market, kind)
    return out.values

QS = [0.0, 0.5, 0.7, 0.8, 0.9]
for model, market, kind in itertools.product(["A", "B"], ["spread", "total"], ["ridge", "lgbm"]):
    pv = fit_predict(tr_in, va_in, model, market, kind)
    for q in QS:
        thr = float(np.quantile(np.abs(pv), q))
        sv = summarize(settle(select_side(va_in, pv, thr), market))
        for mode in ["fijo", "rolling"]:
            r = dict(model=model, market=market, kind=kind, q=q, thr=round(thr, 3), mode=mode,
                     val_n=sv["n"], val_roi=sv["roi"], val_clv=sv["clv_pct"], val_clvp=sv["clv_pts"])
            for tn, T in TEST.items():
                key = (model, market, kind, mode, tn)
                if key not in store:
                    store[key] = fit_predict(S1, T, model, market, kind) if mode == "fijo" else rolling_pred(T, model, market, kind)
                b = settle(select_side(T, store[key], thr), market)
                s = summarize(b, game_days[tn])
                for k in ["n", "hit", "roi", "se_roi", "clv_pct", "clv_pts", "days", "max_gap_days", "months_green"]:
                    r[f"{tn[:7]}_{k}"] = s.get(k)
            rows.append(r)
R = pd.DataFrame(rows)
R.to_csv(f"{OUT}/test_todos_modelos.csv", index=False)
print("Configuraciones de modelo evaluadas:", len(R))
print(R[["model", "market", "kind", "q", "mode", "val_n", "val_roi", "val_clv", "2025-26_n", "2025-26_roi", "2025-26_clv_pct", "2025-26_clv_pts",
         "2026-27_n", "2026-27_roi", "2026-27_clv_pct", "2026-27_clv_pts"]].to_string())

# ---------- reglas simples (sin ML) ----------
simple = []
def rule_eval(name, f, market, param):
    r = dict(rule=name, param=param)
    for tn, T in [("2024-25", S1)] + list(TEST.items()):
        t = T.copy(); t["side"] = f(t, param); t = t[t.side != 0]
        s = summarize(settle(t, market), sorted(T.date.unique()))
        for k in ["n", "hit", "roi", "se_roi", "clv_pct", "clv_pts", "days", "max_gap_days", "months_green", "pct_game_days_with_bet"]:
            r[f"{tn[:7]}_{k}"] = s.get(k)
    simple.append(r)
for k in [1, 2, 3, 4, 5]:
    rule_eval("total: rating mercado (tk_sum) vs apertura", lambda t, k: np.where(t.tgap_mk >= k, 1, np.where(t.tgap_mk <= -k, -1, 0)), "total", k)
    rule_eval("total: solo OVER tk_sum-apertura>=k", lambda t, k: np.where(t.tgap_mk >= k, 1, 0), "total", k)
    rule_eval("total: solo UNDER tk_sum-apertura<=-k", lambda t, k: np.where(t.tgap_mk <= -k, -1, 0), "total", k)
rule_eval("spread: contra equipo en B2B (rival descansado)", lambda t, k: np.where((t.h_b2b == 1) & (t.a_b2b == 0), -1, np.where((t.a_b2b == 1) & (t.h_b2b == 0), 1, 0)), "spread", 0)
for k in [1, 2]:
    rule_eval("spread: ventaja de descanso >=k días", lambda t, k: np.where(t.rest_d >= k, 1, np.where(t.rest_d <= -k, -1, 0)), "spread", k)
for k in [1, 2, 3]:
    rule_eval("spread: rating mercado vs apertura", lambda t, k: np.where(t.gap_mk >= k, 1, np.where(t.gap_mk <= -k, -1, 0)), "spread", k)
SR = pd.DataFrame(simple); SR.to_csv(f"{OUT}/test_reglas_simples.csv", index=False)
print("\nReglas simples evaluadas:", len(SR))
print(SR[[c for c in SR.columns if c.endswith(("_n", "_hit", "_roi", "_clv_pct", "_clv_pts")) or c in ("rule", "param")]].to_string())
