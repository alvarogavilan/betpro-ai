"""Walk-forward tenis: entrenar 2025, elegir ene-abr 2026, test ciego may-nov 2026.
Uso: python3 analisis.py <feat.pkl> <salida.json>"""
import sys, json, itertools, math
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.preprocessing import StandardScaler
import lightgbm as lgb

F = pd.read_pickle(sys.argv[1]); OUT = sys.argv[2]
F = F[F.pA_close.notna() & F.pA_open.notna()].copy()
F = F[(F.pA_close > 0.01) & (F.pA_close < 0.99) & (F.pA_open > 0.01) & (F.pA_open < 0.99)]
# sanity de cuotas "best": descartar si best < 1 o mucho mayor que la justa
ok = (F.bestA > 1) & (F.bestB > 1) & (F.bestA < F.fairA * 1.25) & (F.bestB < F.fairB * 1.25)
F = F[ok].copy()
lg = lambda p: np.log(p / (1 - p))
F["Lc"] = lg(F.pA_close); F["Lo"] = lg(F.pA_open)
F["split"] = np.where(F.t < pd.Timestamp("2026-01-01", tz="UTC"), "train",
              np.where(F.t < pd.Timestamp("2026-05-01", tz="UTC"), "valid", "test"))
# primera quincena de 2025 = calentamiento del Elo -> fuera del entrenamiento
F = F[F.t >= pd.Timestamp("2025-02-01", tz="UTC")]
print(F.split.value_counts(), F.groupby("split").t.agg(["min", "max"]))

def diffs(X):
    G = pd.DataFrame(index=X.index)
    G["elo"] = (X.eloA - X.eloB) / 400 * math.log(10)
    G["elos"] = (X.elosA - X.elosB) / 400 * math.log(10)
    G["mkt"] = (X.mktA.fillna(0) - X.mktB.fillna(0))
    G["mkt_known"] = X.mktA.notna().astype(int) - X.mktB.notna().astype(int)
    G["lnn"] = np.log1p(X.nA) - np.log1p(X.nB)
    for c in ("m7", "m14", "min7", "lastret", "rets", "homeA"):
        pass
    G["m7"] = X.m7A - X.m7B; G["m14"] = X.m14A - X.m14B; G["min7"] = (X.min7A - X.min7B) / 100
    G["days"] = np.clip(X.daysA, 0, 30) - np.clip(X.daysB, 0, 30)
    G["lastmin"] = (X.lastminA.fillna(100) - X.lastminB.fillna(100)) / 100
    G["lastret"] = X.lastretA - X.lastretB; G["rets"] = X.retsA - X.retsB
    G["form"] = X.form10A.fillna(.5) - X.form10B.fillna(.5)
    G["resid"] = X.resid10A.fillna(0) - X.resid10B.fillna(0)
    G["drift"] = X.driftA - X.driftB
    G["spw"] = X.spwA.fillna(.6) - X.spwB.fillna(.6); G["rpw"] = X.rpwA.fillna(.38) - X.rpwB.fillna(.38)
    G["h2h"] = X.h2h; G["home"] = X.homeA - X.homeB
    G["age"] = (X.ageA.fillna(26) - X.ageB.fillna(26)) / 5
    G["ht"] = (X.htA.fillna(185) - X.htB.fillna(185)) / 10
    return G
G = diffs(F)
FEATS = list(G.columns)
def flip(G):  # simetria: invertir A/B
    H = -G.copy(); return H

# ============ 1. modelos de probabilidad de victoria ============
def ll(p, y): p = np.clip(p, 1e-4, 1 - 1e-4); return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))
res = {"rango": {k: [str(v.t.min()), str(v.t.max()), int(len(v))] for k, v in F.groupby("split")}}
y = F.y.values
def fit_lr(mask, cols, C=0.3):
    X = pd.concat([G.loc[mask, cols], flip(G.loc[mask, cols])]); yy = np.r_[y[mask], 1 - y[mask]]
    # sin intercepto => simetrico
    m = LogisticRegression(C=C, fit_intercept=False, max_iter=2000).fit(X, yy); return m
def fit_lgb(mask, cols):
    X = pd.concat([G.loc[mask, cols], flip(G.loc[mask, cols])]); yy = np.r_[y[mask], 1 - y[mask]]
    m = lgb.LGBMClassifier(n_estimators=300, learning_rate=0.02, num_leaves=8, min_child_samples=80,
                           subsample=0.8, subsample_freq=1, colsample_bytree=0.8, verbose=-1).fit(X, yy); return m
def pred(m, mask, cols):
    X = G.loc[mask, cols]; return 0.5 * (m.predict_proba(X)[:, 1] + 1 - m.predict_proba(flip(X))[:, 1])

G["Lc"] = F.Lc; G["Lo"] = F.Lo
tr = (F.split == "train").values; va = (F.split == "valid").values; te = (F.split == "test").values
trva = tr | va
fund = [c for c in FEATS]
models = {}
models["lr_fund"] = (fit_lr, fund); models["lr_close+fund"] = (fit_lr, ["Lc"] + fund)
models["lgb_close+fund"] = (fit_lgb, ["Lc"] + fund); models["lr_open+fund"] = (fit_lr, ["Lo"] + fund)
P = {}
res["logloss"] = {"mercado_close": {s: ll(F.pA_close[m], y[m]) for s, m in (("valid", va), ("test", te))},
                  "mercado_open": {s: ll(F.pA_open[m], y[m]) for s, m in (("valid", va), ("test", te))}}
import os, pickle
CACHE = "/tmp/claude-0/-home-user/38a4373c-1e6e-580e-b798-10ea0fb1552a/scratchpad/preds.pkl"
cache = pickle.load(open(CACHE, "rb")) if os.path.exists(CACHE) else {}
for name, (fn, cols) in models.items():
    if name in cache: pv, pt, coef = cache[name]
    else:
        m = fn(tr, cols); pv = pred(m, va, cols)
        m2 = fn(trva, cols); pt = pred(m2, te, cols)
        coef = m2.coef_[0] if fn is fit_lr else None
        cache[name] = (pv, pt, coef); pickle.dump(cache, open(CACHE, "wb"))
    P[name] = (pv, pt)
    res["logloss"][name] = {"valid": ll(pv, y[va]), "test": ll(pt, y[te])}
    if coef is not None: res.setdefault("coef", {})[name] = dict(zip(cols, np.round(coef, 3).tolist()))
print(json.dumps(res["logloss"], indent=1))

# ============ utilidades de apuestas ============
def stats(df):
    """df: columnas t, win, odds, (clv opcional)"""
    n = len(df)
    if n == 0: return dict(n=0)
    pnl = np.where(df.win, df.odds - 1, -1.0); roi = pnl.mean()
    se = pnl.std(ddof=1) / math.sqrt(n) if n > 1 else np.nan
    day = df.t.dt.tz_convert("Europe/Madrid").dt.date
    days_all = pd.date_range(df.t.min().tz_convert("Europe/Madrid").date(), df.t.max().tz_convert("Europe/Madrid").date())
    bd = set(day); gaps = []; g = 0
    for dd in days_all:
        if dd.date() in bd: gaps.append(g); g = 0
        else: g += 1
    gaps.append(g)
    cum = np.cumsum(pnl[np.argsort(df.t.values)]); dd = float(np.max(np.maximum.accumulate(np.r_[0, cum]) - np.r_[0, cum]))
    mon = pd.Series(pnl, index=df.t.dt.tz_convert("Europe/Madrid").dt.strftime("%Y-%m").values).groupby(level=0).sum()
    o = dict(n=n, apuestas_dia=round(n / len(days_all), 2), pct_dias_con_apuesta=round(100 * len(bd) / len(days_all), 1),
             hueco_max_dias=int(max(gaps)), acierto=round(100 * df.win.mean(), 1), cuota_media=round(df.odds.mean(), 2),
             roi=round(100 * roi, 2), se=round(100 * se, 2), z=round(roi / se, 2) if se > 0 else None,
             beneficio_u=round(pnl.sum(), 1), max_dd_u=round(dd, 1), meses_verdes=f"{int((mon > 0).sum())}/{len(mon)}")
    if "clv" in df: o["clv_medio"] = round(100 * df.clv.mean(), 2); o["clv_pos_pct"] = round(100 * (df.clv > 0).mean(), 1)
    return o

def bets_from_side(mask, side, odds_kind):
    """side: array +1 (A), -1 (B), 0 (nada) para filas mask"""
    X = F.loc[mask]; s = side
    pick = s != 0; X = X[pick]; s = s[pick]
    isA = s > 0
    if odds_kind == "best97": odds = np.where(isA, X.bestA, X.bestB) * 0.97
    elif odds_kind == "fair95": odds = np.where(isA, X.fairA, X.fairB) * 0.95
    elif odds_kind == "open95": odds = np.where(isA, 1 / X.pA_open, 1 / (1 - X.pA_open)) * 0.95
    elif odds_kind == "fair100": odds = np.where(isA, X.fairA, X.fairB)
    win = np.where(isA, X.y == 1, X.y == 0)
    pc = np.where(isA, X.pA_close, 1 - X.pA_close)
    return pd.DataFrame(dict(t=X.t.reset_index(drop=True), win=win, odds=odds, clv=pc * odds - 1, p=np.where(isA, X.pA_close, 1 - X.pA_close)))

n_configs = 0
# ============ 2a. VALOR: modelo vs cuota de cierre ============
A_rows = []
for name in ("lr_close+fund", "lgb_close+fund", "lr_fund"):
    for kind in ("best97", "fair95"):
        for thr in (0.0, 0.02, 0.04, 0.06, 0.08, 0.10):
            for orange in ("todas", "<2.0", "2.0-4.0", ">=1.3<3"):
                n_configs += 1
                out = {}
                for sp, msk, pp in (("valid", va, P[name][0]), ("test", te, P[name][1])):
                    X = F.loc[msk]
                    oA = (X.bestA * .97 if kind == "best97" else X.fairA * .95).values
                    oB = (X.bestB * .97 if kind == "best97" else X.fairB * .95).values
                    eA = pp * oA - 1; eB = (1 - pp) * oB - 1
                    side = np.where((eA > thr) & (eA >= eB), 1, np.where(eB > thr, -1, 0))
                    o_s = np.where(side > 0, oA, oB)
                    if orange == "<2.0": side = np.where(o_s < 2.0, side, 0)
                    elif orange == "2.0-4.0": side = np.where((o_s >= 2) & (o_s < 4), side, 0)
                    elif orange == ">=1.3<3": side = np.where((o_s >= 1.3) & (o_s < 3), side, 0)
                    out[sp] = stats(bets_from_side(msk, side, kind))
                A_rows.append(dict(modelo=name, cuota=kind, umbral=thr, rango=orange, **{f"{m}_{k}": v for k in out for m, v in out[k].items() if m in ("n", "roi", "z", "clv_medio")}))
A = pd.DataFrame(A_rows)
res["valor_top_valid"] = A[A.n_valid >= 150].sort_values("roi_valid", ascending=False).head(10).to_dict("records")
print("VALOR top valid\n", A[A.n_valid >= 150].sort_values("roi_valid", ascending=False).head(10).to_string())

# ============ 2b. CLV: apostar a apertura (margen 5 %) prediciendo el movimiento ============
G["move"] = F.Lc - F.Lo
mcols = ["Lo"] + fund
Xtr = pd.concat([G.loc[tr, mcols], -G.loc[tr, mcols]]); ytr = np.r_[G.move[tr], -G.move[tr]]
def fit_move(mask):
    X = pd.concat([G.loc[mask, mcols], -G.loc[mask, mcols]]); yy = np.r_[G.move[mask], -G.move[mask]]
    sc = StandardScaler(with_mean=False).fit(X); r = Ridge(alpha=10, fit_intercept=False).fit(sc.transform(X), yy); return sc, r
def pr_move(scr, mask):
    sc, r = scr; X = G.loc[mask, mcols]; return 0.5 * (r.predict(sc.transform(X)) - r.predict(sc.transform(-X)))
mv_va = pr_move(fit_move(tr), va); mv_te = pr_move(fit_move(trva), te)
res["clv_modelo_corr"] = {"valid": float(np.corrcoef(mv_va, G.move[va])[0, 1]), "test": float(np.corrcoef(mv_te, G.move[te])[0, 1])}
sc_, r_ = fit_move(trva); res["clv_coef"] = dict(zip(mcols, np.round(r_.coef_, 4).tolist()))
print("corr mov", res["clv_modelo_corr"])
B_rows = []
for kind in ("open95",):
    for thr in (0.03, 0.05, 0.08, 0.10, 0.15, 0.20):
        for orange in ("todas", "<2.0", "2.0-4.0"):
            n_configs += 1; out = {}
            for sp, msk, mv in (("valid", va, mv_va), ("test", te, mv_te)):
                X = F.loc[msk]
                side = np.where(mv > thr, 1, np.where(mv < -thr, -1, 0))
                o_s = np.where(side > 0, 1 / X.pA_open, 1 / (1 - X.pA_open)) * .95
                if orange == "<2.0": side = np.where(o_s < 2, side, 0)
                elif orange == "2.0-4.0": side = np.where((o_s >= 2) & (o_s < 4), side, 0)
                out[sp] = stats(bets_from_side(msk, side, kind))
            B_rows.append(dict(cuota=kind, umbral=thr, rango=orange, **{f"{m}_{k}": v for k in out for m, v in out[k].items() if m in ("n", "roi", "z", "clv_medio", "clv_pos_pct")}))
B = pd.DataFrame(B_rows); print("CLV\n", B.to_string())
res["clv_tabla"] = B.to_dict("records")

# ============ 2c. reglas simples ============
F["pfavA"] = F.pA_close >= 0.5
def rule_side(X, r):
    pc = X.pA_close.values; po = X.pA_open.values
    base = pc if r["ref"] == "close" else po
    fav = np.where(base >= 0.5, 1, -1); pf = np.maximum(base, 1 - base)
    side = fav if r["lado"] == "fav" else -fav
    lo, hi = r["banda"]; keep = (pf >= lo) & (pf < hi)
    if r["sup"] != "all": keep &= (X.surface.values == r["sup"])
    if r["tour"] != "all": keep &= (X.tour.values == r["tour"])
    if r["nivel"] == "GS": keep &= (X.level.values == "G")
    elif r["nivel"] == "noGS": keep &= (X.level.values != "G")
    c = r["cond"]
    # metricas del lado elegido (S) y su rival (O)
    selA = side > 0
    def pick(a, b): return np.where(selA, a, b)
    lastS = pick(X.lastminA.values, X.lastminB.values); lastO = pick(X.lastminB.values, X.lastminA.values)
    daysS = pick(X.daysA.values, X.daysB.values); daysO = pick(X.daysB.values, X.daysA.values)
    m7S = pick(X.m7A.values, X.m7B.values); m7O = pick(X.m7B.values, X.m7A.values)
    retO = pick(X.lastretB.values, X.lastretA.values)
    eloS = pick(X.elosA - X.elosB, X.elosB - X.elosA)
    if c == "rival_ultimo>150min": keep &= np.nan_to_num(lastO) > 150
    elif c == "rival_mas_cansado60": keep &= np.nan_to_num(lastO) - np.nan_to_num(lastS) > 60
    elif c == "rival_3+_en_7d": keep &= (m7O >= 3) & (m7S <= m7O - 2)
    elif c == "rival_ultimo_retiro": keep &= retO > 0
    elif c == "elo_sup_a_favor100": keep &= eloS > 100
    elif c == "rival_descanso>20d": keep &= daysO > 20
    elif c == "mov_a_favor_3pp":
        mvS = pick(pc - po, po - pc); keep &= mvS > 0.03
    elif c == "mov_en_contra_3pp":
        mvS = pick(pc - po, po - pc); keep &= mvS < -0.03
    return np.where(keep, side, 0)

rules = []
for ref, lado, banda, sup, tour, nivel, cond in itertools.product(
        ["close"], ["fav", "dog"], [(.5, .6), (.6, .7), (.7, .8), (.8, .9), (.9, .99), (.5, .99), (.75, .99)],
        ["all", "Clay", "Hard", "Grass"], ["all", "atp", "wta"], ["all", "GS", "noGS"],
        ["none", "rival_ultimo>150min", "rival_mas_cansado60", "rival_3+_en_7d", "rival_ultimo_retiro", "elo_sup_a_favor100",
         "rival_descanso>20d", "mov_a_favor_3pp", "mov_en_contra_3pp"]):
    rules.append(dict(ref=ref, lado=lado, banda=banda, sup=sup, tour=tour, nivel=nivel, cond=cond))
C_rows = []
FS = {sp: F.loc[m] for sp, m in (("train", tr), ("valid", va), ("test", te))}
for r in rules:
    for kind in ("best97", "fair95"):
        n_configs += 1
        out = {}
        for sp, msk in (("train", tr), ("valid", va), ("test", te)):
            side = rule_side(FS[sp], r)
            b = bets_from_side(msk, side, kind)
            if len(b) == 0: out[sp] = (0, np.nan, np.nan); continue
            pnl = np.where(b.win, b.odds - 1, -1.0)
            out[sp] = (len(b), pnl.mean(), pnl.mean() / (pnl.std(ddof=1) / math.sqrt(len(b))) if len(b) > 2 else np.nan)
        C_rows.append(dict(regla=json.dumps(r), cuota=kind, n_tr=out["train"][0], roi_tr=out["train"][1], z_tr=out["train"][2],
                           n_va=out["valid"][0], roi_va=out["valid"][1], z_va=out["valid"][2],
                           n_te=out["test"][0], roi_te=out["test"][1], z_te=out["test"][2]))
C = pd.DataFrame(C_rows)
# seleccion: SOLO con train + valid
sel = C[(C.n_tr >= 100) & (C.n_va >= 40) & (C.roi_tr > 0.02) & (C.roi_va > 0.02) & (C.z_tr > 1.5)]
print("reglas probadas", len(C), "seleccionadas", len(sel))
print(sel.sort_values("z_tr", ascending=False).head(40).to_string())
res["reglas_seleccionadas"] = sel.sort_values("z_tr", ascending=False).to_dict("records")
res["reglas_seleccionadas_resumen_test"] = dict(n=int(len(sel)), roi_test_medio=float(sel.roi_te.mean()) if len(sel) else None,
                                                 frac_test_positivo=float((sel.roi_te > 0).mean()) if len(sel) else None)
# baselines: todos los favoritos / todos los underdogs por banda (para contexto)
base = C[C.regla.str.contains('"sup": "all", "tour": "all", "nivel": "all", "cond": "none"')]
res["baselines"] = base.to_dict("records")
print(base.to_string())
res["n_configuraciones"] = n_configs
A.to_csv(OUT.replace(".json", "_valor.csv"), index=False); C.to_csv("/tmp/claude-0/-home-user/38a4373c-1e6e-580e-b798-10ea0fb1552a/scratchpad/reglas_all.csv", index=False)
json.dump(res, open(OUT, "w"), indent=1, default=str, ensure_ascii=False)
print("configs", n_configs)
