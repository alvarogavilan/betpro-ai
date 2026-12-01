"""Selecciona celdas que ganan en aprendizaje Y en elección; muestra su resultado ciego."""
import json, sys, collections
R = json.load(open(sys.argv[1]))["res"]; minB = int(sys.argv[2]) if len(sys.argv) > 2 else 30
g = collections.defaultdict(lambda: [0, 0, 0, 0.0, 0, 0])   # celdas, supervivientes, con apuestas ciego, beneficio, apuestas, positivas
surv = []
for r in R:
    c = g[(r["U"], r["var"], r["mkt"], r["fam"])]; c[0] += 1
    L, C, T = r["L"], r["C"], r["T"]
    if L[0] >= minB and C[0] >= minB and L[1] > 2 and C[1] > 2:
        c[1] += 1
        if T[0]:
            c[2] += 1; c[3] += T[0] * T[1] / 100; c[4] += T[0]; c[5] += T[1] > 0
        surv.append(r)
print(f"{'U':2} {'variante':13} {'mercado':9} fam  celdas  superv  ciego:apuestas  ROI%   celdas+")
for k, c in sorted(g.items()):
    print(f"{k[0]:2} {k[1]:13} {k[2]:9} {k[3]:3} {c[0]:6} {c[1]:7} {c[4]:12} {100*c[3]/c[4] if c[4] else 0:7.1f}  {c[5]}/{c[2]}")
json.dump(surv, open(sys.argv[1].replace(".json", "_superv.json"), "w"))
