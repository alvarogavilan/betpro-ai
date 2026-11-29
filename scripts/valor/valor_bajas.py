"""Misma apuesta de valor (Bet365 vs Pinnacle, apertura) limitada a cuotas bajas, para acertar más a menudo.
Uso: python3 -I valor_bajas.py <carpeta_csv> <salida.json>"""
import json, sys, runpy
from collections import defaultdict
sys.argv = ["valor_pinnacle.py", sys.argv[1], "/tmp/_vp.json"] + sys.argv[2:3]
OUT = sys.argv[3] if len(sys.argv) > 3 else "/tmp/claude-0/valor_bajas.json"
g = runpy.run_path("valor_pinnacle.py")
p = g["pool"]["apertura"]
res = {}
for lo, hi in ((1.0, 1.6), (1.0, 2.0), (1.4, 2.0), (1.4, 1.7)):
    pp = [b for b in p if lo <= b[5] <= hi]
    tr = [b for b in pp if b[1] in g["TRAIN"]]; te = [b for b in pp if b[1] in g["TEST"]]
    trs = {u: g["stats"](g["choose"](tr, u)) for u in g["UMBRALES"]}
    eleg = [u for u in g["UMBRALES"] if trs[u]["apuestas"] >= 150] or [0.0]
    u = max(eleg, key=lambda x: trs[x]["roi"])
    sel = sorted(g["choose"](te, u), key=lambda b: b[0])
    meses = defaultdict(lambda: [0, 0, 0.0]); dias = defaultdict(lambda: [0, 0.0]); banca = pico = caida = 0.0
    for b in sel:
        x = (b[5] - 1) * 100 if b[7] else -100
        m = meses[b[0].strftime("%Y-%m")]; m[0] += 1; m[1] += b[7]; m[2] += x
        d = dias[b[0].strftime("%Y-%m-%d")]; d[0] += 1; d[1] += x
        banca += x; pico = max(pico, banca); caida = max(caida, pico - banca)
    k = f"{lo:.2f}-{hi:.2f}"
    res[k] = dict(umbral=f"{int(u*100)}%", entreno=trs[u], prueba=g["stats"](sel), pruebaTodos={f"{int(x*100)}%": g["stats"](g["choose"](te, x)) for x in g["UMBRALES"]},
                  mesesPositivos=sum(1 for v in meses.values() if v[2] > 0), mesesTotales=len(meses), peorCaida=round(caida),
                  meses={m: dict(apuestas=v[0], acierto=round(100 * v[1] / v[0], 1), beneficio=round(v[2])) for m, v in sorted(meses.items())},
                  dias={d: dict(apuestas=v[0], beneficio=round(v[1])) for d, v in sorted(dias.items())})
    print(k, "umbral", res[k]["umbral"], "| entreno", (trs[u]["apuestas"], trs[u]["roi"]), "| PRUEBA", res[k]["prueba"], f"| meses + {res[k]['mesesPositivos']}/{res[k]['mesesTotales']} | peor caída {res[k]['peorCaida']}")
    print("    prueba todos:", {a: (x["apuestas"], x["acierto"], x["roi"]) for a, x in res[k]["pruebaTodos"].items()})
json.dump(res, open(OUT, "w"), ensure_ascii=False)
