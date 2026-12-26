"""Tiempo horario (Open-Meteo ERA5, UTC) en las ciudades de Challenger, ITF y WTA 125 los días con partido y precio (ciudades.json).
Salida: {"sitio": {ciudad: [lat, lon, alt, país, huso]}, "datos": {"ciudad|AAAA-MM-DDTHH": [temp, humedad, viento km/h, racha km/h, lluvia mm]}}
Uso: python3 tiempo_ciudades.py <ciudades.json> <salida.json.gz>"""
import sys, json, gzip, time, urllib.request, urllib.parse, urllib.error
from datetime import date, timedelta
def get(u, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'comite-investigacion/1.0'}), timeout=90) as r: time.sleep(.25); return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 429: print('429: espera', flush=True); time.sleep(65); continue
            print('HTTP', e.code, u[:140], flush=True)
            if e.code < 500: return None
        except Exception as e: print(type(e).__name__, flush=True)
        time.sleep(3 * 2 ** i)
C = json.load(open(sys.argv[1])); S, D = {}, {}; T0 = time.time()
for j, (c, dias) in enumerate(C.items()):
    g = get('https://geocoding-api.open-meteo.com/v1/search?' + urllib.parse.urlencode(dict(name=c, count=5, language='en'))); r = (g or {}).get('results') or []
    if not r: print('sin sitio', c, flush=True); continue
    r = max(r, key=lambda x: x.get('population') or 0); S[c] = [r['latitude'], r['longitude'], r.get('elevation'), r.get('country_code'), r.get('timezone')]
    V = []
    for d in map(date.fromisoformat, dias):
        if V and (d - V[-1][1]).days <= 4: V[-1][1] = d
        else: V.append([d, d])
    for a, b in V:
        x = get('https://archive-api.open-meteo.com/v1/archive?' + urllib.parse.urlencode(dict(latitude=r['latitude'], longitude=r['longitude'], start_date=str(a), end_date=str(b + timedelta(days=1)), hourly='temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,precipitation', timezone='UTC')))
        h = (x or {}).get('hourly') or {}
        for i, t in enumerate(h.get('time') or []): D[f'{c}|{t[:13]}'] = [h[k][i] for k in ('temperature_2m', 'relative_humidity_2m', 'wind_speed_10m', 'wind_gusts_10m', 'precipitation')]
    if j % 50 == 0: print(j, len(C), len(D), round(time.time() - T0), flush=True)
json.dump(dict(sitio=S, datos=D), gzip.open(sys.argv[2], 'wt'), separators=(',', ':')); print('fin', len(S), len(D))
