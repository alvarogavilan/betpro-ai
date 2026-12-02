"""Resumen final: frontera volumen-edge del modelo elegido (T+S, base, Ridge) y cifras agregadas de test ciego."""
import pandas as pd, numpy as np, json
from scipy.stats import norm
R = pd.read_csv("configs_final_ridge.csv"); R = R[(R.mercados == "T+S") & (R.feats == "base")]
cols = ["n", "apuestas_por_dia_con_partidos", "pct_dias_cubiertos", "roi", "se", "roi_clv", "se_clv", "clv_pos", "meses_verdes", "meses_verdes_clv", "max_dd_u"]
fr = R[["K", "umbral_ev"] + [f"{s}_{c}" for s in ["2025-26", "2026-27"] for c in cols]]
B = pd.read_csv("apuestas_T+S_base_ridge_K2_forzado.csv"); B = B[B.set != "VAL"]
n = len(B); roi = B.pnl.mean(); se = B.pnl.std() / np.sqrt(n); ev = B.ev_close.mean(); evse = B.ev_close.std() / np.sqrt(n)
B["month"] = B.date.str[:7]; m = B.groupby("month").pnl.sum()
agg = dict(n=n, roi=round(100 * roi, 2), se=round(100 * se, 2), z=round(roi / se, 2), roi_clv=round(100 * ev, 2), se_clv=round(100 * evse, 2),
           z_clv=round(ev / evse, 2), clv_pos=round(100 * (B.clv > 0).mean(), 1), meses_verdes=f"{(m > 0).sum()}/{len(m)}",
           por_mercado={k: dict(n=len(g), roi=round(100 * g.pnl.mean(), 1), roi_clv=round(100 * g.ev_close.mean(), 2), clv_pos=round(100 * (g.clv > 0).mean(), 1)) for k, g in B.groupby("market")},
           over_pct_totales=round(100 * (B[B.market == "total"].side > 0).mean(), 1))
# P(mes verde) con edge e y ~44 apuestas/mes (sd por apuesta ~0.96)
pm = {f"edge_{e}%": {f"{k}_apuestas_mes": round(100 * norm.cdf(e / 100 * k / (0.96 * np.sqrt(k))), 1) for k in [20, 44, 60]} for e in [2, 3, 4]}
json.dump(dict(frontera=fr.to_dict(orient="records"), ciego_agregado_K2=agg, p_mes_verde=pm), open("resumen_final.json", "w"), indent=1, ensure_ascii=False, default=str)
pd.set_option("display.width", 300); print(fr.to_string()); print(json.dumps(agg, indent=1, default=str)); print(pm)
