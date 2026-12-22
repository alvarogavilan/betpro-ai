"""Tenis a fondo · retiradas (Sackmann, CC BY-NC-SA 4.0; solo investigación): tasa por nivel/superficie, persistencia por jugador y cuánto vale la norma de cada casa.
Uso: python3 -I retiradas.py <repo> <est.pkl> <salida.txt>"""
import sys, os, re, pickle
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
B = sys.argv[1] + '/biblioteca_datos/tenis/'; LOG = open(sys.argv[3], 'w')
def P(*a): s = ' '.join(map(str, a)); print(s); LOG.write(s + '\n')
X = []
for f, n in (('sackmann_atp_principal_1991_2026', 'ATP'), ('sackmann_atp_qual_challenger_2000_2026', 'Challenger/clasif.'), ('sackmann_wta_principal_1991_2026', 'WTA'), ('sackmann_wta_qual_itf_2010_2026', 'WTA clasif./ITF')):
    d = pd.read_parquet(f'{B}{f}.parquet', columns=['tourney_date', 'surface', 'score', 'winner_name', 'loser_name', 'winner_rank', 'loser_rank']); d['f'] = pd.to_datetime(d.tourney_date, errors='coerce'); d = d[d.f >= '2015-01-01']; d['n'] = n; X.append(d)
d = pd.concat(X); s = d.score.astype(str); d['wo'] = s.str.contains('W/O|Walkover', regex=True).fillna(True).astype(bool); d = d[~d.wo]; d['ret'] = d.score.astype(str).str.contains('RET|Def', regex=True).fillna(False).astype(bool)
def un_set(x):
    m = re.search(r'(\d+)-(\d+)', str(x)); return bool(m) and (max(int(m[1]), int(m[2])) >= 6 and abs(int(m[1]) - int(m[2])) >= 2 or 7 in (int(m[1]), int(m[2])))
d['antes1'] = d.ret & ~d.score.astype(str).map(un_set).astype(bool)
P('tasa de retirada (partidos empezados, 2015-2026) y parte que ocurre antes de acabar el 1.er set')
g = d.groupby(['n', 'surface']).agg(n=('ret', 'size'), ret=('ret', 'mean'), antes1=('antes1', 'mean')); P((g[g.n > 2000] * [1, 100, 100]).round(2).to_string())
P('por año', (100 * d.groupby(d.f.dt.year).ret.mean()).round(2).to_dict())
P('por mes', (100 * d.groupby(d.f.dt.month).ret.mean()).round(2).to_dict())
d['fav_ret'] = d.ret & (d.loser_rank < d.winner_rank); P('de las retiradas, se retira el mejor clasificado:', round(100 * d[d.ret].fav_ret.mean(), 1), '%')
a = d[d.f < '2022-01-01']; b = d[d.f >= '2022-01-01']
def tasa(x): t = pd.concat([pd.DataFrame(dict(j=x.loser_name, r=x.ret.astype(int))), pd.DataFrame(dict(j=x.winner_name, r=0))]).groupby('j').r.agg(['sum', 'size']); return t[t['size'] >= 80]
m = tasa(a).join(tasa(b), lsuffix='a', rsuffix='b', how='inner'); ra, rb = m.suma / m.sizea, m.sumb / m.sizeb
P(f'persistencia por jugador (≤2021 → ≥2022, {len(m)} jugadores con ≥80 partidos en cada tramo): correlación {np.corrcoef(ra, rb)[0, 1]:.2f}; tasa media {100 * rb.mean():.2f} %')
q = pd.qcut(ra.rank(method='first'), 5, labels=False); P('quintiles por tasa pasada → tasa futura %:', {int(k): round(100 * v, 2) for k, v in (m.sumb.groupby(q).sum() / m.sizeb.groupby(q).sum()).items()})
R = pickle.load(open(sys.argv[2], 'rb')); t = [e for e in R if not e['dobles'] and not e['junior']]; P('Polymarket: individuales', len(t), 'nulos 0,50/0,50', sum(e['nulo'] for e in t), f'({100 * np.mean([e["nulo"] for e in t]):.1f} %)')
P('máximo valor de la norma: si la casa ANULA cuando no se completa el 1.er set, quien apuesta contra el retirado pierde ese acierto; con ~0,8 % de casos y margen de casa ≥5 %, la diferencia de norma no paga el margen')
