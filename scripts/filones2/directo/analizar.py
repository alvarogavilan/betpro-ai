"""Evalúa candidatos. Fase 1: solo P1 y P2 (selección/afinado). Fase 2 (--prueba): P3 a ciegas de los finalistas.
Uso: python3 -I analizar.py <casos.pkl> <salida.json> [--prueba finalistas.json]"""
import pickle, sys, json
from collections import defaultdict
casos = pickle.load(open(sys.argv[1], "rb")); OUT = sys.argv[2]
PRUEBA = "--prueba" in sys.argv
def per(f): return 1 if f < 20240701 else 2 if f < 20250701 else 3
G = defaultdict(list)
for c in casos:
    if 0.03 <= c[6] <= 0.97: G[(c[3], c[4])].append(c)
def stats(sel, extra=1.0):
    n = len(sel)
    if not n: return None
    w = sum(c[5] for c in sel); ml = sum(c[6] for c in sel) / n
    dias = defaultdict(float); meses = defaultdict(float); ben = 0; ben4 = 0; dias4 = defaultdict(float); meses4 = defaultdict(float)
    for c in sel:
        q = 1 / (c[6] * 1.06); q4 = q * 1.04
        g = (q - 1) if c[5] else -1; g4 = (q4 - 1) if c[5] else -1
        ben += g; ben4 += g4; dias[c[1]] += g; meses[c[1] // 100] += g; dias4[c[1]] += g4; meses4[c[1] // 100] += g4
    return dict(n=n, acierto=round(100 * w / n, 1), liga=round(100 * ml, 1), puntos=round(100 * (w / n - ml), 1),
                cuotaMin=round(n / w, 2) if w else None, cuotaCasa=round(sum(1 / (c[6] * 1.06) for c in sel) / n, 2),
                roi=round(100 * ben / n, 1), roi4=round(100 * ben4 / n, 1), apDia=round(n / len(dias), 1), dias=len(dias),
                diasVerdes=round(100 * sum(1 for v in dias.values() if v > 0) / len(dias)), mesesVerdes=f"{sum(1 for v in meses.values() if v > 0)}/{len(meses)}",
                mesesVerdes4=f"{sum(1 for v in meses4.values() if v > 0)}/{len(meses4)}", diasVerdes4=round(100 * sum(1 for v in dias4.values() if v > 0) / len(dias4)))
res = []
# calibración de la liga (todos los casos): ¿la tasa previa de la liga acierta?
calib = {}
for k, L in G.items():
    calib[f"{k[0]}|{k[1]}"] = {p: stats([c for c in L if per(c[1]) == p]) for p in (1, 2, 3)}
for k, L in G.items():
    for fi, fname in ((7, "sit"), (8, "gen"), (9, "lado")):
        for d in (0.03, 0.05, 0.08, 0.12, 0.16):
            for lo, hi in ((0.15, 0.85), (0.40, 0.80), (0.55, 0.85)):
                sel = [c for c in L if c[fi] is not None and c[fi] - c[6] >= d and lo <= c[6] <= hi]
                r = {p: stats([c for c in sel if per(c[1]) == p]) for p in ((1, 2, 3) if PRUEBA else (1, 2))}
                if r[1] is None or r[2] is None or r[1]["n"] < 150 or r[2]["n"] < 150: continue
                res.append(dict(sit=k[0], ev=k[1], formula=fname, d=d, liga=[lo, hi], P=r))
res.sort(key=lambda x: -min(x["P"][1]["roi"], x["P"][2]["roi"]))
json.dump(dict(calibracion=calib if PRUEBA else {k: {p: v[p] for p in (1, 2)} for k, v in calib.items()}, candidatos=res), open(OUT, "w"), ensure_ascii=False, indent=0)
for x in res[:60]:
    a, b = x["P"][1], x["P"][2]
    s = f"{x['sit']:8s} {x['ev']:6s} {x['formula']:4s} d={x['d']:.2f} L{x['liga']} | P1 n={a['n']} {a['acierto']}% liga {a['liga']} pts {a['puntos']:+} roi {a['roi']:+} | P2 n={b['n']} {b['acierto']}% liga {b['liga']} pts {b['puntos']:+} roi {b['roi']:+}"
    if PRUEBA: c = x["P"][3]; s += f" | P3 n={c['n']} {c['acierto']}% pts {c['puntos']:+} roi {c['roi']:+}" if c else " | P3 -"
    print(s)
