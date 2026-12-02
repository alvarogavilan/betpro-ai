"""Biblioteca fc.json (207k partidos, sin cuotas): tasas base por fase de temporada (empate, +2.5, gol 1T, local).
Solo describe frecuencias; sin cuotas no se puede medir rentabilidad. Uso: python3 fc_fases.py fc.json"""
import json, sys, numpy as np, pandas as pd
J = json.load(open(sys.argv[1]))
P = pd.DataFrame(J["partidos"], columns=["liga", "f", "l", "v", "hl", "hv", "gl", "gv", "min"])
P["f"] = pd.to_datetime(P.f.astype(str), format="%Y%m%d", errors="coerce"); P = P.dropna(subset=["f"]).sort_values("f")
# temporada = bloque de fechas por liga separado por >45 días sin partidos
P["gap"] = P.groupby("liga").f.diff().dt.days.fillna(999)
P["temp"] = (P.gap > 45).groupby(P.liga).cumsum()
g = P.groupby(["liga", "temp"])
P["fase"] = (g.cumcount() + 1) / g.f.transform("size")
P = P[g.f.transform("size") >= 100]
P["emp"] = (P.gl == P.gv); P["o25"] = (P.gl + P.gv) > 2; P["g1"] = (P.hl + P.hv) > 0; P["loc"] = P.gl > P.gv
P["bin"] = pd.cut(P.fase, [0, .1, .25, .5, .75, .9, 1.0])
print(len(P), "partidos en temporadas de >=100 partidos")
print((100 * P.groupby("bin", observed=True)[["emp", "o25", "g1", "loc"]].mean()).round(1).assign(n=P.groupby("bin", observed=True).size()))
