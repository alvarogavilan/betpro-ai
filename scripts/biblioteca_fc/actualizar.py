"""Añade a fc.json los partidos de la temporada ACTUAL desde la API gratuita de Football Charts (sin clave: 25 consultas
al día, una por liga). Rota las ligas: cada día actualiza las que lleven más tiempo sin actualizar, con las menores primero.
Guarda el estado en fc_estado.json. Datos CC BY 4.0, atribución a football-charts.com.
Uso: python3 -I actualizar.py <fc.json> <fc_estado.json> [max_consultas] [carpeta_docs_para_la_app]
"""
import json, os, sys, time, urllib.request
FC, EST, MAX = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 23
CACHE = sys.argv[4] if len(sys.argv) > 4 else None   # carpeta donde se deja, por liga, el JSON para la base de datos de la app
if CACHE: os.makedirs(CACHE, exist_ok=True)
API = "https://api.football-charts.com/api/v1"
PRIORIDAD = ["north", "south", "national", "eng2", "eng1", "segunda1", "segunda2", "segunda3", "segunda4", "segunda5", "primera1", "primera2",
             "italy3a", "italy3b", "germany-north", "germany3", "holland3", "holland2", "czech3a", "czech3b", "hungary2", "slovakia2", "belgium2",
             "france3", "scot1", "scot2", "ireland2", "finland2", "poland2", "austria2", "greece2", "swiss2", "turkey2", "denmark2", "sweden2",
             "saudi2", "japan2", "korea2", "portugal2", "spain2", "italy2", "germany2", "france2", "czech2", "cha", "scot-champ", "develop21", "italy19"]
def get(path):
    with urllib.request.urlopen(f"{API}{path}", timeout=60) as r: return json.load(r)
fc = json.load(open(FC, encoding="utf-8"))
try: est = json.load(open(EST))
except FileNotFoundError: est = {"actualizado": {}}
ligas_api = est.get("ligasApi")
usadas = 0
if not ligas_api:
    ligas_api = get("/leagues/")["leagues"]; usadas += 1; est["ligasApi"] = ligas_api
codigos = [l["league"] for l in ligas_api]
orden = sorted(codigos, key=lambda c: (est["actualizado"].get(c, ""), PRIORIDAD.index(c) if c in PRIORIDAD else 999))
cod = {l.get("codigo"): i for i, l in enumerate(fc["ligas"])}
eid = {(e[1], e[0]): i for i, e in enumerate(fc["equipos"])}
info = {l["league"]: l for l in ligas_api}
# índice de partidos existentes para no duplicar
clave = {(p[0], p[1], p[2], p[3]) for p in fc["partidos"]}
nuevos = 0
for c in orden:
    if usadas >= MAX: break
    try: d = get(f"/leagues/{c}/results/"); usadas += 1
    except Exception as e:
        print("error", c, e); break
    L = info[c]
    if CACHE:   # documento para la colección «fc_actual» de la app (nombres, no índices)
        doc = dict(codigo=c, pais=L["country"], nombre=L["name"], temporada=d.get("season"), actualizado=time.strftime("%Y-%m-%d"), partidos=[])
        for m in d.get("matches", []):
            try: hh, ha = map(int, m["ht_result"].split(":")); fh, fa = map(int, m["score"].split(":"))
            except (ValueError, AttributeError, KeyError): continue
            fg = m.get("first_goal_time")
            mi = "" if fh + fa == 0 else (str(int(fg) + (int(m.get("first_goal_time_extra") or 0) if hh + ha > 0 and int(fg) >= 45 else 0)) if fg is not None else None)
            doc["partidos"].append([int(m["date"].replace("-", "")), m["homeTeam"], m["awayTeam"], hh, ha, fh, fa, mi])
        json.dump(doc, open(os.path.join(CACHE, f"{c}.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    if c not in cod:   # liga que no estaba en la biblioteca
        cod[c] = len(fc["ligas"]); fc["ligas"].append(dict(codigo=c, pais=L["country"], nombre=L["name"], partidos=0, temporadas="", pctGol1T=None, goles1T=None, goles=None, curva={}))
    li = cod[c]; fc["ligas"][li]["nombre"] = L["name"]
    def e(n):
        if (li, n) not in eid: eid[(li, n)] = len(fc["equipos"]); fc["equipos"].append([n, li])
        return eid[(li, n)]
    for m in d.get("matches", []):
        try: hh, ha = map(int, m["ht_result"].split(":")); fh, fa = map(int, m["score"].split(":"))
        except (ValueError, AttributeError, KeyError): continue
        p = [li, int(m["date"].replace("-", "")), e(m["homeTeam"]), e(m["awayTeam"]), hh, ha, fh, fa, None]
        fg = m.get("first_goal_time")
        if fh + fa == 0: p[8] = ""
        elif fg is not None: p[8] = str(int(fg) + (int(m.get("first_goal_time_extra") or 0) if hh + ha > 0 and int(fg) >= 45 else 0))   # solo el 1er gol
        if (p[0], p[1], p[2], p[3]) in clave: continue
        clave.add((p[0], p[1], p[2], p[3])); fc["partidos"].append(p); nuevos += 1
    est["actualizado"][c] = time.strftime("%Y-%m-%d %H:%M")
    print("ok", c, L["name"], len(d.get("matches", [])))
    time.sleep(1)
# recalcular estadísticas de liga
from collections import defaultdict
pl = defaultdict(list)
for p in fc["partidos"]: pl[p[0]].append(p)
for i, l in enumerate(fc["ligas"]):
    P = [p for p in pl[i] if p[4] is not None]; n = len(P)
    if not n or l.get("fuente") == "ep": continue
    l["partidos"] = n; l["temporadas"] = f"{min(p[1] for p in P) // 10000}-{max(p[1] for p in P) // 10000}"
    l["pctGol1T"] = round(100 * sum(1 for p in P if p[4] + p[5] > 0) / n, 1)
    l["goles1T"] = round(sum(p[4] + p[5] for p in P) / n, 2); l["goles"] = round(sum(p[6] + p[7] for p in P) / n, 2)
    con = [p for p in P if p[8] is not None]; curva = {}
    for mm in (10, 15, 20, 25, 30, 35):
        s = [p for p in con if not any(int(x) < mm for x in (p[8].split(",") if p[8] else [])[: p[4] + p[5]])]
        if len(s) >= 30: curva[mm] = [len(s), sum(1 for p in s if p[4] + p[5] > 0)]
    l["curva"] = curva
fc["actualizado"] = time.strftime("%Y-%m-%d")
json.dump(fc, open(FC, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
json.dump(est, open(EST, "w"), ensure_ascii=False, indent=1)
print(f"consultas {usadas} · partidos nuevos {nuevos} · total {len(fc['partidos'])} · ligas {len(fc['ligas'])}")
