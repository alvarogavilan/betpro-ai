"""NFL viento: apertura → cierre y 2.ª mitad (SBR 2007-2021 + viento MEDIDO de nflverse).
Fases: ENTRENO 2007-2013 · ELEGIR 2014-2017 · CIEGO 2018-2021. Cuota SBR de apertura y de 2.ª mitad: −110 (1,909), la habitual.
Uso: python3 -I sbr_viento.py games.csv sbr_nfl.csv"""
import sys, csv, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import f, dec, zr, txt, evaluar, resumen
G = {r['game_id']: r for r in csv.DictReader(open(sys.argv[1]))}
D = []
for s in csv.DictReader(open(sys.argv[2])):
    g = G.get(s['game_id'])
    if not g or g['location'] != 'Home' or g['roof'] not in ('outdoors', 'open') or f(g['wind']) is None or f(g['total']) is None: continue
    r = dict(g); r.update(s); r['w'] = f(g['wind']); r['to_o'] = f(s['to_o']); r['to_c'] = f(s['to_c']); r['to_h2'] = f(s['to_h2']); r['pts_1h'] = f(s['pts_1h'])
    r['T'] = f(g['total']); r['pts_2h'] = r['T'] - r['pts_1h']; D.append(r)
fase = lambda r: 'E' if r['season'] <= '2013' else 'L' if r['season'] <= '2017' else 'C'
print(f'partidos al aire libre con SBR y viento medido: {len(D)} (2007-2021)')
print('\n1) Movimiento del total apertura → cierre según el viento MEDIDO (cierre − apertura, puntos)')
import statistics as st
calma = [r['to_c'] - r['to_o'] for r in D if r['to_o'] and r['to_c'] and r['w'] < 5]
for a, b in ((0, 5), (5, 10), (10, 15), (15, 20), (20, 99), (10, 99)):
    x = [r['to_c'] - r['to_o'] for r in D if r['to_o'] and r['to_c'] and a <= r['w'] < b]
    if len(x) < 5: continue
    dz = (st.mean(x) - st.mean(calma)) / (st.pstdev(x + calma) * (1 / len(x) + 1 / len(calma)) ** .5)
    print(f'   viento {a:2d}-{b if b < 99 else "∞":>2} mph: n {len(x):4d} · movimiento medio {st.mean(x):+.2f} · cae ≥1 pt en {100 * sum(v <= -1 for v in x) / len(x):4.1f} % · sube ≥1 en {100 * sum(v >= 1 for v in x) / len(x):4.1f} % · vs calma z {dz:+.2f}')


def u(r, linea, pts, q=1.909):
    if linea is None or pts is None or pts == linea: return None
    return q - 1 if pts < linea else -1


print('\n2) «Menos» con viento MEDIDO ≥w: a la APERTURA (−110) frente al CIERRE (−110), mismos partidos (diagnóstico: supone saber el viento al abrir)')
for w in (8, 10, 12, 15):
    rs = [r for r in D if r['w'] >= w and r['to_o'] and r['to_c']]
    for et, ph in (('todo 2007-21', None), ('CIEGO 2018-21', 'C')):
        q = [r for r in rs if ph is None or fase(r) == ph]
        a = zr([p for r in q for p in [u(r, r['to_o'], r['T'])] if p is not None]); c = zr([p for r in q for p in [u(r, r['to_c'], r['T'])] if p is not None])
        print(f'   ≥{w:2d} mph {et:14s} apertura {txt(a)} | cierre {txt(c)}')
print('\n3) Familias apostables')
evaluar('2.ª mitad con viento → menos (línea del descanso)', [(f'viento ≥{w}', (lambda w: lambda r: u(r, r['to_h2'], r['pts_2h']) if r['w'] >= w else None)(w)) for w in (8, 10, 12, 15)], D, fase)
evaluar('2.ª mitad con viento → más (contraste)', [(f'viento ≥{w}', (lambda w: lambda r: (None if r['to_h2'] is None or r['pts_2h'] == r['to_h2'] else (0.909 if r['pts_2h'] > r['to_h2'] else -1)) if r['w'] >= w else None)(w)) for w in (10, 15)], D, fase)
evaluar('2.ª mitad con viento y 1.ª mitad alta → menos', [(f'viento ≥{w}, 1.ª mitad ≥{k:.0%} del total', (lambda w, k: lambda r: u(r, r['to_h2'], r['pts_2h']) if r['w'] >= w and r['to_c'] and r['pts_1h'] >= k * r['to_c'] else None)(w, k)) for w in (8, 10) for k in (0.5, 0.6)], D, fase)
evaluar('2.ª mitad con viento y 1.ª mitad baja → menos', [(f'viento ≥{w}, 1.ª mitad ≤{k:.0%} del total', (lambda w, k: lambda r: u(r, r['to_h2'], r['pts_2h']) if r['w'] >= w and r['to_c'] and r['pts_1h'] <= k * r['to_c'] else None)(w, k)) for w in (8, 10) for k in (0.4, 0.5)], D, fase)
resumen()
