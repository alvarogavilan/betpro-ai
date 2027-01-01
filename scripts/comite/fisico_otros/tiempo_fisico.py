"""Tiempo diario (NASA POWER: T2M_MAX, T2M_MIN, T2MDEW, RH2M) del día de cada partido:
- cricket T20 (cricsheet; ciudad geocodificada con Open-Meteo geocoding),
- fútbol football-data «new» BRA/MEX/USA/ARG (sede del local en sedes.py).
Uso: python3 -I tiempo_fisico.py <t20.csv> <dir fdnew> <salida.json.gz>"""
import sys, os, json, gzip, time, glob, urllib.request, urllib.parse, concurrent.futures as cf
import pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sedes import SEDES
T20, FD, OUT = sys.argv[1:4]


def get(u, n=5):
    for i in range(n):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'user-agent': 'research-client/1.0'}), timeout=180))
        except Exception as e: err = e; time.sleep(5 * (i + 1))
    print('fallo', u[:140], err, flush=True); return None


c = pd.read_csv(T20, dtype={'id': str})
ciudades = c.ciudad.fillna(c.sede.str.split(',').str[-1].str.strip()).value_counts()
ciudades = ciudades[ciudades >= 5]
geo = {}
for ciu in ciudades.index:
    g = get('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + urllib.parse.quote(str(ciu)))
    r = (g or {}).get('results') or []
    if r: geo[ciu] = (r[0]['latitude'], r[0]['longitude'], r[0].get('country_code'), r[0].get('elevation'))
    time.sleep(0.3)
print('ciudades de cricket geocodificadas', len(geo), 'de', len(ciudades), flush=True)
fechas = {}   # coordenada redondeada -> fechas necesarias
k = lambda la, lo: f'{round(la * 2) / 2},{round(lo * 2) / 2}'
for r in c.itertuples():
    ciu = r.ciudad if isinstance(r.ciudad, str) else str(r.sede).split(',')[-1].strip()
    if ciu in geo: fechas.setdefault(k(*geo[ciu][:2]), set()).add(r.fecha)
for f in glob.glob(os.path.join(FD, '*.csv')):
    pais = os.path.basename(f)[:3]
    d = pd.read_csv(f, encoding='utf-8-sig')
    for h, fe in zip(d.Home, pd.to_datetime(d.Date, dayfirst=True)):
        s = SEDES.get(pais, {}).get(h)
        if s:
            for dd in (-1, 0, 1): fechas.setdefault(k(s[0], s[1]), set()).add((fe + pd.Timedelta(days=dd)).strftime('%Y-%m-%d'))
print('coordenadas', len(fechas), flush=True)


def power(item):
    kk, fs = item
    la, lo = map(float, kk.split(','))
    u = ('https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,T2M_MIN,T2MDEW,RH2M&community=RE'
         f'&latitude={la}&longitude={lo}&start={min(fs).replace("-", "")}&end={min(max(fs), "2026-12-01").replace("-", "")}&format=JSON')
    d = get(u)
    try: P = d['properties']['parameter']
    except Exception: return kk, {}
    out = {}
    for t in P['T2M_MAX']:
        f = f'{t[:4]}-{t[4:6]}-{t[6:]}'
        if f in fs:
            v = [P[x][t] for x in ('T2M_MAX', 'T2M_MIN', 'T2MDEW', 'RH2M')]
            if all(x is not None and x > -998 for x in v): out[f] = v
    return kk, out


T = {}
with cf.ThreadPoolExecutor(4) as ex:
    for i, (kk, out) in enumerate(ex.map(power, fechas.items())):
        T[kk] = out
        if i % 25 == 0: print('POWER', i, '/', len(fechas), flush=True)
json.dump(dict(geo=geo, tiempo=T), gzip.open(OUT, 'wt'))
print('hecho', sum(len(v) for v in T.values()), 'días-coordenada', flush=True)
