"""Tenis de mesa WTT/ITTF en Polymarket (operaciones reales, hasta CORTE). Fases 50/25/25 por número de partidos, fijadas por fecha antes de ver resultados.
Previo: favorito/no favorito, circuito, ronda del día, partidos ese día. Directo: favorito que cae (≈ pierde el 1.er set), sin marcador: se deduce del precio."""
import numpy as np, pandas as pd, collections, re
from comun import *
F = []
for e in catalogo('tt'):
    if not str(e['serie']).startswith('wtt') or not e['partido']: continue
    ml = [m for m in e['m'] if m['mt'] == 'moneyline' and len(m['lados']) == 2 and m['lados'][0] not in ('Yes', 'No')]
    if not ml or max(m['v'] for m in ml) <= 0: continue
    m = max(ml, key=lambda x: x['v']); r = dict(ev=e['ev'], t=e['t'], ini=m['gi'] or e['ini'], a=nn(m['lados'][0]), b=nn(m['lados'][1]), ml=m['id'], y=m['res'][0], serie=e['serie'])
    F.append(r)
D = pd.DataFrame(F).sort_values(['ini', 'ev']).drop_duplicates(['ini', 'a', 'b']).reset_index(drop=True); d = D; O = Ops()
co = tuple(int(x) for x in np.quantile(D.ini, [.5, .75])); print(len(D), 'partidos · cortes', pd.to_datetime(list(co), unit='s').strftime('%F').tolist())
T = D.ini.values - 60; mid = D.ml.values; D['pa'], _ = O.antes(mid, 0, T, T - 86400); D['pb'], _ = O.antes(mid, 1, T, T - 86400); D['p0'] = np.where(D.pa.notna() & D.pb.notna(), (D.pa + 1 - D.pb) / 2, np.where(D.pa.notna(), D.pa - .01, 1.01 - D.pb))
u = collections.defaultdict(list); h = []
for r in D.itertuples(): h.append([sum(r.ini - 12 * 3600 < x <= r.ini - 1800 for x in u[k]) for k in (r.a, r.b)]); u[r.a].append(r.ini); u[r.b].append(r.ini)
D['ha'], D['hb'] = np.array(h).T; Y = D.y.values; C = Comite(co, 'WTT, operaciones reales de Polymarket')
def lado(fam, var, ca, cb, pa, pb): i = np.r_[np.where(ca)[0], np.where(cb)[0]]; C.add(fam, var, D.ini.values[i], i, np.r_[pa[ca], pb[cb]], np.r_[Y[ca], 1 - Y[cb]])
A, B = D.pa.values, D.pb.values; p = D.p0.values
for lo, hi in ((.5, .97), (.5, .65), (.65, .8), (.8, .97)): ca, cb = (p >= lo) & (p < hi), (1 - p > lo) & (1 - p < hi); lado('M5 favorito', f'favorito {lo}-{hi}', ca, cb, A, B); lado('M5 favorito', f'no favorito frente a {lo}-{hi}', cb, ca, A, B)
for n, x in (('más partidos hoy', D.ha > D.hb), ('debuta y el rival no', (D.ha == 0) & (D.hb > 0))): y2 = (D.hb > D.ha) if 'más' in n else (D.hb == 0) & (D.ha > 0); lado('M1 cansancio', n, x.values, y2.values, A, B)
for fav, cae, esp in ((.6, .5), (.6, .4), (.7, .55), (.7, .45), (.8, .65)) and [(f, c, e) for f, c in ((.6, .5), (.6, .4), (.7, .55), (.7, .45), (.8, .65)) for e in (20, 60)]:
    L = {0: [], 1: []}
    for i in range(len(D)):
        for s, q in ((0, p[i]), (1, 1 - p[i])):
            if not q >= fav: continue
            t, x = O.serie(int(mid[i]), s); k = np.where((t > D.ini[i] + 300) & (t < D.ini[i] + 5400) & (x <= cae) & (x > .1))[0]
            if len(k):
                for lad in (0, 1):
                    z, _ = O.despues(np.array([mid[i]]), np.array([s if lad == 0 else 1 - s]), np.array([t[k[0]] + esp]), np.array([t[k[0]] + esp + 300])); yy = Y[i] if s == 0 else 1 - Y[i]; L[lad].append((D.ini[i], i, z[0], yy if lad == 0 else 1 - yy))
    for lad in (0, 1): C.add('M7 favorito que cae en directo', f'favorito ≥{fav} cae a ≤{cae}, +{esp} s → {"favorito" if lad == 0 else "rival"}', *(zip(*L[lad]) if L[lad] else ([], [], [], [])))
C.informe()
