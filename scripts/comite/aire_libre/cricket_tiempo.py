"""Cricket · tiempo en la sede: ciudades de cricsheet geocodificadas (Open-Meteo geocoding), NASA POWER diario 2001-2026
(lluvia, nubes, humedad, viento, temperatura; una llamada por coordenada) y, para los partidos desde 2024-02, la previsión
de 1, 2 y 3 días antes por hora (Open-Meteo previous-runs). Uso: python3 cricket_tiempo.py <cric.csv> <dir salida>"""
import os, sys, json, gzip, time, csv, datetime as dt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import js, q
CSV, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True)
P = list(csv.DictReader(open(CSV)))
ciud = {}
for r in P:
    c = r['ciudad'] or r['sede'].split(',')[-1].strip()
    ciud[c] = ciud.get(c, 0) + 1
geo = {}
GEOF = os.path.join(OUT, 'cric_geo.json')
if os.path.exists(GEOF):
    geo = json.load(open(GEOF)); ciud = {}
for c, n in sorted(ciud.items(), key=lambda x: -x[1]):
    if n < 3:
        continue
    g = js(q('https://geocoding-api.open-meteo.com/v1/search', count=1, name=c)) or {}
    r = (g.get('results') or [None])[0]
    if r:
        geo[c] = [r['latitude'], r['longitude'], r.get('country_code'), r.get('elevation')]
    time.sleep(0.2)
json.dump(geo, open(os.path.join(OUT, 'cric_geo.json'), 'w'))
print('ciudades', len(geo), 'de', len(ciud), flush=True)
K = lambda la, lo: f'{round(la * 4) / 4},{round(lo * 4) / 4}'
need = {}
for r in P:
    c = r['ciudad'] or r['sede'].split(',')[-1].strip()
    if c in geo:
        d0 = dt.date.fromisoformat(r['fecha']); d1 = dt.date.fromisoformat(r['fecha_fin'])
        for i in range(-1, (d1 - d0).days + 1):
            need.setdefault(K(*geo[c][:2]), set()).add((d0 + dt.timedelta(days=i)).strftime('%Y%m%d'))
coords = sorted(need)
power = {}
if os.path.exists(os.path.join(OUT, 'cric_power.json.gz')):
    power = json.load(gzip.open(os.path.join(OUT, 'cric_power.json.gz'), 'rt'))
for kk in coords:
    if kk in power:
        continue
    la, lo = map(float, kk.split(','))
    d = js(q('https://power.larc.nasa.gov/api/temporal/daily/point', parameters='PRECTOTCORR,CLOUD_AMT,RH2M,WS10M,T2M',
             community='RE', latitude=la, longitude=lo, start='20011201', end='20261201', format='JSON'), espera=5)
    try:
        Pm = d['properties']['parameter']
        power[kk] = {v: {t: x for t, x in Pm[v].items() if t in need[kk] and x is not None and x > -998} for v in Pm}
    except Exception:
        pass
    time.sleep(0.5)
json.dump(power, gzip.open(os.path.join(OUT, 'cric_power.json.gz'), 'wt'))
print('NASA POWER', len(power), 'de', len(coords), flush=True)
pv = ','.join(f'{v}_previous_day{i}' for v in ('precipitation', 'cloud_cover', 'relative_humidity_2m') for i in (1, 2, 3))
prev, n = {}, 0
if os.path.exists(os.path.join(OUT, 'cric_prev.json.gz')):
    prev = json.load(gzip.open(os.path.join(OUT, 'cric_prev.json.gz'), 'rt'))
# solo partidos emparejados con un evento de Polymarket (cric_ids_poly.json), para no agotar el cupo de Open-Meteo
ORDEN = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cric_ids_poly.json')))
PI = {r['id']: r for r in P}
for r in [PI[i] for i in ORDEN if i in PI]:
    if r['fecha'] < '2024-02-01' or prev.get(r['id']):
        continue
    c = r['ciudad'] or r['sede'].split(',')[-1].strip()
    if c not in geo:
        continue
    d0 = dt.date.fromisoformat(r['fecha']); d1 = dt.date.fromisoformat(r['fecha_fin'])
    prev[r['id']] = js(q('https://previous-runs-api.open-meteo.com/v1/forecast', latitude=geo[c][0], longitude=geo[c][1],
                         hourly='precipitation,cloud_cover,' + pv, start_date=str(d0), end_date=str(max(d1, d0)), timezone='UTC'))
    n += 1; time.sleep(0.8)
    if n % 50 == 0:
        print(n, 'previsiones', flush=True)
        json.dump(prev, gzip.open(os.path.join(OUT, 'cric_prev.json.gz'), 'wt'))
json.dump(prev, gzip.open(os.path.join(OUT, 'cric_prev.json.gz'), 'wt'))
print('previsiones', len(prev))
