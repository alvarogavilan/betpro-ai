"""Anexo 3: viento respecto al campo en la primavera de la MLB, con la orientación deducida solo del tiempo. Uso: python3 primavera_viento.py <prim_t.pkl> <hockeybeis__primavera.jsonl.gz>"""
import sys, os, json, gzip, re; import numpy as np, pandas as pd
A = os.path.dirname(os.path.abspath(__file__)); [sys.path.insert(0, x) for x in (os.path.join(A, '..', 'mlb_fisico'), A)]; from base_mlb import parse_viento; from motor import *
D = pd.read_pickle(sys.argv[1]); P, W = [], {}
for l in gzip.open(sys.argv[2], 'rt'):
    r = json.loads(l)
    if r['q'] == 'p': P.append(r)
    else: W[(r['lat'], r['lon'], r['temp'])] = ({t: i for i, t in enumerate(r['time'])}, r)
def met(r):
    w = W.get((round(r['lat'], 2), round(r['lon'], 2), r['temp'])) if r['lat'] else None; t = pd.Timestamp(r['hora']).round('h').strftime('%Y-%m-%dT%H:00')
    if not w or t not in w[0] or w[1]['wind_speed_10m'][w[0][t]] is None: return None
    return w[1]['wind_speed_10m'][w[0][t]], w[1]['wind_direction_10m'][w[0][t]]
S = {}; idx = {}
for r in P:
    m = met(r); v, a = parse_viento(r['viento']); idx.setdefault((r['fecha'], r['h'].replace('Cleveland Indians', 'Cleveland Guardians').replace('Oakland ', '')), []).append((r, m, v, a))
    if m and v >= 6 and a == a: S.setdefault(r['sede'], []).append((v, np.radians(m[1] + 180 - a)))
O = {}
for s, x in S.items():
    c, q = sum(v * np.cos(b) for v, b in x), sum(v * np.sin(b) for v, b in x); R_ = np.hypot(c, q) / sum(v for v, _ in x)
    if len(x) >= 15 and R_ >= .5: O[s] = np.arctan2(q, c)
N = {r['sede']: (r['sn'], r['lat'], r['lon']) for r in P}; json.dump({str(s): dict(nombre=N[s][0], lat=N[s][1], lon=N[s][2], grados_hacia_centro=round(float(np.degrees(o) % 360), 1), muestras=len(S[s])) for s, o in O.items()}, open(os.path.join(A, 'orientaciones_primavera.json'), 'w'), ensure_ascii=False, indent=0)
print('parques con orientación', len(O), 'de', len(S)); sal, of = [], []
for r in D.itertuples():
    c = [x for x in idx.get((r.dd, r.hh.replace('Oakland ', '')), []) if x[0]['rl'] == r.gl and x[0]['rv'] == r.gv]; y = (np.nan, np.nan)
    if len(c) == 1:
        g, m, v, a = c[0]; y = (m[0] * np.cos(np.radians(m[1] + 180) - O[g['sede']]) if m and g['sede'] in O else np.nan, v * np.cos(np.radians(a)) if a == a else 0. if v == v else np.nan)
    sal.append(y[0]); of.append(y[1])
D['s'], D['o'] = sal, of; k = D.z.notna() & (D.f < 3); print('con viento previsto', int(D[k].s.notna().sum()), '· correlación con carreras − línea (ENTRENO y ELEGIR)', D[k].groupby('f')[['s', 'o', 'z']].corr().z.unstack()[['s', 'o']].round(3).to_dict('index'))
R = lambda n, m, u: fija(n, np.asarray(m, bool), u, D.f, D.temp)
for u in (6, 10): R(f'previsto hacia fuera ≥{u} → Más', D.s >= u, D.uO); R(f'previsto hacia dentro ≥{u} → Menos', D.s <= -u, D.uM); R(f'previsto, los dos lados ≥{u}', D.s.abs() >= u, np.where(D.s > 0, D.uO, D.uM))
for u in (8, 10): R(f'etiqueta oficial, los dos lados ≥{u}', (D.v >= u) & (D.of != 0), np.where(D.of > 0, D.uO, D.uM))
fin('Primavera, viento'); D.to_pickle(sys.argv[1].replace('_t.pkl', '_v.pkl'))
