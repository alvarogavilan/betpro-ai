"""Informa, no aprueba: cuánto de la discrepancia modelo−precio es verdad (ENTRENO+ELEGIR), coste de Kalshi, control del cruce y CIEGO solo en calibración (prerregistrada)."""
import numpy as np, pandas as pd, warnings; warnings.filterwarnings('ignore')
from evalua import calib, zd, fee, lados, variantes, ST
X = pd.read_pickle('datos/X.pkl'); calib(X, [2], 'CIEGO')
Y = X[(X.et < 2) & X.y.isin([0, 1]) & X.c.isin(ST) & X.med.between(.1, .9)].copy(); Y['gap'] = Y.q - Y.med
print('\nCOSTE Kalshi: media horquilla', round(100 * (Y.am + Y.an - 1).mean(), 2), '¢; comisión media', round(100 * fee(Y.med).mean(), 2), '¢ → por apuesta', round(100 * ((Y.am + Y.an - 1) / 2 + fee(Y.med)).mean(), 2), '¢')
print('DISCREPANCIA modelo − precio medio y lo que pasó de verdad (puntos porcentuales)')
for e, n in ((0, 'ENTRENO'), (1, 'ELEGIR')):
    d = Y[Y.et == e]
    for a, b in ((-1, -.1), (-.1, -.05), (-.05, -.02), (-.02, .02), (.02, .05), (.05, .1), (.1, 1)): k = d[(d.gap > a) & (d.gap <= b)]; r = zd(k.y - k.med + 1e-9, k.fecha); print(f'  {n} {a:+.2f}..{b:+.2f} n {len(k):6d} jugadores-día {len(k.drop_duplicates(["id", "j"])):5d} modelo {100 * k.gap.mean():+5.1f} real {r[1]:+5.1f} (z {r[2]:+.1f})')
Z = lados(X); V = variantes(Z); print('\nCUOTAS: acierto, cuota media de Kalshi tras comisión y cuota mínima (+3 % de ganancia) con el acierto visto en ENTRENO+ELEGIR')
for fa, n, d in V:
    d = d[d.et < 2]; 
    if len(d) >= 60: 
        r = zd(d.gan, d.fecha); print(f'  {fa} {n:62s} n {len(d):5d} acierto {100 * d.g_.mean():.1f} % pagado {1 / d.co.mean():.2f} ROI {r[1]:+.1f} z {r[2]:+.1f} cuota necesaria = la de Kalshi neta × {1.03 / (1 + r[1] / 100):.3f}')
