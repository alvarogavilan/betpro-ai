"""Evalúa con el ASK REAL las reglas del empate en directo aprobadas por el comité de Polymarket.

Reglas (RESULTADOS.md, sección Polymarket; ROI ciego con último/medio precio):
  +30 min, empate «sí» 0,30-0,45  (ciego +17,0 %)
  +60 min, empate «sí» 0,30-0,45  (ciego +11,9 %)
  +60 min, empate «sí» 0,15-0,30  (ciego +28,4 %)
Coste por acción = ask + 0,01 + 0,05·ask·(1−ask). Paga 1 si acaba en empate. ROI = (pagos − costes) / costes.
Hasta N_MIN partidos resueltos por regla solo imprime n (para no mirar el resultado antes de tiempo).

Uso: python3 evaluar.py <dir_registro>   (env N_MIN, por defecto 150; MIN_USD = $ mínimos al ask, por defecto 5)
"""
import sys, os, json, glob, math

REG = sys.argv[1]
N_MIN = int(os.environ.get('N_MIN', '150'))
MIN_USD = float(os.environ.get('MIN_USD', '5'))
REGLAS = [(30, 0.30, 0.45, 17.0), (60, 0.30, 0.45, 11.9), (60, 0.15, 0.30, 28.4)]

res = json.load(open(f'{REG}/resultados.json')) if os.path.exists(f'{REG}/resultados.json') else {}
filas = []
for f in sorted(glob.glob(f'{REG}/fotos/*.jsonl')):
    for l in open(f):
        try: filas.append(json.loads(l))
        except Exception: pass
print(f'fotos: {len(filas)} · partidos distintos {len({f["ev"] for f in filas})} · mercados resueltos {len(res)}')
por_min = {}
for f in filas: por_min[f['min_obj']] = por_min.get(f['min_obj'], 0) + 1
print('fotos por minuto objetivo:', dict(sorted(por_min.items())))
con_ask = [f for f in filas if f['empate'].get('ask') is not None]
print(f'empate con ask: {len(con_ask)}/{len(filas)}')
dif = [f['empate']['ask'] - f['empate']['bid'] for f in con_ask if f['empate'].get('bid') is not None]
if dif: print(f'horquilla media del empate (ask − bid): {sum(dif) / len(dif):.4f} · mediana {sorted(dif)[len(dif) // 2]:.4f}')

for M, lo, hi, ciego in REGLAS:
    vistos, n, coste, pago, pend = set(), 0, 0.0, 0.0, 0
    for f in filas:
        e = f['empate']; a = e.get('ask')
        if f['min_obj'] != M or a is None or not (lo <= a < hi) or f['ev'] in vistos: continue
        if (e.get('ask_size') or 0) * a < MIN_USD: continue
        vistos.add(f['ev'])
        r = res.get(str(f['mercado_empate']))
        if not r: pend += 1; continue
        c = a + 0.01 + 0.05 * a * (1 - a)
        n += 1; coste += c; pago += 1.0 if r['gana_si'] else 0.0
    nombre = f'+{M} min empate sí {lo:.2f}-{hi:.2f} (ciego comité {ciego:+.1f} %)'
    if n < N_MIN:
        print(f'{nombre}: n = {n} resueltos (+{pend} sin resolver); se evalúa con n ≥ {N_MIN}')
        continue
    roi = (pago - coste) / coste
    p = coste / n   # coste medio ≈ probabilidad implícita
    z = (pago / n - p) / math.sqrt(max(p * (1 - p), 1e-9) / n)
    print(f'{nombre}: n {n} · empates {int(pago)} ({pago / n:.1%}) · coste medio {p:.3f} · ROI con ask real {roi:+.1%} · z {z:.2f} '
          f'→ {"SE CONFIRMA" if roi > 0 and z > 1.65 else "NO se confirma"}')
