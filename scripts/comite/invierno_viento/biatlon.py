"""Biatlón · descarga histórica de los PDFs públicos de la IBU (ibu.blob.core.windows.net: los mismos que enlazan la web
oficial y Wikipedia) + Open-Meteo por sede y día. Sin registro ni clave.
Por carrera de salida individual (sprint, individual, individual corto) guarda en datos/biat/pdf/<ruta>/:
  C73B.txt (resultados: dorsal, fallos tumbado/de pie, tiempo), C51A.txt (lista de salida con hora), C82.txt (resumen con
  el viento medido en el estadio 30 min antes, a la salida, 30 min después y al final).
Después datos/biat/meteo/<temporada>_<nivel>_<prueba>.json.gz (ERA5, previsión archivada y previsión del día anterior).
"""
import os, re, json, gzip, time, subprocess, urllib.parse
from datetime import datetime, timedelta
from comun import crudo, js, meteo

BL = 'https://ibu.blob.core.windows.net/docs/'
T0 = float(os.environ.get('INV_T0') or time.time()); LIMITE = 320 * 60
RAZAS = ['SMSP', 'SWSP', 'SMIN', 'SWIN', 'SMSI', 'SWSI']
SEDES = {  # campo de tiro (lat, lon); el resto se geocodifica con Open-Meteo
    'OSTERSUND': (63.168, 14.660), 'OESTERSUND': (63.168, 14.660), 'HOCHFILZEN': (47.465, 12.627), 'ANNECY': (45.940, 6.430), 'GRAND BORNAND': (45.940, 6.430),
    'OBERHOF': (50.705, 10.733), 'RUHPOLDING': (47.737, 12.668), 'ANTHOLZ': (46.880, 12.168), 'ANTERSELVA': (46.880, 12.168),
    'NOVE MESTO': (49.560, 16.080), 'OSLO': (59.963, 10.667), 'HOLMENKOLLEN': (59.963, 10.667), 'KONTIOLAHTI': (62.706, 29.832),
    'POKLJUKA': (46.335, 14.025), 'LENZERHEIDE': (46.733, 9.548), 'SOLDIER HOLLOW': (40.483, -111.508), 'SALT LAKE': (40.483, -111.508),
    'CANMORE': (51.090, -115.380), 'PYEONGCHANG': (37.663, 128.672), 'KHANTY': (61.030, 69.060), 'TYUMEN': (57.115, 65.700),
    'PRESQUE ISLE': (46.690, -68.020), 'FORT KENT': (47.245, -68.590), 'OTEPAA': (58.060, 26.490), 'MINSK': (54.060, 27.640),
    'ZHANGJIAKOU': (40.893, 115.470), 'BEIJING': (40.893, 115.470), 'SOCHI': (43.690, 40.290), 'SJUSJOEN': (61.120, 10.710),
    'IDRE': (61.860, 12.720), 'OBERTILLIACH': (46.710, 12.620), 'RIDNAUN': (46.900, 11.300), 'RIDANNA': (46.900, 11.300),
    'MARTELL': (46.530, 10.720), 'ARBER': (49.100, 13.130), 'OSRBLIE': (48.820, 19.520), 'BREZNO': (48.820, 19.520),
    'DUSZNIKI': (50.400, 16.390), 'BEITOSTOLEN': (61.250, 8.910), 'ALTENBERG': (50.760, 13.750), 'BANSKO': (41.840, 23.490),
    'FORNI AVOLTRI': (46.580, 12.780), 'VUOKATTI': (64.150, 28.270), 'LAKE PLACID': (44.270, -73.980), 'GURNIGEL': (46.750, 7.450),
    'HAANJA': (57.710, 27.050), 'JABLONEC': (50.720, 15.170), 'SOLLEFTEA': (63.170, 17.270), 'ARTS PARK': (40.893, 115.470),
    'GEILO': (60.530, 8.200), 'LANDGRAAF': (50.900, 6.020), 'PRALOGNAN': (45.380, 6.720), 'VAL MARTELLO': (46.530, 10.720),
}


def texto(b):
    p = '/tmp/x.pdf'; open(p, 'wb').write(b)
    return subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True, text=True).stdout


def doc(ruta, codigo):
    for v in (1, 2, 3):
        st, b = crudo(f'{BL}{ruta}/{codigo}_v{v}.pdf', n=2, timeout=40)
        if st == 200 and b[:4] == b'%PDF':
            return texto(b)
        if st != 404 and v == 1 and st != 200:
            time.sleep(1)
        if st == 404 and v >= 2:
            break
    return None


def cabecera(t):
    """fecha (ISO), hora de salida y hora de fin (local), en los dos formatos de PDF (2020-23 y 2023+)."""
    c = '\n'.join(t.splitlines()[:14])
    m = re.search(r'\b(?:MON|TUE|WED|THU|FRI|SAT|SUN) (\d{1,2} [A-Z]{3} \d{4})', c)
    h = re.search(r'START TIME:\s*(\d{1,2}:\d{2})', c); e = re.search(r'END TIME:\s*(\d{1,2}:\d{2})', c)
    if not (m and h):
        return None, None, None
    return datetime.strptime(m.group(1).title(), '%d %b %Y').date().isoformat(), h.group(1), e.group(1) if e else None


def fecha(t):
    return cabecera(t)[:2]


def sede(t, cache):
    lin = [l.strip() for l in t.splitlines()[:14] if l.strip()]
    clave = ' | '.join(lin[:5]).upper()
    if clave in cache:
        return cache[clave]
    u = clave.replace('Ö', 'O').replace('Ä', 'A').replace('Å', 'A').replace('Ø', 'O').replace('-', ' ')
    for k, v in SEDES.items():
        if k in u:
            cache[clave] = {'lat': v[0], 'lon': v[1], 'src': 'tabla', 'k': k}; return cache[clave]
    res = None
    lugar = lin[1] if len(lin) > 1 else ''
    for q in [lugar.split('-')[0].split('/')[0].title().strip()]:
        d = js('https://geocoding-api.open-meteo.com/v1/search?' + urllib.parse.urlencode({'name': q, 'count': 5})) or {}
        c = d.get('results') or []
        if c:
            res = {'lat': c[0]['latitude'], 'lon': c[0]['longitude'], 'src': 'geo', 'nom': c[0].get('name'), 'pais': c[0].get('country')}
            break
    cache[clave] = res
    return res


def asegurar_meteo(d, t, cache):
    f = os.path.join(d, 'meteo.json.gz')
    if os.path.exists(f):
        try:
            if (json.load(gzip.open(f)).get('era5') or {}).get('timezone') not in (None, 'GMT'):
                return
        except Exception:
            pass
    dia, hora = fecha(t)
    g = sede(t, cache)
    if not (dia and g):
        print('sin fecha/sede', d, dia, g); return
    d1 = (datetime.fromisoformat(dia) + timedelta(days=1)).isoformat()[:10]
    m = meteo(g['lat'], g['lon'], dia, d1, tz='auto')  # hora local, como los PDF
    m['geo'] = g
    json.dump(m, gzip.open(f, 'wt'))


def main(DIR, extra):
    B = os.path.join(DIR, 'biat'); os.makedirs(os.path.join(B, 'meteo'), exist_ok=True)
    geo_f = os.path.join(B, 'geo.json'); cache = json.load(open(geo_f)) if os.path.exists(geo_f) else {}
    hecho_f = os.path.join(B, 'vacias.json'); vacias = set(json.load(open(hecho_f))) if os.path.exists(hecho_f) else set()
    temporadas = [f'{a % 100:02d}{(a + 1) % 100:02d}' for a in range(2026, 2009, -1)]
    if extra:
        temporadas = [s for s in temporadas if s in extra.split(',')] or temporadas
    n = 0
    for s in temporadas:
        for nivel in ('SWRL', 'SIBU'):
            fallos_seguidos = 0
            for ev in [f'CP{i:02d}' for i in range(1, 13)] + ['CH01', 'OG01']:
                if time.time() - T0 > LIMITE:
                    break
                hay = False
                for raza in RAZAS:
                    ruta = f'{s}/BT/{nivel}/{ev}/{raza}'
                    d = os.path.join(B, 'pdf', ruta)
                    if os.path.exists(os.path.join(d, 'C73B.txt')):
                        hay = True; asegurar_meteo(d, open(os.path.join(d, 'C73B.txt')).read(), cache); continue
                    if ruta in vacias and s != '2627':
                        continue
                    t = doc(ruta, 'C73B')
                    if not t:
                        vacias.add(ruta); continue
                    hay = True; os.makedirs(d, exist_ok=True)
                    open(os.path.join(d, 'C73B.txt'), 'w').write(t)
                    for c in ('C51A', 'C82'):
                        x = doc(ruta, c)
                        if x:
                            open(os.path.join(d, c + '.txt'), 'w').write(x)
                    n += 1
                    asegurar_meteo(d, t, cache)
                fallos_seguidos = 0 if hay else fallos_seguidos + 1
                if fallos_seguidos >= 4 and ev.startswith('CP'):
                    # pasada la última prueba de la temporada: saltar a CH01/OG01
                    continue
            json.dump(sorted(vacias), open(hecho_f, 'w'))
            json.dump(cache, open(geo_f, 'w'), indent=0)
            print(s, nivel, 'carreras nuevas acumuladas', n, flush=True)
