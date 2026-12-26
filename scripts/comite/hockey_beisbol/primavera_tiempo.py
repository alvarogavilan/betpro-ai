"""Anexo 1: viento y calor en el entrenamiento de primavera de la MLB contra la línea. Uso: python3 primavera_tiempo.py <prim.pkl> <hockeybeis__primavera.jsonl.gz>"""
import sys, os, json, gzip, re; import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from motor import *
D = pd.read_pickle(sys.argv[1]); P, W = [], {}
for l in gzip.open(sys.argv[2], 'rt'):
    r = json.loads(l)
    if r['q'] == 'p': P.append(r)
    else: W[(r['q'], r['lat'], r['lon'], r['temp'])] = ({t: i for i, t in enumerate(r['time'])}, r)
P = pd.DataFrame(P); P['t'] = pd.to_datetime(P.hora, utc=True); ali = {'Cleveland Indians': 'Cleveland Guardians', 'Athletics': 'Oakland Athletics'}; P['hh'] = P.h.replace(ali); D['hh'] = D.h.replace(ali); P['dd'] = P.fecha; D['dd'] = D.t.dt.tz_convert('America/Phoenix').dt.strftime('%Y-%m-%d')
print('StatsAPI primavera', P.groupby('temp').size().to_dict(), 'con viento', P.viento.notna().groupby(P.temp).sum().to_dict())
I = {}
for r in P.itertuples(): I.setdefault((r.dd, r.hh), []).append(r)
L = []
for r in D.itertuples():
    c = [x for x in I.get((r.dd, r.hh), []) if x.rl == r.gl and x.rv == r.gv]; L.append(c[0] if len(c) == 1 else None)
print('casados', sum(x is not None for x in L), 'de', len(D)); G = lambda k: [getattr(x, k) if x is not None else None for x in L]
D['vto'], D['tmp'], D['ph'], D['pa'], D['edo'] = G('viento'), pd.to_numeric(pd.Series(G('tmp')), errors='coerce').values, G('ph'), G('pa'), G('edo')
m = D.vto.astype(str).str.extract(r'(\d+)\s*mph,?\s*(.*)'); D['v'] = pd.to_numeric(m[0]); e = m[1].fillna('').str.lower(); D['of'] = np.where(e.str.startswith('out'), 1, np.where(e.str.startswith('in'), -1, 0))
cv, sal, tf = [], [], []
for x, t in zip(L, D.t):
    a = (np.nan,) * 3
    if x is not None and x.lat:
        for q in ('prev', 'era5'):
            w = W.get((q, round(x.lat, 2), round(x.lon, 2), x.temp))
            if w and t.strftime('%Y-%m-%dT%H:00') in w[0]:
                i = w[0][t.strftime('%Y-%m-%dT%H:00')] ; r = w[1]
                if r['wind_speed_10m'][i] is not None: a = (r['wind_speed_10m'][i], r['wind_speed_10m'][i] * np.cos(np.radians(r['wind_direction_10m'][i] + 180 - x.az)) if x.az else np.nan, r['temperature_2m'][i] * 1.8 + 32); break
    cv.append(a[0]); sal.append(a[1]); tf.append(a[2])
D['cv'], D['sal'], D['tf'] = cv, sal, tf; ok = D.z.notna(); D['ofc'] = D.of * D.v
print('correlación (solo ENTRENO y ELEGIR) con carreras − línea:', {n: round(float(D[ok & (D.f < 3)][['z', c]].corr().iloc[0, 1]), 3) for n, c in (('componente oficial', 'ofc'), ('componente prevista', 'sal'), ('temperatura', 'tf'))}, 'nº con viento oficial', int((ok & D.v.notna()).sum()), 'previsto', int((ok & D.sal.notna()).sum()))
R = lambda n, m, c: fija(n, np.asarray(m, bool), D[c], D.f, D.temp)
for u in (10, 15): R(f'viento oficial hacia fuera ≥{u} → Más', (D.of > 0) & (D.v >= u), 'uO'); R(f'viento oficial hacia dentro ≥{u} → Menos', (D.of < 0) & (D.v >= u), 'uM'); R(f'viento previsto hacia fuera ≥{u} → Más', D.sal >= u, 'uO'); R(f'viento previsto hacia dentro ≥{u} → Menos', D.sal <= -u, 'uM')
R('calor ≥80 °F → Más', D.tf >= 80, 'uO'); R('frío <65 °F → Menos', D.tf < 65, 'uM'); R('viento ≥10 en cualquier dirección → Menos', D.cv >= 10, 'uM')
R('control: hacia fuera ≥10 → Menos', (D.of > 0) & (D.v >= 10), 'uM'); R('control: hacia dentro ≥10 → Más', (D.of < 0) & (D.v >= 10), 'uO'); R('control: calor ≥80 → Menos', D.tf >= 80, 'uM'); R('control: frío <65 → Más', D.tf < 65, 'uO')
nl = pd.Series([x is not None and (pd.isna(x.ph) or pd.isna(x.pa)) for x in L]); R('algún lanzador sin anunciar → Más', nl, 'uO'); R('algún lanzador sin anunciar → Menos', nl, 'uM'); fin('Primavera, tiempo'); D.to_pickle(sys.argv[1].replace('.pkl', '_t.pkl'))
