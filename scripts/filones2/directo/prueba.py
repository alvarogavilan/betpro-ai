"""Prueba a ciegas (P3 = 07/2025-hoy) de finalistas FIJADOS con P1/P2. También test extra: ¿la situación aporta sobre un
modelo con información general de equipos (casa 'informada')? Uso: python3 -I prueba.py <casos.pkl> <salida.json>"""
import pickle, sys, json
from collections import defaultdict
casos = pickle.load(open(sys.argv[1], "rb")); OUT = sys.argv[2]
def per(f): return 1 if f < 20240701 else 2 if f < 20250701 else 3
FI = {"sit": 7, "gen": 8, "lado": 9}
# (situaciones, evento, fórmula, umbral d, rango liga) — fijados ANTES de mirar P3
FINAL = [
    (("Z35",), "O25", "gen", 0.08, (0.15, 0.85)), (("Z30",), "O25", "gen", 0.08, (0.15, 0.85)),
    (("Z25",), "O25", "gen", 0.08, (0.15, 0.85)), (("Z20",), "O25", "gen", 0.08, (0.15, 0.85)),
    (("Z20", "Z25", "Z30", "Z35"), "O25", "gen", 0.08, (0.15, 0.85)),
    (("HT0-0",), "O15", "gen", 0.05, (0.15, 0.85)), (("Z35",), "BTTS", "gen", 0.05, (0.15, 0.85)),
    (("Z25",), "BTTS", "gen", 0.05, (0.15, 0.85)), (("T60g0",), "GL", "gen", 0.05, (0.15, 0.85)),
    (("Z12",), "G1r", "gen", 0.08, (0.15, 0.85)), (("Z12",), "G1r", "sit", 0.08, (0.55, 0.85)),
    # lado (local/visitante): ojo, la casa conoce la fuerza de cada equipo
    (("Z12",), "HS1", "gen", 0.12, (0.15, 0.85)), (("Z25",), "HS1", "gen", 0.08, (0.15, 0.85)),
    (("T60g0",), "HSM", "gen", 0.05, (0.15, 0.85)), (("HT0-0",), "HS2", "gen", 0.08, (0.15, 0.85)),
    (("Z35",), "HSM", "gen", 0.08, (0.15, 0.85)), (("Z25",), "AS1", "gen", 0.08, (0.15, 0.85)),
]
def stats(sel, base=6):
    n = len(sel)
    if not n: return None
    w = sum(c[5] for c in sel); ml = sum(c[base] for c in sel) / n
    dias = defaultdict(lambda: [0.0, 0.0]); meses = defaultdict(lambda: [0.0, 0.0]); ben = [0.0, 0.0]
    for c in sel:
        q = 1 / (c[base] * 1.06)
        for i, qq in enumerate((q, q * 1.04)):
            g = (qq - 1) if c[5] else -1; ben[i] += g; dias[c[1]][i] += g; meses[c[1] // 100][i] += g
    return dict(n=n, acierto=round(100 * w / n, 1), liga=round(100 * ml, 1), puntos=round(100 * (w / n - ml), 1),
                cuotaMin=round(n / w, 2) if w else None, cuotaCasa=round(sum(1 / (c[base] * 1.06) for c in sel) / n, 2),
                roi=round(100 * ben[0] / n, 1), roi4=round(100 * ben[1] / n, 1), apDia=round(n / len(dias), 2), dias=len(dias),
                diasVerdes=round(100 * sum(1 for v in dias.values() if v[0] > 0) / len(dias)), diasVerdes4=round(100 * sum(1 for v in dias.values() if v[1] > 0) / len(dias)),
                mesesVerdes=f"{sum(1 for v in meses.values() if v[0] > 0)}/{len(meses)}", mesesVerdes4=f"{sum(1 for v in meses.values() if v[1] > 0)}/{len(meses)}")
G = defaultdict(list)
for c in casos:
    if 0.03 <= c[6] <= 0.97: G[(c[3], c[4])].append(c)
R = []
for sits, ev, fo, d, (lo, hi) in FINAL:
    fi = FI[fo]; sel = []; vistos = set()
    for s in sits:
        for c in G[(s, ev)]:
            if c[fi] is not None and c[fi] - c[6] >= d and lo <= c[6] <= hi and c[0] not in vistos:
                sel.append(c)
    # un partido, una apuesta: la primera situación (minuto más temprano)
    sel.sort(key=lambda c: (c[0], sits.index(c[3]))); uni = []
    for c in sel:
        if c[0] in vistos: continue
        vistos.add(c[0]); uni.append(c)
    r = dict(regla=f"{'+'.join(sits)} {ev} {fo} prob-liga>={d} liga en [{lo},{hi}]", P={p: stats([c for c in uni if per(c[1]) == p]) for p in (1, 2, 3)})
    R.append(r)
    print(r["regla"])
    for p in (1, 2, 3):
        x = r["P"][p]
        if x: print(f"  P{p}: n={x['n']} ({x['apDia']}/día) acierto {x['acierto']}% liga {x['liga']}% pts {x['puntos']:+} cuotaMin {x['cuotaMin']} cuotaCasa {x['cuotaCasa']} ROI {x['roi']:+} (+4%: {x['roi4']:+}) días verdes {x['diasVerdes']}%/{x['diasVerdes4']}% meses {x['mesesVerdes']} / {x['mesesVerdes4']}")
# test extra: casa 'informada' = fórmula gen; ¿la historia situacional (sit) añade algo encima?
X = {}
for (s, ev), L in G.items():
    for d in (0.03, 0.05, 0.08):
        sel = [c for c in L if c[7] is not None and c[8] is not None and 0.03 <= c[8] <= 0.97 and c[7] - c[8] >= d]
        r = {p: stats([c for c in sel if per(c[1]) == p], base=8) for p in (1, 2, 3)}
        if all(r[p] and r[p]["n"] >= 150 for p in (1, 2)): X[f"{s}|{ev}|d={d}"] = r
json.dump(dict(finalistas=R, sit_sobre_gen=X), open(OUT, "w"), ensure_ascii=False, indent=0)
print("\n¿Situacional sobre casa informada (gen)? puntos P1/P2/P3 (solo los positivos en P1 y P2):")
for k, r in sorted(X.items(), key=lambda t: -min(t[1][1]["puntos"], t[1][2]["puntos"]))[:15]:
    print(k, [(r[p]["n"], r[p]["puntos"], r[p]["roi"]) if r[p] else None for p in (1, 2, 3)])
