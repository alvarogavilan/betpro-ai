"""Une el mes de fútbol (scripts/mes) con el de los demás deportes (scripts/multideporte) en un solo calendario.
Uso: python3 -I unir_mes.py <mes_futbol.json> <multideporte.json> <salida.json>"""
import json, sys
from collections import defaultdict
F, M, OUT = (json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[3])
dias = defaultdict(lambda: dict(apuestas=0, aciertos=0, beneficio=0, estrategias={}, seguras=None))
for k, v in F["dias"].items():
    d = dias[k]; d["apuestas"] += v["apuestas"]; d["aciertos"] += v["aciertos"]; d["beneficio"] += v["beneficio"]
    d["estrategias"].update({f"Fútbol · {a}": b for a, b in v["estrategias"].items()}); d["seguras"] = v.get("seguras")
for k, v in M["mes"]["dias"].items():
    d = dias[k]; d["apuestas"] += v["apuestas"]; d["aciertos"] += v["aciertos"]; d["beneficio"] += v["beneficio"]; d["estrategias"].update(v["deportes"])
dias = dict(sorted(dias.items()))
por = {f"Fútbol · {k}": v for k, v in F["porEstrategia"].items()}
por.update(M["mes"]["porDeporte"])
n = sum(v["apuestas"] for v in dias.values()); b = sum(v["beneficio"] for v in dias.values())
out = dict(F, dias=dias, porEstrategia=por, total=dict(apuestas=n, beneficio=b, roi=round(b / n, 2), diasPositivos=sum(1 for v in dias.values() if v["beneficio"] > 0),
           diasNegativos=sum(1 for v in dias.values() if v["beneficio"] < 0), diasConApuestas=sum(1 for v in dias.values() if v["apuestas"])),
           mercadosTodos={k: v for k, v in M["mercados"].items()}, apuestasFicticiasOtros=M["apuestasFicticias"])
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
print(out["total"]); print(json.dumps(por, ensure_ascii=False))
