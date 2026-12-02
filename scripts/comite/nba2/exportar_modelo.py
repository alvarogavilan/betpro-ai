"""Exporta el modelo final (T+S, features 'base', Ridge alpha=50, top-2 diario) a JSON para Node, entrenado con TODO el
historial disponible (22-oct-2024 a 22-nov-2026). También exporta el historial semilla y valores de referencia para el autotest
del módulo Node (sin red)."""
import numpy as np, pandas as pd, json
from portafolio import d, FEATS, SIG_T, SIG_S, MARG, ODD_HT, OUT
from sklearn.linear_model import Ridge
import sys; sys.path.insert(0, f"{OUT}/../nba"); import importlib.util as _u; _s = _u.spec_from_file_location("f1", f"{OUT}/../nba/features.py"); _f = _u.module_from_spec(_s); _s.loader.exec_module(_f); GEO = _f.GEO
m = {}
for mk, tgt in [("total", "mv_total"), ("spread", "mv_spread_h")]:
    X = FEATS[(mk, "base")]; r = Ridge(alpha=50.0).fit(d[X], d[tgt])
    m[mk] = dict(objetivo=tgt, intercepto=float(r.intercept_), coef={f: float(c) for f, c in zip(X, r.coef_)}, n_entreno=int(len(d)))
modelo = dict(
    version="nba2-2026-12-02", descripcion="Predice el movimiento apertura->cierre del total (puntos) y del hándicap (puntos a favor del local). "
    "Se apuesta en la apertura en la dirección prevista. Cada día: por partido el mercado de mayor EV previsto; se envían los 2 mejores.",
    mercados=m, sigma_total=SIG_T, sigma_spread=SIG_S, margen_supuesto=MARG - 1, cuota_supuesta=ODD_HT, top_k_por_dia=2,
    ev_minimo_alerta=0.0, cuota_minima_bet365=1.87, max_mov_ya_producido_pts=1.0,
    hiper=dict(vida_media_dias=45.0, peso_temporada_previa=0.5, lam_mercado=2.0, lam_rendimiento=8.0, elo_k=20, elo_ventaja_local=70,
               elo_regresion=0.75, elo_div_puntos=28, rolling_n=10, rolling_min=3, mvf_r30_min=5, descanso_max=7, ridge_alpha=50.0,
               min_partidos_pasados=150),
    geo=GEO)
json.dump(modelo, open(f"{OUT}/modelo_nba_final.json", "w"), indent=1, ensure_ascii=False)
# historial semilla (todas las columnas que el módulo necesita)
raw = pd.concat([pd.read_csv(f"/tmp/claude-0/hf/{f}") for f in ["nba-closing-lines-ats-2024-25/nba_2024_25_closing_lines_ats.csv",
      "nba-closing-lines-ats-2025-26/nba_2025_26_closing_lines_ats.csv", "nba-odds-2026-27/nba_2026_27_odds.csv"]])
raw = raw[raw.home_team.isin(GEO) & raw.away_team.isin(GEO)]
cols = ["game_id", "date_et", "start_time_utc", "season", "season_type", "home_team", "away_team", "home_score", "away_score",
        "open_home_win_prob", "close_home_win_prob", "open_spread_home", "close_spread_home", "open_total", "close_total"]
json.dump(raw[cols].sort_values("start_time_utc").to_dict(orient="records"), open(f"{OUT}/historial_semilla_nba.json", "w"))
# referencia: features y predicciones de los últimos 60 partidos (para comparar con Node)
ref = d.sort_values("t").tail(60)
F = sorted(set(FEATS[("total", "base")] + FEATS[("spread", "base")]))
out = []
for i, r in ref.iterrows():
    pt = m["total"]["intercepto"] + sum(c * r[f] for f, c in m["total"]["coef"].items())
    ps = m["spread"]["intercepto"] + sum(c * r[f] for f, c in m["spread"]["coef"].items())
    out.append(dict(game_id=r.game_id, feats={f: float(r[f]) for f in F}, pred_total=pt, pred_spread=ps))
json.dump(out, open(f"{OUT}/referencia_autotest.json", "w"), indent=0)
print(json.dumps(m, indent=1))
