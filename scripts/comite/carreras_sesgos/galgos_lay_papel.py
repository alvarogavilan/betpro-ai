"""Registro EN PAPEL (sin dinero) de la regla «Galgos: lay a BSP en las 48 celdas sede×distancia×cajón con A/E<0,85 en
ENTRENO 2020-23» (celdas_galgos_lay.json, congeladas). Fuente: ficheros mensuales públicos de Betfair Data Scientists
(ANZ_Greyhounds_AAAA_MM.csv, sin registro). Cada mes nuevo publicado se liquida con el BSP y la comisión del 5 %.
Uso: python3 -I galgos_lay_papel.py <dir_registro> [primer_mes AAAA-MM]"""
import sys, json, io, urllib.request, datetime as dt
from pathlib import Path
import numpy as np, pandas as pd
AQUI = Path(__file__).parent
REG = Path(sys.argv[1]); REG.mkdir(parents=True, exist_ok=True)
PRIMERO = sys.argv[2] if len(sys.argv) > 2 else '2026-12'
C = json.load(open(AQUI / 'celdas_galgos_lay.json'))
CEL = {(c['sede'], float(c['dist']), int(c['cajon'])) for c in C}
BASE = 'https://raw.githubusercontent.com/betfair-datascientists/betfair-datascientists.github.io/master/docs/data/assets'
y, m = map(int, PRIMERO.split('-')); hoy = dt.date.today()
while (y, m) < (hoy.year, hoy.month):
    mes = f'{y}_{m:02d}'; out = REG / f'galgos_lay_{mes}.csv'
    if not out.exists():
        try:
            with urllib.request.urlopen(f'{BASE}/ANZ_Greyhounds_{mes}.csv', timeout=180) as r: X = pd.read_csv(io.BytesIO(r.read()), low_memory=False)
        except Exception as e:
            print(mes, 'aún no publicado', type(e).__name__); break
        X = X[X.WIN_RESULT.isin(['WINNER', 'LOSER']) & (X.WIN_BSP > 1.0) & X.TAB_NUMBER.between(1, 8)].copy()
        X['gana'] = X.WIN_RESULT.eq('WINNER')
        X = X[X.groupby('WIN_MARKET_ID').gana.transform('sum') == 1]
        X['sede'] = X.STATE_CODE + '|' + X.TRACK; X['dist'] = X.DISTANCE.round(-1).astype(float)
        S = X[[(s, d, int(b)) in CEL for s, d, b in zip(X.sede, X.dist, X.TAB_NUMBER)]].copy()
        S['ret_resp'] = np.where(S.gana, -1.0, 0.95 / (S.WIN_BSP - 1))  # por unidad de responsabilidad
        S[['LOCAL_MEETING_DATE', 'sede', 'RACE_NO', 'dist', 'TAB_NUMBER', 'SELECTION_NAME', 'WIN_BSP', 'gana', 'ret_resp']].to_csv(out, index=False)
        print(mes, len(S), 'lays', f'{S.ret_resp.mean()*100:+.2f}%')
    m += 1
    if m == 13: y, m = y + 1, 1
fs = sorted(REG.glob('galgos_lay_*.csv'))
if fs:
    A = pd.concat([pd.read_csv(f) for f in fs]); r = A.ret_resp
    z = r.mean() / (r.std(ddof=1) / np.sqrt(len(r))) if len(r) > 2 else float('nan')
    txt = (f'Registro en papel desde {PRIMERO}: {len(fs)} meses, {len(A)} lays, ROI sobre responsabilidad {r.mean()*100:+.2f}% (z {z:+.2f}); '
           f'esperado por el estudio ≈ +0,6 %. Pasar a dinero solo con ≥ 12 meses y ROI > 0 con z > 1,65 (y solo en Betfair: Bet365 no permite lay).')
    (REG / 'RESUMEN.txt').write_text(txt + '\n'); print(txt)
