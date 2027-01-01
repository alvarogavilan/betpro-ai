"""Datos para «NFL viento fino» (GitHub Actions, red abierta). Solo fuentes gratis y sin registro.
Etapas:
  orient : OpenStreetMap (Overpass, varios espejos) → eje del campo de los estadios al aire libre que faltaban en nfl_viento_plus
           (BUF, PIT, TAM, OAK, SDG, SFO00, NYC00, LAX97) con radio 900 m; guarda todos los candidatos         → orient2.json
  cielo  : Open-Meteo archive (ERA5) a la hora del saque y 3 h siguientes, 2006-2026: nubes (total/bajas), radiación
           directa, humedad relativa, punto de rocío, temperatura                                               → cielo.jsonl.gz
  vis    : Open-Meteo historical-forecast 2022-2026: visibilidad, nubes bajas, weather_code (niebla 45/48)     → vis.jsonl.gz
  metar  : observaciones METAR/ASOS del aeropuerto más cercano (Iowa Environmental Mesonet, gratis): visibilidad, capas de
           nubes (tipo y altura), temperatura, rocío, viento, fenómenos (niebla FG/BR, lluvia, nieve), de −1 h a +4 h del
           saque, 2006-2026. Una petición por estación y temporada (agosto-febrero)                         → metar.jsonl.gz
  (22/12: Open-Meteo no respondía desde GitHub Actions —«handshake timed out»— y las etapas cielo/vis no dieron datos)
Uso: python3 -I datos.py <etapa> <games.csv> <dir_salida>"""
import sys, os, json, gzip, csv, time, math, urllib.request, urllib.parse, urllib.error
from collections import Counter
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

ETAPA, GAMES, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
T0 = time.time(); HTTP = Counter()
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
EST = {'ATL97': (33.7554, -84.4008), 'BAL00': (39.2780, -76.6227), 'BOS00': (42.0909, -71.2643), 'BUF00': (42.7738, -78.7870),
       'CAR00': (35.2258, -80.8528), 'CHI98': (41.8623, -87.6167), 'CIN00': (39.0955, -84.5161), 'CLE00': (41.5061, -81.6995),
       'DAL00': (32.7473, -97.0945), 'DAL99': (32.8400, -96.9110), 'DEN00': (39.7439, -105.0201), 'GNB00': (44.5013, -88.0622),
       'HOU00': (29.6847, -95.4107), 'IND00': (39.7601, -86.1639), 'JAX00': (30.3239, -81.6373), 'KAN00': (39.0489, -94.4839),
       'LAX97': (33.8644, -118.2611), 'LAX99': (34.0141, -118.2879), 'MIA00': (25.9580, -80.2389), 'MIN98': (44.9765, -93.2246),
       'NAS00': (36.1665, -86.7713), 'NYC00': (40.8124, -74.0768), 'NYC01': (40.8135, -74.0745), 'OAK00': (37.7516, -122.2005),
       'PHI00': (39.9008, -75.1675), 'PHO00': (33.5276, -112.2626), 'PIT00': (40.4468, -80.0158), 'SDG00': (32.7831, -117.1196),
       'SEA00': (47.5952, -122.3316), 'SFO00': (37.7136, -122.3863), 'SFO01': (37.4030, -121.9700), 'TAM00': (27.9759, -82.5033),
       'WAS00': (38.9078, -76.8645)}
METAR = {'BAL00': 'BWI', 'BOS00': 'OWD', 'BUF00': 'BUF', 'CAR00': 'CLT', 'CHI98': 'MDW', 'CIN00': 'LUK', 'CLE00': 'BKL', 'DEN00': 'DEN',
         'GNB00': 'GRB', 'JAX00': 'JAX', 'KAN00': 'MKC', 'LAX97': 'TOA', 'LAX99': 'CQT', 'MIA00': 'OPF', 'MIN98': 'MSP', 'NAS00': 'BNA',
         'NYC00': 'TEB', 'NYC01': 'TEB', 'OAK00': 'OAK', 'PHI00': 'PHL', 'PIT00': 'AGC', 'SDG00': 'SAN', 'SEA00': 'BFI', 'SFO00': 'SFO',
         'SFO01': 'SJC', 'TAM00': 'TPA', 'WAS00': 'DCA'}
FALTAN = ['BUF00', 'PIT00', 'TAM00', 'OAK00', 'SDG00', 'SFO00', 'NYC00', 'LAX97']
NY, UTC = ZoneInfo('America/New_York'), ZoneInfo('UTC')


def log(*a): print(f'[{(time.time() - T0) / 60:6.1f} min]', *a, flush=True)


def get(url, pausa=0.0, n=6, data=None, texto=False):
    host = urllib.parse.urlparse(url).netloc
    for i in range(n):
        if pausa: time.sleep(pausa)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB, data=data), timeout=120) as r:
                b = r.read(); HTTP[host + ' ok'] += 1
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return b.decode() if texto else json.loads(b)
        except urllib.error.HTTPError as e:
            HTTP[f'{host} {e.code}'] += 1
            if e.code == 429: time.sleep(65 * (i + 1)); continue
            if e.code in (500, 502, 503, 504): time.sleep(min(60, 3 * 2 ** i)); continue
            if HTTP[f'{host} {e.code}'] <= 3: log('HTTP', e.code, url[:200], e.read()[:200])
            return None
        except Exception as e:
            HTTP[host + ' exc'] += 1
            if HTTP[host + ' exc'] <= 3: log('excepción', url[:160], repr(e)[:160])
            time.sleep(min(30, 2 ** i))
    return None


def wjsonl(nombre, filas):
    with gzip.open(os.path.join(OUT, nombre), 'wt') as f:
        for r in filas: f.write(json.dumps(r, separators=(',', ':')) + '\n')
    log('escrito', nombre, len(filas), dict(HTTP))


def partidos(desde):
    out = []
    for r in csv.DictReader(open(GAMES)):
        if int(r['season']) < desde or r['location'] != 'Home' or r['stadium_id'] not in EST: continue
        if r['roof'] not in ('outdoors', 'open'): continue
        t = datetime.fromisoformat(f"{r['gameday']}T{r['gametime'] or '13:00'}").replace(tzinfo=NY).astimezone(UTC)
        if t > datetime.now(UTC) - timedelta(days=1): continue
        r['t0'] = t; out.append(r)
    return out


def meteo(base, var, desde, pausa=0.8, nombre='x'):
    out = []; G = partidos(desde)
    log(nombre, 'partidos', len(G))
    for j, r in enumerate(G):
        lat, lon = EST[r['stadium_id']]; t0 = r['t0']
        d0 = t0.strftime('%Y-%m-%d'); d1 = (t0 + timedelta(hours=5)).strftime('%Y-%m-%d')
        d = get(f'{base}?latitude={lat}&longitude={lon}&start_date={d0}&end_date={d1}&hourly={",".join(var)}&wind_speed_unit=mph&timezone=UTC', pausa=pausa)
        H = (d or {}).get('hourly') or {}; tt = H.get('time') or []; k = t0.strftime('%Y-%m-%dT%H:00')
        h = {v: (H.get(v) or [None] * len(tt))[tt.index(k):tt.index(k) + 4] for v in var} if k in tt else None
        out.append({'game_id': r['game_id'], 'h': h})
        if j % 250 == 0: log(nombre, j, '/', len(G), dict(HTTP))
    return out


def eje(g):
    if g[0] == g[-1] or (g[0]['lat'], g[0]['lon']) == (g[-1]['lat'], g[-1]['lon']): g = g[:-1]
    x0 = sum(p['lon'] for p in g) / len(g); y0 = sum(p['lat'] for p in g) / len(g)
    P = [((p['lon'] - x0) * 111320 * math.cos(math.radians(y0)), (p['lat'] - y0) * 110540) for p in g]
    mejor = None
    for k in range(len(P)):
        (ax, ay), (bx, by) = P[k], P[(k + 1) % len(P)]
        if (ax, ay) == (bx, by): continue
        ang = math.atan2(by - ay, bx - ax); ca, sa = math.cos(ang), math.sin(ang)
        u = [a * ca + b * sa for a, b in P]; v = [-a * sa + b * ca for a, b in P]
        du, dv = max(u) - min(u), max(v) - min(v)
        if mejor is None or du * dv < mejor[0]:
            mejor = (du * dv, du, dv, ang) if du >= dv else (du * dv, dv, du, ang + math.pi / 2)
    _, L, W, ang = mejor
    return x0, y0, L, W, (90 - math.degrees(ang)) % 180


if ETAPA == 'orient':
    ESPEJOS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
               'https://overpass.private.coffee/api/interpreter']
    res = {}
    for sid in FALTAN:
        lat, lon = EST[sid]; d = None
        q = f'[out:json][timeout:90];(way(around:900,{lat},{lon})[leisure=pitch];way(around:900,{lat},{lon})[leisure=stadium];way(around:900,{lat},{lon})[building=stadium];);out geom tags;'
        for url in ESPEJOS * 3:
            d = get(url, pausa=5, n=2, data=urllib.parse.urlencode({'data': q}).encode())
            if d and d.get('elements'): break
        cand = []
        for w in (d or {}).get('elements', []):
            g = w.get('geometry') or []
            if len(g) < 4: continue
            x0, y0, L, W, rumbo = eje(g)
            dist = math.hypot((x0 - lon) * 111320 * math.cos(math.radians(lat)), (y0 - lat) * 110540)
            cand.append({'id': w.get('id'), 'tags': w.get('tags', {}), 'largo': round(L), 'ancho': round(W), 'rumbo': round(rumbo, 1),
                         'dist': round(dist), 'centro': (round(y0, 6), round(x0, 6))})
        cand.sort(key=lambda c: c['dist'])
        res[sid] = {'candidatos': cand[:40]}
        log(sid, len(cand), [(c['tags'].get('leisure') or c['tags'].get('building'), c['tags'].get('name'), c['largo'], c['ancho'], c['rumbo'], c['dist']) for c in cand[:8]])
    json.dump(res, open(os.path.join(OUT, 'orient2.json'), 'w'), ensure_ascii=False, indent=1)
elif ETAPA == 'cielo':
    V = ['cloud_cover', 'cloud_cover_low', 'direct_radiation', 'shortwave_radiation', 'relative_humidity_2m', 'dew_point_2m', 'temperature_2m']
    wjsonl('cielo.jsonl.gz', meteo('https://archive-api.open-meteo.com/v1/archive', V, 2006, nombre='cielo'))
elif ETAPA == 'vis':
    V = ['visibility', 'cloud_cover_low', 'cloud_cover', 'weather_code', 'direct_radiation', 'wind_speed_10m', 'wind_direction_10m']
    wjsonl('vis.jsonl.gz', meteo('https://historical-forecast-api.open-meteo.com/v1/forecast', V, 2022, nombre='vis'))
elif ETAPA == 'metar':
    G = [r for r in partidos(2006) if r['stadium_id'] in METAR]
    por = {}
    for r in G:
        t = r['t0']; temp = t.year if t.month >= 7 else t.year - 1
        por.setdefault((METAR[r['stadium_id']], temp), []).append(r)
    log('metar: partidos', len(G), 'estación-temporada', len(por))
    out = []
    for j, ((est, temp), rs) in enumerate(sorted(por.items())):
        q = [('station', est)] + [('data', v) for v in ('vsby', 'skyc1', 'skyl1', 'skyc2', 'skyl2', 'skyc3', 'skyl3', 'tmpf', 'dwpf', 'sknt', 'drct', 'gust', 'wxcodes')] + \
            [('year1', temp), ('month1', 8), ('day1', 1), ('year2', temp + 1), ('month2', 2), ('day2', 28), ('tz', 'Etc/UTC'), ('format', 'onlycomma'),
             ('latlon', 'no'), ('missing', 'M'), ('trace', 'T'), ('direct', 'no'), ('report_type', 3), ('report_type', 4)]
        txt = get('https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?' + urllib.parse.urlencode(q), pausa=1.5, texto=True) or ''
        filas = list(csv.DictReader(txt.splitlines()))
        obs = []
        for x in filas:
            try: obs.append((datetime.fromisoformat(x['valid'].replace(' ', 'T')).replace(tzinfo=UTC), x))
            except Exception: pass
        for r in rs:
            a, b = r['t0'] - timedelta(hours=1), r['t0'] + timedelta(hours=4)
            o = [{k: v for k, v in x.items() if k != 'station'} for t, x in obs if a <= t <= b]
            out.append({'game_id': r['game_id'], 'est': est, 'obs': o})
        if j % 25 == 0: log('metar', j, '/', len(por), est, temp, 'filas', len(filas), dict(HTTP))
    wjsonl('metar.jsonl.gz', out)
log('fin', dict(HTTP))
