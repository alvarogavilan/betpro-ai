"""Datos para «NFL viento plus» (se ejecuta en GitHub Actions, red abierta). Solo fuentes gratis y sin registro.
Etapas:
  orient : OpenStreetMap (Overpass) → eje largo del campo de cada estadio (grados 0-180)          → orient.json
  era5   : Open-Meteo archive (reanálisis ERA5, tiempo REAL) a la hora del saque y 3 h siguientes, 2006-2026
           (viento medio, dirección, rachas, lluvia, nieve, temperatura)                         → era5.jsonl.gz
  prev   : Open-Meteo historical-forecast (previsión a corto plazo archivada, 2022-2026)          → prev.jsonl.gz
  runs   : Open-Meteo previous-runs (lo que preveía el modelo 1..6 días ANTES) 2021-2026          → runs.jsonl.gz
  espn   : ESPN core API odds (apertura y cierre del total con cuotas), partidos 2019-2026        → espn_odds.jsonl.gz
Uso: python3 -I datos.py <etapa> <games.csv> <dir_salida>"""
import sys, os, json, gzip, csv, time, math, random, urllib.request, urllib.parse, urllib.error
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
NY, UTC = ZoneInfo('America/New_York'), ZoneInfo('UTC')


def log(*a): print(f'[{(time.time() - T0) / 60:6.1f} min]', *a, flush=True)


def get(url, pausa=0.0, n=6, texto=False, data=None):
    host = urllib.parse.urlparse(url).netloc
    for i in range(n):
        if pausa: time.sleep(pausa)
        try:
            req = urllib.request.Request(url, headers=CAB, data=data)
            with urllib.request.urlopen(req, timeout=120) as r:
                b = r.read(); HTTP[host + ' ok'] += 1
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return b.decode() if texto else json.loads(b)
        except urllib.error.HTTPError as e:
            HTTP[f'{host} {e.code}'] += 1
            if e.code == 429: time.sleep(65 * (i + 1)); continue
            if e.code in (500, 502, 503, 504): time.sleep(min(60, 3 * 2 ** i)); continue
            if HTTP[f'{host} {e.code}'] <= 3: log('HTTP', e.code, url[:220], e.read()[:200])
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
        if t > datetime.now(UTC) + timedelta(days=5): continue
        r['t0'] = t; out.append(r)
    return out


def horas(d, t0, var):
    """valores horarios de la hora del saque y las 3 siguientes."""
    H = (d or {}).get('hourly') or {}
    tt = H.get('time') or []
    k = t0.strftime('%Y-%m-%dT%H:00')
    if k not in tt: return None
    i = tt.index(k)
    return {v: (H.get(v) or [None] * len(tt))[i:i + 4] for v in var}


def meteo(base, var, desde, extra='', pausa=0.9, nombre='x'):
    out = []; G = partidos(desde)
    log(nombre, 'partidos', len(G))
    for j, r in enumerate(G):
        lat, lon = EST[r['stadium_id']]; t0 = r['t0']
        d0 = t0.strftime('%Y-%m-%d'); d1 = (t0 + timedelta(hours=5)).strftime('%Y-%m-%d')
        u = f'{base}?latitude={lat}&longitude={lon}&start_date={d0}&end_date={d1}&hourly={",".join(var)}&wind_speed_unit=mph&timezone=UTC{extra}'
        d = get(u, pausa=pausa)
        h = horas(d, t0, var)
        if nombre == 'runs' and h and all(x is None for x in h.get('wind_speed_10m_previous_day1', [None])):
            d = get(u + '&models=gfs_seamless', pausa=pausa); h2 = horas(d, t0, var)
            if h2: h = h2; h['modelo'] = 'gfs_seamless'
        out.append({'game_id': r['game_id'], 'h': h})
        if j % 250 == 0: log(nombre, j, '/', len(G), dict(HTTP))
    return out


V6 = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'precipitation', 'snowfall', 'temperature_2m']
if ETAPA == 'orient':
    res = {}
    for sid, (lat, lon) in EST.items():
        q = f'[out:json][timeout:60];(way(around:450,{lat},{lon})[leisure=pitch];way(around:450,{lat},{lon})[leisure=stadium];);out geom tags;'
        d = get('https://overpass-api.de/api/interpreter', pausa=2, data=urllib.parse.urlencode({'data': q}).encode())
        cand = []
        for w in (d or {}).get('elements', []):
            g = w.get('geometry') or []
            if len(g) < 4: continue
            if g[0] == g[-1] or (g[0]['lat'], g[0]['lon']) == (g[-1]['lat'], g[-1]['lon']): g = g[:-1]
            x0 = sum(p['lon'] for p in g) / len(g); y0 = sum(p['lat'] for p in g) / len(g)
            P = [((p['lon'] - x0) * 111320 * math.cos(math.radians(y0)), (p['lat'] - y0) * 110540) for p in g]
            mejor = None                                          # rectángulo de área mínima (prueba la dirección de cada lado)
            for k in range(len(P)):
                (ax, ay), (bx, by) = P[k], P[(k + 1) % len(P)]
                if (ax, ay) == (bx, by): continue
                ang = math.atan2(by - ay, bx - ax); ca, sa = math.cos(ang), math.sin(ang)
                u = [a * ca + b * sa for a, b in P]; v = [-a * sa + b * ca for a, b in P]
                du, dv = max(u) - min(u), max(v) - min(v)
                if mejor is None or du * dv < mejor[0]:
                    mejor = (du * dv, du, dv, ang) if du >= dv else (du * dv, dv, du, ang + math.pi / 2)
            _, L, W, ang = mejor
            rumbo = (90 - math.degrees(ang)) % 180                # rumbo del eje largo desde el norte
            dist = math.hypot((x0 - lon) * 111320 * math.cos(math.radians(lat)), (y0 - lat) * 110540)
            cand.append({'tags': w.get('tags', {}), 'largo': round(L), 'ancho': round(W), 'rumbo': round(rumbo, 1), 'dist': round(dist), 'geom': [(round(p['lat'], 6), round(p['lon'], 6)) for p in g]})
        # el campo de juego: pitch con medidas de campo de fútbol americano (~110 x 49 m) más cercano
        camp = [c for c in cand if c['tags'].get('leisure') == 'pitch' and 85 <= c['largo'] <= 160 and 35 <= c['ancho'] <= 90]
        camp.sort(key=lambda c: (c['tags'].get('sport') not in ('american_football', 'football', 'soccer;american_football', 'american_football;soccer'), c['dist']))
        res[sid] = {'elegido': camp[0] if camp else None, 'candidatos': cand[:12]}
        log(sid, res[sid]['elegido'])
    json.dump(res, open(os.path.join(OUT, 'orient.json'), 'w'), ensure_ascii=False, indent=1)
elif ETAPA == 'era5':
    wjsonl('era5.jsonl.gz', meteo('https://archive-api.open-meteo.com/v1/archive', V6, 2006, nombre='era5', pausa=0.8))
elif ETAPA == 'prev':
    wjsonl('prev.jsonl.gz', meteo('https://historical-forecast-api.open-meteo.com/v1/forecast', V6, 2022, nombre='prev', pausa=0.8))
elif ETAPA == 'runs':
    var = [f'wind_speed_10m_previous_day{k}' for k in range(1, 7)] + ['wind_speed_10m', 'wind_gusts_10m_previous_day1', 'wind_direction_10m_previous_day1', 'precipitation_previous_day1']
    wjsonl('runs.jsonl.gz', meteo('https://previous-runs-api.open-meteo.com/v1/forecast', var, 2021, nombre='runs', pausa=0.8))
elif ETAPA == 'espn':
    G = [r for r in csv.DictReader(open(GAMES)) if int(r['season']) >= 2019 and r['espn'] not in ('', 'NA') and r['result'] not in ('', 'NA')]
    log('espn partidos', len(G)); out = []

    def limpiar(x):
        if isinstance(x, dict): return {k: limpiar(v) for k, v in x.items() if not k.startswith('$') and k not in ('links', 'propBets') and not (isinstance(v, dict) and set(v) == {'$ref'})}
        if isinstance(x, list): return [limpiar(v) for v in x]
        return x
    for j, r in enumerate(G):
        i = r['espn']
        d = get(f'https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/{i}/competitions/{i}/odds?limit=50', pausa=0.15)
        out.append({'game_id': r['game_id'], 'espn': i, 'odds': limpiar((d or {}).get('items') or [])})
        if j == 5: log('ejemplo', json.dumps(out[-1])[:2500])
        if j % 300 == 0: log('espn', j, '/', len(G), dict(HTTP))
    wjsonl('espn_odds.jsonl.gz', out)
elif ETAPA == 'poly':
    # Polymarket NFL (serie 12185): totales del partido, de la 1.ª mitad y de equipo, con sus operaciones REALES (data-api v2 /trades)
    PG, DA = 'https://gamma-api.polymarket.com', 'https://data-api.polymarket.com'
    arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])
    def ts(x):
        try: return datetime.fromisoformat(str(x).replace('Z', '+00:00').replace(' ', 'T')).timestamp()
        except Exception: return None
    evs, cur = [], None
    for _ in range(100):
        js = get(f'{PG}/events/keyset?series_id=12185&closed=true&limit=100&order=startDate&ascending=false' + (f'&after_cursor={cur}' if cur else ''), pausa=0.3)
        if not js: break
        e = js.get('events') or js.get('data') or []; evs += e; cur = js.get('next_cursor')
        if not cur or not e: break
    log('eventos NFL cerrados', len(evs))
    out = []
    for e in evs:
        for m in e.get('markets') or []:
            t = m.get('sportsMarketType')
            if t not in ('totals', 'first_half_totals', 'team_totals', 'first_half_team_totals'): continue
            ko = ts(m.get('gameStartTime')) or ts(e.get('startTime'))
            if not ko: continue
            tr, url = [], f'{DA}/v2/trades?' + urllib.parse.urlencode({'condition': m.get('conditionId'), 'limit': 1000})
            for _ in range(20):
                js = get(url, pausa=0.12)
                if not isinstance(js, dict): break
                dat = js.get('data') or []
                for x in dat:
                    try:
                        tsx = int(x['timestamp'])
                        if ko - 3 * 86400 <= tsx <= ko: tr.append([tsx, float(x['price']), float(x.get('size') or 0), str(x.get('side')).upper(), x.get('outcome_index'), x.get('outcome')])
                    except Exception: pass
                c2 = (js.get('pagination') or {}).get('next_cursor')
                if not dat or not c2 or min(int(x.get('timestamp') or 0) for x in dat) < ko - 3 * 86400: break
                url = f'{DA}/v2/trades?' + urllib.parse.urlencode({'condition': m.get('conditionId'), 'cursor': c2})
            out.append({'ev': e.get('title'), 'tipo': t, 'q': m.get('question'), 'line': m.get('line'), 'ko': ko, 'outcomes': arr(m.get('outcomes')),
                        'precios_fin': arr(m.get('outcomePrices')), 'vol': m.get('volume'), 'fees': m.get('feesEnabled'), 'trades': tr})
            if len(out) % 200 == 0: log('poly', len(out), dict(HTTP))
    log('mercados', len(out), Counter(x['tipo'] for x in out))
    wjsonl('poly_nfl.jsonl.gz', out)
log('fin', dict(HTTP))
