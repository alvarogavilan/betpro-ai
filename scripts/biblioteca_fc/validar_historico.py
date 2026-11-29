"""¿El histórico de 1ª parte de los dos equipos predice el gol antes del descanso? Validación a ciegas.
Pasado: partidos hasta el 30/06/2025. Prueba: partidos desde el 01/07/2025. Para cada partido de prueba que sigue 0-0
en el minuto m, se mira el % de gol antes del descanso de los dos equipos en el pasado (cuando iban 0-0 en ese minuto)
y el de la liga, y se compara con lo que pasó.
Uso: python3 -I validar_historico.py <fc.json> <salida.json>"""
import json, sys
from collections import defaultdict
fc = json.load(open(sys.argv[1], encoding="utf-8")); OUT = sys.argv[2]
P = fc["partidos"]
def cero(p, m):
    if p[8] is None: return None
    mins = [int(x) for x in p[8].split(",")] if p[8] else []
    return not any(x < m for x in mins[: p[4] + p[5]])
res = {}
for m in (15, 20, 25):
    pasado = defaultdict(lambda: [0, 0]); liga = defaultdict(lambda: [0, 0])
    for p in P:
        if p[1] < 20250701 and cero(p, m):
            g = p[4] + p[5] > 0
            for t in (p[2], p[3]): pasado[t][0] += 1; pasado[t][1] += g
            liga[p[0]][0] += 1; liga[p[0]][1] += g
    bandas = defaultdict(lambda: [0, 0, 0.0])
    for p in P:
        if p[1] >= 20250701 and cero(p, m):
            a, b = pasado.get(p[2]), pasado.get(p[3])
            if not a or not b or a[0] < 10 or b[0] < 10: continue
            r = (a[1] + b[1]) / (a[0] + b[0]); L = liga[p[0]]
            k = "<45 %" if r < .45 else "45-55 %" if r < .55 else "55-65 %" if r < .65 else "65-75 %" if r < .75 else "75 %+"
            s = bandas[k]; s[0] += 1; s[1] += p[4] + p[5] > 0; s[2] += L[1] / L[0] if L[0] else 0
    res[f"min {m}"] = {k: dict(partidos=v[0], real=round(100 * v[1] / v[0], 1), mediaLiga=round(100 * v[2] / v[0], 1)) for k, v in sorted(bandas.items())}
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
for m, d in res.items():
    print(m); [print("   histórico de los equipos", k, v) for k, v in d.items()]
