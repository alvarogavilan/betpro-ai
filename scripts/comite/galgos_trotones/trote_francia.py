"""Trote francés: rendimiento de 1 € a ganador en el PMU (dividendo real) por metros de handicap y número × hipódromo. Celdas elegidas solo en ENTRENO.
Uso: python3 -I trote_francia.py <dir con parquet>"""
import sys, glob, numpy as np, pandas as pd
D = sys.argv[1]; L = lambda t: pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(f'{D}/{t}-*.parquet'))])
C = L('courses').drop_duplicates('raceKey'); C = C[C.discipline.isin(['ATTELE', 'MONTE'])]; P = L('participants'); P = P[P.raceKey.isin(C.raceKey) & (P.statut == 'PARTANT')].drop_duplicates(['raceKey', 'numPmu'])
R = L('rapports'); R = R[R.typePari == 'SIMPLE_GAGNANT'].copy(); R['numPmu'] = pd.to_numeric(R.combinaison, errors='coerce'); R = R.dropna(subset=['numPmu']).drop_duplicates(['raceKey', 'numPmu']); P = P[P.raceKey.isin(R.raceKey)].merge(R[['raceKey', 'numPmu', 'dividendePourUnEuro']], on=['raceKey', 'numPmu'], how='left')
P['ret'] = P.dividendePourUnEuro.fillna(0) / 100 - 1; P = P.merge(C[['raceKey', 'discipline', 'distance']], on='raceKey'); g = P.groupby('raceKey').handicapDistance; P['rec'] = (P.handicapDistance - g.transform('min')).fillna(0).clip(0, 75); P['hay'] = g.transform('max') > g.transform('min')
P['fecha'] = pd.to_datetime(P.date); c1, c2 = P.fecha.quantile([.5, .75]); P['fase'] = np.select([P.fecha < c1, P.fecha < c2], ['ENTRENO', 'ELEGIR'], 'CIEGO'); print('carreras', P.raceKey.nunique(), 'cortes', c1.date(), c2.date())
def f(n, m):
    print(f'{n:<42}' + ' | '.join(f"{F[:3]} n {len(x)} {x.mean()*100:+.1f}%" for F in ['ENTRENO', 'ELEGIR'] for x in [P.ret[m & (P.fase == F)]]))
f('todos', P.ret.notna())
for r in (0, 25, 50): f(f'con handicap de metros, +{r} m', P.hay & (P.rec == r))
for cl in (['hippodrome', 'numPmu', 'hay'], ['hippodrome', 'rec', 'discipline'], ['hippodrome', 'numPmu', 'distance']):
    a = P[P.fase == 'ENTRENO'].groupby(cl).ret.agg(['size', 'mean']); s = a[(a['size'] >= 150) & (a['mean'] > .1)].index; f(f"{'×'.join(cl)}: {len(s)} celdas", pd.MultiIndex.from_frame(P[cl]).isin(s))
