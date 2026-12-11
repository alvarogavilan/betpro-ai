"""Tenis físico · descarga (solo en GitHub Actions: tennis-data.co.uk y Open-Meteo dan 403 desde el contenedor).
1) tennis-data.co.uk: ATP 2001-2026 y WTA 2007-2026 (xls/xlsx) → tenis_data.csv.gz (una fila por partido, columnas originales + tour).
2) Sedes: geocodificación de cada «Location» con la API de geocodificación de Open-Meteo (lat, lon, altitud, zona horaria),
   con correcciones a mano para nombres ambiguos → sedes_tenis.json.
3) Tiempo: Open-Meteo archive (ERA5), horario, por sede y ventana de fechas del torneo; resumen diurno 11-19 h locales:
   temperatura media y máxima, viento medio y racha máxima, humedad → tiempo_tenis.json.gz {"Location|AAAA-MM-DD": [...]}.
Uso: python3 descarga_tenis.py <dir_salida>"""
import sys, os, io, json, gzip, time, urllib.request, urllib.parse, urllib.error
import pandas as pd

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
CAB = {'User-Agent': 'Mozilla/5.0 (investigacion; python urllib)'}


def get(url, n=5, binario=False):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=90) as r:
                b = r.read()
                return b if binario else json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            if e.code == 429: time.sleep(30 + 30 * i); continue
            if e.code < 500: print('HTTP', e.code, url, flush=True); return None
        except Exception as e:
            print('error', type(e).__name__, url, flush=True)
        time.sleep(3 * 2 ** i)
    return None


# ------------------------------------------------------------------ 1) tennis-data
dfs = []
for tour, y0 in (('atp', 2001), ('wta', 2007)):
    for y in range(y0, 2027):
        carp = f'{y}' if tour == 'atp' else f'{y}w'
        d = None
        for ext in ('xlsx', 'xls'):
            for host in ('http://www.tennis-data.co.uk', 'https://www.tennis-data.co.uk'):
                b = get(f'{host}/{carp}/{y}.{ext}', binario=True)
                if b and len(b) > 5000:
                    try:
                        d = pd.read_excel(io.BytesIO(b), engine='openpyxl' if ext == 'xlsx' else 'xlrd'); break
                    except Exception as e:
                        print('no se lee', tour, y, ext, e, flush=True)
            if d is not None: break
        if d is None: print('FALTA', tour, y, flush=True); continue
        d['tour'] = tour; d['anio'] = y
        print(tour, y, len(d), 'filas', flush=True)
        dfs.append(d)
T = pd.concat(dfs, ignore_index=True)
T.to_csv(os.path.join(OUT, 'tenis_data.csv.gz'), index=False)
print('tennis-data total', len(T), flush=True)

# ------------------------------------------------------------------ 2) sedes
MANUAL = {  # nombres ambiguos o que el geocodificador no encuentra bien: (lat, lon)
    'Halle': (52.060, 8.360), "'s-Hertogenbosch": (51.690, 5.300), 'Hertogenbosch': (51.690, 5.300), 'Rosmalen': (51.716, 5.365),
    'Newport': (41.490, -71.310), 'Charleston': (32.780, -79.930), 'Indian Wells': (33.724, -116.306), 'Queens Club': (51.487, -0.212),
    'London': (51.507, -0.128), 'Wimbledon': (51.434, -0.214), 'Paris': (48.857, 2.352), 'Melbourne': (-37.821, 144.978),
    'New York': (40.750, -73.846), 'Key Biscayne': (25.708, -80.159), 'Miami': (25.958, -80.239), 'Cincinnati': (39.349, -84.276),
    'Mason': (39.349, -84.276), 'Washington': (38.958, -77.038), 'Birmingham': (52.486, -1.890), 'Nottingham': (52.954, -1.150),
    'Eastbourne': (50.768, 0.284), 'Bastad': (56.426, 12.854), 'Gstaad': (46.475, 7.284), 'Kitzbuhel': (47.446, 12.392),
    'Bogota': (4.711, -74.072), 'Quito': (-0.180, -78.468), 'Madrid': (40.370, -3.688), 'Los Cabos': (23.050, -109.700),
    'Acapulco': (16.853, -99.823), 'Monte Carlo': (43.750, 7.440), 'Monaco': (43.750, 7.440), 'Rome': (41.933, 12.455),
    'Valencia': (39.470, -0.376), 'Portschach': (46.636, 14.160), 'St. Petersburg': (59.939, 30.316), 'Moscow': (55.756, 37.617),
    'Dallas': (32.777, -96.797), 'Delray Beach': (26.461, -80.073), 'Houston': (29.760, -95.370), 'Memphis': (35.150, -90.049),
    'San Jose': (37.339, -121.895), 'Stanford': (37.428, -122.170), 'Carlsbad': (33.158, -117.351), 'San Diego': (32.716, -117.161),
    'Atlanta': (33.749, -84.388), 'Winston-Salem': (36.100, -80.244), 'New Haven': (41.308, -72.928), 'Stuttgart': (48.776, 9.183),
    'Hamburg': (53.551, 9.994), 'Munich': (48.137, 11.576), 'Florianopolis': (-27.595, -48.548), 'Bogotá': (4.711, -74.072),
    'Cordoba': (-31.420, -64.188), 'Santiago': (-33.449, -70.669), 'Vina del Mar': (-33.024, -71.552), 'Sao Paulo': (-23.550, -46.633),
    'Rio de Janeiro': (-22.907, -43.173), 'Buenos Aires': (-34.604, -58.382), 'Costa Do Sauipe': (-12.420, -37.920),
    'Quebec City': (46.813, -71.208), 'Toronto': (43.653, -79.383), 'Montreal': (45.502, -73.567), 'Auckland': (-36.848, 174.763),
    'Hobart': (-42.882, 147.327), 'Sydney': (-33.869, 151.209), 'Brisbane': (-27.470, 153.026), 'Adelaide': (-34.929, 138.601),
    'Perth': (-31.950, 115.860), 'Doha': (25.286, 51.531), 'Dubai': (25.205, 55.271), 'Abu Dhabi': (24.454, 54.377),
    'Chennai': (13.083, 80.270), 'Pune': (18.520, 73.857), 'Bangalore': (12.972, 77.594), 'Mumbai': (19.076, 72.878),
    'Kuala Lumpur': (3.139, 101.687), 'Tokyo': (35.676, 139.650), 'Osaka': (34.694, 135.502), 'Beijing': (39.904, 116.407),
    'Shanghai': (31.230, 121.474), 'Shenzhen': (22.543, 114.058), 'Chengdu': (30.573, 104.066), 'Zhuhai': (22.271, 113.577),
    'Wuhan': (30.593, 114.305), 'Guangzhou': (23.129, 113.264), 'Tianjin': (39.343, 117.362), 'Nanchang': (28.682, 115.858),
    'Seoul': (37.567, 126.978), 'Bangkok': (13.756, 100.502), 'Hong Kong': (22.320, 114.170), 'Taipei': (25.033, 121.565),
    'Tashkent': (41.299, 69.240), 'Astana': (51.169, 71.449), 'Nur-Sultan': (51.169, 71.449), 'Almaty': (43.238, 76.946),
    'Bucharest': (44.426, 26.103), 'Istanbul': (41.008, 28.978), 'Antalya': (36.897, 30.713), 'Belgrade': (44.787, 20.457),
    'Zagreb': (45.815, 15.982), 'Umag': (45.432, 13.520), 'Sofia': (42.698, 23.322), 'Budapest': (47.498, 19.040),
    'Prague': (50.076, 14.438), 'Vienna': (48.208, 16.374), 'Linz': (48.306, 14.286), 'Basel': (47.560, 7.589),
    'Geneva': (46.204, 6.143), 'Lyon': (45.764, 4.836), 'Marseille': (43.297, 5.370), 'Montpellier': (43.611, 3.877),
    'Metz': (49.119, 6.176), 'Nice': (43.710, 7.262), 'Estoril': (38.705, -9.398), 'Lisbon': (38.722, -9.139),
    'Barcelona': (41.385, 2.173), 'Marbella': (36.510, -4.882), 'Mallorca': (39.570, 2.650), 'Rotterdam': (51.924, 4.478),
    'Antwerp': (51.219, 4.402), 'Brussels': (50.850, 4.352), 'Luxembourg': (49.612, 6.130), 'Stockholm': (59.329, 18.069),
    'Copenhagen': (55.676, 12.568), 'Helsinki': (60.170, 24.938), 'Oslo': (59.913, 10.752), 'Moscow ': (55.756, 37.617),
    'Kremlin Cup': (55.756, 37.617), 'Marrakech': (31.629, -7.981), 'Casablanca': (33.573, -7.590), 'Rabat': (34.020, -6.841),
    'Johannesburg': (-26.204, 28.047), 'Cairo': (30.044, 31.236), 'Tel Aviv': (32.085, 34.781), 'Ramat HaSharon': (32.146, 34.840),
    'Sopot': (54.442, 18.560), 'Warsaw': (52.230, 21.012), 'Katowice': (50.265, 19.024), 'Gdynia': (54.519, 18.531),
    'Bad Gastein': (47.115, 13.134), 'Bad Homburg': (50.229, 8.618), 'Berlin': (52.520, 13.405), 'Nurnberg': (49.452, 11.077),
    'Nuremberg': (49.452, 11.077), 'Palermo': (38.116, 13.361), 'Parma': (44.801, 10.328), 'Cagliari': (39.224, 9.122),
    'Florence': (43.770, 11.255), 'Naples': (40.852, 14.268), 'Milan': (45.464, 9.190), 'Turin': (45.070, 7.687),
    'Strasbourg': (48.573, 7.752), 'Rabat ': (34.020, -6.841), 'Bol': (43.262, 16.655), 'Portoroz': (45.514, 13.590),
    'Baku': (40.409, 49.867), 'Tbilisi': (41.716, 44.783), 'Guadalajara': (20.659, -103.349), 'Monterrey': (25.686, -100.316),
    'Merida': (20.967, -89.623), 'San Luis Potosi': (22.157, -100.986), 'Cleveland': (41.499, -81.694), 'Columbus': (39.961, -82.999),
    'Newport Beach': (33.619, -117.929), 'Indianapolis': (39.768, -86.158), 'Los Angeles': (34.052, -118.244), 'Seattle': (47.606, -122.332),
    'Ponte Vedra Beach': (30.240, -81.385), 'Amelia Island': (30.669, -81.462), 'Charlotte': (35.227, -80.843), 'Austin': (30.267, -97.743),
    'Hua Hin': (12.568, 99.958), 'Pattaya': (12.927, 100.877), 'Kaohsiung': (22.627, 120.301), 'Jiangxi': (28.682, 115.858),
    'Hiroshima': (34.385, 132.455), 'Nagoya': (35.181, 136.906), 'Ningbo': (29.868, 121.544), 'Hangzhou': (30.274, 120.155),
    'Zhengzhou': (34.747, 113.625), 'Monastir': (35.778, 10.826), 'Cluj-Napoca': (46.771, 23.624), 'Iasi': (47.158, 27.601),
    'Lausanne': (46.520, 6.633), 'Saint Petersburg': (59.939, 30.316), 'Petersburg': (59.939, 30.316),
}


def geocodificar(nombre):
    if nombre in MANUAL:
        lat, lon = MANUAL[nombre]
        return dict(lat=lat, lon=lon, fuente='manual')
    q = urllib.parse.quote(str(nombre).replace("'", ''))
    js = get(f'https://geocoding-api.open-meteo.com/v1/search?name={q}&count=10&language=en&format=json')
    res = (js or {}).get('results') or []
    if not res: return None
    r = max(res, key=lambda x: (x.get('population') or 0))
    return dict(lat=r['latitude'], lon=r['longitude'], pais=r.get('country'), fuente='geocoding', nombre_geo=r.get('name'), poblacion=r.get('population'))


T['fecha'] = pd.to_datetime(T['Date'], errors='coerce')
T = T[T.fecha.notna() & T['Location'].notna()]
SEDES = {}
for loc in sorted(T['Location'].astype(str).str.strip().unique()):
    g = geocodificar(loc)
    SEDES[loc] = g
    print('sede', loc, g, flush=True)
    time.sleep(0.2)

# ------------------------------------------------------------------ 3) tiempo (Open-Meteo archive, horario)
TIEMPO = {}
for loc, g in SEDES.items():
    if not g: continue
    fechas = sorted(T.loc[T['Location'].astype(str).str.strip() == loc, 'fecha'].dt.normalize().unique())
    # ventanas de fechas consecutivas (huecos ≤ 3 días)
    ven = []
    for f in fechas:
        f = pd.Timestamp(f)
        if ven and (f - ven[-1][1]).days <= 3: ven[-1][1] = f
        else: ven.append([f, f])
    for a, b in ven:
        a = a - pd.Timedelta(days=1)
        url = ('https://archive-api.open-meteo.com/v1/archive?' + urllib.parse.urlencode(dict(
            latitude=g['lat'], longitude=g['lon'], start_date=a.strftime('%Y-%m-%d'), end_date=b.strftime('%Y-%m-%d'),
            hourly='temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m', wind_speed_unit='kmh', timezone='auto')))
        js = get(url)
        if not js or 'hourly' not in js: print('sin tiempo', loc, a.date(), b.date(), flush=True); continue
        g['elev'] = js.get('elevation'); g['tz'] = js.get('timezone'); g['utc_offset'] = js.get('utc_offset_seconds')
        h = pd.DataFrame(js['hourly'])
        h['t'] = pd.to_datetime(h['time'])
        h = h[(h.t.dt.hour >= 11) & (h.t.dt.hour <= 19)]
        for dia, x in h.groupby(h.t.dt.date):
            TIEMPO[f'{loc}|{dia}'] = [round(float(x.temperature_2m.mean()), 1), round(float(x.temperature_2m.max()), 1),
                                     round(float(x.wind_speed_10m.mean()), 1), round(float(x.wind_gusts_10m.max()), 1),
                                     round(float(x.relative_humidity_2m.mean()), 0)]
        time.sleep(0.15)
    print('tiempo', loc, len(ven), 'ventanas · total días', len(TIEMPO), flush=True)
json.dump(SEDES, open(os.path.join(OUT, 'sedes_tenis.json'), 'w'), ensure_ascii=False, indent=0)
with gzip.open(os.path.join(OUT, 'tiempo_tenis.json.gz'), 'wt') as f:
    json.dump(dict(campos=['temp_media', 'temp_max', 'viento_medio_kmh', 'racha_max_kmh', 'humedad'], datos=TIEMPO), f)
print('fin tenis', len(SEDES), 'sedes', len(TIEMPO), 'días con tiempo', flush=True)
