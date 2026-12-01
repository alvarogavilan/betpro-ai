"""Empate (y 1/2) con valor en 38 ligas: 22 europeas + 16 de football-data «new» (Argentina, Brasil, México, EE. UU., Japón,
China, Noruega, Suecia, Finlandia, Dinamarca, Irlanda, Polonia, Rumanía, Austria, Suiza, Rusia).
Valor = cuota Bet365 al cierre x probabilidad justa (Betfair Exchange al cierre; si no, Pinnacle al cierre) - 1.
Además: ¿las diferencias entre años son azar? (se compara la dispersión real con la que daría la suerte)
Uso: python3 valor_mundo.py <carpeta_fd> <salida.json>"""
import csv, glob, os, sys, json, math, random
from collections import defaultdict
FD, OUT = sys.argv[1:3]
def f(x):
    try: v = float(x); return v if v > 1 else None
    except Exception: return None
C = []
for fn in glob.glob(os.path.join(FD, "*.csv")):
    b = os.path.basename(fn); nuevo = b.startswith("new")
    for r in csv.DictReader(open(fn, encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0); fecha = y * 10000 + int(m) * 100 + int(d)
            gh, ga = (int(r["HG"]), int(r["AG"])) if nuevo else (int(r["FTHG"]), int(r["FTAG"]))
        except Exception: continue
        liga = f"{r['Country']} - {r['League']}" if nuevo else b.split("_")[0]
        ob = [f(r.get("B365C" + k)) for k in "HDA"]
        if None in ob: continue
        for ref in ("BFEC", "PSC"):
            orf = [f(r.get(ref + k)) for k in "HDA"]
            if None not in orf: break
        if None in orf: continue
        s = sum(1 / v for v in orf)
        res = [gh > ga, gh == ga, gh < ga]
        for i, k in enumerate("HDA"):
            C.append(dict(liga=liga, region="mundo" if nuevo else "europa", f=fecha, k=k, o=ob[i], v=ob[i] * ((1 / orf[i]) / s) - 1, ok=res[i]))
def r_(sel):
    n = len(sel); g = sum((c["o"] - 1) if c["ok"] else -1 for c in sel)
    return dict(n=n, acierto=round(100 * sum(c["ok"] for c in sel) / max(1, n), 1), cuota=round(sum(c["o"] for c in sel) / max(1, n), 2), roi=round(100 * g / max(1, n), 1))
regla = lambda c: c["k"] == "D" and c["v"] >= 0 and 2.0 <= c["o"] < 4.5
out = {}
print("EMPATE CON VALOR (Bet365 ≥ precio justo, cuota 2.0-4.5)")
for reg in ("europa", "mundo"):
    sel = [c for c in C if c["region"] == reg and regla(c)]
    out[reg] = r_(sel); print(f"  {reg}: {out[reg]}")
print("\nPor liga fuera de Europa:")
por = defaultdict(list)
for c in C:
    if c["region"] == "mundo" and regla(c): por[c["liga"]].append(c)
out["ligas_mundo"] = {}
for l, v in sorted(por.items(), key=lambda kv: -len(kv[1])):
    out["ligas_mundo"][l] = r_(v); print(f"  {l:35s} {r_(v)}")
print("\nPor año (todas las ligas):")
tod = [c for c in C if regla(c)]
anios = defaultdict(list)
for c in tod: anios[c["f"] // 10000].append(c)
out["anios"] = {}
for a in sorted(anios): out["anios"][a] = r_(anios[a]); print(f"  {a}: {r_(anios[a])}")
# ¿la diferencia entre años es mayor que la que daría la suerte?
rois = [out["anios"][a]["roi"] for a in out["anios"] if out["anios"][a]["n"] >= 150]
obs = (sum((x - sum(rois) / len(rois)) ** 2 for x in rois) / len(rois)) ** .5
random.seed(1); sims = []
media_p = {a: [1 / c["o"] * (1 + sum(x["v"] for x in tod) / len(tod)) for c in anios[a]] for a in anios if len(anios[a]) >= 150}
for _ in range(2000):
    rs = []
    for a, ps in media_p.items():
        g = sum((c["o"] - 1) if random.random() < p else -1 for c, p in zip(anios[a], ps)); rs.append(100 * g / len(ps))
    m = sum(rs) / len(rs); sims.append((sum((x - m) ** 2 for x in rs) / len(rs)) ** .5)
pct = sum(1 for s in sims if s >= obs) / len(sims)
out["dispersion_anios"] = dict(real=round(obs, 1), azar_mediana=round(sorted(sims)[len(sims) // 2], 1), prob_azar=round(pct, 2))
print(f"\nDiferencia entre años: real {obs:.1f} puntos · solo por suerte saldría {sorted(sims)[1000]:.1f} · probabilidad de que sea azar {pct:.0%}")
# días con apuestas en 2025-2026 (temporadas recientes)
dias = defaultdict(int)
for c in tod:
    if c["f"] >= 20250101: dias[c["f"]] += 1
import datetime
tot = (datetime.date(2026, 11, 30) - datetime.date(2025, 1, 1)).days + 1
out["dias"] = dict(dias_con_apuesta=len(dias), dias_totales=tot, media_por_dia_con_apuesta=round(sum(dias.values()) / max(1, len(dias)), 1))
print(f"Días con al menos una apuesta (ene-2025 a nov-2026): {len(dias)} de {tot}")
# 1 y 2 con valor también
for k, n in (("H", "local"), ("A", "visitante")):
    sel = [c for c in C if c["k"] == k and c["v"] >= 0.02 and 1.5 <= c["o"] < 4.5]
    out[f"valor_{n}"] = r_(sel); print(f"Valor en {n} (≥2 %): {r_(sel)}")
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
