"""Tenis: valor de Bet365 contra Pinnacle con los archivos de tennis-data.co.uk (descargados por el usuario).
ATP 2025-2026 y WTA 2024-2026, cuotas de Bet365 (B365W/L) y Pinnacle (PSW/PSL) de cada partido.
Regla: apostar 100 € (o un % de la banca) al jugador si cuota_Bet365 x prob_Pinnacle_sin_margen - 1 >= umbral.
Umbral y filtros elegidos con 2024 (WTA); prueba a ciegas dic 2024 - ene 2026 (ATP y WTA). Los archivos de 2026 solo traen cuotas de enero. Retiradas: cuentan como en la casa (ganador).
Uso: python3 -I tenis_valor.py <carpeta_xlsx> <salida.json>
"""
import glob, json, os, sys
from collections import defaultdict
import pandas as pd
DIR, OUT = sys.argv[1:3]
filas = []
for p in glob.glob(os.path.join(DIR, "*.xlsx")):
    d = pd.read_excel(p); tour = "ATP" if "ATP" in d.columns else "WTA"
    for _, r in d.iterrows():
        try: bw, bl, pw, pl = float(r["B365W"]), float(r["B365L"]), float(r["PSW"]), float(r["PSL"])
        except (TypeError, ValueError): continue
        if any(x != x or x <= 1 for x in (bw, bl, pw, pl)): continue
        if str(r.get("Comment", "")).strip().lower().startswith("walkover"): continue
        fecha = pd.Timestamp(r["Date"]); s = (1 / pw + 1 / pl)
        nivel = str(r.get("Series", r.get("Tier", "")))
        for cuota, prob, ok in ((bw, (1 / pw) / s, True), (bl, (1 / pl) / s, False)):
            filas.append(dict(f=fecha, tour=tour, sup=str(r["Surface"]), nivel=nivel, cuota=cuota, p=prob, ok=ok, v=cuota * prob - 1,
                              partido=f"{r['Winner']} - {r['Loser']}" if ok else f"{r['Loser']} - {r['Winner']}"))
filas.sort(key=lambda x: x["f"])
def g(x): return (x["cuota"] - 1) * 100 if x["ok"] else -100
def res(sel):
    n = len(sel); b = sum(g(x) for x in sel); mm = defaultdict(float)
    for x in sel: mm[x["f"].strftime("%Y-%m")] += g(x)
    pos = [v for v in mm.values() if v > 0]; neg = [v for v in mm.values() if v < 0]
    return dict(apuestas=n, acierto=round(100 * sum(x["ok"] for x in sel) / n, 1) if n else None, cuotaMedia=round(sum(x["cuota"] for x in sel) / n, 2) if n else None,
                beneficio=round(b), roi=round(b / n, 2) if n else None, mesesPositivos=len(pos), mesesNegativos=len(neg), meses={k: round(v) for k, v in sorted(mm.items())})
tr = [x for x in filas if x["f"] < pd.Timestamp("2024-12-20")]; te = [x for x in filas if x["f"] >= pd.Timestamp("2024-12-20")]
UMB = (0.0, 0.02, 0.03, 0.05, 0.08); CAPS = (2.0, 3.0, 5.0, 10.0)
grid = {}
for u in UMB:
    for c in CAPS:
        s = [x for x in tr if x["v"] >= u and x["cuota"] <= c]
        if s: grid[(u, c)] = res(s)
ok = {k: v for k, v in grid.items() if v["apuestas"] >= 200}
best = max(ok, key=lambda k: ok[k]["roi"])
prueba = res([x for x in te if x["v"] >= best[0] and x["cuota"] <= best[1]])
todas_prueba = {f"≥{int(u*100)} % · cuota ≤{c}": {a: b for a, b in res([x for x in te if x["v"] >= u and x["cuota"] <= c]).items() if a != "meses"} for u in UMB for c in CAPS}
por_tour = {}
for t in ("ATP", "WTA"):
    for per, S in (("2024", tr), ("2025-2026", te)):
        s = [x for x in S if x["tour"] == t and x["v"] >= best[0] and x["cuota"] <= best[1]]
        if s: por_tour[f"{t} {per}"] = {a: b for a, b in res(s).items() if a != "meses"}
out = dict(partidos=len(filas) // 2, entreno={f"≥{int(u*100)} % · cuota ≤{c}": {a: b for a, b in v.items() if a != "meses"} for (u, c), v in grid.items()},
           elegido=f"ventaja ≥{int(best[0]*100)} % y cuota ≤{best[1]}", entrenoElegido={a: b for a, b in grid[best].items() if a != "meses"},
           prueba=prueba, pruebaTodasLasReglas=todas_prueba, porCircuito=por_tour)
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1, default=str)
print("partidos", out["partidos"], "· elegido", out["elegido"], "· entreno", out["entrenoElegido"])
print("PRUEBA", {a: b for a, b in prueba.items() if a != "meses"}); print("   ", prueba["meses"])
print("todas las reglas en la prueba:"); [print("  ", k, (v["apuestas"], v["roi"], v["beneficio"])) for k, v in todas_prueba.items()]
print("entreno:"); [print("  ", k, (v["apuestas"], v["roi"])) for k, v in out["entreno"].items()]
for k, v in por_tour.items(): print(k, v)
