"""Carga los CSV de football-data (22 ligas principales) en un único DataFrame con:
- cuotas normalizadas (Pinnacle apertura PS/PP, cierre PSC/PPC, Bet365, William Hill, Betfair Exchange)
- rasgos previos de cada equipo calculados SOLO con partidos anteriores (shift) dentro de la temporada
  y la anterior (ventana móvil de 6 y 20 partidos), días de descanso, jornada relativa, día de semana.
Uso: python3 -I cargar.py <carpeta_csv> <salida.pkl>
"""
import glob, os, sys
import numpy as np, pandas as pd

DATA, OUT = sys.argv[1:3]
NUM = lambda s: pd.to_numeric(s, errors="coerce")
frames = []
for p in sorted(glob.glob(os.path.join(DATA, "*_*.csv"))):
    b = os.path.basename(p)
    if b.startswith("new_"):
        continue
    liga, temp = b[:-4].split("_")
    d = pd.read_csv(p, encoding="utf-8-sig", encoding_errors="replace", low_memory=False)
    d = d.loc[:, ~d.columns.str.startswith("Unnamed")]
    d["liga"], d["temp"] = liga, int(temp)
    frames.append(d)
df = pd.concat(frames, ignore_index=True, sort=False)
df = df[df["HomeTeam"].notna() & df["FTHG"].notna()].copy()
df["fecha"] = pd.to_datetime(df["Date"], dayfirst=True, errors="coerce", format="mixed")
df = df[df["fecha"].notna()]

def col(*names):
    out = pd.Series(np.nan, index=df.index)
    for n in names:
        if n in df.columns:
            out = out.fillna(NUM(df[n]))
    return out.where(out > 1)

O = {}
for k in "HDA":
    O[f"PS{k}"] = col(f"PS{k}")  # OJO: PP en 2026-27 es Paddy Power (margen ~7 %), NO Pinnacle
    O[f"PSC{k}"] = col(f"PSC{k}")
    O[f"B{k}"] = col(f"B365{k}")
    O[f"BC{k}"] = col(f"B365C{k}")
    O[f"W{k}"] = col(f"WH{k}")
    O[f"WC{k}"] = col(f"WHC{k}")
    O[f"BFE{k}"] = col(f"BFE{k}")
    O[f"BFEC{k}"] = col(f"BFEC{k}")
    O[f"AVG{k}"] = col(f"Avg{k}")
    O[f"MAX{k}"] = col(f"Max{k}")
for s, n in (("O", ">2.5"), ("U", "<2.5")):
    O[f"B{s}"] = col(f"B365{n}"); O[f"BC{s}"] = col(f"B365C{n}")
    O[f"P{s}"] = col(f"P{n}"); O[f"PC{s}"] = col(f"PC{n}")
    O[f"BFE{s}"] = col(f"BFE{n}"); O[f"AVG{s}"] = col(f"Avg{n}")
for s in "HA":
    O[f"BAH{s}"] = col(f"B365AH{s}"); O[f"BCAH{s}"] = col(f"B365CAH{s}")
    O[f"PAH{s}"] = col(f"PAH{s}"); O[f"PCAH{s}"] = col(f"PCAH{s}")
    O[f"AVGAH{s}"] = col(f"AvgAH{s}")
O["AHh"] = NUM(df["AHh"]) if "AHh" in df else np.nan
O["AHCh"] = NUM(df["AHCh"]) if "AHCh" in df else np.nan
for c in ["FTHG", "FTAG", "HTHG", "HTAG", "HS", "AS", "HST", "AST", "HC", "AC", "HF", "AF", "HY", "AY", "HR", "AR"]:
    O[c] = NUM(df[c]) if c in df else np.nan
base = df[["liga", "temp", "fecha", "HomeTeam", "AwayTeam"]].copy()
base["Referee"] = df["Referee"] if "Referee" in df else None
base["Time"] = df["Time"] if "Time" in df else None
X = pd.concat([base, pd.DataFrame(O, index=df.index)], axis=1).sort_values(["fecha", "liga"]).reset_index(drop=True)
X["mid"] = np.arange(len(X))

# ---------- rasgos por equipo (solo pasado) ----------
long = []
for side, opp, gf, ga, s, sa, st, sta, c, ca, hg1, ag1 in (("HomeTeam", "AwayTeam", "FTHG", "FTAG", "HS", "AS", "HST", "AST", "HC", "AC", "HTHG", "HTAG"),
                                                           ("AwayTeam", "HomeTeam", "FTAG", "FTHG", "AS", "HS", "AST", "HST", "AC", "HC", "HTAG", "HTHG")):
    t = X[["mid", "liga", "temp", "fecha"]].copy()
    t["team"] = X[side]; t["home"] = int(side == "HomeTeam")
    t["gf"], t["ga"], t["sf"], t["sa"], t["stf"], t["sta"], t["cf"], t["ca"], t["h1f"], t["h1a"] = (X[gf], X[ga], X[s], X[sa], X[st], X[sta], X[c], X[ca], X[hg1], X[ag1])
    # probabilidad de mercado (Pinnacle apertura, sin margen) de ganar -> para "rendimiento sobre expectativa"
    inv = 1 / X[["PSH", "PSD", "PSA"]]
    pr = inv.div(inv.sum(axis=1), axis=0)
    t["pwin_mkt"] = pr["PSH"] if side == "HomeTeam" else pr["PSA"]
    t["pts"] = np.where(t.gf > t.ga, 3, np.where(t.gf == t.ga, 1, 0))
    t["win"] = (t.gf > t.ga).astype(float)
    long.append(t)
L = pd.concat(long).sort_values(["team", "fecha", "mid"]).reset_index(drop=True)
L["over_win"] = L["win"] - L["pwin_mkt"]
g = L.groupby("team", sort=False)
for w in (6, 20):
    for c in ("gf", "ga", "sf", "sa", "stf", "sta", "cf", "ca", "h1f", "h1a", "pts", "over_win"):
        L[f"{c}_{w}"] = g[c].transform(lambda s: s.shift(1).rolling(w, min_periods=max(3, w // 3)).mean())
L["prev_fecha"] = g["fecha"].shift(1)
L["descanso"] = (L["fecha"] - L["prev_fecha"]).dt.days
L["nj"] = L.groupby(["team", "liga", "temp"]).cumcount()  # partidos ya jugados en la temporada
# puntos acumulados en la temporada antes del partido
L["pts_temp"] = L.groupby(["team", "liga", "temp"])["pts"].transform(lambda s: s.shift(1).fillna(0).cumsum())
feat = [c for c in L.columns if c.endswith("_6") or c.endswith("_20")] + ["descanso", "nj", "pts_temp"]
for home in (1, 0):
    pre = "h_" if home else "a_"
    sub = L[L.home == home].set_index("mid")[feat].add_prefix(pre)
    X = X.join(sub, on="mid")
# total de partidos de cada equipo en la temporada (solo para saber la fracción de temporada; el calendario se conoce de antemano)
nt = L.groupby(["team", "liga", "temp"]).size().rename("ntot")
X = X.join(nt.rename("h_ntot"), on=["HomeTeam", "liga", "temp"]).join(nt.rename("a_ntot"), on=["AwayTeam", "liga", "temp"])
X["dow"] = X["fecha"].dt.dayofweek
# árbitro: media de goles y tarjetas en partidos ANTERIORES del árbitro
X["goles"] = X.FTHG + X.FTAG
X["tarj"] = X.HY + X.AY
r = X[X.Referee.notna()].sort_values(["fecha", "mid"])
gr = r.groupby("Referee")
X.loc[r.index, "ref_goles"] = gr["goles"].transform(lambda s: s.shift(1).expanding().mean())
X.loc[r.index, "ref_n"] = gr.cumcount()
X.loc[r.index, "ref_over"] = gr["goles"].transform(lambda s: (s > 2.5).astype(float).shift(1).expanding().mean())
X.to_pickle(OUT)
print(X.shape)
print(X.groupby("temp")[["PSH", "PSCH", "BH", "BCH", "WH", "BO", "PO", "PCO", "BAHH", "PAHH", "PCAHH", "BFEH", "HTHG", "HS"]].count())
