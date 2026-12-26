"""¿Se equivoca el precio, aunque no pague el coste? Media de (resultado − precio medio) por tramo de cada causa, solo ENTRENO+ELEGIR. Uso: TIEMPO=<json.gz> python3 -W ignore sin_coste.py <tab.pkl>"""
import sys, os
A = os.path.dirname(os.path.abspath(__file__)); tab = sys.argv[1]; __file__ = os.path.join(A, 'examen.py')
exec(open(__file__).read().split('def pon(e, fam')[0].replace('sys.argv[2]', "os.devnull"))
import numpy as np
from motor import fase
G = defaultdict(list)
for e in E.values():
    q = e['q']
    if q is None or e['gana'] is None or e['niv'] == 'dobles' or fase(e['ini']) == 'C' or not .03 < q < .97: continue
    r = [float(e['gana'] == 0) - q, float(e['gana'] == 1) - (1 - q)]; g = GR(e['niv']); fv = 0 if q >= .5 else 1; me = e['mem']; s = e['est']; f = fase(e['ini'])
    def pon(n, j): G[n].append((r[j], f)); G[f'{n} [{g}]'].append((r[j], f))
    m = e['met'] or MET.get(e['id'])
    if m: v = m[2]; pon('viento ' + ('0-8' if v < 8 else '8-15' if v < 15 else '15-20' if v < 20 else '≥20') + ' km/h, favorito', fv)
    if None not in s and e['v'] is not None:
        I = (s[0][0] - s[1][0]) * e['v']; a = abs(I)
        pon('pista × saque I ' + ('<0,05' if a < .05 else '0,05-0,15' if a < .15 else '0,15-0,25' if a < .25 else '≥0,25'), 0 if I > 0 else 1)
    d = e['h2h'][0] - e['h2h'][1]
    if d: pon(f'manda en los directos por {min(3, abs(d))}{"+" if abs(d) >= 3 else ""}', 0 if d > 0 else 1)
    if None not in me:
        for j in (0, 1):
            for k, n, cs in (('ciu', 'memoria en la ciudad', (-.12, -.06, .06, .12)), ('sue', 'suerte reciente', (-.2, -.1, .1, .2)), ('zur', 'contra zurdos', (-.08, -.04, .04, .08))):
                x = me[j][k]
                if x is None or (k == 'zur' and e['mano'][1 - j] != 'L'): continue
                if x <= cs[0]: pon(f'{n} ≤{cs[0]}', j)
                elif x >= cs[3]: pon(f'{n} ≥{cs[3]}', j)
            x = me[j]
            if x['pico'] and x['rk'] and x['pico'] <= 20 and x['rk'] > 60: pon('fue top-20 y hoy >60', j)
    for j in (0, 1):
        a, b = e['mj'][j], e['mj'][1 - j]
        if a[1] >= 10: z = a[0] / (a[1] + 10); (z >= .1 and pon('memoria de precio ≥0,10', j)); (z <= -.1 and pon('memoria de precio ≤−0,10', j))
        if e['mano'][j] == 'L' and e['mano'][1 - j] == 'R': pon('zurdo contra diestro', j)
for n in sorted(G):
    x = np.array([a for a, _ in G[n]]); 
    if len(x) < 150: continue
    y = [np.array([a for a, b in G[n] if b == z]) for z in 'EL']; print(f'{n:52s} n {len(x):5d} {100 * x.mean():+5.1f} pp z {x.mean() / x.std() * len(x) ** .5:+4.1f} | E {100 * y[0].mean() if len(y[0]) else 0:+.1f} L {100 * y[1].mean() if len(y[1]) else 0:+.1f}')
