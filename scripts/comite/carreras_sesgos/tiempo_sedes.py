"""Tiempo horario (Open-Meteo archivo) en los hipódromos / canódromos de ANZ (Betfair) y Francia (PMU).
Entrada: sedes.json.gz = {clave: {"nombre", "pais", "estado", "fechas": [AAAA-MM-DD ...]}}
Uso: python3 -I tiempo_sedes.py sedes.json.gz <parte> <partes> salida.json.gz
Salida: {clave: {"geo": [lat, lon, nombre_geo, admin1], "dias": {fecha: [lluvia[24], viento[24], dir[24], temp[24]]}}}
Solo se guardan los días con carrera y los 3 anteriores (para la lluvia previa). Horas locales del hipódromo."""
import sys, json, gzip, time, urllib.request, urllib.parse, urllib.error, datetime as dt
S = json.load(gzip.open(sys.argv[1], 'rt'))
parte, partes = int(sys.argv[2]), int(sys.argv[3])
claves = sorted(S)[parte::partes]
ESTADOS = {'NSW': 'New South Wales', 'VIC': 'Victoria', 'QLD': 'Queensland', 'SA': 'South Australia', 'WA': 'Western Australia',
           'TAS': 'Tasmania', 'NT': 'Northern Territory', 'ACT': 'Australian Capital Territory'}
# Nombres comerciales de canódromos/hipódromos -> localidad
ALIAS = {'Sandown Park': 'Springvale', 'The Meadows': 'Broadmeadows', 'Wentworth Park': 'Glebe', 'Albion Park': 'Albion',
         'Angle Park': 'Angle Park', 'Cannington': 'Cannington', 'Healesville': 'Healesville', 'Meadows (MEP)': 'Broadmeadows',
         'Addington': 'Christchurch', 'Alexandra Park': 'Auckland', 'Cambridge': 'Cambridge', 'Ellerslie': 'Auckland', 'Trentham': 'Upper Hutt',
         'Riccarton': 'Christchurch', 'Te Rapa': 'Hamilton', 'Menangle': 'Menangle Park', 'Globe Derby': 'Globe Derby Park',
         'Gloucester Park': 'Perth', 'Tabcorp Pk Menangle': 'Menangle Park', 'Melton': 'Melton', 'Rosehill': 'Rosehill', 'Randwick': 'Randwick',
         'Flemington': 'Flemington', 'Caulfield': 'Caulfield', 'Moonee Valley': 'Moonee Ponds', 'Eagle Farm': 'Ascot', 'Doomben': 'Ascot',
         'Morphettville': 'Morphettville', 'Morphettville Parks': 'Morphettville', 'Ascot': 'Ascot', 'Belmont': 'Belmont'}
NZ_ESTADO = {'NZL', 'NZ'}

def get(url):
    for i in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'investigacion-carreras'}), timeout=90) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            print('HTTP', e.code, url[:140], flush=True)
            if e.code == 429: time.sleep(65 * (1 + i)); continue
            if e.code < 500: return None
        except Exception as e:
            print('error', type(e).__name__, flush=True)
        time.sleep(3 * 2 ** i)
    return None

def geocodificar(v):
    nombre = v['nombre']; pais = v['pais']; est = v.get('estado') or ''
    cands = [ALIAS.get(nombre, nombre)]
    limpio = nombre
    for q in ['Sportsbet-', 'Sportsbet ', 'Ladbrokes ', 'TAB ', 'Bet365 ', 'Aquis ', 'Racing ', ' Park', ' Raceway', ' Paceway', ' Greyhounds', ' Turf']:
        limpio = limpio.replace(q, ' ').strip()
    if limpio not in cands: cands.append(limpio)
    if ' ' in limpio: cands.append(limpio.split(' ')[0])
    for c in cands:
        if not c: continue
        js = get('https://geocoding-api.open-meteo.com/v1/search?' + urllib.parse.urlencode(dict(name=c, count=20, language='en', countryCode=pais)))
        time.sleep(0.3)
        res = (js or {}).get('results') or []
        if pais == 'AU' and est in ESTADOS:
            r2 = [r for r in res if r.get('admin1') == ESTADOS[est]]
            if r2: res = r2
            else: continue
        if res:
            r = max(res, key=lambda r: r.get('population') or 0) if len(res) > 1 and not (pais == 'AU' and est in ESTADOS) else res[0]
            return [r['latitude'], r['longitude'], r.get('name'), r.get('admin1')]
    return None

OUT = {}
for k in claves:
    v = S[k]
    geo = geocodificar(v)
    if not geo:
        print('SIN GEO', k, flush=True); OUT[k] = {'geo': None, 'dias': {}}; continue
    fechas = sorted(set(v['fechas']))
    quiero = set()
    for f in fechas:
        d = dt.date.fromisoformat(f)
        for j in range(4): quiero.add((d - dt.timedelta(days=j)).isoformat())
    anos = sorted({f[:4] for f in quiero})
    dias = {}
    for a in anos:
        ini = max(f'{a}-01-01', min(x for x in quiero if x[:4] == a)); fin = max(x for x in quiero if x[:4] == a)
        js = get('https://archive-api.open-meteo.com/v1/archive?' + urllib.parse.urlencode(dict(
            latitude=geo[0], longitude=geo[1], start_date=ini, end_date=fin,
            hourly='precipitation,wind_speed_10m,wind_direction_10m,temperature_2m', wind_speed_unit='kmh', timezone='auto')))
        time.sleep(0.5)
        if not js or 'hourly' not in js: print('sin tiempo', k, a, flush=True); continue
        h = js['hourly']
        for i in range(0, len(h['time']), 24):
            f = h['time'][i][:10]
            if f in quiero:
                dias[f] = [h['precipitation'][i:i + 24], h['wind_speed_10m'][i:i + 24], h['wind_direction_10m'][i:i + 24], h['temperature_2m'][i:i + 24]]
    OUT[k] = {'geo': geo, 'dias': dias}
    print(k, geo, len(dias), 'días', flush=True)
with gzip.open(sys.argv[4], 'wt') as fo:
    json.dump(OUT, fo)
print('fin', len(OUT), flush=True)
