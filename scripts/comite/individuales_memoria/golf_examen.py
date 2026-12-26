"""Examen único de la enmienda 2: mala memoria de campo (ediciones desde 2013) → No al top 20 (Kalshi 2026). Solo cuentan las apuestas que no estaban en el conjunto original.
Uso: python3 -I golf_examen.py <dir con hist 2023-26> <dir con hist 2013-26>"""
import os, sys, io, contextlib, random, collections
import numpy as np
AQ = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQ); from base import zg
def conj(DIR):
    sys.argv = ['x', DIR]; G = {'__file__': os.path.join(AQ, 'golf_memoria.py'), '__name__': 'x'}; s = open(os.path.join(AQ, 'golf_memoria.py')).read().split("for tipo in ('corte'")[0]
    with contextlib.redirect_stdout(io.StringIO()): exec(compile(s, 'golf_memoria', 'exec'), G)
    L = [dict(k=(x['d'], x['g'], x['p']), d=x['d'], g=x['g'], p=x['p'], m=x['I']['camp'].get(x['p']), c=G['coste'](x['no']), y=1 - x['y'], tour=x['I']['tour']) for x in G['M_'] if x['tipo'] == 'top 20' and x['no']]
    X = [(I['camp'][p], r - I['niv'].get(p, 0), I['id']) for I in G['TT'] for (p, per), r in I['res'].items() if I['camp'].get(p) is not None and per <= 2]; return L, X, len(G['TT'])
D1, D2 = sys.argv[1:3]; A, _, na = conj(D1); B, X, nb = conj(D2); OR = {x['k'] for x in A if x['m'] is not None and x['m'] >= .3}; S = [x for x in B if x['m'] is not None and x['m'] >= .3]; N = [x for x in S if x['k'] not in OR]
r = lambda L, pen=1: zg([x['y'] / x['c'] / pen - 1 for x in L], [x['g'] for x in L]); f = lambda q: f'{100 * q[1]:+.1f}% n{q[0]} z{q[2]:+.2f}' if q[0] else '—'
print('torneos', na, '→', nb, '· conjunto original', len(OR), '· con memoria larga', len(S), '· de ellas nuevas', len(N)); b = np.array([x[1] for x in X]); a = np.array([x[0] for x in X])
for lo, hi in ((-9, -.3), (-.3, .3), (.3, .6), (.6, 9)): m = (a >= lo) & (a < hi); q = zg(b[m] - b.mean(), [x[2] for x, k in zip(X, m) if k]); print(f'  física: memoria {lo:+}…{hi:+}: {q[1]:+.3f} golpes (n {q[0]}, z {q[2]:+.2f})')
q = r(N); print('\nEXAMEN (solo nuevas):', f(q), '· coste medio', round(np.mean([x['c'] for x in N]), 3), '· gana', round(np.mean([x['y'] for x in N]), 3), '· torneos', len({x['g'] for x in N}), '→', 'APRUEBA' if q[0] >= 100 and q[1] > 0 and q[2] >= 2.4 else 'NO APRUEBA')
print('Conjunto completo con memoria larga:', f(r(S)), '· precio 3 % peor', f(r(S, 1.03)), '· No a todos', f(r(B))); print('Original que sigue en la regla:', f(r([x for x in S if x['k'] in OR])), '· original que sale', f(r([x for x in A if x['k'] in OR and x['k'] not in {z['k'] for z in S}])))
print('Informativo:', 'precio 3 % peor en nuevas', f(r(N, 1.03)), '· PGA', f(r([x for x in N if x['tour'] == 'pga'])), '· DPWT', f(r([x for x in N if x['tour'] != 'pga']))); ms = sorted({x['d'][:7] for x in S}); print('por mes (todas):', ' '.join(f"{m} {f(r([x for x in S if x['d'][:7] == m]))};" for m in ms))
random.seed(1); C = [x for x in B if x['m'] is not None]; K = collections.defaultdict(list); [K[(x['g'], int(x['c'] * 5))].append(x['y'] / x['c'] - 1) for x in C]
for n, L in (('nuevas', N), ('todas', S)): real = np.mean([x['y'] / x['c'] - 1 for x in L]); print('azar mismo torneo y precio parecido,', n, 'p =', np.mean([np.mean([random.choice(K[(x['g'], int(x['c'] * 5))]) for x in L]) >= real for _ in range(2000)]))
