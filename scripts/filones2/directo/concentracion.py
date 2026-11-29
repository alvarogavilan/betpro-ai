"""Concentración por liga del candidato Z25 O2.5 (gen, d>=0.08) y del test 'sit sobre gen' HT1-0 MAS2 / T80g2 GL. Uso: python3 -I concentracion.py <casos.pkl> <fc.json>"""
import pickle, sys, json
from collections import defaultdict
casos = pickle.load(open(sys.argv[1], "rb")); lig = json.load(open(sys.argv[2]))["ligas"]
def per(f): return 1 if f < 20240701 else 2 if f < 20250701 else 3
for nombre, filt, base in (("Z25 O25 gen", lambda c: c[3] == "Z25" and c[4] == "O25" and c[8] is not None and c[8] - c[6] >= 0.08 and 0.15 <= c[6] <= 0.85, 6),
                           ("HT1-0 MAS2 sit-gen", lambda c: c[3] == "HT1-0" and c[4] == "MAS2" and c[7] is not None and c[8] is not None and 0.03 <= c[8] <= 0.97 and c[7] - c[8] >= 0.05, 8),
                           ("T80g2 GL sit-gen", lambda c: c[3] == "T80g2" and c[4] == "GL" and c[7] is not None and c[8] is not None and 0.03 <= c[8] <= 0.97 and c[7] - c[8] >= 0.05, 8)):
    sel = [c for c in casos if 0.03 <= c[6] <= 0.97 and filt(c)]
    L = defaultdict(lambda: [0, 0, 0.0])
    for c in sel: x = L[c[2]]; x[0] += 1; x[1] += c[5]; x[2] += c[base]
    tot = len(sel); top = sorted(L.items(), key=lambda t: -t[1][0])[:8]
    print(nombre, "ligas", len(L), "casos", tot)
    for li, (n, w, s) in top: print(f"   {lig[li]['pais']} {lig[li]['nombre']}: {n} ({100*n/tot:.0f}%) pts {100*(w-s)/n:+.1f}")
    # sin las 5 ligas más grandes, por periodo
    big = {li for li, _ in top[:5]}
    for p in (1, 2, 3):
        s2 = [c for c in sel if per(c[1]) == p and c[2] not in big]
        if s2: print(f"   sin top5 P{p}: n={len(s2)} pts {100*(sum(c[5] for c in s2)-sum(c[base] for c in s2))/len(s2):+.1f}")
