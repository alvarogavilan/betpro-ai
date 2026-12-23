"""Descriptivo (a posteriori) de las dos pistas NCAAB que se quedaron cerca: 3.er partido entre los mismos y ≥3.er día seguido en torneo → Menos.
Uso: python3 torneo.py <ncaab.pkl>"""
import sys, os, io, contextlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
_b = io.StringIO()
with contextlib.redirect_stdout(_b): exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ncaab.py')).read())
from motor import est
A = L & tor & (np.maximum(ch, ca) >= 2); B_ = L & (Z.enf.values >= 2)
for n_, x in (('torneo, alguno ≥3.er día seguido', A), ('3.er enfrentamiento', B_), ('3.er enfrentamiento fuera de A', B_ & ~A), ('las dos cosas', A & B_), ('torneo 1.er día de los dos', L & tor & (np.maximum(ch, ca) == 0) & neu)):
    e = est(P['menos'][x]); r = (pts - to)[x]
    print(f'{n_:36s} menos {e[1]:+.1f}% n{e[0]} z{e[2]:+.2f} · puntos−línea {np.nanmean(r):+.2f} (z {np.nanmean(r) / np.nanstd(r) * len(r) ** .5:+.1f}) · % menos {100 * np.mean(r[r != 0] < 0):.1f}')
for y in range(2007, 2026):
    print(y, *(f'{est(P["menos"][x & (T == y)])[1]:+6.0f}% n{int((x & (T == y)).sum()):3d}' for x in (A, B_)))
