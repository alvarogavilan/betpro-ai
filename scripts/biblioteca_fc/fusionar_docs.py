"""Fusiona en fc.json los documentos por liga ya descargados (carpeta de actualizar.py) sin gastar consultas.
Uso: python3 -I fusionar_docs.py <fc.json> <fc_estado.json> <carpeta_docs>"""
import glob, json, os, sys, time
from collections import defaultdict
FC, EST, DIR = sys.argv[1:4]
fc = json.load(open(FC, encoding="utf-8")); est = json.load(open(EST))
cod = {l.get("codigo"): i for i, l in enumerate(fc["ligas"])}
eid = {(e[1], e[0]): i for i, e in enumerate(fc["equipos"])}
clave = {(p[0], p[1], p[2], p[3]) for p in fc["partidos"]}
nuevos = 0
for f in sorted(glob.glob(os.path.join(DIR, "*.json"))):
    d = json.load(open(f)); c = d["codigo"]
    if c not in cod: cod[c] = len(fc["ligas"]); fc["ligas"].append(dict(codigo=c, pais=d["pais"], nombre=d["nombre"], curva={}))
    li = cod[c]
    for fe, h, a, hh, ha, fh, fa, mi in d["partidos"]:
        for n in (h, a):
            if (li, n) not in eid: eid[(li, n)] = len(fc["equipos"]); fc["equipos"].append([n, li])
        k = (li, fe, eid[(li, h)], eid[(li, a)])
        if k in clave: continue
        clave.add(k); fc["partidos"].append([li, fe, k[2], k[3], hh, ha, fh, fa, mi]); nuevos += 1
    est["actualizado"][c] = d.get("actualizado", time.strftime("%Y-%m-%d"))
pl = defaultdict(list)
for p in fc["partidos"]: pl[p[0]].append(p)
for i, l in enumerate(fc["ligas"]):
    if l.get("fuente") == "ep": continue
    P = [p for p in pl[i] if p[4] is not None]; n = len(P)
    if not n: continue
    l["partidos"] = n; l["temporadas"] = f"{min(p[1] for p in P) // 10000}-{max(p[1] for p in P) // 10000}"
    l["pctGol1T"] = round(100 * sum(1 for p in P if p[4] + p[5] > 0) / n, 1)
    l["goles1T"] = round(sum(p[4] + p[5] for p in P) / n, 2); l["goles"] = round(sum(p[6] + p[7] for p in P) / n, 2)
    con = [p for p in P if p[8] is not None]; curva = {}
    for mm in (10, 15, 20, 25, 30, 35):
        s = [p for p in con if not any(int(x) < mm for x in (p[8].split(",") if p[8] else [])[: p[4] + p[5]])]
        if len(s) >= 30: curva[mm] = [len(s), sum(1 for p in s if p[4] + p[5] > 0)]
    l["curva"] = curva
json.dump(fc, open(FC, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":")); json.dump(est, open(EST, "w"), ensure_ascii=False, indent=1)
print(f"documentos {len(glob.glob(os.path.join(DIR, '*.json')))} · partidos nuevos {nuevos} · total {len(fc['partidos'])}")
