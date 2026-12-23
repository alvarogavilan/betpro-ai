"""Efecto físico (sin precio) de viento, lluvia, frío, árbitro y derbi/igualdad en córners, tarjetas y goles de la 1.ª parte frente a lo esperado, y prueba
con precio real de Polymarket donde hay (córners y 1.ª parte con viento/lluvia)."""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import *
D, W, FD = sys.argv[1:4]; pd.set_option('display.width', 200)
w = pd.read_csv(W, low_memory=False, usecols=['div', 'tipo', 'local', 'visit', 'gl', 'gv', 'HTHG', 'HTAG', 'HC', 'AC', 'AvgCH', 'AvgCA', 'BbAvH', 'BbAvA', 'AvgH', 'AvgA', 'PC>2.5', 'PC<2.5', 'AvgC>2.5', 'AvgC<2.5', 'BbAv>2.5', 'BbAv<2.5', 'fecha', 'viento', 'racha', 'lluvia', 'temp']); w = w[w.tipo == 'europa']; w['fecha'] = pd.to_datetime(w.fecha)
f = pd.read_parquet(FD, columns=['Div', 'Date', 'HomeTeam', 'AwayTeam', 'HY', 'AY', 'HR', 'AR', 'HF', 'AF', 'Referee']); f['Date'] = pd.to_datetime(f.Date)
for c in w.columns.difference(['div', 'tipo', 'local', 'visit', 'fecha']): w[c] = pd.to_numeric(w[c], errors='coerce')
w = w.merge(f, left_on=['div', 'fecha', 'local', 'visit'], right_on=['Div', 'Date', 'HomeTeam', 'AwayTeam'], how='left').sort_values('fecha').reset_index(drop=True)
for c in ('HY', 'AY', 'HR', 'AR'): w[c] = pd.to_numeric(w[c], errors='coerce')
w['corn'] = w.HC + w.AC; w['tarj'] = w.HY + w.AY + w.HR + w.AR; w['g1'] = w.HTHG + w.HTAG; w['g2'] = w.gl + w.gv - w.g1
w['temp_'] = w.fecha.dt.year - (w.fecha.dt.month < 7); w['fav'] = (1 / w.AvgCH.fillna(w.AvgH).fillna(w.BbAvH) - 1 / w.AvgCA.fillna(w.AvgA).fillna(w.BbAvA)).abs()
for c in ('corn', 'tarj', 'g1', 'g2'): 
    w['r_' + c] = w[c] - w.groupby(['div', 'temp_'])[c].transform('mean'); k = pd.cut(w.fav, 8); w['r_' + c] -= w.groupby(k, observed=True)['r_' + c].transform('mean')
w['ref_n'] = w.groupby(['div', 'Referee']).cumcount(); w['ref_t'] = w.groupby(['div', 'Referee']).r_tarj.transform(lambda s: s.shift().ewm(alpha=.05).mean())
S = {'viento>=25': w.viento >= 25, 'viento>=30': w.viento >= 30, 'viento>=40': w.viento >= 40, 'lluvia>=2': w.lluvia >= 2, 'lluvia>=5': w.lluvia >= 5, 'frío<=0': w.temp <= 0, 'calor>=28': w.temp >= 28, 'igualado': w.fav < .05, 'fav fuerte': w.fav > .5, 'árbitro tarjetero (20 %)': (w.ref_n >= 20) & (w.ref_t > w.ref_t[w.ref_n >= 20].quantile(.8)), 'árbitro blando (20 %)': (w.ref_n >= 20) & (w.ref_t < w.ref_t[w.ref_n >= 20].quantile(.2)), 'mayo': w.fecha.dt.month == 5}
for n, c in S.items():
    print(f'{n:26}', ' | '.join(f"{v} {w['r_' + v][c].mean():+.3f} z {w['r_' + v][c].mean() / (w['r_' + v][c].std() / w['r_' + v][c].notna().sum() ** .5):+.1f} n {w['r_' + v][c].notna().sum()}" for v in ('corn', 'tarj', 'g1', 'g2')))
y = pd.read_pickle(D + '/F3.pkl'); d = f.copy(); fd = pd.read_parquet(FD, columns=['Date', 'HomeTeam', 'AwayTeam']); print('último tiempo', w.fecha.max().date(), 'viento 2026 en', w.viento[w.fecha >= '2026-02-01'].notna().sum())
