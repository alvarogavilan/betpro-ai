"""Anexo: R1 + árbitros + pista neutral. SBR por fases y, lo que pase, Kalshi. Uso: python3 -I cruce.py <d2h.pkl> <ext.pkl> <-- argumentos de vivo_kalshi.py: dir_t m ncaab.pkl f_mt.pkl modelo2h.json h_m.pkl>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun2h import *
B = pd.read_pickle(sys.argv[1]); X = pd.read_pickle(sys.argv[2]); T, bajo, alto = X['t'], X['bajo'], X['alto']; G = 1 / 1.1; pg = lambda z: np.where(z > 0, G, np.where(z < 0, -1., 0.))
B = B.merge(T, on='id', how='left'); f = np.where(B.temp < 2015, 0, np.where(B.temp < 2018, 1, 2)); E = B[f == 0]; p = ridge(E, F1)[0](B)
for t in E.temp.unique(): k = (B.temp == t).values; p[k] = ridge(E[E.temp != t], F1)[0](B[k])
B['pm'] = p; Q = lambda s: (np.quantile(s, .2), np.quantile(s, .8)); q0 = Q(p[f == 0])
def reglas(d, q):
    m, t, s = d.pm, d.trio, d.pista
    return {'A1 trío bajo + modelo 20% → Menos': (-1, (t <= bajo) & (m <= q[0])), 'A2 trío alto + modelo 20% → Más': (1, (t >= alto) & (m >= q[1])), 'A3 trío bajo + modelo<0 → Menos': (-1, (t <= bajo) & (m < 0)), 'A4 trío alto + modelo>0 → Más': (1, (t >= alto) & (m > 0)),
            'B1 pista baja + modelo<0 → Menos': (-1, (s <= -3.19) & (m < 0)), 'B2 pista baja sola → Menos': (-1, s <= -3.19), 'C1 trío bajo solo → Menos': (-1, t <= bajo),
            'D1 modelo ≥2 puntos → Menos': (-1, m <= -2), 'D2 modelo ≥2 puntos → Más': (1, m >= 2), 'D3 modelo ≥3 puntos → Menos': (-1, m <= -3), 'D4 modelo ≥3 puntos → Más': (1, m >= 3)}
ff = lambda u: ('n%5d ac %.1f%% %+.1f%% z%+.2f' % (len(u), 100 * (u > 0).sum() / max(1, (u != 0).sum()), *est(u)[1:])) if len(u) > 20 else f'n{len(u):5d} (pocas)'
print('SBR: partidos', len(B), 'con trío', B.trio.notna().sum(), 'trío bajo', (B.trio <= bajo).sum()); PASA = []
for n, (s, m) in reglas(B, q0).items():
    m = m.fillna(False).values; u = [pg(B.z.values * s)[m & (f == k)] for k in range(3)]; e = [est(x) for x in u]; ok = e[0][2] > 1 and e[1][2] > 1 and u[2].mean() > 0; PASA += [n] * int(ok); print(('>> ' if ok else '   ') + f'{n:34s} ENT {ff(u[0])} | ELE {ff(u[1])} | CIE {ff(u[2])}')
print('pasan a Kalshi:', PASA, 'corte del modelo 20%%: %.2f / %.2f, trío %.2f / %.2f' % (*q0, bajo, alto))
sys.argv = ['x', *sys.argv[3:]]; src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vivo_kalshi.py')).read().replace('from comun2h import *', ''); exec(src.split("if __name__ == '__main__':")[0])
M = MO['R1']; D = D.merge(T, on='id', how='left'); D['pm'] = M['m'] + ((D[M['F']].values.astype(float) - M['mu']) / M['sd']) @ np.array(M['b']); qk = Q(D.pm) if False else q0
def comb(sel, s): r = [(t, c[2], c[0], c[1]) for i, t in zip(D.id[sel], D.temp[sel]) for c in [compra(i, 60, s)] if c]; return pd.DataFrame(r, columns=['t', 'u', 'p', 'g'])
print('\nKalshi, precio real de compra + comisión'); R = reglas(D, qk); LI = {'R1 10%: Menos': (-1, D.pm <= M['lo']), 'R1 10%: Más': (1, D.pm >= M['hi'])}
for n in PASA if LG == 'm' else [x for x in R if x[0] == 'D']:
    s, m = R[n]; a = comb(m.fillna(False).values, s); print(f'{n:34s}', ff(a.u.values), {t: ff(g.u.values) for t, g in a.groupby('t')}); LI[n] = (s, m)
print('\nContra la línea MEDIA viva (sin horquilla), acierto según la ventaja en puntos de la línea que se consiga → cuota para empatar y para ganar un 5 %')
for n, (s, m) in LI.items():
    z = D.z.values[m.fillna(False).values] * s
    if len(z) > 60: print(f'{n:34s} n{len(z):5d} ' + ' '.join(f'| {v:+.0f}: {100 * h:.1f}% {1 / h:.2f}/{1.05 / h:.2f}' for v in (-1, 0, 1, 2, 3) for h in [(z + v > 0).sum() / (z + v != 0).sum()]))
