"""Resumen ENTRENO | ELEGIR (el CIEGO se oculta salvo las variantes pasadas como argumento). Uso: resume.py <fichero.parquet> [--ciego 'variante|lado' ...]"""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + '/../nba_fondo')
from comun import zg
R = pd.read_parquet(sys.argv[1]); C = sys.argv[3:]; f = lambda r: f'{r[1]:+6.1f}% n{r[0]:5d} z{r[2]:+5.2f}'; n = pasa = ev = 0; Y2 = 'y2' if 'y2' in R else 'y'
for (v, l), d in R.groupby(['v', 'lado'], sort=True):
    q = [zg(d.y[d.et == e], d.g[d.et == e]) for e in (0, 1, 2)]; w = [zg(d[Y2][d.et == e], d.g[d.et == e]) for e in (0, 1)]; n += 1; e_ = q[0][0] >= 20 and q[1][0] >= 20; ev += e_; p = e_ and q[0][2] > 1 and q[1][2] > 1; pasa += p
    ci = f'CIEGO {f(q[2])}' if f'{v}|{l}' in C else f'ciego oculto n{q[2][0]:4d}'
    print(f'{"PASA " if p else "     "}{v[:58]:58s} {l[:16]:16s} {f(q[0])} | {f(q[1])} | otra: {w[0][1]:+6.1f}% {w[1][1]:+6.1f}% | {ci}')
print(f'variantes {n}, evaluables {ev}, pasan {pasa} (por azar ~{ev * .0252:.1f})')
