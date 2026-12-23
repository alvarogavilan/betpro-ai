"""Validación de las familias que sobresalen en la búsqueda masiva: fútbol en directo «no habrá más goles» (Menos, marcador exacto Sí).
¿Aguanta la entrada 2-3 min después (tarde), los dos lados a la vez y por minuto? Uso: validar.py <dir_datos>"""
import sys, os, glob, numpy as np, polars as pl
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
D = sys.argv[1]; M = mercados(D).filter(pl.col('dep') == 'futbol'); MT = ['totals', 'soccer_exact_score', 'first_half_totals', 'both_teams_to_score', 'moneyline']; M = M.filter(pl.col('mt').is_in(MT))
F = pl.concat([pl.scan_parquet(f).filter((pl.col('cp') > 0) & (pl.col('age') < 21600) & pl.col('lp').is_between(.02, .98)).join(M.lazy().select('mid'), on='mid', how='semi').select('mid', 'cp', 'run', *'lp age p10 p60 e0 d0 v0 u0 l0 e1 d1 v1 u1 l1 utot'.split()).collect() for f in sorted(glob.glob(f'{D}/foto_*.parquet'))]).join(M.select('mid', 'kid', 'mt', 'l', 'L0', 'L1', 'r0', 'gi'), on='mid')
F = F.with_columns(nf=pl.len().over('kid', 'cp', 'mt'))
A = pl.concat([F.select('mid', 'kid', 'mt', 'cp', 'gi', 'nf', 'l', 'age', lado=pl.col(f'L{s}'), e=pl.col(f'e{s}'), dem=pl.col(f'd{s}'), t=pl.col(f'l{s}'), lp=(pl.col('lp') if s == 0 else 1 - pl.col('lp')), otro=pl.col(f'e{1-s}'), pago=(pl.col('r0') if s == 0 else 1 - pl.col('r0'))) for s in (0, 1)])
co = lambda c: pl.col(c) + .01 + .05 * pl.col(c) * (1 - pl.col(c)); A = A.with_columns(ret=pl.col('pago') / co('e') - 1, rt=pl.col('pago') / co('t') - 1)
q1, q2 = 1786838400, 1792281600   # inicio de ELEGIR y CIEGO del fútbol en la búsqueda


def fila(n, x, c='ret'):
    x = x.filter(pl.col(c).is_not_null()); s = [est(y[c].to_numpy(), y['kid'].to_numpy()) for y in (x, x.filter(pl.col('gi') < q1), x.filter((pl.col('gi') >= q1) & (pl.col('gi') < q2)), x.filter(pl.col('gi') >= q2))]
    print(f'    {n:42s} ' + ' | '.join(f'n {a[0]:5d} ROI {100*a[2]:+5.1f} z {a[3]:+.1f}' for a in s))


print(' ' * 47 + 'TODO | ENTRENO | ELEGIR | CIEGO')
for mt, la, op in (('totals', 'menos', 'mas'), ('soccer_exact_score', 'si', 'no'), ('first_half_totals', 'menos', 'mas')):
    cps = (110, 180) if mt != 'first_half_totals' else (10, 50); X = A.filter((pl.col('mt') == mt) & pl.col('cp').is_between(*cps)); Y = X.filter((pl.col('lado') == la) & pl.col('e').is_between(.35, .95, closed='left'))
    print(f'\n{mt} {la} {cps}'); fila('todas, primera operación', Y); fila('nf=1 (única línea viva)', Y.filter(pl.col('nf') == 1)); fila('  ídem, precio 2-3 min después', Y.filter(pl.col('nf') == 1), 'rt')
    Yt = X.filter((pl.col('lado') == la) & pl.col('t').is_between(.35, .95, closed='left')); fila('ELEGIDA por el precio tardío (todas)', Yt, 'rt'); fila('ELEGIDA por el precio tardío, nf=1', Yt.filter(pl.col('nf') == 1), 'rt')
    fila('precio de estado (lp) en 0,35-0,95, cualquiera', X.filter((pl.col('lado') == la) & pl.col('lp').is_between(.35, .95)))
    fila('  ídem, con operaciones en LOS DOS lados', X.filter((pl.col('lado') == la) & pl.col('lp').is_between(.35, .95) & pl.col('otro').is_not_null())); fila(f'lado contrario ({op}) 0,05-0,65', X.filter((pl.col('lado') == op) & pl.col('e').is_between(.05, .65)))
    fila('salto: 1.ª operación ≥3 pts mejor que el estado', Y.filter(pl.col('e') <= pl.col('lp') - .03)); fila('1.ª operación ≥3 pts peor que el estado', Y.filter(pl.col('e') >= pl.col('lp') + .03)); fila('sin salto', Y.filter((pl.col('e') - pl.col('lp')).abs() < .03))
    for c in sorted(Y['cp'].unique().to_list()): fila(f"  +{c}' (nf=1)", Y.filter((pl.col('cp') == c) & (pl.col('nf') == 1)))
