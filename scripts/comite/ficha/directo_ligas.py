"""Ficha del directo 1ª parte: para cada liga de ESPN, cuántas veces un partido con exactamente 2 goles
al minuto m (17-26) acabó la 1ª parte con 3 o más goles. Fuente: Football Charts (CC BY 4.0), 2023-2026.
Uso: python3 -I directo_ligas.py <footballcharts parquet> <salida json>"""
import sys, json
import pandas as pd

SRC, OUT = sys.argv[1:3]
ESPN = {'eng.1': ['premier'], 'eng.2': ['cha'], 'eng.3': ['eng1'], 'eng.4': ['eng2'], 'eng.5': ['national'],
        'sco.1': ['scot-premier'], 'sco.2': ['scot-champ'], 'ger.1': ['germany1'], 'ger.2': ['germany2'], 'ger.3': ['germany3'],
        'esp.1': ['spain1'], 'esp.2': ['spain2'], 'ita.1': ['italy1'], 'ita.2': ['italy2'], 'fra.1': ['france1'], 'fra.2': ['france2'],
        'ned.1': ['holland1'], 'ned.2': ['holland2'], 'por.1': ['portugal1'], 'bel.1': ['belgium1'], 'tur.1': ['turkey1'], 'gre.1': ['greece1'],
        'aut.1': ['austria1'], 'sui.1': ['swiss1'], 'den.1': ['denmark1'], 'nor.1': ['norway'], 'swe.1': ['sweden1'], 'irl.1': ['ireland1'],
        'bra.1': ['brazil1'], 'bra.2': ['brazil2'], 'jpn.1': ['japan1'], 'aus.1': ['australia'], 'ksa.1': ['saudi1'], 'chn.1': ['china']}
d = pd.read_parquet(SRC)
d = d[d.ht_result.astype(str).str.contains(':')].copy()
d['ht'] = d.ht_result.str.split(':').apply(lambda x: int(x[0]) + int(x[1]))
d['mins'] = d.all_goal_times.fillna('').astype(str).apply(lambda s: [float(x) for x in s.split(',') if x.strip().replace('.', '', 1).isdigit()])
d = d[d.mins.apply(len) == d.total_goals]          # minutos completos
d['m1'] = [sorted(m)[:h] for m, h in zip(d.mins, d.ht)]   # goles de la 1ª parte (los primeros ht)

def ficha(df):
    o = {'partidos': int(len(df)), 'goles_1t': round(float(df.ht.mean()), 2), 'pct_1t_3mas': round(100 * float((df.ht >= 3).mean()), 1), 'por_minuto': {}}
    for m in range(17, 27):
        c = df[df.m1.apply(lambda x: sum(1 for t in x if t <= m) == 2)]
        if len(c):
            o['por_minuto'][m] = [int(len(c)), round(100 * float((c.ht >= 3).mean()), 1)]
    return o

import numpy as np
# desplazamiento logit de cada liga sobre la tasa global por minuto, encogido con k=200 (validado a ciegas en
# directo_por_liga.py: las ligas que sube aciertan 59,7 % frente a 53,5 % global; las que baja, 51,8 %)
est = []
for r in d.itertuples():
    for m in range(17, 27):
        if sum(1 for t in r.m1 if t <= m) == 2: est.append((r.league, m, int(r.ht >= 3))); break
E = pd.DataFrame(est, columns=['liga', 'min', 'y']); g = E.groupby('min').y.mean(); E['b'] = E['min'].map(g)
lg = lambda p: np.log(p / (1 - p))
A = E.groupby('liga').agg(n=('y', 'size'), y=('y', 'mean'), b=('b', 'mean'))
OFF = ((A.n / (A.n + 200)) * (lg(A.y.clip(.02, .98)) - lg(A.b))).to_dict()
res = {'fuente': 'Football Charts (CC BY 4.0) 2023-2026', 'todas': ficha(d), 'ligas': {}, 'desplazamiento': {}}
for k, ls in ESPN.items():
    w = E[E.liga.isin(ls)]
    if len(w): res['desplazamiento'][k] = round(float(np.mean([OFF[x] for x in w.liga])), 3)
for k, ls in ESPN.items():
    s = d[d.league.isin(ls)]
    if len(s) >= 200:
        res['ligas'][k] = ficha(s)
json.dump(res, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
t = res['todas']; print(t['partidos'], t['goles_1t'], t['pct_1t_3mas'], t['por_minuto'])
for k in ['eng.1', 'esp.1', 'ger.1', 'ned.1']:
    print(k, res['ligas'][k]['por_minuto'].get(20))
