"""Añade a fc.json las ligas de «Global Football Data Lake» (eatpizzanot/soccer-dataset, CC BY 4.0; fuentes
API-Football y football-data.co.uk) que NO están ya en la biblioteca. Solo temporadas desde julio de 2022.
Partidos con marcador al descanso -> dato real; sin descanso (p. ej. Malta) -> se guarda el resultado final y la 1ª
parte queda vacía (la app la estima con la parte de goles de la 1ª mitad).
Uso: python3 -I anadir_ep.py <carpeta_ep> <fc.json>
"""
import json, re, sys, unicodedata
import pandas as pd
EP, FC = sys.argv[1:3]
fc = json.load(open(FC, encoding="utf-8"))
def norm(s): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()).strip()
ya = {(norm(l["pais"]), norm(l["nombre"])) for l in fc["ligas"]}
ALIAS = {("england", "national league"), ("hungary", "nb ii"), ("hungary", "nb i")}   # ya cubiertas con otro nombre
f = pd.read_parquet(f"{EP}/fixtures.parquet", columns=["id", "league_id", "date_utc", "home_team_id", "away_team_id", "goals_home", "goals_away", "is_played"])
m = pd.read_parquet(f"{EP}/match_stats.parquet", columns=["fixture_id", "home_goals_ht", "away_goals_ht"])
L = pd.read_parquet(f"{EP}/leagues.parquet"); T = pd.read_parquet(f"{EP}/teams.parquet")
tcol = "name" if "name" in T.columns else T.columns[1]
tname = dict(zip(T["id"], T[tcol]))
x = f[(f.is_played) & (f.date_utc >= "2022-07-01")].merge(m, left_on="id", right_on="fixture_id", how="left")
nuevas, nuevos = 0, 0
eid = {(e[1], e[0]): i for i, e in enumerate(fc["equipos"])}
for lid, g in x.groupby("league_id"):
    info = L[L.id == lid].iloc[0]
    k = (norm(info["country"]), norm(info["name"]))
    if k in ya or k in ALIAS or len(g) < 60: continue
    if any(w in k[1] for w in ("super cup", "supercup", "women", "femenin", "u19", "u20", "u21", "u23")): continue   # los amistosos sí entran
    li = len(fc["ligas"]); fc["ligas"].append(dict(codigo=f"ep{lid}", pais=info["country"], nombre=info["name"], curva={}, fuente="ep")); nuevas += 1
    for r in g.itertuples():
        def e(t):
            n = tname.get(t, str(t))
            if (li, n) not in eid: eid[(li, n)] = len(fc["equipos"]); fc["equipos"].append([n, li])
            return eid[(li, n)]
        hh = None if pd.isna(r.home_goals_ht) else int(r.home_goals_ht); ha = None if pd.isna(r.away_goals_ht) else int(r.away_goals_ht)
        fc["partidos"].append([li, int(str(r.date_utc)[:10].replace("-", "")), e(r.home_team_id), e(r.away_team_id), hh, ha, int(r.goals_home), int(r.goals_away), None]); nuevos += 1
# estadísticas de las ligas nuevas
from collections import defaultdict
pl = defaultdict(list)
for p in fc["partidos"]: pl[p[0]].append(p)
for i, l in enumerate(fc["ligas"]):
    if l.get("fuente") != "ep": continue
    P = pl[i]; n = len(P); H = [p for p in P if p[4] is not None]
    l["partidos"] = n; l["temporadas"] = f"{min(p[1] for p in P) // 10000}-{max(p[1] for p in P) // 10000}"
    l["goles"] = round(sum(p[6] + p[7] for p in P) / n, 2); l["conDescanso"] = len(H)
    l["pctGol1T"] = round(100 * sum(1 for p in H if p[4] + p[5] > 0) / len(H), 1) if len(H) >= 50 else None
    l["goles1T"] = round(sum(p[4] + p[5] for p in H) / len(H), 2) if len(H) >= 50 else None
json.dump(fc, open(FC, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
import os
print(f"ligas nuevas {nuevas} · partidos nuevos {nuevos} · total {len(fc['partidos'])} partidos, {len(fc['ligas'])} ligas, {len(fc['equipos'])} equipos · {os.path.getsize(FC) / 1e6:.1f} MB")
