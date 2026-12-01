"""Detalle: Bet365 al cierre frente a la referencia justa (Betfair Exchange al cierre; antes de 2024-25, Pinnacle al cierre)."""
import csv, glob, os, sys, json, math, random
from collections import defaultdict
FD = sys.argv[1]
def f(x):
    try: v = float(x); return v if v > 1 else None
    except Exception: return None
C = []
for fn in glob.glob(os.path.join(FD, "*_*.csv")):
    if os.path.basename(fn).startswith("new"): continue
    div = os.path.basename(fn).split("_")[0]
    for r in csv.DictReader(open(fn, encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0); fecha = y * 10000 + int(m) * 100 + int(d)
            fh, fa = int(r["FTHG"]), int(r["FTAG"])
        except Exception: continue
        res = {"H": fh > fa, "D": fh == fa, "A": fh < fa, "O": fh + fa > 2, "U": fh + fa < 3}
        for grupo in (("H", "D", "A"), ("O", "U")):
            nb = lambda p, k: f"{p}{k}" if k in "HDA" else f"{p}{'>' if k == 'O' else '<'}2.5"
            ob = {k: f(r.get(nb("B365C", k))) for k in grupo}
            for ref in ("BFEC", "PSC"):
                orf = {k: f(r.get(nb(ref, k))) for k in grupo}
                if None not in orf.values(): break
            if None in ob.values() or None in orf.values(): continue
            s = sum(1 / v for v in orf.values())
            for k in grupo:
                C.append(dict(div=div, f=fecha, k=k, o=ob[k], pj=(1 / orf[k]) / s, ok=res[k], ref=ref, ref_o=orf[k]))
def r_(sel):
    n = len(sel); g = sum((c["o"] - 1) if c["ok"] else -1 for c in sel)
    return f"{n:5d} ap · acierto {100*sum(c['ok'] for c in sel)/max(1,n):5.1f} % · cuota {sum(c['o'] for c in sel)/max(1,n):.2f} · {100*g/max(1,n):+6.1f} %"
per = (("2019-jun25", lambda x: x < 20250701), ("jul-dic25", lambda x: 20250701 <= x < 20260101), ("2026", lambda x: x >= 20260101))
base = lambda c, e=0.02, lo=2.0, hi=4.0: c["o"] * c["pj"] >= 1 + e and lo <= c["o"] < hi
print("Regla: Bet365 cierre ≥ 2 % por encima de lo justo, cuotas 2.0-4.0")
for n, cond in per: print(f"  {n:10s}", r_([c for c in C if cond(c["f"]) and base(c)]))
print("Todos los periodos", r_([c for c in C if base(c)]))
print("\nPor mercado (todos los periodos):")
for k in "HDAOU": print("  ", k, r_([c for c in C if c["k"] == k and base(c)]))
print("\nPor referencia:")
for ref in ("BFEC", "PSC"): print("  ", ref, r_([c for c in C if c["ref"] == ref and base(c)]))
print("\nUmbrales (todos los periodos, cuotas 1.5-5):")
for e in (0.0, 0.01, 0.02, 0.03, 0.05):
    print(f"  ≥{e:.2f}", r_([c for c in C if base(c, e, 1.5, 5.0)]), " | 2026:", r_([c for c in C if c["f"] >= 20260101 and base(c, e, 1.5, 5.0)]))
# ¿suerte? permutación: misma cantidad de apuestas al azar entre cuotas 2-4 con ventaja < 0
sel = [c for c in C if base(c)]; g = sum((c["o"] - 1) if c["ok"] else -1 for c in sel) / len(sel)
# valor esperado teórico de la selección según el precio justo
ev = sum(c["o"] * c["pj"] - 1 for c in sel) / len(sel)
var = sum(((c["o"] - 1) ** 2 * c["pj"] + (1 - c["pj"])) for c in sel) / len(sel)
z = g / math.sqrt(var / len(sel))
print(f"\nROI real {100*g:+.1f} % · ROI esperado por precio justo {100*ev:+.1f} % · z = {z:.2f} (≥2 = poco probable que sea suerte)")
print("Apuestas por temporada:", {s: sum(1 for c in sel if (c['f'] // 10000 if c['f'] % 10000 >= 701 else c['f'] // 10000 - 1) == s) for s in range(2019, 2027)})
print("\nEMPATES (X) · Bet365 cierre ≥ 2 % sobre lo justo, cuotas 2.0-4.0, por temporada:")
tem = lambda x: x // 10000 if x % 10000 >= 701 else x // 10000 - 1
for s in range(2019, 2027):
    sel = [c for c in C if c["k"] == "D" and base(c) and tem(c["f"]) == s]
    if sel: print(f"  {s}-{str(s+1)[2:]}", r_(sel))
for e in (0.0, 0.01, 0.02, 0.03, 0.04):
    sel = [c for c in C if c["k"] == "D" and base(c, e)]
    print(f"  empates ventaja ≥{int(e*100)} %:", r_(sel), "| 2026:", r_([c for c in sel if c["f"] >= 20260101]))
print("  por liga (empates ≥2 %):")
por = defaultdict(list)
for c in C:
    if c["k"] == "D" and base(c): por[c["div"]].append(c)
for d, v in sorted(por.items(), key=lambda kv: -len(kv[1])): print("   ", d, r_(v))
