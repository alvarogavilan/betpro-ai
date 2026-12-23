"""Mejor candidata de la búsqueda: fútbol, «No» al local (= X2) antes del inicio, partidos de 16-20 h UTC, con el local bajando 3-10 c desde la apertura.
Contraste con datos ajenos a la búsqueda: football-data 2019-20 … 2024-25 (hora de inicio y cuotas reales de Bet365). X2 = repartir entre X y 2.
Uso: hora_local.py <dir_datos> <dir_fd>"""
import sys, os, glob, csv, datetime as dt, numpy as np, polars as pl
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
D, FD = sys.argv[1:3]; M = mercados(D).filter((pl.col('dep') == 'futbol') & (pl.col('mt') == 'moneyline') & (pl.col('L1') == 'eq1_no'))
F = pl.concat([pl.scan_parquet(f).filter(pl.col('cp').is_in([-180, -60, -10])).join(M.lazy().select('mid'), on='mid', how='semi').collect() for f in sorted(glob.glob(f'{D}/foto_*.parquet'))])
B = largas(F, M).filter((pl.col('lado') == 'eq1_no') & pl.col('e').is_between(.55, .95)).sort('kid', 'cp', descending=[False, True]).unique('kid', keep='first', maintain_order=True).with_columns(h=pl.from_epoch('gi', time_unit='s').dt.hour() // 4, mv=pl.col('lp') - pl.col('popen'))
print('Polymarket, una por partido (última foto previa), «No» al local a 0,55-0,95')
def l(n, x, ret='ret'): r = x[ret].to_numpy(); s = est(r, np.arange(len(r))); print(f'  {n:44s} n {s[0]:5d} ROI {100*s[2]:+6.2f} % z {s[3]:+.2f}')
for h in range(6):
    x = B.filter(pl.col('h') == h); l(f'inicio {4*h:02d}-{4*h+4:02d} UTC', x) if x.height > 20 else None
x = B.filter(pl.col('h') == 4); l('16-20 UTC y local bajando 3-10 c', x.filter(pl.col('mv').is_between(.03, .10))); l('otras horas y local bajando 3-10 c', B.filter((pl.col('h') != 4) & pl.col('mv').is_between(.03, .10)))
R = []
for f in glob.glob(f'{FD}/*_*.csv'):
    te = f[-8:-4]
    if te not in ('1920', '2021', '2122', '2223', '2324', '2425'): continue
    for r in csv.DictReader(open(f, encoding='utf-8-sig', errors='replace')):
        try:
            t = dt.datetime.strptime(r['Date'] + ' ' + r['Time'], '%d/%m/%Y %H:%M').replace(tzinfo=ZoneInfo('Europe/London')).astimezone(dt.timezone.utc); o0 = 1 / (1 / float(r['B365D']) + 1 / float(r['B365A'])); o1 = 1 / (1 / float(r['B365CD']) + 1 / float(r['B365CA'])); g = float(r['FTR'] != 'H')
            m = lambda a: 1 / float(a[0]) / sum(1 / float(x) for x in a); p0 = 1 - m([r['B365H'], r['B365D'], r['B365A']]); p1 = 1 - m([r['B365CH'], r['B365CD'], r['B365CA']])
        except Exception: continue
        R.append((te, t.hour // 4, p0, p1, g * o1 - 1, g * o0 - 1))
R = pl.DataFrame(R, schema=['te', 'h', 'p0', 'p1', 'rc', 'rt'], orient='row').filter(pl.col('p1').is_between(.55, .95)); print('\nBet365 real (football-data, 22 ligas, 2019-25), X2 a cuota de cierre, X2 entre 55 y 95 %', R.height)
for h in range(2, 6): l(f'inicio {4*h:02d}-{4*h+4:02d} UTC', R.filter(pl.col('h') == h), 'rc')
y = R.filter((pl.col('h') == 4) & (pl.col('p1') - pl.col('p0')).is_between(.03, .10)); l('16-20 UTC y local bajando 3-10 pts, al cierre', y, 'rc'); l('  ídem a la cuota temprana (no cogible: sabe el cierre)', y, 'rt')
