"""Construye la tabla de apuestas candidatas (una fila = una selección posible) con cuota real y referencia justa.
momento 'ape' : cuota Bet365/WH de apertura (columna sin C, tomada a la vez que PSH) vs Pinnacle apertura sin margen -> realista.
momento 'cie' : cuota Bet365/WH de cierre vs Pinnacle cierre sin margen (ambas al inicio del partido) -> realista si se apuesta al cierre.
'ape_vsC'      : cuota de apertura vs Pinnacle de cierre -> FUGA (no se conoce al apostar); solo como referencia de techo.
Mercados: 1X2, OU25 (más/menos 2,5), AH (hándicap asiático, línea de la casa = línea de Pinnacle en el CSV).
Uso: python3 -I apuestas.py datos.pkl apuestas.pkl
"""
import sys
import numpy as np, pandas as pd

X = pd.read_pickle(sys.argv[1])
hg, ag = X.FTHG.values, X.FTAG.values
res = np.where(hg > ag, 0, np.where(hg == ag, 1, 2))
ctx_cols = [c for c in X.columns if c.startswith(("h_", "a_", "ref_"))] + ["dow", "Referee", "HomeTeam", "AwayTeam"]

def fair(cols):
    inv = 1 / X[cols].values
    return inv / inv.sum(axis=1, keepdims=True)

def ah_profit(margin, line, odds):
    """margin = goles local - goles visitante (desde el lado apostado), line = hándicap del lado apostado."""
    out = np.zeros(len(margin))
    q = np.round(line * 4) % 2 == 1  # línea de cuarto (x.25 / x.75)
    for part in (0, 1):
        l = np.where(q, line + (0.25 if part else -0.25), line)
        m = margin + l
        out += 0.5 * np.where(m > 1e-9, odds - 1, np.where(m < -1e-9, -1, 0))
    return out

rows = []
def add(mercado, momento, sel, odds, casa, p, profit, win, extra=None):
    d = pd.DataFrame(dict(mid=X.mid, temp=X.temp, liga=X.liga, fecha=X.fecha, mercado=mercado, momento=momento, sel=sel,
                          cuota=odds, casa=casa, p=p, profit=profit, win=win))
    d["edge"] = d.cuota * d.p - 1
    if extra is not None:
        for k, v in extra.items():
            d[k] = v
    rows.append(d[d.cuota.notna() & d.profit.notna()])

mov = {}
# ---------------- 1X2 ----------------
Fo, Fc = fair(["PSH", "PSD", "PSA"]), fair(["PSCH", "PSCD", "PSCA"])
Eo, Ec = fair(["BFEH", "BFED", "BFEA"]), fair(["BFECH", "BFECD", "BFECA"])  # Betfair Exchange (2024-25 en adelante)
for i, k in enumerate("HDA"):
    for momento, b, w, F in (("ape", "B", "W", Fo), ("cie", "BC", "WC", Fc), ("ape_vsC", "B", "W", Fc), ("ape_bfe", "B", "W", Eo), ("cie_bfe", "BC", "WC", Ec)):
        bo, wo = X[f"{b}{k}"].values, X[f"{w}{k}"].values
        best = np.fmax(bo, wo)
        casa = np.where(np.nan_to_num(wo) > np.nan_to_num(bo), "WH", "B365")
        prof = np.where(res == i, best - 1, -1.0)
        prof = np.where(np.isnan(best) | np.isnan(hg), np.nan, prof)
        # movimiento de Pinnacle apertura->cierre de esta selección (log-ratio de prob. justa); en 'cie' es conocido
        mv = np.log(Fc[:, i] / Fo[:, i])
        add("1X2", momento, k, best, casa, F[:, i], prof, (res == i).astype(float),
            dict(cuotaB=bo, mov=mv, pref=F[:, i]))
# ---------------- más/menos 2,5 ----------------
tot = hg + ag
Po, Pc = fair(["PO", "PU"]), fair(["PCO", "PCU"])
Qo = fair(["BFEO", "BFEU"])
for i, k in enumerate("OU"):
    wins = (tot > 2.5) if k == "O" else (tot < 2.5)
    for momento, b, F in (("ape", "B", Po), ("cie", "BC", Pc), ("ape_vsC", "B", Pc), ("ape_bfe", "B", Qo)):
        o = X[f"{b}{k}"].values
        prof = np.where(np.isnan(tot), np.nan, np.where(wins, o - 1, -1.0))
        mv = np.log(Pc[:, i] / Po[:, i])
        add("OU25", momento, k, o, "B365", F[:, i], prof, wins.astype(float), dict(cuotaB=o, mov=mv, pref=F[:, i]))
# ---------------- hándicap asiático ----------------
Ao, Ac = fair(["PAHH", "PAHA"]), fair(["PCAHH", "PCAHA"])
for i, k in enumerate("HA"):
    for momento, b, F, line in (("ape", "BAH", Ao, X.AHh.values), ("cie", "BCAH", Ac, X.AHCh.values), ("ape_vsC", "BAH", Ac, X.AHh.values)):
        if momento == "ape_vsC":
            F = np.where((X.AHh.values == X.AHCh.values)[:, None], Ac, np.nan)  # solo si la línea no cambió
        o = X[f"{b}{k}"].values
        margin = (hg - ag) if k == "H" else (ag - hg)
        l = line if k == "H" else -line
        prof = ah_profit(margin, l, o)
        prof = np.where(np.isnan(o) | np.isnan(l) | np.isnan(hg), np.nan, prof)
        add("AH", momento, k, o, "B365", F[:, i], prof, (prof > 0).astype(float), dict(cuotaB=o, linea=l, pref=F[:, i]))
A = pd.concat(rows, ignore_index=True)
A = A.join(X.set_index("mid")[ctx_cols], on="mid")
A.to_pickle(sys.argv[2])
print(A.groupby(["mercado", "momento", "temp"]).size().unstack())
# chequeo: ROI de apostar todo (debe ser ~ -margen)
print(A.groupby(["mercado", "momento"]).profit.mean().round(4))
