"""Deja cada partido una sola vez en fc.json (mismos equipos, misma fecha, mismo país), quedándose con la versión más
completa (con marcador al descanso y minutos). Se ejecuta tras cualquier carga.
Uso: python3 -I dedupe.py <fc.json>"""
import json, sys
FC = sys.argv[1]
fc = json.load(open(FC, encoding="utf-8"))
def calidad(p): return (p[4] is not None) * 2 + (p[8] is not None)
mejor = {}
for i, p in enumerate(fc["partidos"]):
    k = (fc["equipos"][p[2]][0], fc["equipos"][p[3]][0], p[1], fc["ligas"][p[0]]["pais"])
    if k not in mejor or calidad(p) > calidad(fc["partidos"][mejor[k]]): mejor[k] = i
antes = len(fc["partidos"]); fc["partidos"] = [fc["partidos"][i] for i in sorted(mejor.values())]
json.dump(fc, open(FC, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"duplicados quitados {antes - len(fc['partidos'])} · quedan {len(fc['partidos'])}")
