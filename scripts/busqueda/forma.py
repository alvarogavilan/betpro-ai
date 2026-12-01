"""Estado de forma a fondo: ¿mejora lo que ya sabe Bet365?
Variables (solo partidos anteriores): temporada actual (se reinicia cada temporada), jornada y momento de la temporada,
últimos 3/5/10 con peso a lo reciente, rachas seguidas con y sin gol en la 1ª parte, casa/fuera, puntos por partido,
goles a favor/en contra, días de descanso. Objetivos: gol en la 1ª parte y empate.
Aprende hasta jun-2024, se ajusta en 2024-25 y se comprueba a ciegas desde jul-2025.
Uso: python3 forma.py <carpeta_fd> <salida.json>"""
import csv, glob, os, sys, json, math
from collections import defaultdict, deque
import numpy as np, pandas as pd, lightgbm as lgb
FD, OUT = sys.argv[1:3]
rows = []
for fn in glob.glob(os.path.join(FD, "*_*.csv")):
    b = os.path.basename(fn)
    if b.startswith("new"): continue
    div, tem = b.split("_")[0], b.split("_")[1][:4]
    for r in csv.DictReader(open(fn, encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0)
            fl = lambda k: float(r[k]) if r.get(k) not in (None, "") else np.nan
            rows.append(dict(div=div, tem=tem, fecha=pd.Timestamp(y, int(m), int(d)), l=r["HomeTeam"], v=r["AwayTeam"], fh=int(r["FTHG"]), fa=int(r["FTAG"]),
                             hh=int(r["HTHG"]), ha=int(r["HTAG"]), oO=fl("B365C>2.5") if r.get("B365C>2.5") else fl("B365>2.5"),
                             oU=fl("B365C<2.5") if r.get("B365C<2.5") else fl("B365<2.5"), oH=fl("B365CH"), oD=fl("B365CD"), oA=fl("B365CA"),
                             bH=fl("BFECH") if r.get("BFECH") else fl("PSCH"), bD=fl("BFECD") if r.get("BFECD") else fl("PSCD"), bA=fl("BFECA") if r.get("BFECA") else fl("PSCA")))
        except Exception: pass
D = pd.DataFrame(rows).sort_values("fecha").reset_index(drop=True)
D["pO"] = (1 / D.oO) / (1 / D.oO + 1 / D.oU)
s = 1 / D.oH + 1 / D.oD + 1 / D.oA; D["pH"], D["pD"], D["pA"] = (1 / D.oH) / s, (1 / D.oD) / s, (1 / D.oA) / s
def lam(p):
    if not (p > 0): return np.nan
    lo, hi = .2, 7.
    for _ in range(40):
        mid = (lo + hi) / 2; q = 1 - math.exp(-mid) * (1 + mid + mid * mid / 2); lo, hi = (mid, hi) if q < p else (lo, mid)
    return (lo + hi) / 2
D["lamT"] = D.pO.map(lam)
D["y1"] = ((D.hh + D.ha) > 0).astype(int); D["yD"] = (D.fh == D.fa).astype(int)
H = defaultdict(list); ult = {}
F = defaultdict(list)
def tasa(x, n): x = x[-n:]; return np.mean(x) if x else np.nan
def ew(x, a=0.25):
    if not x: return np.nan
    w = [(1 - a) ** i for i in range(len(x))][::-1]; return float(np.dot(w, x) / sum(w))
def racha(x, val):
    c = 0
    for v in reversed(x):
        if v == val: c += 1
        else: break
    return c
for r in D.itertuples():
    for lado, eq, sede in (("l", r.l, "H"), ("v", r.v, "A")):
        h = H[(r.div, eq)]                                   # lista de dicts de partidos anteriores
        ht = [x for x in h if x["tem"] == r.tem]             # solo esta temporada
        g1 = [x["g1"] for x in h]; g1t = [x["g1"] for x in ht]
        F[f"{lado}_jornada"].append(len(ht)); F[f"{lado}_g1_tem"].append(tasa(g1t, 99)); F[f"{lado}_g1_3"].append(tasa(g1, 3))
        F[f"{lado}_g1_5"].append(tasa(g1, 5)); F[f"{lado}_g1_10"].append(tasa(g1, 10)); F[f"{lado}_g1_ew"].append(ew(g1[-20:]))
        F[f"{lado}_racha_si"].append(racha(g1, 1)); F[f"{lado}_racha_no"].append(racha(g1, 0))
        F[f"{lado}_g1_sede5"].append(tasa([x["g1"] for x in h if x["sede"] == sede], 5))
        F[f"{lado}_ppg_tem"].append(tasa([x["pts"] for x in ht], 99)); F[f"{lado}_ppg5"].append(tasa([x["pts"] for x in h], 5))
        F[f"{lado}_gf_tem"].append(tasa([x["gf"] for x in ht], 99)); F[f"{lado}_gc_tem"].append(tasa([x["gc"] for x in ht], 99))
        F[f"{lado}_gf5"].append(tasa([x["gf"] for x in h], 5)); F[f"{lado}_gc5"].append(tasa([x["gc"] for x in h], 5))
        F[f"{lado}_gf1_5"].append(tasa([x["gf1"] for x in h], 5)); F[f"{lado}_gc1_5"].append(tasa([x["gc1"] for x in h], 5))
        F[f"{lado}_emp5"].append(tasa([x["emp"] for x in h], 5)); F[f"{lado}_emp_tem"].append(tasa([x["emp"] for x in ht], 99))
        F[f"{lado}_descanso"].append((r.fecha - h[-1]["fecha"]).days if h else np.nan)
    g1 = int(r.hh + r.ha > 0); emp = int(r.fh == r.fa)
    for eq, sede, gf, gc, gf1, gc1 in ((r.l, "H", r.fh, r.fa, r.hh, r.ha), (r.v, "A", r.fa, r.fh, r.ha, r.hh)):
        H[(r.div, eq)].append(dict(tem=r.tem, fecha=r.fecha, g1=g1, sede=sede, gf=gf, gc=gc, gf1=gf1, gc1=gc1, emp=emp, pts=3 if gf > gc else 1 if gf == gc else 0))
for k, v in F.items(): D[k] = v
D["dif_ppg"] = D.l_ppg_tem - D.v_ppg_tem
D["divc"] = D["div"].astype("category")
FORMA = [c for c in D.columns if c.startswith(("l_", "v_"))] + ["dif_ppg", "divc"]
tr = D[(D.fecha < "2024-07-01") & (D.l_jornada >= 3) & (D.v_jornada >= 3)]
ca = D[(D.fecha >= "2024-07-01") & (D.fecha < "2025-07-01")]
te = D[(D.fecha >= "2025-07-01")]
# lo que espera Bet365 de gol en la 1ª parte (fracción K ajustada con el entreno)
lo, hi = .2, .7
for _ in range(40):
    K = (lo + hi) / 2; lo, hi = (K, hi) if (1 - np.exp(-K * tr.lamT)).mean() < tr.y1.mean() else (lo, K)
for df in (tr, ca, te): df["p1"] = 1 - np.exp(-K * df.lamT); df["lp1"] = np.log(df.p1 / (1 - df.p1)); df["lpD"] = np.log(df.pD / (1 - df.pD))
ll = lambda p, y: float(-(y * np.log(np.clip(p, 1e-4, 1)) + (1 - y) * np.log(np.clip(1 - p, 1e-4, 1))).mean())
res = {}
for obj, y, base in (("gol 1ª parte", "y1", "lp1"), ("empate", "yD", "lpD")):
    out = {}
    for nombre, X in (("solo Bet365", [base]), ("Bet365 + forma", [base] + FORMA)):
        m = lgb.LGBMClassifier(n_estimators=600, learning_rate=0.02, num_leaves=15, min_child_samples=300, subsample=0.8, subsample_freq=1, colsample_bytree=0.6, verbose=-1)
        m.fit(tr[X], tr[y], eval_set=[(ca[X], ca[y])], callbacks=[lgb.early_stopping(50, verbose=False)])
        p = m.predict_proba(te[X])[:, 1]; te[f"p_{y}_{nombre}"] = p
        out[nombre] = dict(error=round(ll(p, te[y].values), 5))
    pb = te[f"p_{y}_solo Bet365"]; pf = te[f"p_{y}_Bet365 + forma"]
    d = pf - pb; te["d"] = d
    for q in (0.9, 0.95, 0.98):
        sel = te[d >= d.quantile(q)]
        out[f"top{int(round((1-q)*100))}% donde la forma más sube"] = dict(n=len(sel), real=round(100 * sel[y].mean(), 1), bet365=round(100 * pb[sel.index].mean(), 1))
    if obj == "empate":
        # dentro del empate con valor: ¿la forma mejora la selección?
        te["vD"] = te.oD * ((1 / te.bD) / (1 / te.bH + 1 / te.bD + 1 / te.bA)) - 1
        val = te[(te.vD >= 0) & (te.oD >= 2) & (te.oD < 4.5)]
        g = lambda s: dict(n=len(s), acierto=round(100 * s.yD.mean(), 1), roi=round(100 * ((s.yD * s.oD).sum() - len(s)) / max(1, len(s)), 1))
        out["empate con valor (todos)"] = g(val)
        out["empate con valor + la forma lo apoya"] = g(val[val.d > 0])
        out["empate con valor + la forma lo contradice"] = g(val[val.d <= 0])
    res[obj] = out
    print(f"\n== {obj} (prueba a ciegas jul-2025 → nov-2026, {len(te)} partidos)")
    for k, v in out.items(): print("  ", k, v)
imp = pd.Series(m.feature_importances_, index=[base] + FORMA).sort_values(ascending=False)
print("\nVariables más usadas (empate):", ", ".join(imp.index[:10]))
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
print("\nApostar al empate en Bet365 (cuota de cierre) donde la forma más lo sube, prueba a ciegas:")
extra = {}
for q in (0.80, 0.90, 0.95, 0.98):
    s = te[te.d >= te.d.quantile(q)]; s = s[s.oD.notna()]
    r = dict(n=len(s), acierto=round(100 * s.yD.mean(), 1), cuota=round(s.oD.mean(), 2), roi=round(100 * ((s.yD * s.oD).sum() - len(s)) / len(s), 1),
             por_dia=round(len(s) / s.fecha.dt.date.nunique(), 1), meses_verdes=f"{int(((s.yD * s.oD - 1).groupby(s.fecha.dt.to_period('M')).sum() > 0).sum())}/{s.fecha.dt.to_period('M').nunique()}")
    extra[f"top{int(round((1-q)*100))}"] = r; print("  ", f"el {int(round((1-q)*100))} %", r)
res["empate_forma_apuesta"] = extra
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
