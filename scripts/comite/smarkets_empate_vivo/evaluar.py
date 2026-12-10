"""Evalúa con el BACK REAL de Smarkets las reglas del empate en directo aprobadas por el comité de Polymarket.

Reglas (probabilidad implícita = 1 / cuota back del empate en la foto del minuto objetivo):
  +30 min, empate 0,30-0,45  (ciego Polymarket +17,0 %)
  +60 min, empate 0,30-0,45  (ciego Polymarket +11,9 %)
  +60 min, empate 0,15-0,30  (ciego Polymarket +28,4 %)
Apuesta de 1 a favor del empate a la mejor cuota back. Gana: (cuota − 1)·(1 − 2 %) (comisión sobre la ganancia neta);
pierde: −1. ROI = beneficio / apostado. z = media / (desviación / √n). Una apuesta por partido y regla.
Además, por estado del marcador en la foto: igualado / no igualado / sin marcador.
Hasta N_MIN partidos resueltos por regla solo imprime n (para no mirar el resultado antes de tiempo).

Uso: python3 evaluar.py <dir_registro>   (env N_MIN, por defecto 150; MIN_EUR = dinero mínimo al mejor back, por defecto 5)
"""
import sys, os, json, glob, math

REG = sys.argv[1]
N_MIN = int(os.environ.get('N_MIN', '150'))
MIN_EUR = float(os.environ.get('MIN_EUR', '5'))
COMISION = 0.02
REGLAS = [(30, 0.30, 0.45, 17.0), (60, 0.30, 0.45, 11.9), (60, 0.15, 0.30, 28.4)]

res = json.load(open(f'{REG}/resultados.json')) if os.path.exists(f'{REG}/resultados.json') else {}
filas = []
for f in sorted(glob.glob(f'{REG}/fotos/*.jsonl')):
    for l in open(f):
        try: filas.append(json.loads(l))
        except Exception: pass
print(f'fotos: {len(filas)} · partidos distintos {len({f["ev"] for f in filas})} · partidos con resultado {len(res)}')
por_min = {}
for f in filas: por_min[f['min_obj']] = por_min.get(f['min_obj'], 0) + 1
print('fotos por minuto objetivo:', dict(sorted(por_min.items())))
con_back = [f for f in filas if f['empate'].get('back')]
print(f'empate con back: {len(con_back)}/{len(filas)} · con marcador: {sum(1 for f in filas if f.get("marcador"))}/{len(filas)}')
dif = [f['empate']['back'] - f['empate']['lay'] for f in con_back if f['empate'].get('lay')]
if dif: print(f'horquilla del empate (back − lay, en cuota): media {sum(dif) / len(dif):.3f} · mediana {sorted(dif)[len(dif) // 2]:.3f}')


def estado(f):
    return 'sin marcador' if f.get('nivelado') is None else ('igualado' if f['nivelado'] else 'no igualado')


def medir(nombre, fs):
    n, pend, ben = 0, 0, []
    for f in fs:
        r = res.get(str(f['ev']))
        if not r: pend += 1; continue
        o = f['empate']['back']
        ben.append((o - 1) * (1 - COMISION) if r['ganador'] == 'empate' else -1.0)
    n = len(ben)
    if n < N_MIN:
        print(f'  {nombre}: n = {n} resueltos (+{pend} sin resolver); se evalúa con n ≥ {N_MIN}')
        return
    roi = sum(ben) / n
    sd = math.sqrt(sum((b - roi) ** 2 for b in ben) / max(n - 1, 1))
    z = roi / (sd / math.sqrt(n)) if sd > 0 else 0.0
    emp = sum(1 for b in ben if b > 0)
    p = sum(1 / f['empate']['back'] for f in fs if str(f['ev']) in res) / n
    print(f'  {nombre}: n {n} · empates {emp} ({emp / n:.1%}) · prob. implícita media {p:.3f} · ROI con back real y 2 % {roi:+.1%} · z {z:.2f} '
          f'→ {"SE CONFIRMA" if roi > 0 and z > 1.65 else "NO se confirma"}')


for M, lo, hi, ciego in REGLAS:
    vistos, sel = set(), []
    for f in filas:
        e = f['empate']; o = e.get('back')
        if f['min_obj'] != M or not o or f['ev'] in vistos: continue
        if not (lo <= 1 / o < hi) or (e.get('vb') or 0) < MIN_EUR: continue
        vistos.add(f['ev']); sel.append(f)
    print(f'+{M} min empate {lo:.2f}-{hi:.2f} (ciego Polymarket {ciego:+.1f} %)')
    medir('todos', sel)
    for est in ('igualado', 'no igualado', 'sin marcador'):
        sub = [f for f in sel if estado(f) == est]
        if sub: medir(est, sub)
