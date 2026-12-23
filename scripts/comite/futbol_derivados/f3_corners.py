"""Familia 3: córners. Modelo propio con football-data (ritmos previos a favor/en contra de cada equipo, liga, cuota previa del favorito y de
goles) → prob. de Más/Menos k córners (binomial negativa) frente al precio real de Polymarket. Solo datos anteriores a cada partido."""
import sys, os, re, unicodedata, difflib, numpy as np, pandas as pd
from math import lgamma
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import *
pd.set_option('display.width', 200)
D = sys.argv[1]
d = pd.read_parquet(sys.argv[2], columns=['Div', 'Date', 'HomeTeam', 'AwayTeam', 'HC', 'AC', 'AvgH', 'AvgD', 'AvgA', 'BbAvH', 'BbAvD', 'BbAvA', 'Avg>2.5', 'Avg<2.5', 'BbAv>2.5', 'BbAv<2.5'])
d['Date'] = pd.to_datetime(d.Date); d = d[d.Date >= '2010-07-01'].copy()
for c in d.columns[4:]: d[c] = pd.to_numeric(d[c], errors='coerce')
for a in ('H', 'D', 'A', '>2.5', '<2.5'): d['Avg' + a] = d['Avg' + a].fillna(d['BbAv' + a])
d = d[d[['HC', 'AC', 'AvgH', 'AvgA', 'Avg>2.5']].notna().all(axis=1)].sort_values('Date').reset_index(drop=True)
s = 1 / d.AvgH + 1 / d.AvgD + 1 / d.AvgA; d['sup'] = (1 / d.AvgH - 1 / d.AvgA) / s; d['go'] = (1 / d['Avg>2.5']) / (1 / d['Avg>2.5'] + 1 / d['Avg<2.5']) - .5
A, S, LG = .06, {}, {}; F = []
for r in d.itertuples(index=False):
    lm = LG.get(r.Div, (5.6, 4.6)); h = S.get(r.HomeTeam, (0, 0, 0)); a = S.get(r.AwayTeam, (0, 0, 0))   # (a favor, en contra) frente a la media, n
    F.append((lm[0], lm[1], h[0], h[1], a[0], a[1], min(h[2], a[2])))
    dh, da = r.HC - lm[0], r.AC - lm[1]
    S[r.HomeTeam] = (h[0] + A * (dh - h[0]), h[1] + A * (da - h[1]), h[2] + 1); S[r.AwayTeam] = (a[0] + A * (da - a[0]), a[1] + A * (dh - a[1]), a[2] + 1)
    LG[r.Div] = (lm[0] + .01 * dh, lm[1] + .01 * da)
d[['lh', 'la', 'hf', 'hc', 'af', 'ac', 'n']] = F
d['tc'] = d.HC + d.AC; X = np.column_stack([np.ones(len(d)), d.lh + d['la'], d.hf + d.ac, d.af + d.hc, d['sup'], d['sup'].abs(), d['sup'] ** 2, d.go]); tr = ((d.Date < '2026-07-01') & (d.n >= 15) & (d.Date > '2012-07-01')).values
b = np.linalg.lstsq(X[tr], d.tc[tr], rcond=None)[0]; d['mu'] = X @ b; res = d.tc - d.mu
print('coef', b.round(3), 'r fuera de muestra 2026-27', np.corrcoef(d.mu[~tr & (d.Date >= '2026-07-01')], d.tc[~tr & (d.Date >= '2026-07-01')])[0, 1].round(3), 'media', d.mu[d.Date >= '2026-07-01'].mean().round(2), d.tc[d.Date >= '2026-07-01'].mean().round(2))
vr = (res[tr] ** 2).mean() / d.mu[tr].mean(); print('var/media', round(vr, 3))
def menos(mu, L):      # binomial negativa con varianza vr·mu
    r_ = mu / (vr - 1); p = 1 / vr; t = np.zeros(len(mu))
    lg = np.vectorize(lgamma)
    for k in range(0, 14): t += np.where(k < L, np.exp(lg(k + r_) - lgamma(k + 1) - lg(r_) + r_ * np.log(p) + k * np.log(1 - p)), 0)
    return t
x = cargar(D); x = x[(x.mt == 'total_corners') & ~x.nulo & (x.linea > 1)].copy()
MAPA = {'premier-league-2025': 'E0', 'la-liga-2025': 'SP1', 'serie-a-2025': 'I1', 'bundesliga-2025': 'D1', 'ligue-1-2025': 'F1', 'efl-championship': 'E1', 'la-liga-2': 'SP2', 'ere-2025': 'N1', 'primeira-liga': 'P1', 'bundesliga-2': 'D2', 'soccer-el1': 'E2', 'bel1-games': 'B1', 'tur-2025': 'T1', 'soccer-el2': 'E3', 'soccer-enl': 'EC', 'ligue-2': 'F2', 'scottish-premiership': 'SC0', 'serie-b': 'I2'}
def n(s): s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower(); return re.sub(r'\b(fc|cf|afc|sc|ac|as|ss|ssc|rc|rcd|ud|cd|sv|vfb|vfl|tsg|1\.|calcio|club|de|real|bsc|1899|04|05|09|1907)\b', ' ', s).strip() or s.lower()
E = x.drop_duplicates('par')[['par', 'base', 'serie', 'gi']]; E = E[E.serie.isin(MAPA)]; G = d[d.Date >= '2026-02-01']; M = []
for e in E.itertuples(index=False):
    f = pd.Timestamp(e.gi, unit='s').normalize(); c = G[(G.Div == MAPA[e.serie]) & ((G.Date - f).abs() <= pd.Timedelta(days=1))]
    if ' vs' not in e.base or not len(c): continue
    a, v = [n(q) for q in re.split(r' vs\.? ', e.base)[:2]]
    sc = [min(difflib.SequenceMatcher(None, a, n(h)).ratio() + .4 * (n(h)[:4] in a), 1) + min(difflib.SequenceMatcher(None, v, n(w)).ratio() + .4 * (n(w)[:4] in v), 1) for h, w in zip(c.HomeTeam, c.AwayTeam)]
    j = int(np.argmax(sc)); M.append((e.par, sc[j], e.base, c.HomeTeam.iloc[j] + ' - ' + c.AwayTeam.iloc[j], c.index[j]))
M = pd.DataFrame(M, columns='par sc a b i'.split()); print('partidos en ligas con datos', len(E), 'cruzados', (M.sc > 1.1).sum()); print(M.sort_values('sc').head(8)[['sc', 'a', 'b']].to_string())
M = M[M.sc > 1.1]; y = x.merge(M[['par', 'i']], on='par').merge(d[['mu', 'tc', 'sup', 'n']], left_on='i', right_index=True, suffixes=('', '_fd'))
y['real'] = np.where(y.l == 0, y.tc > y.linea, y.tc < y.linea); print('resolución = football-data', (y.real == (y.gana > .5)).mean().round(4))
u = menos(y.mu.values, y.linea.values); y['pm'] = np.where(y.l == 0, 1 - u, u); y['e'] = y.pm - y.coste; y.to_pickle(D + '/F3.pkl')
z = y[y.f != 'C']; print('Brier mercado', ((z.p - z.gana) ** 2).mean().round(4), 'modelo', ((z.pm - z.gana) ** 2).mean().round(4), 'media p', z.p.mean().round(3), 'mod', z.pm.mean().round(3), 'real', z.gana.mean().round(3))
R = []
for l_, ln in ((0, 'Más'), (1, 'Menos'), (9, 'ambos')):
    for v in (0, 1, 2):
        for t in (0, .02, .04, .06, .1):
            w = y[((y.l == l_) | (l_ == 9)) & ((y.v == v) | (v == 2)) & (y.e > t)]
            if len(w): R.append(dict(fam='modelo', lado=ln, v=v, u=t, **medir(w)))
# estructura sin modelo propio, todas las ligas: favorito fuerte y liga menor
mo = cargar(D); mo = mo[(mo.mt == 'moneyline') & (mo.l == 0)]; mo = mo[~mo.q.astype(str).str.contains('draw', case=False)]; fav = mo.sort_values('d').drop_duplicates('m').groupby('par').p.max()
x['fav'] = x.par.map(fav); TOP = {'premier-league-2025', 'la-liga-2025', 'serie-a-2025', 'bundesliga-2025', 'ligue-1-2025', 'ucl-2025', 'uel-2025'}
for l_, ln in ((0, 'Más'), (1, 'Menos')):
    for nom, c in (('fav>=0,65', x.fav >= .65), ('fav>=0,75', x.fav >= .75), ('igualado<0,42', x.fav < .42), ('5 grandes+UEFA', x.serie.isin(TOP)), ('resto ligas', ~x.serie.isin(TOP))):
        for tn, t in (('todo', x.p > 0), ('0,4-0,6', x.p.between(.4, .6)), ('línea alta >=11,5', x.linea >= 11.5), ('línea baja <=8,5', x.linea <= 8.5)):
            w = x[(x.l == l_) & c & t]
            if len(w): R.append(dict(fam=nom, lado=ln, v=tn, u='', **medir(w)))
r = informe(R, 'F3 córners'); r.to_csv(D + '/F3.csv', index=False); print(r[(r.fam == 'modelo') & (r.v == 2)].drop(columns=['nC', 'roiC', 'zC', 'aprueba']).round(3).to_string()); print(r[r.pasa].round(3).to_string())
