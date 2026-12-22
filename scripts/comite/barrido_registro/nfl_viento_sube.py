"""NFL: «Menos» de la 2.ª mitad cuando el viento SUBE durante el partido (idea nueva del barrido, 22/12/2026).
La línea de 2.ª mitad se publica en el descanso, con el viento de la 1.ª mitad a la vista. Si el viento de la 2.ª mitad va a
ser claramente mayor que el de la 1.ª (frente frío, tormenta que entra), la línea podría quedarse alta.
Datos: SBR 2007-2021 (línea del descanso «2H», −110) cruzado con nflverse; ERA5 horario de Open-Meteo en el estadio (hora del
saque y 3 siguientes, rama nfl-viento-plus-datos). 1.ª mitad ≈ horas 0-1, 2.ª mitad ≈ horas 2-3.
OJO: ERA5 es el viento REAL; en el descanso se apostaría con la previsión a 1-2 h (muy precisa), así que esto es una cota optimista.
Fases: ENTRENO 2007-2013 · ELEGIR 2014-2017 · CIEGO 2018-2021.
Uso: python3 -I nfl_viento_sube.py games.csv sbr_nfl.csv era5.jsonl.gz"""
import sys, csv, os, json, gzip
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import f, zr, txt, evaluar, resumen
G = {r['game_id']: r for r in csv.DictReader(open(sys.argv[1]))}
E = {}
for l in gzip.open(sys.argv[3], 'rt'):
    x = json.loads(l); w = (x.get('h') or {}).get('wind_speed_10m') or []
    if len(w) == 4 and None not in w: E[x['game_id']] = (w, (x['h'].get('wind_gusts_10m') or [None] * 4))
D = []
for s in csv.DictReader(open(sys.argv[2])):
    g = G.get(s['game_id']); e = E.get(s['game_id'])
    if not g or not e or f(s['to_h2']) is None or f(g['total']) is None: continue
    w = e[0]; r = dict(g); r['w1'] = (w[0] + w[1]) / 2; r['w2'] = (w[2] + w[3]) / 2; r['dw'] = r['w2'] - r['w1']
    r['to_h2'] = f(s['to_h2']); r['pts_2h'] = f(g['total']) - f(s['pts_1h']); D.append(r)
fase = lambda r: 'E' if r['season'] <= '2013' else 'L' if r['season'] <= '2017' else 'C'
print(f'partidos al aire libre con línea de 2.ª mitad y ERA5: {len(D)}')
import statistics as st
for a, b in ((-99, -5), (-5, -2), (-2, 2), (2, 5), (5, 99)):
    x = [r['pts_2h'] - r['to_h2'] for r in D if a <= r['dw'] < b]
    if x: print(f'   Δviento 2.ª−1.ª {a:+3d}…{b:+3d} mph: n {len(x):4d} · puntos 2.ª mitad − línea {st.mean(x):+.2f} · menos gana {100 * sum(v < 0 for v in x) / sum(v != 0 for v in x):.1f} %')
menos = lambda r: None if r['pts_2h'] == r['to_h2'] else (0.909 if r['pts_2h'] < r['to_h2'] else -1)
mas = lambda r: None if r['pts_2h'] == r['to_h2'] else (0.909 if r['pts_2h'] > r['to_h2'] else -1)
evaluar('2.ª mitad: el viento SUBE → menos', [(f'Δ ≥{d} mph', (lambda d: lambda r: menos(r) if r['dw'] >= d else None)(d)) for d in (2, 3, 4, 5, 7)], D, fase)
evaluar('2.ª mitad: sube y 2.ª mitad ≥10 mph → menos', [(f'Δ ≥{d}, w2 ≥{u}', (lambda d, u: lambda r: menos(r) if r['dw'] >= d and r['w2'] >= u else None)(d, u)) for d in (2, 4) for u in (10, 12)], D, fase)
evaluar('2.ª mitad: el viento BAJA → más (espejo)', [(f'Δ ≤−{d} mph', (lambda d: lambda r: mas(r) if r['dw'] <= -d else None)(d)) for d in (2, 3, 4, 5, 7)], D, fase)
evaluar('2.ª mitad: baja desde ≥10 → más', [(f'Δ ≤−{d}, w1 ≥10', (lambda d: lambda r: mas(r) if r['dw'] <= -d and r['w1'] >= 10 else None)(d)) for d in (2, 4)], D, fase)
resumen()
