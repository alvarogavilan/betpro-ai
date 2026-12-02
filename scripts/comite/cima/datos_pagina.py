import json, numpy as np, pandas as pd, math
exec(open("combinar.py").read().split("GR = [")[0])   # reutiliza carga, filas_de, mc
F = pd.read_csv("combinaciones.csv")
def detalle(comb):
    r = filas_de(comb); ix = IX[r]
    eur = np.bincount(ix, PNL[r], D); n = np.bincount(ix, minlength=D); esp = np.bincount(ix, ED[r] * 100, D)
    g = np.bincount(ix, np.nan_to_num(L.gano.values[r]), D)
    Mr = np.bincount(mi, eur, len(mu)); Me = np.bincount(mi, esp, len(mu)); Mn = np.bincount(mi, n, len(mu))
    por = L.iloc[r].groupby("estrategia").agg(n=("pnl", "size"), real=("pnl", lambda x: round(100 * x.sum())), roi=("pnl", lambda x: round(100 * x.mean(), 1)))
    return dict(d={str(dias[i].date()): [int(n[i]), int(g[i]), round(eur[i])] for i in range(D) if n[i] > 0},
                meses={str(mu[k]): [round(Mr[k]), round(Me[k]), int(Mn[k])] for k in range(len(mu))},
                por={k: dict(n=int(v.n), real=int(v.real), roi=float(v.roi), edge=round(100 * edge.get(k, 0), 2)) for k, v in por.iterrows()})
NOM = {
 "cima": ("La cima (máximo beneficio esperado con ≤ 3 días vacíos al mes)", "NBA2_K2+NBA1+NHL_R1+NHL_R2+F_EMPATE+GRATIS_EMPATE+F_R+TENIS_CLV+ESPORTS_ELO"),
 "eficiente": ("La eficiente (más ventaja por apuesta)", "NBA2_K2+NBA1+F_EMPATE+GRATIS_EMPATE"),
 "verdes": ("La de más días verdes reales", "NBA1+NHL_R3+F_EMPATE+GRATIS_EMPATE+F_R+F_AH+F_FAV+TENIS_CLV+ESPORTS_ELO"),
 "gratis": ("Solo lo gratis hoy (empates sin API)", "GRATIS_EMPATE"),
}
out = {"combos": {}, "n_comb": len(F)}
for k, (nom, c) in NOM.items():
    row = F[F.comb == c].iloc[0].to_dict()
    m = mc(c.split("+"), 1000)
    out["combos"][k] = dict(nombre=nom, comb=c, fila={a: (None if (isinstance(b, float) and math.isnan(b)) else b) for a, b in row.items()}, mc=m, **detalle(c.split("+")))
# frontera de Pareto: esperado vs vacíos al mes
P = F[F.esperado > 0].sort_values("vacios_mes")
front = []; best = -1e9
for _, r in P.iterrows():
    if r.esperado > best: best = r.esperado; front.append(dict(v=r.vacios_mes, e=int(r.esperado), c=r.comb, roi=r.roi_esp, real=int(r.real)))
out["frontera"] = front
out["nube"] = [[r.vacios_mes, int(r.esperado), round(r.roi_esp, 2)] for _, r in F.sample(1500, random_state=1).iterrows()]
cols = ["comb", "apuestas", "real", "esperado", "roi_real", "roi_esp", "vacios_mes", "max_vacio", "pct_verde_real", "meses_verdes_real", "bache", "ap_dia", "p_mes_verde", "p_periodo_verde"]
def top(df, by, n=6): return json.loads(df.nlargest(n, by)[cols].to_json(orient="records"))
Mc = F.dropna(subset=["p_mes_verde"])
out["rankings"] = {
 "Máximo beneficio esperado": top(F, "esperado"),
 "Máximo beneficio esperado con ≤ 4 días vacíos/mes": top(F[F.vacios_mes <= 4], "esperado"),
 "Más ventaja por apuesta (≥ 200 apuestas)": top(F[F.apuestas >= 200], "roi_esp"),
 "Más días verdes reales (≤ 4 vacíos/mes)": top(F[F.vacios_mes <= 4], "pct_verde_real"),
 "Más beneficio real (lo que pasó)": top(F, "real"),
 "Más probabilidad de mes verde (Monte Carlo)": top(Mc, "p_mes_verde"),
}
# ley de la cima: P(mes verde) según ventaja y apuestas al mes (cuota 2,0 y 3,5)
from statistics import NormalDist
N = NormalDist()
ley = []
for o in (1.9, 3.5):
    for e in (0.005, 0.01, 0.02, 0.03, 0.05):
        p = (1 + e) / o; sd = math.sqrt(p * (1 - p)) * o
        ley.append(dict(cuota=o, edge=e * 100, **{f"n{n}": round(100 * N.cdf(e * math.sqrt(n) / sd), 1) for n in (30, 60, 120, 240)}))
out["ley"] = ley
# por estrategia sola
sol = F[F.k == 1].set_index("comb")
out["solas"] = {k: dict(n=int(v.apuestas), real=int(v.real), esp=int(v.esperado), roi_real=v.roi_real, roi_esp=v.roi_esp, verde=v.pct_verde_real, vacios=v.vacios_mes) for k, v in sol.iterrows()}
json.dump(out, open("pagina.json", "w"), ensure_ascii=False, default=float)
for k, v in out["combos"].items(): print(k, v["fila"]["real"], v["fila"]["esperado"], v["mc"])
print(len(front), "puntos frontera")
