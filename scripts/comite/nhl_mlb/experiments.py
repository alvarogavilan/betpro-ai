"""Walk-forward estricto NHL 2025-26 y MLB 2025: 40% train / 20% elección / 40% test ciego (por nº de partidos, cortado en fecha).
Estrategias:
  A  Moneyline en APERTURA con modelo de resultado (cuota = 1/(p_open*1.045)).
  B1 Moneyline en APERTURA prediciendo el movimiento apertura->cierre de la prob.
  B2 Totales en APERTURA prediciendo el movimiento del total (cuota 1.91).
  C  Sesgos sistemáticos a precio de CIERRE x(1/1.045) (ML, totales, hándicap ±1.5) y totales a apertura por nivel (1.91).
  D  Reglas de "seguir/contrarrestar el movimiento" apostando al CIERRE.
Selección SOLO con train+elección; el test se mira una vez. Salidas: configs_todas.csv, apuestas_test.csv, resumen.json"""
import numpy as np, pandas as pd, json, os, warnings
import lightgbm as lgb
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
warnings.filterwarnings("ignore")
OUT = os.path.dirname(os.path.abspath(__file__))
M = 1.045
OPEN_TOT_ODDS = 1.91
M_ALT, OPEN_TOT_ALT = 1.025, 1.95  # sensibilidad: casa de margen bajo (~2.5%)
NB_R = {"nhl": None, "mlb": 6.9}  # NHL ~Poisson (var~media); MLB binomial negativa (var resid ~20 con media 8.9)
from scipy import stats


def _cdf(k, mu, sport):
    r = NB_R[sport]
    return stats.poisson.cdf(k, mu) if r is None else stats.nbinom.cdf(k, r, r / (r + mu))


def tot_mu(line, p_over, sport):
    """media implícita del total tal que P(over|no push) = p_over (prob. sin vig del cierre)."""
    lo, hi = np.full(len(line), 0.5), np.full(len(line), 25.0)
    for _ in range(50):
        mid = (lo + hi) / 2
        pu = _cdf(np.ceil(line) - 1, mid, sport); po = 1 - _cdf(np.floor(line), mid, sport)
        po_np = po / (po + pu)
        lo = np.where(po_np < p_over, mid, lo); hi = np.where(po_np < p_over, hi, mid)
    return (lo + hi) / 2


def ev_tot_open(t, side, odds):
    """EV esperado de apostar a la línea de APERTURA si el cierre (línea+prob) es el precio justo."""
    mu = tot_mu(t.close_total.values, t.close_over_prob.values, t.sport.iloc[0])
    L = t.open_total.values
    p_over = 1 - _cdf(np.floor(L), mu, t.sport.iloc[0]); p_under = _cdf(np.ceil(L) - 1, mu, t.sport.iloc[0])
    pw = np.where(side > 0, p_over, p_under); pl = np.where(side > 0, p_under, p_over)
    return pw * (odds - 1) - pl


def split(F):
    F = F.sort_values(["start_time_utc", "game_id"]).reset_index(drop=True)
    n = len(F); d1 = F.date.iloc[int(.4 * n)]; d2 = F.date.iloc[int(.6 * n)]
    F["part"] = np.where(F.date < d1, "train", np.where(F.date < d2, "choose", "test"))
    return F


# ---------- liquidación ----------
def bets_ml_open(t, side):  # side +1 local, -1 visitante
    p_open = np.where(side > 0, t.open_home_win_prob, 1 - t.open_home_win_prob)
    p_close = np.where(side > 0, t.close_home_win_prob, 1 - t.close_home_win_prob)
    odds = 1 / (p_open * M)
    win = np.where(side > 0, t.home_win, 1 - t.home_win)
    return pd.DataFrame(dict(date=t.date.values, game_id=t.game_id.values, match=(t.away_team + " @ " + t.home_team).values,
                             market="ML apertura", pick=np.where(side > 0, t.home_team, t.away_team), line=np.nan, odds=odds, win=win,
                             push=0, pnl=np.where(win == 1, odds - 1, -1.0), clv=p_close / p_open - 1,
                             ev_imp=p_close * odds - 1, pnl_alt=np.where(win == 1, 1 / (p_open * M_ALT) - 1, -1.0)))


def bets_tot_open(t, side):  # side +1 over, -1 under (línea de apertura, 1.91)
    diff = (t.pts - t.open_total).values * side
    win = (diff > 0).astype(int); push = (diff == 0).astype(int)
    pnl = np.where(push == 1, 0.0, np.where(win == 1, OPEN_TOT_ODDS - 1, -1.0))
    return pd.DataFrame(dict(date=t.date.values, game_id=t.game_id.values, match=(t.away_team + " @ " + t.home_team).values,
                             market="Total apertura", pick=np.where(side > 0, "Over", "Under"), line=t.open_total.values, odds=OPEN_TOT_ODDS,
                             win=win, push=push, pnl=pnl, clv=(t.close_total - t.open_total).values * side,
                             ev_imp=ev_tot_open(t, side, OPEN_TOT_ODDS) if len(t) else [],
                             pnl_alt=np.where(push == 1, 0.0, np.where(win == 1, OPEN_TOT_ALT - 1, -1.0))))


def bets_ml_close(t, side):
    p = np.where(side > 0, t.close_home_win_prob, 1 - t.close_home_win_prob); odds = 1 / (p * M)
    win = np.where(side > 0, t.home_win, 1 - t.home_win)
    return pd.DataFrame(dict(date=t.date.values, game_id=t.game_id.values, match=(t.away_team + " @ " + t.home_team).values,
                             market="ML cierre", pick=np.where(side > 0, t.home_team, t.away_team), line=np.nan, odds=odds, win=win, push=0,
                             pnl=np.where(win == 1, odds - 1, -1.0), clv=0.0, ev_imp=1 / M - 1,
                             pnl_alt=np.where(win == 1, odds * M / M_ALT - 1, -1.0)))


def bets_tot_close(t, side):
    p = np.where(side > 0, t.close_over_prob, 1 - t.close_over_prob); odds = 1 / (p * M)
    diff = (t.pts - t.close_total).values * side
    win = (diff > 0).astype(int); push = (diff == 0).astype(int)
    return pd.DataFrame(dict(date=t.date.values, game_id=t.game_id.values, match=(t.away_team + " @ " + t.home_team).values,
                             market="Total cierre", pick=np.where(side > 0, "Over", "Under"), line=t.close_total.values, odds=odds, win=win,
                             push=push, pnl=np.where(push == 1, 0.0, np.where(win == 1, odds - 1, -1.0)), clv=0.0, ev_imp=1 / M - 1,
                             pnl_alt=np.where(push == 1, 0.0, np.where(win == 1, odds * M / M_ALT - 1, -1.0))))


def bets_spr_close(t, side):  # hándicap (puck line / run line) del lado elegido a línea de cierre
    p = np.where(side > 0, t.close_home_cover_prob, 1 - t.close_home_cover_prob); odds = 1 / (p * M)
    m = (t.home_score - t.away_score + t.close_spread_home).values * side
    win = (m > 0).astype(int); push = (m == 0).astype(int)
    line = np.where(side > 0, t.close_spread_home, -t.close_spread_home)
    return pd.DataFrame(dict(date=t.date.values, game_id=t.game_id.values, match=(t.away_team + " @ " + t.home_team).values,
                             market="Hándicap cierre", pick=np.where(side > 0, t.home_team, t.away_team), line=line, odds=odds, win=win,
                             push=push, pnl=np.where(push == 1, 0.0, np.where(win == 1, odds - 1, -1.0)), clv=0.0, ev_imp=1 / M - 1,
                             pnl_alt=np.where(push == 1, 0.0, np.where(win == 1, odds * M / M_ALT - 1, -1.0))))


def summ(b, all_dates=None):
    n = len(b)
    if n == 0:
        return dict(n=0)
    pnl = b.pnl.values; roi = pnl.mean(); se = pnl.std(ddof=1) / np.sqrt(n) if n > 1 else np.nan
    s = dict(n=n, hit=round(100 * b.win[b.push == 0].mean(), 1), odds=round(b.odds.mean(), 3), roi=round(100 * roi, 2),
             se=round(100 * se, 2), z=round(roi / se, 2) if se and se > 0 else np.nan, units=round(pnl.sum(), 2),
             clv_mean=round(float(b.clv.mean()) * (100 if b.market.iloc[0].startswith("ML") else 1), 3),
             clv_pos=round(100 * (b.clv > 0).mean(), 1), roi_imp=round(100 * float(b.ev_imp.mean()), 2),
             roi_margen25=round(100 * float(b.pnl_alt.mean()), 2))
    if all_dates is not None:
        bd = sorted(pd.to_datetime(b.date).unique()); ad = sorted(pd.to_datetime(all_dates).unique())
        s["dias_con_partidos"] = len(ad); s["dias_con_apuesta"] = len(bd)
        s["apuestas_por_dia"] = round(n / len(ad), 2); s["pct_dias_con_apuesta"] = round(100 * len(bd) / len(ad), 1)
        pts = [ad[0]] + list(bd) + [ad[-1]]
        s["max_hueco_dias"] = int(max((pd.Timestamp(pts[i + 1]) - pd.Timestamp(pts[i])).days for i in range(len(pts) - 1)))
        mon = b.assign(m=pd.to_datetime(b.date).dt.strftime("%Y-%m")).groupby("m").pnl.sum()
        s["meses_verdes"] = f"{(mon > 0).sum()}/{len(mon)}"
        s["por_mes"] = {k: round(v, 2) for k, v in mon.items()}
        eq = np.cumsum(pnl); s["max_drawdown_u"] = round(float((np.maximum.accumulate(np.r_[0, eq]) - np.r_[0, eq]).max()), 2)
    return s


def flat(s, pre):
    return {f"{pre}_{k}": v for k, v in s.items() if k in ("n", "roi", "se", "z", "hit", "clv_mean", "clv_pos", "odds", "roi_imp", "roi_margen25")}


# ---------- features ----------
ML_FEATS = ["open_logit", "elo_vs_open", "mkt_vs_open", "d_res10", "d_res20", "d_gd10", "d_gd20", "d_mvm10", "d_rest", "d_b2b", "d_3in4",
            "d_travel", "h_split_gd", "a_split_gd", "h_split_win", "a_split_win", "season_frac", "d_mv10", "d_mv20", "h_series_g",
            "h_homeaway_streak", "a_homeaway_streak", "d_gp"]
TOT_FEATS = ["open_total", "exp_tot_minus_open10", "exp_tot_minus_open20", "sum_totres10", "sum_totres20", "sum_totmv5", "sum_totmv10",
             "sum_totmv20", "sum_gf10", "sum_ga10", "season_frac", "h_rest", "a_rest", "h_b2b", "a_b2b", "h_travel", "a_travel",
             "open_logit", "h_series_g", "doubleheader", "hour_utc"]


def lgbm_reg(seed=0):
    return lgb.LGBMRegressor(n_estimators=200, learning_rate=0.03, num_leaves=8, min_child_samples=40, subsample=0.8, subsample_freq=1,
                             colsample_bytree=0.8, verbose=-1, random_state=seed, n_jobs=1)


def lgbm_clf(seed=0):
    return lgb.LGBMClassifier(n_estimators=200, learning_rate=0.03, num_leaves=8, min_child_samples=40, subsample=0.8, subsample_freq=1,
                              colsample_bytree=0.8, verbose=-1, random_state=seed, n_jobs=1)


def fill(X):
    return X.fillna(X.median()).fillna(0)


def run_sport(sport):
    F = split(pd.read_parquet(f"{OUT}/features_{sport}.parquet"))
    F = F[F.date > F.date.min() + pd.Timedelta(days=7)].copy() if False else F  # (se mantiene todo; features con NaN se imputan)
    TR, CH, TE = (F[F.part == p] for p in ("train", "choose", "test"))
    TRCH = F[F.part != "test"]
    info = dict(train=f"{TR.date.min():%Y-%m-%d} a {TR.date.max():%Y-%m-%d} ({len(TR)} partidos)",
                choose=f"{CH.date.min():%Y-%m-%d} a {CH.date.max():%Y-%m-%d} ({len(CH)} partidos)",
                test=f"{TE.date.min():%Y-%m-%d} a {TE.date.max():%Y-%m-%d} ({len(TE)} partidos)")
    rows, test_bets = [], {}

    def record(name, fam, b_tr, b_ch, b_te, params=""):
        r = dict(sport=sport, config=name, family=fam, params=params)
        for pre, b in (("tr", b_tr), ("ch", b_ch), ("te", b_te)):
            if b is not None:
                r.update(flat(summ(b), pre))
        rows.append(r); test_bets[(sport, name)] = b_te

    # ===== A: modelo de resultado, ML en apertura =====
    for mname, mk in (("logit", lambda: make_pipeline(StandardScaler(), LogisticRegression(C=0.05, max_iter=2000))), ("lgbm", lambda: lgbm_clf())):
        m1 = mk().fit(fill(TR[ML_FEATS]), TR.home_win)
        p_ch = m1.predict_proba(fill(CH[ML_FEATS]))[:, 1]
        m2 = mk().fit(fill(TRCH[ML_FEATS]), TRCH.home_win)
        p_te = m2.predict_proba(fill(TE[ML_FEATS]))[:, 1]
        p_tr = m1.predict_proba(fill(TR[ML_FEATS]))[:, 1]  # in-sample (solo referencia)

        def sel(T, p, thr):
            eh = p / (T.open_home_win_prob * M) - 1; ea = (1 - p) / ((1 - T.open_home_win_prob) * M) - 1
            side = np.where(eh > ea, 1, -1); e = np.maximum(eh, ea); k = e > thr
            return bets_ml_open(T[k], side[k])
        for thr in (0.0, 0.02, 0.04, 0.06, 0.08):
            record(f"A_{mname}_edge>{thr}", "A", sel(TR, p_tr, thr), sel(CH, p_ch, thr), sel(TE, p_te, thr), f"thr={thr}")

    # ===== B1: movimiento de prob ML, apuesta en apertura =====
    for mname, mk in (("ridge", lambda: make_pipeline(StandardScaler(), Ridge(alpha=50))), ("lgbm", lambda: lgbm_reg())):
        m1 = mk().fit(fill(TR[ML_FEATS]), TR.mv_prob)
        q_ch = m1.predict(fill(CH[ML_FEATS])); q_tr = m1.predict(fill(TR[ML_FEATS]))
        m2 = mk().fit(fill(TRCH[ML_FEATS]), TRCH.mv_prob); q_te = m2.predict(fill(TE[ML_FEATS]))
        for q in (0.5, 0.7, 0.8, 0.9):
            thr = np.quantile(np.abs(q_ch), q)
            f = lambda T, p: bets_ml_open(T[np.abs(p) >= thr], np.sign(p[np.abs(p) >= thr]).astype(int))
            record(f"B1_{mname}_q{q}", "B1", f(TR, q_tr), f(CH, q_ch), f(TE, q_te), f"|pred mv|>={thr:.4f}")
        # variante: EV en apertura usando cierre predicho
        for thr in (0.0, 0.01, 0.02):
            def g(T, p):
                pc = (T.open_home_win_prob + p).clip(0.02, 0.98)
                eh = pc / (T.open_home_win_prob * M) - 1; ea = (1 - pc) / ((1 - T.open_home_win_prob) * M) - 1
                side = np.where(eh > ea, 1, -1); k = (np.maximum(eh, ea) > thr).values
                return bets_ml_open(T[k], side[k])
            record(f"B1ev_{mname}_ev>{thr}", "B1", g(TR, q_tr), g(CH, q_ch), g(TE, q_te), f"EV(cierre pred)>{thr}")

    # ===== B2: movimiento del total, apuesta en apertura =====
    for mname, mk in (("ridge", lambda: make_pipeline(StandardScaler(), Ridge(alpha=50))), ("lgbm", lambda: lgbm_reg())):
        m1 = mk().fit(fill(TR[TOT_FEATS]), TR.mv_total)
        q_ch = m1.predict(fill(CH[TOT_FEATS])); q_tr = m1.predict(fill(TR[TOT_FEATS]))
        m2 = mk().fit(fill(TRCH[TOT_FEATS]), TRCH.mv_total); q_te = m2.predict(fill(TE[TOT_FEATS]))
        for q in (0.5, 0.7, 0.8, 0.9):
            thr = np.quantile(np.abs(q_ch), q)
            f = lambda T, p: bets_tot_open(T[np.abs(p) >= thr], np.sign(p[np.abs(p) >= thr]).astype(int))
            record(f"B2_{mname}_q{q}", "B2", f(TR, q_tr), f(CH, q_ch), f(TE, q_te), f"|pred mv_total|>={thr:.3f}")
    # B2 modelo de resultado del total (pts - open_total) en apertura
    for mname, mk in (("ridge", lambda: make_pipeline(StandardScaler(), Ridge(alpha=50))), ("lgbm", lambda: lgbm_reg())):
        y = lambda T: T.pts - T.open_total
        m1 = mk().fit(fill(TR[TOT_FEATS]), y(TR)); q_ch = m1.predict(fill(CH[TOT_FEATS])); q_tr = m1.predict(fill(TR[TOT_FEATS]))
        m2 = mk().fit(fill(TRCH[TOT_FEATS]), y(TRCH)); q_te = m2.predict(fill(TE[TOT_FEATS]))
        for q in (0.7, 0.9):
            thr = np.quantile(np.abs(q_ch), q)
            f = lambda T, p: bets_tot_open(T[np.abs(p) >= thr], np.sign(p[np.abs(p) >= thr]).astype(int))
            record(f"B2res_{mname}_q{q}", "B2", f(TR, q_tr), f(CH, q_ch), f(TE, q_te), f"|pred pts-open|>={thr:.3f}")

    # ===== C: sesgos a precio de cierre =====
    def bucket_rules():
        R = []
        for lo, hi in ((0.0, 0.35), (0.35, 0.45), (0.45, 0.5), (0.5, 0.55), (0.55, 0.65), (0.65, 1.0)):
            R.append((f"C_ML_local_p[{lo},{hi})", lambda T, lo=lo, hi=hi: bets_ml_close(T[(T.close_home_win_prob >= lo) & (T.close_home_win_prob < hi)],
                                                                                        np.ones(((T.close_home_win_prob >= lo) & (T.close_home_win_prob < hi)).sum(), int))))
            R.append((f"C_ML_visit_p[{lo},{hi})", lambda T, lo=lo, hi=hi: bets_ml_close(T[((1 - T.close_home_win_prob) >= lo) & ((1 - T.close_home_win_prob) < hi)],
                                                                                        -np.ones((((1 - T.close_home_win_prob) >= lo) & ((1 - T.close_home_win_prob) < hi)).sum(), int))))
        lv = sorted(F.close_total.value_counts()[lambda s: s >= 100].index)
        for L in lv:
            for sd, nm in ((1, "over"), (-1, "under")):
                R.append((f"C_TOT_{nm}_{L}", lambda T, L=L, sd=sd: bets_tot_close(T[T.close_total == L], sd * np.ones((T.close_total == L).sum(), int))))
        lvo = sorted(F.open_total.value_counts()[lambda s: s >= 100].index)
        for L in lvo:
            for sd, nm in ((1, "over"), (-1, "under")):
                R.append((f"C_TOTopen_{nm}_{L}", lambda T, L=L, sd=sd: bets_tot_open(T[T.open_total == L], sd * np.ones((T.open_total == L).sum(), int))))
        for sd, nm in ((1, "local"), (-1, "visit")):
            for fav in (True, False):
                def r(T, sd=sd, fav=fav):
                    team_fav = (T.close_home_win_prob >= 0.5) if sd > 0 else (T.close_home_win_prob < 0.5)
                    k = (team_fav == fav) & T.close_spread_home.abs().eq(1.5)
                    return bets_spr_close(T[k], sd * np.ones(k.sum(), int))
                R.append((f"C_SPR_{nm}_{'fav-1.5' if fav else 'dog+1.5'}", r))
        # descanso / b2b (NHL) y viaje
        R.append(("C_ML_contra_b2b(rival descansado)", lambda T: (lambda k, s: bets_ml_close(T[k], s[k]))(
            (T.h_b2b != T.a_b2b).values, np.where(T.h_b2b.values == 1, -1, 1))))
        R.append(("C_ML_local_en_serie_g1", lambda T: bets_ml_close(T[T.h_series_g == 1], np.ones((T.h_series_g == 1).sum(), int))))
        R.append(("C_TOT_under_b2b_ambos", lambda T: bets_tot_close(T[(T.h_b2b + T.a_b2b) >= 1], -np.ones(((T.h_b2b + T.a_b2b) >= 1).sum(), int))))
        R.append(("C_TOT_over_b2b_ambos", lambda T: bets_tot_close(T[(T.h_b2b + T.a_b2b) >= 1], np.ones(((T.h_b2b + T.a_b2b) >= 1).sum(), int))))
        # ===== D: movimiento observado, apuesta al cierre =====
        for thr in (0.02, 0.04):
            R.append((f"D_ML_sigue_mov>{thr}", lambda T, thr=thr: (lambda k: bets_ml_close(T[k], np.sign(T.mv_prob[k]).astype(int).values))(T.mv_prob.abs() >= thr)))
            R.append((f"D_ML_contra_mov>{thr}", lambda T, thr=thr: (lambda k: bets_ml_close(T[k], -np.sign(T.mv_prob[k]).astype(int).values))(T.mv_prob.abs() >= thr)))
        for thr in (0.5, 1.0):
            R.append((f"D_TOT_sigue_mov>={thr}", lambda T, thr=thr: (lambda k: bets_tot_close(T[k], np.sign(T.mv_total[k]).astype(int).values))(T.mv_total.abs() >= thr)))
            R.append((f"D_TOT_contra_mov>={thr}", lambda T, thr=thr: (lambda k: bets_tot_close(T[k], -np.sign(T.mv_total[k]).astype(int).values))(T.mv_total.abs() >= thr)))
        # suerte reciente vs mercado (reversión): apostar al equipo con peor res10 (cierre)
        R.append(("C_ML_reversion_res10>0.2", lambda T: (lambda k: bets_ml_close(T[k], np.where(T.d_res10[k] > 0, -1, 1)))(T.d_res10.abs() > 0.2)))
        R.append(("C_ML_momentum_res10>0.2", lambda T: (lambda k: bets_ml_close(T[k], np.where(T.d_res10[k] > 0, 1, -1)))(T.d_res10.abs() > 0.2)))
        return R
    for name, fn in bucket_rules():
        fam = name.split("_")[0]
        record(name, fam, fn(TR), fn(CH), fn(TE))

    R = pd.DataFrame(rows)
    return F, R, test_bets, info


if __name__ == "__main__":
    allR, allB, infos, Fs = [], {}, {}, {}
    for s in ("nhl", "mlb"):
        F, R, B, info = run_sport(s); allR.append(R); allB.update(B); infos[s] = info; Fs[s] = F
    R = pd.concat(allR, ignore_index=True)
    # ----- selección decidida SOLO con train+elección (el test no interviene) -----
    # A/B (apertura): por deporte y familia, la config con mayor ROI implícito por CLV en ELECCIÓN (n_elección>=40);
    #   se exige además ROI implícito en elección > 0 (si no, la familia no tiene candidata).
    # C/D (sesgos a cierre): ROI>0 en train y en elección, n_train>=30, n_elección>=15 y z conjunto (train+elección) >= 1.5.
    R["sel"] = False
    for (sp, fam), g in R[R.family.isin(["A", "B1", "B2"])].groupby(["sport", "family"]):
        g = g[(g.ch_n >= 40) & (g.ch_roi_imp > 0)]
        if len(g):
            R.loc[g.ch_roi_imp.idxmax(), "sel"] = True
    for i, r in R[~R.family.isin(["A", "B1", "B2"])].iterrows():
        ok = (r.get("tr_n", 0) or 0) >= 30 and (r.get("ch_n", 0) or 0) >= 15 and r.tr_roi > 0 and r.ch_roi > 0
        if ok:
            n = r.tr_n + r.ch_n; roi = (r.tr_roi * r.tr_n + r.ch_roi * r.ch_n) / n
            se = np.sqrt((r.tr_se ** 2 * r.tr_n ** 2 + r.ch_se ** 2 * r.ch_n ** 2)) / n
            ok = roi / se >= 1.5
        R.at[i, "sel"] = ok
    R.to_csv(f"{OUT}/configs_todas.csv", index=False)
    print(json.dumps(infos, indent=1))
    pd.set_option("display.width", 250); pd.set_option("display.max_rows", 500); pd.set_option("display.max_columns", 30)
    print(R[["sport", "config", "tr_n", "tr_roi", "ch_n", "ch_roi", "ch_roi_imp", "te_n", "te_roi", "te_se", "te_z", "te_clv_mean", "te_clv_pos", "te_roi_imp", "te_roi_margen25", "sel"]].to_string())
    out = dict(periodos=infos, n_configs=int(len(R)), seleccionadas={})
    sel_bets = []
    for _, r in R[R.sel].iterrows():
        b = allB[(r.sport, r.config)]
        F = Fs[r.sport]
        out["seleccionadas"][f"{r.sport}:{r.config}"] = summ(b, F[F.part == "test"].date)
        sel_bets.append(b.assign(sport=r.sport, config=r.config))
    if sel_bets:
        pd.concat(sel_bets).to_csv(f"{OUT}/apuestas_test_seleccionadas.csv", index=False)
    json.dump(out, open(f"{OUT}/resumen.json", "w"), indent=1, default=str)
    print(json.dumps(out["seleccionadas"], indent=1, default=str))
