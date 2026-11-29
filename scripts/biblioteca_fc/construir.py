"""Biblioteca partido a partido para el analizador, desde Football Charts (CC BY 4.0, DOI 10.5281/zenodo.22295583):
76.991 partidos de 98 ligas de 44 países (2023-2026) con marcador al descanso y minuto de cada gol.
Salida compacta (fc.json): ligas con sus % de gol en la 1ª parte y curva «si sigue 0-0 en el minuto m»,
equipos y partidos [liga, fecha, local, visitante, descanso local, descanso visit., final local, final visit., minutos].
Nota: el minuto de los goles en el descuento de la 1ª parte va como 46, 47...; la mitad la decide el marcador al descanso.
Uso: python3 -I construir.py <football_charts_matches.csv> <salida.json>
"""
import csv, json, sys
from collections import defaultdict
SRC, OUT = sys.argv[1:3]
ligas, lid, equipos, eid, partidos = [], {}, [], {}, []
for r in csv.DictReader(open(SRC, encoding="utf-8")):
    try:
        hh, ha = map(int, r["ht_result"].split(":")); fh, fa = map(int, r["ft_result"].split(":"))
    except (ValueError, AttributeError): continue
    k = (r["country"], r["league_name"])
    if k not in lid: lid[k] = len(ligas); ligas.append(dict(codigo=r["league"], pais=r["country"], nombre=r["league_name"]))
    L = lid[k]
    def e(n):
        kk = (L, n)
        if kk not in eid: eid[kk] = len(equipos); equipos.append([n, L])
        return eid[kk]
    try: mins = [int(float(x)) for x in (r["all_goal_times"] or "").split(",") if x.strip()]
    except ValueError: mins = None
    ok_min = mins is not None and len(mins) == fh + fa
    partidos.append([L, int(r["match_date"].replace("-", "")), e(r["home_team"]), e(r["away_team"]), hh, ha, fh, fa, ",".join(map(str, mins)) if ok_min else None])
# estadísticas por liga
pl = defaultdict(list)
for p in partidos: pl[p[0]].append(p)
for i, l in enumerate(ligas):
    P = pl[i]; n = len(P)
    l["partidos"] = n; l["temporadas"] = f"{min(p[1] for p in P) // 10000}-{max(p[1] for p in P) // 10000}"
    l["pctGol1T"] = round(100 * sum(1 for p in P if p[4] + p[5] > 0) / n, 1)
    l["goles1T"] = round(sum(p[4] + p[5] for p in P) / n, 2); l["goles"] = round(sum(p[6] + p[7] for p in P) / n, 2)
    curva = {}
    con = [p for p in P if p[8] is not None]
    for m in (10, 15, 20, 25, 30, 35):
        # 0-0 en el minuto m: ningún gol de la 1ª parte antes de m (los goles de la 1ª parte son los primeros ht goles)
        s = [p for p in con if not any(int(x) < m for x in (p[8].split(",") if p[8] else [])[: p[4] + p[5]])]
        if len(s) >= 30: curva[m] = [len(s), sum(1 for p in s if p[4] + p[5] > 0)]
    l["curva"] = curva
json.dump(dict(fuente="Football Charts (CC BY 4.0) · football-charts.com · DOI 10.5281/zenodo.22295583", ligas=ligas, equipos=equipos, partidos=partidos),
          open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
import os
print(len(ligas), "ligas ·", len(equipos), "equipos ·", len(partidos), "partidos ·", round(os.path.getsize(OUT) / 1e6, 2), "MB")
for l in sorted(ligas, key=lambda l: -l["pctGol1T"])[:8]: print("  ", l["pais"], l["nombre"], l["pctGol1T"], l["curva"].get(20))
