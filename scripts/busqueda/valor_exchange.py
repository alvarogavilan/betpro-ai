"""¿Paga Bet365 más de lo justo? Referencia «justa» = Betfair Exchange (o Pinnacle), sin margen, en el mismo momento.
Apertura: B365H/D/A, B365>2.5 frente a BFEH/D/A, BFE>2.5 (o PSH...). Cierre: B365C* frente a BFEC* (o PSC*).
Uso: python3 valor_exchange.py <carpeta_fd> <salida.json>"""
import csv, glob, os, sys, json
from collections import defaultdict
FD, OUT = sys.argv[1:3]
def f(x):
    try: v = float(x); return v if v > 1 else None
    except Exception: return None
casos = []
for fn in glob.glob(os.path.join(FD, "*_*.csv")):
    if os.path.basename(fn).startswith("new"): continue
    for r in csv.DictReader(open(fn, encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0); fecha = y * 10000 + int(m) * 100 + int(d)
            fh, fa = int(r["FTHG"]), int(r["FTAG"])
        except Exception: continue
        res = {"H": fh > fa, "D": fh == fa, "A": fh < fa, "O": fh + fa > 2, "U": fh + fa < 3}
        for mom, b, refs in (("apertura", "B365", ("BFE", "PS")), ("cierre", "B365C", ("BFEC", "PSC"))):
            for ref in refs:
                for grupo in (("H", "D", "A"), ("O", "U")):
                    kb = {k: (f"{b}{k}" if k in "HDA" else f"{b}{'>' if k == 'O' else '<'}2.5") for k in grupo}
                    kr = {k: (f"{ref}{k}" if k in "HDA" else f"{ref}{'>' if k == 'O' else '<'}2.5") for k in grupo}
                    ob = {k: f(r.get(kb[k])) for k in grupo}; orf = {k: f(r.get(kr[k])) for k in grupo}
                    if None in ob.values() or None in orf.values(): continue
                    s = sum(1 / v for v in orf.values())
                    for k in grupo:
                        pj = (1 / orf[k]) / s
                        casos.append((mom, ref.rstrip("C"), fecha, k, ob[k], pj, res[k]))
                break_ = True
                break   # usa la primera referencia disponible (Betfair; si no, Pinnacle)
out = {}
for mom in ("apertura", "cierre"):
    for e in (0.0, 0.02, 0.04, 0.06, 0.08):
        for lo, hi in ((1.0, 2.0), (2.0, 4.0), (4.0, 50)):
            for per, cond in (("2019-2025/06", lambda x: x < 20250701), ("jul-dic 2025", lambda x: 20250701 <= x < 20260101), ("2026", lambda x: x >= 20260101)):
                sel = [c for c in casos if c[0] == mom and cond(c[2]) and c[4] * c[5] >= 1 + e and lo <= c[4] < hi]
                n = len(sel); g = sum((c[4] - 1) if c[6] else -1 for c in sel)
                out[f"{mom}|{e}|{lo}-{hi}|{per}"] = dict(n=n, roi=round(100 * g / n, 1) if n else None, acierto=round(100 * sum(c[6] for c in sel) / n, 1) if n else None)
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
for mom in ("apertura", "cierre"):
    print("==", mom)
    for e in (0.0, 0.02, 0.04, 0.06, 0.08):
        for lo, hi in ((1.0, 2.0), (2.0, 4.0), (4.0, 50)):
            fila = [out[f"{mom}|{e}|{lo}-{hi}|{p}"] for p in ("2019-2025/06", "jul-dic 2025", "2026")]
            print(f"ventaja ≥{int(e*100)} % cuotas {lo}-{hi}: " + " | ".join(f"{x['n']} ap {x['roi']}%" for x in fila))
