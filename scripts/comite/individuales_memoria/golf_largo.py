"""Enmienda 3: debutantes en el campo y memoria larga en corte, top 20, top 10 y duelos. Uso: python3 -I golf_largo.py <dir con hist 2013-26>"""
import os, sys, io, contextlib, collections
AQ = os.path.dirname(os.path.abspath(__file__)); src = open(os.path.join(AQ, 'golf_memoria.py')).read().split("for tipo in ('corte'")[0]
with contextlib.redirect_stdout(io.StringIO()): exec(compile(src, os.path.join(AQ, 'golf_memoria.py'), 'exec'))
from base import Estudio, cortes, zg
import numpy as np
NC = collections.defaultdict(int); NJ = collections.defaultdict(int); ED = collections.defaultdict(int)
for I in TT:   # nº de rondas en el campo, en la base y ediciones, antes del torneo
    I['nc'] = {p: NC[(I['cid'], p)] for p in I['niv']}; I['nj'] = {p: NJ[p] for p in I['niv']}; I['ned'] = ED[I['cid']]
    for (p, per) in I['res']: NC[(I['cid'], p)] += 1; NJ[p] += 1
    ED[I['cid']] += 1
deb = lambda I, p: I['ned'] >= 3 and I['nc'].get(p) == 0 and I['nj'].get(p, 0) >= 40
X = [(r - I['niv'].get(p, 0), deb(I, p), I['id']) for I in TT if I['ned'] >= 3 for (p, per), r in I['res'].items() if per <= 2 and I['nj'].get(p, 0) >= 40]; m0 = np.mean([x[0] for x in X])
for k, n in ((True, 'debutante'), (False, 'ya jugó allí')): q = zg([x[0] - m0 for x in X if x[1] == k], [x[2] for x in X if x[1] == k]); print(f'física, {n}: {q[1]:+.3f} golpes (n {q[0]}, z {q[2]:+.2f})')
for tipo in ('corte', 'top 20', 'top 10'):
    L = [x for x in M_ if x['tipo'] == tipo]; E = Estudio('Golf ' + tipo + ' (memoria larga)', cortes([x['d'] for x in L])); g = lambda x: x['I']['camp'].get(x['p'])
    E.add('G8 debutante', 'debutante → No', [bet(x, False) for x in L if deb(x['I'], x['p'])]); E.add('G9 memoria larga buena', '≤−0,3 → Sí', [bet(x, True) for x in L if g(x) is not None and g(x) <= -.3 and x['I']['nc'][x['p']] >= 8])
    if tipo != 'top 20': E.add('G10 memoria larga mala', '≥+0,3 → No', [bet(x, False) for x in L if g(x) is not None and g(x) >= .3])
    E.cerrar()
E = Estudio('Golf duelos (memoria larga)', cortes([x['d'] for x in DU]))
def du(sel): return [(x['d'], x['g'], coste(l['pr']) if l['pr'] else None, l['y'], l['p']) for x in DU for l in sel(x)]
def g8(x): d = [deb(x['I'], l['p']) for l in x['L']]; v = [x['I']['nc'].get(l['p'], 0) >= 8 for l in x['L']]; return [l for l, z in zip(x['L'], v) if z] if any(d) and any(v) else []
def g9(x, n=8, sg=1):
    v = [x['I']['camp'].get(l['p']) for l in x['L']]
    if None in v: return []
    i = min(range(len(v)), key=lambda k: v[k] * sg); o = [v[k] for k in range(len(v)) if k != i]
    return [x['L'][i]] if x['I']['nc'][x['L'][i]['p']] >= n and v[i] <= -.3 and min(o) - v[i] >= .3 else []
def g10(x):
    v = [x['I']['camp'].get(l['p']) for l in x['L']]
    if None in v or len(v) != 2: return []
    i = int(v[1] > v[0]); return [x['L'][1 - i]] if v[i] >= .3 and v[i] - v[1 - i] >= .3 else []
E.add('G8 debutante', 'a favor del que tiene ≥8 rondas allí', du(g8)); E.add('G9 memoria larga buena', 'mejor por ≥0,3', du(g9)); E.add('G10 memoria larga mala', 'rival con mala memoria', du(g10)); E.cerrar()
