"""B. NHL: cuentas pendientes, disciplina y total. Uso: python3 b_nhl.py"""
import sys, os, io, gzip, json, contextlib, runpy
import numpy as np, pandas as pd
A = os.path.dirname(os.path.abspath(__file__)); D0 = '/home/user/ag_datos/ola2_disciplina_otros/'; sys.path.insert(0, A)
from ev import *
f = D0 + 'nhl.pkl'
if not os.path.exists(f):
    src = open(A + '/../arbitros_todos/nhl_arbitros.py').read().split("fe = D.fecha.values")[0]
    sys.argv = ['x', D0 + 'arb__nhl_arbitros.jsonl.gz', '/home/user/ag_datos/sbr/html/sbr_html', D0 + 'arb__nhl_espn_cuotas.jsonl.gz', D0 + 'arb__nhl_espn_cuotas2.jsonl.gz']
    ns = {'__file__': A + '/../arbitros_todos/nhl_arbitros.py', '__name__': 'x'}; exec(compile(src, 'n', 'exec'), ns); D = ns['D']
    P = {}
    for l in gzip.open(D0 + 'arb__nhl_arbitros.jsonl.gz', 'rt'):
        g = json.loads(l); p = g.get('pen') or []; P[g['gameId']] = (sum(1 for x in p if x[3] == 'MAJ' and 'fight' in str(x[5])) / 2, sum(x[4] or 0 for x in p), sum(1 for x in p if x[3] in ('MIS', 'GAM', 'MAT') or 'instig' in str(x[5]) or 'misconduct' in str(x[5])), len(p))
    for i, c in enumerate(('pel', 'pimt', 'con', 'npen')): D[c] = [P[g][i] for g in D.gameId]
    D.to_pickle(f)
D = pd.read_pickle(f); print(len(D), D.fecha.min(), D.fecha.max(), D.fuente.value_counts().to_dict(), 'cuotas q_o', D.q_o.describe().round(2).to_dict())
print(D.groupby('temp')[['pel', 'pimt', 'con', 'npen']].mean().round(2).T.to_string())
from collections import Counter
D = D[D.npen > 0].sort_values(['fecha', 'gameId']).reset_index(drop=True)
am = lambda q: np.where(q.abs() >= 100, np.where(q > 0, 1 + q / 100, 1 + 100 / q.abs()), np.nan)
D['q_o'], D['q_u'] = am(D.q_o), am(D.q_u)
D['ppt'] = D.ppo_h + D.ppo_a; k = [tuple(sorted(x)) for x in zip(D.h, D.a)]; D['par'] = k
g = D.groupby(['temp', 'par'])
for c in ('fecha', 'pel', 'pimt', 'con'): D['u_' + c] = g[c].shift(1)
D['dd'] = (D.fecha - D.u_fecha).dt.days
D['B1'] = (D.dd <= 60) & ((D.u_pel >= 2) | (D.u_pimt >= 50)); D['B2'] = (D.dd <= 14) & (D.u_pel >= 1); D['B3'] = (D.dd <= 60) & (D.u_con >= 1); D['cruce'] = D.dd.notna()
# medias moviles por equipo
L = pd.concat([pd.DataFrame(dict(i=D.index, f=D.fecha, e=D.h, com=D.min_h, pro=D.min_a, ppg=D.ppg_h, ppo=D.ppo_h, gc=D.ppg_a, po=D.ppo_a, l='h')), pd.DataFrame(dict(i=D.index, f=D.fecha, e=D.a, com=D.min_a, pro=D.min_h, ppg=D.ppg_a, ppo=D.ppo_a, gc=D.ppg_h, po=D.ppo_h, l='a'))]).sort_values(['f', 'i'])
for c in ('com', 'pro', 'ppg', 'ppo', 'gc', 'po'): L['m_' + c] = L.groupby('e')[c].transform(lambda s: s.shift(1).rolling(20, min_periods=12).sum())
for l in 'ha':
    x = L[L.l == l].set_index('i')
    for c in ('com', 'pro', 'ppg', 'ppo', 'gc', 'po'): D[f'{l}_{c}'] = x['m_' + c]
D['esp'] = (D.h_com + D.h_pro + D.a_com + D.a_pro) / 40
D['eq_h'] = (D.h_ppo + D.a_po) / 40 * ((D.h_ppg + 8) / (D.h_ppo + 40) + (D.a_gc + 8) / (D.a_po + 40)) / 2; D['eq_a'] = (D.a_ppo + D.h_po) / 40 * ((D.a_ppg + 8) / (D.a_ppo + 40) + (D.h_gc + 8) / (D.h_po + 40)) / 2; D['ven'] = D.eq_h - D.eq_a
D['pe'] = D.esp.rolling(1200, min_periods=300).rank(pct=True); D['pv'] = D.ven.abs().rolling(1200, min_periods=300).rank(pct=True)
D['dg'] = D.goles - D.to_c
base = D.groupby('temp')[['pel', 'pimt', 'ppt', 'dg']].transform('mean')
print('\nEFECTO frente a la media de la temporada (z)')
for s, m in [(x, D[x]) for x in ('B1', 'B2', 'B3')] + [('B4 alto', D.pe > .9), ('B4 bajo', D.pe < .1)]:
    print(f'{s:9s}', '  '.join(f'{c}: n{z((D[c]-base[c])[m])[0]} {z((D[c]-base[c])[m])[1]:+.2f} (z{z((D[c]-base[c])[m])[2]:+.1f})' for c in ('pel', 'pimt', 'ppt', 'dg')))
C = [('2007-07-01', '2015-07-01'), ('2015-07-01', '2020-10-15'), ('2020-10-15', '2027-01-01')]
print('\nAPUESTAS al total (cuota real de cierre)')
for s, m in [('B1', D.B1), ('B2', D.B2), ('B3', D.B3)]:
    for mas in (True, False):
        x = D[m & D.to_c.notna()]; fase(f'{s} {"Más" if mas else "Menos"}', gan(ou(x.goles, x.to_c, mas), x.q_o if mas else x.q_u), x.fecha, C)
for s, m, mas in (('B4 alto Más', D.pe > .9, True), ('B4 bajo Menos', D.pe < .1, False)):
    x = D[m & D.to_c.notna()]; fase(s, gan(ou(x.goles, x.to_c, mas), x.q_o if mas else x.q_u), x.fecha, C)
# B5 ganador con mas ventaja en equipos especiales (cuota de cierre ESPN 2019-26, con prorroga)
b = pd.read_pickle('/home/user/ag_datos/mapa/base.pkl'); b = b[b.liga == 'nhl'][['t', 'hn', 'an', 'mh', 'ma', 'ph', 'pa']]
N = dict(zip('ANA ARI BOS BUF CGY CAR CHI COL CBJ DAL DET EDM FLA LAK MIN MTL NSH NJD NYI NYR OTT PHI PIT SJS SEA STL TBL TOR UTA VAN VGK WSH WPG'.split(), 'Anaheim Ducks|Arizona Coyotes|Boston Bruins|Buffalo Sabres|Calgary Flames|Carolina Hurricanes|Chicago Blackhawks|Colorado Avalanche|Columbus Blue Jackets|Dallas Stars|Detroit Red Wings|Edmonton Oilers|Florida Panthers|Los Angeles Kings|Minnesota Wild|Montreal Canadiens|Nashville Predators|New Jersey Devils|New York Islanders|New York Rangers|Ottawa Senators|Philadelphia Flyers|Pittsburgh Penguins|San Jose Sharks|Seattle Kraken|St. Louis Blues|Tampa Bay Lightning|Toronto Maple Leafs|Utah Mammoth|Vancouver Canucks|Vegas Golden Knights|Washington Capitals|Winnipeg Jets'.split('|')))
R = {v: k for k, v in N.items()}; R['Utah Hockey Club'] = 'UTA'
b['k'] = b.t.dt.tz_convert('America/New_York').dt.strftime('%Y-%m-%d') + '_' + b.hn.map(R).astype(str); b = b.drop_duplicates('k', keep=False).set_index('k')
D['k'] = D.fecha.dt.strftime('%Y-%m-%d') + '_' + D.h; X = D.join(b[['mh', 'ma', 'ph', 'pa']], on='k'); X = X[X.mh.notna() & (X.pv > .9)]
print('\nB5 casados', D.k.isin(b.index).sum(), 'elegidos', len(X), 'cuota ejemplo', X[['mh', 'ma']].describe().loc[['min', '50%', 'max']].to_dict())
# OJO: hasta 2022 el «ganador» de base.pkl es a 60 minutos (suma de probabilidades 0,80: falta el empate); se liquida asi
m3 = (1 / X.mh + 1 / X.ma) < .96; reg = X.fin.eq('REG') | ~m3
loc = X.ven > 0; fase('B5 ganador del que tiene ventaja especial', gan(((X.gh > X.ga) == loc) & reg, np.where(loc, X.mh, X.ma)), X.fecha, [('2019-01-01', '2022-07-01'), ('2022-07-01', '2024-10-01'), ('2024-10-01', '2027-01-01')])
