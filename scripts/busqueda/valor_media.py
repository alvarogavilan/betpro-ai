"""¿Sirve la MEDIA del mercado (todas las casas, sin margen) como precio justo en vez de Pinnacle?
Así se cubren las ligas menores que Pinnacle no ofrece. Bet365 al cierre frente a AvgC (media al cierre) y frente a PSC.
Uso: python3 valor_media.py <carpeta_fd>"""
import csv, glob, os, sys
from collections import defaultdict
FD = sys.argv[1]
def f(x):
    try: v = float(x); return v if v > 1 else None
    except Exception: return None
C = []
for fn in glob.glob(os.path.join(FD, "*.csv")):
    b = os.path.basename(fn); nuevo = b.startswith("new")
    for r in csv.DictReader(open(fn, encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0); fe = y * 10000 + int(m) * 100 + int(d)
            gh, ga = (int(r["HG"]), int(r["AG"])) if nuevo else (int(r["FTHG"]), int(r["FTAG"]))
        except Exception: continue
        ob = [f(r.get("B365C" + k)) for k in "HDA"]; av = [f(r.get("AvgC" + k)) for k in "HDA"]; ps = [f(r.get("PSC" + k)) for k in "HDA"]
        if None in ob or None in av: continue
        res = [gh > ga, gh == ga, gh < ga]
        for ref, o in (("media", av), ("pinnacle", ps)):
            if None in o: continue
            s = sum(1 / v for v in o)
            for i, k in enumerate("HDA"): C.append((ref, fe, k, ob[i], ob[i] * (1 / o[i]) / s - 1, res[i]))
for ref in ("media", "pinnacle"):
    for k, e, lo, hi in (("D", 0.0, 2, 4.5), ("D", 0.02, 2, 4.5), ("D", 0.04, 2, 4.5), ("H", 0.02, 1.5, 4.5), ("A", 0.02, 1.5, 4.5), ("H", 0.04, 1.5, 4.5), ("A", 0.04, 1.5, 4.5)):
        for per, cond in (("todo", lambda x: True), ("desde 2025", lambda x: x >= 20250101)):
            s = [c for c in C if c[0] == ref and c[2] == k and c[4] >= e and lo <= c[3] < hi and cond(c[1])]
            if not s: continue
            g = sum((c[3] - 1) if c[5] else -1 for c in s)
            print(f"{ref:8s} {k} ventaja ≥{int(e*100)} % {per:10s}: {len(s):5d} ap · acierto {100*sum(c[5] for c in s)/len(s):5.1f} % · rentab. {100*g/len(s):+6.1f} %")
