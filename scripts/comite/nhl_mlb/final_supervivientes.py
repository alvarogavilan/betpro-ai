"""Supervivientes (fijados ANTES de mirar 2026-27) y validación extra fuera de muestra en NHL 2026-27 (29-sep a 22-nov-2026).
R1  NHL Over en APERTURA si exp_tot_minus_open10 >= 0.75  (regla simple elegida en elección; reglas_simples.py)
R2  NHL B2c: LGBM multiclase (total sube>=0.5 / baja<=-0.5 / igual); apuesta lado si P>=0.50 (analisis_movimiento.py)
R3  NHL B2 LGBM regresión del movimiento del total; apuesta si |pred|>=0.198 (experiments.py)
Para 2026-27 los modelos se entrenan con TODA la temporada 2025-26 y se aplican congelados."""
import numpy as np, pandas as pd, json
from experiments import OUT, split, bets_tot_open, summ, fill, TOT_FEATS, lgbm_reg
from analisis_movimiento import clf, cls_tot, pred_monthly, pick_from_proba

F = split(pd.read_parquet(f"{OUT}/features_nhl.parquet")); TE = F[F.part == "test"]
G = pd.read_parquet(f"{OUT}/features_nhl2627.parquet").sort_values(["start_time_utc", "game_id"]).reset_index(drop=True)
out, bets = {}, []


def r1(T):
    k = (T.exp_tot_minus_open10 >= 0.75).values
    return bets_tot_open(T[k], np.ones(k.sum(), int))


# R2
pr = pred_monthly(F, TOT_FEATS, cls_tot, "clf", 0, True)
k, s = pick_from_proba(TE, pr["test"], 0.5); r2_te = bets_tot_open(TE[k], s[k])
m2 = clf(0).fit(fill(F[TOT_FEATS]), cls_tot(F)); p = m2.predict_proba(fill(G[TOT_FEATS]))
k, s = pick_from_proba(G, p, 0.5); r2_g = bets_tot_open(G[k], s[k])
# R3
m3a = lgbm_reg(0).fit(fill(F[F.part != "test"][TOT_FEATS]), F[F.part != "test"].mv_total); q = m3a.predict(fill(TE[TOT_FEATS]))
k = np.abs(q) >= 0.198; r3_te = bets_tot_open(TE[k], np.sign(q[k]).astype(int))
m3 = lgbm_reg(0).fit(fill(F[TOT_FEATS]), F.mv_total); q = m3.predict(fill(G[TOT_FEATS]))
k = np.abs(q) >= 0.198; r3_g = bets_tot_open(G[k], np.sign(q[k]).astype(int))

for name, bt, bg in (("R1_over_forma10_u0.75", r1(TE), r1(G)), ("R2_B2c_lgbm_clf_p0.5", r2_te, r2_g), ("R3_B2_lgbm_reg_q0.8", r3_te, r3_g)):
    out[name] = {"test_ciego_2025_26": summ(bt, TE.date), "extra_2026_27": summ(bg, G.date) if len(bg) else {"n": 0},
                 "pct_over_test": round(100 * (bt.pick == "Over").mean(), 1)}
    bets += [bt.assign(regla=name, periodo="test 2025-26"), bg.assign(regla=name, periodo="2026-27")]
# Cartera: R1 ∪ R2 (sin duplicar partido; si chocan lados, se descarta el partido)
for per, T, a, b in (("test_ciego_2025_26", TE, r1(TE), r2_te), ("extra_2026_27", G, r1(G), r2_g)):
    u = pd.concat([a, b]); g = u.groupby("game_id").pick.nunique(); u = u[u.game_id.isin(g[g == 1].index)].drop_duplicates("game_id")
    out.setdefault("CARTERA_R1+R2", {})[per] = summ(u.sort_values("date"), T.date)
B = pd.concat(bets); B.to_csv(f"{OUT}/apuestas_supervivientes.csv", index=False)
json.dump(out, open(f"{OUT}/supervivientes.json", "w"), indent=1, default=str)
for k, v in out.items():
    for per, s in v.items():
        if isinstance(s, dict) and s.get("n"):
            print(f"{k:28s} {per:20s} n={s['n']:4d} hit={s['hit']} roi={s['roi']:6.2f} se={s['se']} z={s['z']} roi_imp={s['roi_imp']} clv={s['clv_mean']} "
                  f"clv+={s['clv_pos']} bpd={s.get('apuestas_por_dia')} dias%={s.get('pct_dias_con_apuesta')} hueco={s.get('max_hueco_dias')} "
                  f"meses={s.get('meses_verdes')} dd={s.get('max_drawdown_u')} m2.5={s['roi_margen25']} mes={s.get('por_mes')}")
        elif not isinstance(s, dict):
            print(k, per, s)
