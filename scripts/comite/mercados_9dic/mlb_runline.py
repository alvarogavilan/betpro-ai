"""MLB · run line (±1,5) con cuotas reales SBR 2014-2021 (precio justo de los dos lados /1,05).
TRAIN 2014-2016 · CHOOSE 2017-2018 · BLIND 2019-2021 · BLIND2 (solo informativo) HF 2025 (prob. justa de cierre /1,05)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
from motor import evaluar, informe, st
SBR = sys.argv[1]; HF = sys.argv[2]
def am(x):
    try: x = float(x)
    except (TypeError, ValueError): return np.nan
    if abs(x) < 100: return np.nan
    return 1 + (x / 100 if x > 0 else 100 / -x)
rows = []
for y in range(2014, 2022):
    d = pd.read_excel(f"{SBR}/mlb-odds-{y}.xlsx"); cs = list(d.columns)
    k = [i for i, c in enumerate(cs) if "Run" in c][0]
    for i in range(0, len(d) - 1, 2):
        v, h = d.iloc[i], d.iloc[i + 1]
        if v["VH"] not in ("V", "N") or h["VH"] not in ("H", "N"): continue
        try: sv, sh = int(v["Final"]), int(h["Final"])
        except (TypeError, ValueError): continue
        rlh = pd.to_numeric(h[cs[k]], errors="coerce")
        qv, qh = am(v[cs[k + 1]]), am(h[cs[k + 1]])
        mlo_v, mlo_h, mlc_v, mlc_h = am(v["Open"]), am(h["Open"]), am(v["Close"]), am(h["Close"])
        tot = pd.to_numeric(h[cs[k + 4]] if "Close" in str(cs[k + 4]) else h[cs[k + 4]], errors="coerce")
        md = int(h["Date"]); fecha = pd.Timestamp(y, md // 100, md % 100)
        rows.append(dict(fecha=fecha, a=y, sh=sh, sv=sv, rlh=rlh, qh=qh, qv=qv, mlo_v=mlo_v, mlo_h=mlo_h, mlc_v=mlc_v, mlc_h=mlc_h, tot=tot))
df = pd.DataFrame(rows).dropna(subset=["rlh", "qh", "qv", "mlc_v", "mlc_h"])
df = df[df.rlh.abs() == 1.5]
def pj(a, b): return (1 / a) / (1 / a + 1 / b)
ph = pj(df.qh, df.qv); df["oh"] = 1 / (ph * 1.05); df["ov"] = 1 / ((1 - ph) * 1.05)
df["pml_h"] = pj(df.mlc_h, df.mlc_v); df["pmlo_h"] = pj(df.mlo_h, df.mlo_v)
mg = df.sh - df.sv
df["gH"] = np.where(mg + df.rlh > 0, df.oh - 1, -1.0); df["gV"] = np.where(-mg - df.rlh > 0, df.ov - 1, -1.0)
df["tr"] = np.where(df.a <= 2016, "T", np.where(df.a <= 2018, "C", "B"))
df = df.reset_index(drop=True); tr = df.tr
favH = df.rlh < 0
pfav = np.where(favH, df.pml_h, 1 - df.pml_h)
gfav = pd.Series(np.where(favH, df.gH, df.gV)); gdog = pd.Series(np.where(favH, df.gV, df.gH))
res = []
bk = {"p fav <0.58": pfav < .58, "0.58-0.65": (pfav >= .58) & (pfav < .65), ">=0.65": pfav >= .65}
for bn, bm in bk.items():
    for ven, vm in (("fav local", favH), ("fav visitante", ~favH)):
        res.append(evaluar(f"RL {bn} · {ven} · favorito -1,5", "H RL tramo de favorito", tr, gfav, bm & vm))
        res.append(evaluar(f"RL {bn} · {ven} · perro +1,5", "H RL tramo de favorito", tr, gdog, bm & vm))
tb = {"total<=7.5": df.tot <= 7.5, "total 8-8.5": (df.tot >= 8) & (df.tot <= 8.5), "total>=9": df.tot >= 9}
for bn, bm in tb.items():
    for ven, vm in (("fav local", favH), ("fav visitante", ~favH)):
        res.append(evaluar(f"RL {bn} · {ven} · favorito -1,5", "I RL por total", tr, gfav, bm & vm))
        res.append(evaluar(f"RL {bn} · {ven} · perro +1,5", "I RL por total", tr, gdog, bm & vm))
dmov = np.where(favH, df.pml_h - df.pmlo_h, (1 - df.pml_h) - (1 - df.pmlo_h))
for u in (0.03, 0.05):
    res.append(evaluar(f"ML del favorito sube ≥{u} · favorito -1,5", "J RL movimiento ML", tr, gfav, pd.Series(dmov >= u)))
    res.append(evaluar(f"ML del favorito sube ≥{u} · perro +1,5", "J RL movimiento ML", tr, gdog, pd.Series(dmov >= u)))
    res.append(evaluar(f"ML del favorito baja ≥{u} · favorito -1,5", "J RL movimiento ML", tr, gfav, pd.Series(dmov <= -u)))
    res.append(evaluar(f"ML del favorito baja ≥{u} · perro +1,5", "J RL movimiento ML", tr, gdog, pd.Series(dmov <= -u)))
print("partidos", len(df), df.groupby("tr").size().to_dict(), "base fav", st(gfav)[1], "base perro", st(gdog)[1])
informe(res, "MLB run line", "res_mlb_runline.csv")
# BLIND2: HF 2025
h = pd.read_csv(f"{HF}/mlb-closing-odds-2025/mlb_2025_closing_odds.csv")
h = h[h.close_spread_home.abs() == 1.5].dropna(subset=["close_home_cover_prob"])
p = h.close_home_cover_prob; m = h.home_score - h.away_score
gH2 = np.where(m + h.close_spread_home > 0, 1 / (p * 1.05) - 1, -1.0); gV2 = np.where(-m - h.close_spread_home > 0, 1 / ((1 - p) * 1.05) - 1, -1.0)
fH = h.close_spread_home < 0
r = pd.read_csv("res_mlb_runline.csv")
for _, x in r[r.pasa_TC].iterrows():
    print("  BLIND2 2025 (mismo filtro aproximado):", x.variante)
print("  base 2025: fav", st(np.where(fH, gH2, gV2))[1:], "perro", st(np.where(fH, gV2, gH2))[1:])
