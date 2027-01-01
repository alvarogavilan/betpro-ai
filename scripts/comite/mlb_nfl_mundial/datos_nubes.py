"""Descarga (GitHub Actions, red abierta) para el top 10 mundial, puntos 5-7 (MLB nubes, jet lag, crepúsculo).
Hilos en paralelo, uno por servidor:
  prev  : Open-Meteo historical-forecast (previsión archivada) 2022-2026, cloud_cover/low/shortwave por estadio → nubes_prev.json.gz
  arch  : Open-Meteo archive (ERA5, MEDIDO/reanálisis) 2010-2021, mismas variables                          → nubes_arch.json.gz
  power : NASA POWER horario CLOUD_AMT, ALLSKY_SFC_SW_DWN, CLRSKY_SFC_SW_DWN 2010-2026 (contraste)         → nubes_power.json.gz
  ks    : boxscore StatsAPI: ponches, jonrones, bateos de cada equipo y ponches del abridor                  → ks.jsonl.gz
Lee partidos.jsonl.gz y estadios.json (rama mlb-fisico-datos) de <dir_cal>. Solo sedes que no son domo fijo.
Uso: python3 -I datos_nubes.py <dir_cal> <dir_salida>"""
import sys, os, json, gzip, time, random, threading
import urllib.request, urllib.parse, urllib.error
from collections import defaultdict, Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta

CAL, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
PRES = float(os.environ.get('PRESUPUESTO_MIN', '330')) * 60
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
HTTP = Counter()
_lock = threading.Lock()
_next = {}


def log(*a):
    print(f'[{(time.time() - T0) / 60:6.1f} min]', *a, flush=True)


def get(url, rps=10, n=6, espera429=60):
    host = urllib.parse.urlparse(url).netloc
    for i in range(n):
        with _lock:
            ahora = time.time(); t = max(ahora, _next.get(host, 0)); _next[host] = t + 1 / rps
        if t > ahora:
            time.sleep(t - ahora)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=180) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b':
                    b = gzip.decompress(b)
                HTTP[host + ' ok'] += 1
                return json.loads(b)
        except urllib.error.HTTPError as e:
            HTTP[f'{host} {e.code}'] += 1
            if e.code == 429:
                log('429', host, 'espera', espera429 * (i + 1)); time.sleep(espera429 * (i + 1)); continue
            if e.code in (500, 502, 503, 504):
                time.sleep(min(60, 2 ** i + random.random())); continue
            if HTTP[f'{host} {e.code}'] <= 3:
                log('HTTP', e.code, url[:200])
            return None
        except Exception as e:
            HTTP[host + ' exc'] += 1
            if HTTP[host + ' exc'] <= 3:
                log('excepción', url[:160], repr(e)[:160])
            time.sleep(min(30, 2 ** i))
    return None


juegos = [json.loads(l) for l in gzip.open(os.path.join(CAL, 'partidos.jsonl.gz'), 'rt')]
estadios = {int(k): v for k, v in json.load(open(os.path.join(CAL, 'estadios.json'))).items()}
HOY = (datetime.utcnow() - timedelta(days=3)).strftime('%Y-%m-%d')


def sedes(temporadas):
    por = defaultdict(set)
    for j in juegos:
        e = estadios.get(j.get('venue'))
        if j['temp'] in temporadas and e and e.get('lat') is not None and j.get('fecha') and (e.get('techo') or '') != 'Dome':
            por[(round(e['lat'], 3), round(e['lon'], 3), j['temp'])].add(j['fecha'])
    return por


VARS = 'cloud_cover,cloud_cover_low,shortwave_radiation'


def om(nombre, base, temporadas, rps):
    por = sedes(temporadas); res = {}
    log(nombre, 'sedes-temporada', len(por))
    for i, ((la, lo, s), fs) in enumerate(sorted(por.items(), key=lambda x: (-x[0][2], x[0]))):
        if time.time() - T0 > PRES:
            log(nombre, 'presupuesto agotado'); break
        a, b = min(fs), min(max(fs), HOY)
        if a > b:
            continue
        d = get(f'{base}?latitude={la}&longitude={lo}&start_date={a}&end_date={b}&hourly={VARS}&timezone=UTC', rps=rps, n=8, espera429=300)
        h = (d or {}).get('hourly')
        if h:
            res[f'{la},{lo},{s}'] = h
        if i % 20 == 0:
            log(' ', nombre, i, '/', len(por), dict(HTTP))
            json.dump(res, gzip.open(os.path.join(OUT, f'{nombre}.json.gz'), 'wt'))
    json.dump(res, gzip.open(os.path.join(OUT, f'{nombre}.json.gz'), 'wt'))
    log(nombre, 'hecho', len(res))


def hilo_om():
    om('nubes_prev', 'https://historical-forecast-api.open-meteo.com/v1/forecast', [2022, 2023, 2024, 2025, 2026], 1 / 12)
    om('nubes_arch', 'https://archive-api.open-meteo.com/v1/archive', list(range(2010, 2022)), 1 / 12)


def hilo_power():
    por = sedes(list(range(2010, 2027))); res = {}
    log('POWER sedes-temporada', len(por))

    def uno(item):
        (la, lo, s), fs = item
        a = min(fs).replace('-', ''); b = min(max(fs), HOY).replace('-', '')
        if a > b:
            return None, None
        d = get('https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=CLOUD_AMT,ALLSKY_SFC_SW_DWN,CLRSKY_SFC_SW_DWN'
                f'&community=RE&latitude={la}&longitude={lo}&start={a}&end={b}&format=JSON&time-standard=UTC', rps=2)
        P = (d or {}).get('properties', {}).get('parameter', {})
        if not P:
            return f'{la},{lo},{s}', None
        ks = sorted(P.get('CLOUD_AMT', {}) or P.get('ALLSKY_SFC_SW_DWN', {}))
        return f'{la},{lo},{s}', {'t': ks, **{v: [P[v].get(k) for k in ks] for v in P}}

    with ThreadPoolExecutor(3) as ex:
        for i, (k, v) in enumerate(ex.map(uno, por.items())):
            if v:
                res[k] = v
            if i % 50 == 0:
                log('  POWER', i, '/', len(por))
    json.dump(res, gzip.open(os.path.join(OUT, 'nubes_power.json.gz'), 'wt'))
    log('POWER hecho', len(res))


def hilo_ks():
    js = [j for j in juegos if j.get('codigo') == 'F' and j.get('pk')]
    log('boxscores (ponches) a pedir', len(js))
    out = []

    def uno(j):
        d = get(f"https://statsapi.mlb.com/api/v1/game/{j['pk']}/boxscore", rps=15)
        if not d:
            return None
        r = {'pk': j['pk']}
        for lado, k in (('home', 'l'), ('away', 'v')):
            T = (d.get('teams') or {}).get(lado) or {}
            bt = (T.get('teamStats') or {}).get('batting') or {}
            r['k_' + k] = bt.get('strikeOuts'); r['hr_' + k] = bt.get('homeRuns'); r['h_' + k] = bt.get('hits')
            r['bb_' + k] = bt.get('baseOnBalls'); r['pa_' + k] = bt.get('plateAppearances')
            ps = T.get('pitchers') or []
            if ps:
                p = ((T.get('players') or {}).get(f'ID{ps[0]}') or {}).get('stats', {}).get('pitching', {})
                r['sp_' + k] = ps[0]; r['spk_' + k] = p.get('strikeOuts')
        return r

    with ThreadPoolExecutor(10) as ex:
        futs = [ex.submit(uno, j) for j in js]
        for i, f in enumerate(as_completed(futs)):
            r = f.result()
            if r:
                out.append(r)
            if i % 5000 == 0:
                log('  ks', i, '/', len(js))
    with gzip.open(os.path.join(OUT, 'ks.jsonl.gz'), 'wt') as f:
        for r in out:
            f.write(json.dumps(r, separators=(',', ':')) + '\n')
    log('ks hecho', len(out))


hs = [threading.Thread(target=f) for f in (hilo_om, hilo_power, hilo_ks)]
for h in hs:
    h.start()
for h in hs:
    h.join()
log('HTTP', dict(HTTP))
