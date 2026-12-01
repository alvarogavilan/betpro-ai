"""¿Las estadísticas en directo ayudan a acertar el gol en la 1ª parte?
StatsBomb (jugada a jugada, gratis): Premier, LaLiga, Serie A y Ligue 1 2015-16 (1.517 partidos) x cuotas Bet365 antes
del partido (football-data). Para cada 0-0 en el minuto m: lo que esperaba Bet365 + lo que va pasando (remates, a puerta,
xG, córners, pases al área, regates). Validación cruzada por bloques (nunca se evalúa un partido con un modelo que lo vio).
Uso: python3 directo_stats.py <carpeta_sb> <salida.json>"""
import json, glob, os, sys, csv, math
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
SB, OUT = sys.argv[1:3]
RESTO = [1, .9912, .9781, .9613, .9439, .9235, .9024, .8814, .8611, .8414, .8202, .8004, .7808, .7583, .7349, .7139, .6936, .6721, .6516, .6298, .6084, .5871,
         .5658, .5448, .5236, .5019, .4824, .4601, .4387, .415, .3928, .3713, .347, .3259, .3017, .2799, .259, .2368, .2141, .1915, .1685, .1467, .1238, .1, .0749, .03, .01]
LIGA = {"2_27": "E0", "11_27": "SP1", "12_27": "I1", "7_27": "F1"}
fd = {}
for l in LIGA.values():
    for r in csv.DictReader(open(f"{SB}/fd_{l}_1516.csv", encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0)
            o, u = float(r.get("B365>2.5") or r["BbAv>2.5"]), float(r.get("B365<2.5") or r["BbAv<2.5"])   # 2015-16: media del mercado
            fd.setdefault((l, f"{y}-{int(m):02d}-{int(d):02d}", int(r["FTHG"]), int(r["FTAG"])), []).append(((1 / o) / (1 / o + 1 / u), float(r["B365H"]), float(r["B365A"])))
        except Exception: pass
def lam(p):
    lo, hi = 0.2, 7.0
    for _ in range(40):
        mid = (lo + hi) / 2; q = 1 - math.exp(-mid) * (1 + mid + mid * mid / 2); lo, hi = (mid, hi) if q < p else (lo, mid)
    return (lo + hi) / 2
P = []
for k, l in LIGA.items():
    for m in json.load(open(f"{SB}/m/{k}.json")):
        f = f"{SB}/ev/{m['match_id']}.json"
        if not os.path.exists(f): continue
        o = fd.get((l, m["match_date"], m["home_score"], m["away_score"]))
        if not o or len(o) != 1: continue
        P.append(dict(id=m["match_id"], liga=l, pO=o[0][0], oh=o[0][1], oa=o[0][2], ev=json.load(open(f))))
print("partidos cruzados:", len(P))
# fracción de goles esperados que va a la 1ª parte (en estos datos)
lams = np.array([lam(p["pO"]) for p in P]); g1 = np.array([1 if p["ev"]["goles1"] else 0 for p in P])
lo, hi = .2, .7
for _ in range(40):
    K = (lo + hi) / 2; lo, hi = (K, hi) if (1 - np.exp(-K * lams)).mean() < g1.mean() else (lo, K)
print(f"K = {K:.3f}")
res = {}
for M in (12, 15, 20, 25):
    X, y, base, grupos, raw = [], [], [], [], []
    for p, L in zip(P, lams):
        gs = p["ev"]["goles1"]
        if any(g < M for g in gs): continue
        x = [e for e in p["ev"]["x"] if e[0] < M]
        c = lambda tipo, t=None: sum(1 for e in x if e[2].startswith(tipo) and (t is None or e[1] == t))
        tiros, puerta, xg = c("tiro"), c("tiroP"), sum(e[3] for e in x if e[2].startswith("tiro"))
        rec = [e for e in x if e[0] >= M - 5]
        tiros5, xg5 = sum(1 for e in rec if e[2].startswith("tiro")), sum(e[3] for e in rec if e[2].startswith("tiro"))
        pm = 1 - math.exp(-K * L * RESTO[M])
        feat = [math.log(pm / (1 - pm)), tiros, puerta, xg, c("corner"), c("area"), c("regate"), tiros5, xg5, max(c("tiro", 0), c("tiro", 1))]
        X.append(feat); y.append(1 if gs else 0); base.append(pm); grupos.append(p["id"] % 10)
        raw.append(dict(tiros=tiros, puerta=puerta, xg=xg, corner=c("corner"), area=c("area"), pm=pm, y=1 if gs else 0))
    X, y, base = np.array(X), np.array(y), np.array(base)
    pred = np.zeros(len(y))
    for tr, te in GroupKFold(5).split(X, y, grupos):
        mdl = LogisticRegression(max_iter=2000, C=1.0).fit(X[tr], y[tr]); pred[te] = mdl.predict_proba(X[te])[:, 1]
    ll = lambda p: float(-(y * np.log(np.clip(p, 1e-4, 1)) + (1 - y) * np.log(np.clip(1 - p, 1e-4, 1))).mean())
    out = dict(casos=int(len(y)), real=round(100 * y.mean(), 1), esperado_bet365=round(100 * base.mean(), 1), logloss_bet365=round(ll(base), 4), logloss_con_directo=round(ll(pred), 4))
    # los más claros según el modelo con directo: acierto real frente a lo que esperaba Bet365 (cuota prepartido)
    orden = np.argsort(-pred)
    for frac in (0.05, 0.10, 0.20, 0.33):
        k = max(1, int(len(y) * frac)); i = orden[:k]
        out[f"top{int(frac*100)}"] = dict(n=int(k), acierto=round(100 * y[i].mean(), 1), modelo=round(100 * pred[i].mean(), 1), bet365_prepartido=round(100 * base[i].mean(), 1))
    # reglas sencillas
    R = [(r, "≥ 3 remates, ≥ 1 a puerta", lambda r: r["tiros"] >= 3 and r["puerta"] >= 1), (None, "xG ≥ 0.4", lambda r: r["xg"] >= 0.4),
         (None, "xG ≥ 0.6", lambda r: r["xg"] >= 0.6), (None, "≥ 5 remates", lambda r: r["tiros"] >= 5), (None, "0 remates", lambda r: r["tiros"] == 0),
         (None, "Bet365 ≥ 70 % y xG ≥ 0.4", lambda r: r["pm"] >= .70 and r["xg"] >= .4)]
    out["reglas"] = {}
    for _, n, f in R:
        s = [r for r in raw if f(r)]
        if s: out["reglas"][n] = dict(n=len(s), acierto=round(100 * sum(r["y"] for r in s) / len(s), 1), bet365=round(100 * sum(r["pm"] for r in s) / len(s), 1))
    res[M] = out
    print(f"\nMinuto {M} (0-0): {out['casos']} casos · gol después {out['real']} % · Bet365 esperaba {out['esperado_bet365']} % · error Bet365 {out['logloss_bet365']} vs con directo {out['logloss_con_directo']}")
    for f in ("top5", "top10", "top20", "top33"): print(f"   los {f[3:]} % más claros: {out[f]}")
    for n, v in out["reglas"].items(): print(f"   {n}: {v}")
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
