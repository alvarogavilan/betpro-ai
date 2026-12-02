"""Ronda 2 - features adicionales sobre features.parquet de la ronda 1 (todo calculado solo con partidos ANTERIORES).
Nuevas: altitud (DEN/UTA), revancha (margen del último enfrentamiento), % victorias y carrera/tanking a final de temporada,
movimiento de línea del partido anterior de cada equipo, nº de casas (proxy de desacuerdo/madurez de mercado),
discrepancia apertura moneyline vs apertura hándicap, franja horaria (proxy TV nacional/matinal), día de la semana, playoffs."""
import numpy as np, pandas as pd, os
OUT = os.path.dirname(os.path.abspath(__file__))
d = pd.read_parquet(f"{OUT}/../nba/features.parquet")
d = d.sort_values("t").reset_index(drop=True)
d["mv_prob"] = d.close_home_win_prob - d.open_home_win_prob          # >0 el local se hace más favorito (ML)
d["mv_spread_h"] = -d.mv_spread                                       # >0 la línea se mueve a favor del local
ALT = {"Denver Nuggets", "Utah Jazz"}
d["alt_home"] = d.home_team.isin(ALT).astype(int)
# ---- por equipo: partido anterior (venue, movimiento), % victorias ----
rows = []
for i, r in d.iterrows():
    for hm in (1, 0):
        rows.append(dict(i=i, team=r.home_team if hm else r.away_team, opp=r.away_team if hm else r.home_team, home=hm, t=r.t,
                         season=r.season, venue=r.home_team, win=int((r.margin > 0) == bool(hm)),
                         mar=r.margin if hm else -r.margin, mvt=r.mv_total, mvf=(r.mv_spread_h if hm else -r.mv_spread_h),
                         mvp=(r.mv_prob if hm else -r.mv_prob), totm=r.pts - r.close_total, reg=int(r.season_type == "regular")))
L = pd.DataFrame(rows).sort_values(["team", "t"])
out = []
for tm, g in L.groupby("team"):
    g = g.copy(); same = g.season == g.season.shift(1)
    g["prev_alt"] = (g.venue.shift(1).isin(ALT) & same).astype(int)
    for c in ["mvt", "mvf", "mvp", "totm"]:
        g[f"{c}_l1"] = g[c].shift(1).where(same, 0.0)
    w = g.groupby("season").win.transform(lambda s: s.shift(1).expanding().sum()).fillna(0)
    n = g.groupby("season").cumcount()
    g["wp"] = ((w + 2) / (n + 4))                                      # % victorias suavizado
    g["wp_l10"] = g.groupby("season").win.transform(lambda s: s.shift(1).rolling(10, min_periods=3).mean()).fillna(0.5)
    out.append(g)
L = pd.concat(out)
# revancha: margen del último enfrentamiento (perspectiva equipo) en <=365 días
L = L.sort_values("t"); last = {}; rev = []
for _, r in L.iterrows():
    k = (r.team, r.opp); v = last.get(k)
    rev.append(v[1] if v is not None and (r.t - v[0]).days <= 365 else 0.0)
    last[k] = (r.t, r.mar)
L["rev"] = rev
cols = ["prev_alt", "mvt_l1", "mvf_l1", "mvp_l1", "totm_l1", "wp", "wp_l10", "rev"]
H = L[L.home == 1].set_index("i")[cols].add_prefix("h_"); A = L[L.home == 0].set_index("i")[cols].add_prefix("a_")
d = d.join(H).join(A)
d["alt_vis"] = d.alt_home * (~d.away_team.isin(ALT)).astype(int)     # visitante de llanura en altitud
d["late"] = ((d.day_of_season >= 120) & (d.season_type == "regular")).astype(int)
d["h_tank"] = d.late * (d.h_wp < 0.36).astype(int); d["a_tank"] = d.late * (d.a_wp < 0.36).astype(int)
d["h_race"] = d.late * d.h_wp.between(0.42, 0.58).astype(int); d["a_race"] = d.late * d.a_wp.between(0.42, 0.58).astype(int)
d["tank_d"] = d.h_tank - d.a_tank; d["race_d"] = d.h_race - d.a_race; d["tank_any"] = d.h_tank + d.a_tank
d["wp_d"] = d.h_wp - d.a_wp; d["wp_l10_d"] = d.h_wp_l10 - d.a_wp_l10
d["rev_h"] = d.h_rev                                                 # margen del local en el último cara a cara (<0: busca revancha)
d["mvf_l1_d"] = d.h_mvf_l1 - d.a_mvf_l1; d["mvp_l1_d"] = d.h_mvp_l1 - d.a_mvp_l1; d["mvt_l1_s"] = d.h_mvt_l1 + d.a_mvt_l1
d["totm_l1_s"] = d.h_totm_l1 + d.a_totm_l1
d["post"] = (d.season_type != "regular").astype(int)
d["bk_rel"] = d.bookmakers - d.groupby("season").bookmakers.transform(lambda s: s.expanding().median())
# discrepancia ML vs hándicap en apertura: hándicap implícito por la prob. de apertura (ajuste fijo, solo 2024-25)
lg = np.log(d.open_home_win_prob.clip(0.02, 0.98) / (1 - d.open_home_win_prob.clip(0.02, 0.98)))
s1 = d.season == "2024-25"; b = np.polyfit(lg[s1], d.open_spread_home[s1], 1)
d["ml_sp_gap"] = d.open_spread_home - np.polyval(b, lg)               # >0: el hándicap da al local más puntos que su ML
d["open_lg"] = lg
hr = d.t.dt.hour
d["early_tip"] = hr.between(15, 22).astype(int)                       # partidos matinales (fin de semana / TV nacional)
d["late_tip"] = hr.between(2, 5).astype(int)                          # partidos de costa oeste / TV nacional tardía
d["dow"] = d.date.dt.dayofweek
d.to_parquet(f"{OUT}/features2.parquet"); print(d.shape, "ml_sp_gap fit", b)
print(d[["ml_sp_gap", "mv_spread_h", "mv_prob", "mv_total"]].corr().round(3))
