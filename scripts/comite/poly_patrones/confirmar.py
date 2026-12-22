"""1) Confirmación de los 5 patrones «vigila» con los eventos que NO se usaron para elegirlos (fuera de r7). Una apuesta por mercado."""
import sys, glob, math, numpy as np, polars as pl, time, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
D = sys.argv[1]; M = mercados(D)
RG = {'A NBA hándicap fav directo': (pl.col('dep0') == 'nba') & (pl.col('mt') == 'spreads'), 'B Fútbol «No empate» previo': pl.col('dep').str.starts_with('futbol') & (pl.col('mt') == 'moneyline'),
      'C «No empate al descanso» previo': pl.col('mt') == 'soccer_halftime_result', 'D Tenis Menos juegos directo': pl.col('mt') == 'tennis_match_totals', 'E Esports ganador fav directo': (pl.col('dep0') == 'esports') & (pl.col('mt') == 'moneyline')}
LADO = {'A': None, 'B': ['empate_no'], 'C': ['empate_no'], 'D': ['menos'], 'E': None}
VIVO = {'A': 1, 'B': 0, 'C': 0, 'D': 1, 'E': 1}
CORTE = 1797465600   # 17/12/2026 00:00 UTC
allm = M.filter(pl.any_horizontal(*RG.values())).select('mid')
F = pl.concat([pl.scan_parquet(f).join(allm.lazy(), on='mid', how='semi').collect() for f in sorted(glob.glob(f'{D}/foto_*.parquet'))])
B = largas(F, M.join(allm, on='mid', how='semi')); del F
print('filas', B.shape)


def linea(nom, x):
    if x.height < 5: print(f'    {nom:46s} n {x.height}'); return
    k = x['kid'].to_numpy(); r = x['ret'].to_numpy().astype(float)
    n, G, m, z = est(r, k)
    r0 = (x['pago'] / x['e'] - 1).to_numpy().astype(float); rl = x.filter(pl.col('tarde').is_not_null()); rt = (rl['pago'] / (rl['tarde'] + 0.01 + 0.05 * rl['tarde'] * (1 - rl['tarde'])) - 1).to_numpy().astype(float)
    rv = (x['pago'] / (x['vw'] + 0.01 + 0.05 * x['vw'] * (1 - x['vw'])) - 1).to_numpy().astype(float)
    print(f'    {nom:46s} n {n:6d} partidos {G:6d} precio {x["e"].mean():.3f} acierto {x["pago"].mean():.3f} ROI {100*m:+6.2f} % z {z:+5.2f} | sin coste {100*r0.mean():+6.2f} % (z {est(r0,k)[3]:+.2f}) · 100 $ {100*rv.mean():+6.2f} · +2 min {100*rt.mean():+6.2f}')


for nom, cond in RG.items():
    c = nom[0]; X = B.join(M.filter(cond).select('mid'), on='mid', how='semi').filter((pl.col('e') >= 0.6) & (pl.col('e') < 0.8))
    if LADO[c]: X = X.filter(pl.col('lado').is_in(LADO[c]))
    X = X.filter((pl.col('cp') > 0) if VIVO[c] else (pl.col('cp') < 0)).sort('mid', 'cp')
    print('\n' + nom)
    fotos = [('primera foto que cumple', X.unique(['mid'], keep='first', maintain_order=True))] if VIVO[c] else [(f'foto {h} min', X.filter(pl.col('cp') == h)) for h in (-10, -60, -360, -1440)] + [('primera que cumple', X.unique(['mid'], keep='first', maintain_order=True))]
    for f, x in fotos:
        print('  ', f)
        linea('r7 (los que lo eligieron)', x.filter(pl.col('run') == 7))
        linea('CONFIRMACIÓN (fuera de r7)', x.filter(pl.col('run') != 7))
        linea('  posteriores al 17/12', x.filter(pl.col('gi') >= CORTE))
        if f.startswith('primera') or '-10' in f:
            y = x.filter(pl.col('run') != 7)
            for a, b in ((0, 1767225600), (1767225600, 1782864000), (1782864000, 9e9)): linea(f'  {time.strftime("%m/%Y", time.gmtime(a)) if a else "inicio"} → {time.strftime("%m/%Y", time.gmtime(b)) if b < 9e9 else "hoy"}', y.filter((pl.col('gi') >= a) & (pl.col('gi') < b)))
            linea('  una por partido (mercado con más dinero previo)', y.sort('utot', descending=True).unique('kid', keep='first', maintain_order=True))
            if c == 'A':
                linea('  solo NBA (sin WNBA)', y.filter(pl.col('dep') == 'nba')); linea('  favorito de verdad (línea negativa)', y.filter(pl.col('lado') == 'hcap-')); linea('  lado con puntos (+)', y.filter(pl.col('lado') == 'hcap+'))
            if c in 'BE':
                for s_, n_ in y['serie'].value_counts(sort=True).head(6).rows(): linea(f'  liga {s_}', y.filter(pl.col('serie') == s_))
    if VIVO[c]:
        y = X.filter(pl.col('run') != 7); linea('todas las fotos fuera de r7 (sin repetir no)', y)
# flujo completo: lo que ganaron TODAS las compras de tomador en esa zona (peso = dinero), fuera de r7
print('\nTODAS las compras de tomador (ponderado por dinero, comisión del catálogo; agrupado por partido):')
FL = pl.concat([pl.scan_parquet(f).join(allm.lazy(), on='mid', how='semi').filter(pl.col('pb').is_in([12, 13, 14, 15])).collect() for f in sorted(glob.glob(f'{D}/flujo_*.parquet'))])
FL = FL.join(M.select('mid', 'kid', 'dep', 'dep0', 'mt', 'L0', 'L1', 'r0', 'r1', 'fee', 'gi'), on='mid').with_columns(lado=pl.when(pl.col('lado') == 0).then('L0').otherwise('L1'), pago=pl.when(pl.col('lado') == 0).then('r0').otherwise('r1'))
for nom, cond in RG.items():
    c = nom[0]; X = FL.join(M.filter(cond).select('mid'), on='mid', how='semi').filter((pl.col('fase') >= 4) if VIVO[c] else (pl.col('fase') < 4))
    if LADO[c]: X = X.filter(pl.col('lado').is_in(LADO[c]))
    for et, y in (('r7', X.filter(pl.col('run') == 7)), ('fuera de r7', X.filter(pl.col('run') != 7))):
        p = (y['usd'] / y['acc']).to_numpy(); pnl = (y['acc'] * y['pago'] - y['usd'] - y['acc'] * y['fee'] * p * (1 - p)).to_numpy().astype(float); u = y['usd'].to_numpy().astype(float)
        roi = pnl.sum() / u.sum(); _, inv = np.unique(y['kid'].to_numpy(), return_inverse=True); a = np.bincount(inv, pnl - roi * u)
        print(f'  {nom:36s} {et:12s} compras {int(y["n"].sum()):8d} partidos {len(a):6d} dinero {u.sum()/1e6:8.1f} M$ ROI {100*roi:+6.2f} % z {pnl.sum()/math.sqrt((a**2).sum()):+5.2f}')
