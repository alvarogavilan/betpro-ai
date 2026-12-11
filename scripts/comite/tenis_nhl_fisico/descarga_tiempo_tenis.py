"""Tenis físico · tiempo horario (Open-Meteo archive, ERA5, en UTC) en la sede de cada torneo ATP/WTA 2025-26 del fichero de cuotas.
tennis-data.co.uk responde 403 también desde GitHub Actions (no se fuerza), así que el universo con cuotas es
biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet (11.455 partidos con hora de inicio UTC y cierre de ~21 casas).
Salida: tiempo_tenis.json.gz = {"elev": {sede: m}, "datos": {"sede|AAAA-MM-DDTHH": [temp, humedad, viento km/h, racha km/h]}}
Uso: python3 descarga_tiempo_tenis.py <cuotas.parquet> <salida.json.gz>"""
import sys, os, json, gzip, time, urllib.request, urllib.parse, urllib.error
import pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sedes_tenis import SEDES  # noqa: E402

d = pd.read_parquet(sys.argv[1])
d['t'] = pd.to_datetime(d.start_time_utc, utc=True)
ELEV, DATOS = {}, {}


def get(url, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'comite-investigacion/1.0'}), timeout=90) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            print('HTTP', e.code, url[:150], flush=True)
            if e.code == 429: time.sleep(60); continue
            if e.code < 500: return None
        except Exception as e:
            print('error', type(e).__name__, flush=True)
        time.sleep(3 * 2 ** i)
    return None


for nombre, (lat, lon, _) in SEDES.items():
    f = sorted(d.loc[d.tourney_name == nombre, 't'].dt.normalize().unique())
    ven = []
    for x in f:
        x = pd.Timestamp(x)
        if ven and (x - ven[-1][1]).days <= 3: ven[-1][1] = x
        else: ven.append([x, x])
    for a, b in ven:
        js = get('https://archive-api.open-meteo.com/v1/archive?' + urllib.parse.urlencode(dict(
            latitude=lat, longitude=lon, start_date=(a - pd.Timedelta(days=1)).strftime('%Y-%m-%d'), end_date=(b + pd.Timedelta(days=1)).strftime('%Y-%m-%d'),
            hourly='temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m', wind_speed_unit='kmh', timezone='GMT')))
        if not js or 'hourly' not in js: print('sin tiempo', nombre, a.date(), flush=True); continue
        ELEV[nombre] = js.get('elevation')
        h = js['hourly']
        for i, t in enumerate(h['time']):
            DATOS[f'{nombre}|{t[:13]}'] = [h['temperature_2m'][i], h['relative_humidity_2m'][i], h['wind_speed_10m'][i], h['wind_gusts_10m'][i]]
        time.sleep(0.3)
    print(nombre, len(ven), 'ventanas · elev', ELEV.get(nombre), '· horas', len(DATOS), flush=True)
with gzip.open(sys.argv[2], 'wt') as fo:
    json.dump(dict(elev=ELEV, datos=DATOS), fo)
print('fin', len(ELEV), 'sedes', len(DATOS), 'horas', flush=True)
