"""Robustez de «mala memoria en este campo → No al top 20» y comprobación física con los golpes de ESPN 2023-26. Uso: igual que golf_memoria.py"""
import os, sys, random, io, contextlib, collections
AQ = os.path.dirname(os.path.abspath(__file__)); src = open(os.path.join(AQ, 'golf_memoria.py')).read().split("for tipo in ('corte'")[0]
with contextlib.redirect_stdout(io.StringIO()): exec(compile(src, os.path.join(AQ, 'golf_memoria.py'), 'exec'))
import numpy as np
from base import zg
# física: residuo ajustado (golpes − media − nivel) según la memoria de campo previa
X = [(I['camp'][p], r - I['niv'].get(p, 0), I['id'], I['tour']) for I in TT for (p, per), r in I['res'].items() if I['camp'].get(p) is not None and per <= 2]
print('rondas 1-2 con memoria de campo', len(X)); a = np.array([x[0] for x in X]); b = np.array([x[1] for x in X]); print('correlación', round(np.corrcoef(a, b)[0, 1], 4), 'pendiente', round(np.polyfit(a, b, 1)[0], 3))
for lo, hi in ((-9, -.6), (-.6, -.3), (-.3, 0), (0, .3), (.3, .6), (.6, 9)): m = (a >= lo) & (a < hi); n, u, z = zg(b[m] - b.mean(), [x[2] for x, k in zip(X, m) if k]); print(f'  memoria {lo:+}…{hi:+}: {u:+.3f} golpes sobre lo normal (n {n}, z {z:+.2f})')
for tipo in ('top 20', 'top 10', 'corte'):
    L = sorted((x for x in M_ if x['tipo'] == tipo and x['no']), key=lambda x: x['d']); c = cortes([x['d'] for x in M_ if x['tipo'] == tipo]); f = lambda d: 0 if d < c[0] else 1 if d < c[1] else 2
    base_ = [zg([(1 - x['y']) / coste(x['no']) - 1 for x in L if f(x['d']) == k], [x['g'] for x in L if f(x['d']) == k]) for k in (0, 1, 2)]; print(f'\n{tipo} · No a todos: ' + ' | '.join(f'{100 * r[1]:+.1f}% n{r[0]} z{r[2]:+.2f}' for r in base_))
    for u in ((.2, .3, .4, .5) if tipo == 'top 20' else ()):
        S = [x for x in L if x['I']['camp'].get(x['p']) is not None and x['I']['camp'][x['p']] >= u]
        for pen, n in ((1, ''), (1.03, ' · precio 3 % peor')):
            R = [zg([(1 - x['y']) / coste(x['no']) / pen - 1 for x in S if k is None or f(x['d']) == k], [x['g'] for x in S if k is None or f(x['d']) == k]) for k in (0, 1, 2, None)]; print(f'  ≥{u}{n}: ' + ' | '.join(f'{100 * r[1]:+.1f}% n{r[0]} z{r[2]:+.2f}' for r in R), '· coste medio', round(np.mean([coste(x['no']) for x in S]), 3), 'torneos', len({x['g'] for x in S}))
        if u == .3:
            real = zg([(1 - x['y']) / coste(x['no']) - 1 for x in S], [x['g'] for x in S])[1]; random.seed(1); C_ = [x for x in L if x['I']['camp'].get(x['p']) is not None]; g = 0; B = 2000   # al azar entre jugadores del mismo mercado, igualando precio (decenas de coste)
            K = collections.defaultdict(list); [K[(x['g'], int(coste(x['no']) * 5))].append((1 - x['y']) / coste(x['no']) - 1) for x in C_]; q = [(x['g'], int(coste(x['no']) * 5)) for x in S]
            for _ in range(B): g += np.mean([random.choice(K[k]) for k in q]) >= real
            print('  azar con el mismo torneo y precio parecido: p =', round(g / B, 4), '· meses en positivo:', {m: f"{100 * np.mean([(1 - x['y']) / coste(x['no']) - 1 for x in S if x['d'][:7] == m]):+.0f}% ({sum(x['d'][:7] == m for x in S)})" for m in sorted({x['d'][:7] for x in S})})
