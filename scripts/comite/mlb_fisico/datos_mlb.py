"""Descarga de datos para la búsqueda de un «viento NFL» en la MLB (se ejecuta en GitHub Actions, red abierta).
Etapas (una por job; cada una escribe en <dir_salida>):
  calendario : MLB StatsAPI, partidos 2010-2026 con estadio (coordenadas, azimut del campo, techo), árbitros, tiempo oficial
               (temperatura, viento «12 mph, Out To CF»), marcador por entradas  → partidos.jsonl.gz, estadios.json
  box        : boxscore de cada partido (lanzamientos y entradas de cada pitcher, para el cansancio del bullpen; y el tiempo
               «Weather/Wind» del boxscore si el calendario no lo trae)                → box.jsonl.gz
  power      : NASA POWER horario por estadio y temporada (T2M, RH2M, PS, WS10M, WD10M, PRECTOTCORR) = tiempo MEDIDO  → power.json.gz
  meteo      : Open-Meteo historical-forecast (previsiones archivadas) 2022-2026 por estadio = tiempo PREVISTO      → previsto.json.gz
  espn       : líneas de ESPN (core API odds: total, cuotas de más/menos, apertura/cierre) 2019-2026          → espn_odds.jsonl.gz
  kalshi     : mercados de carreras de MLB ya liquidados en Kalshi con bid/ask de la vela que acaba ≥30 min antes del 1.er lanzamiento
                                                                                             → kalshi_mlb.jsonl.gz
Uso: python3 -I datos_mlb.py <etapa> <dir_salida> [dir_hist_espn_mlb]
Variables: PRESUPUESTO_MIN (def. 320)."""
import sys, os, json, gzip, re, time, math, random, threading, glob
import urllib.request, urllib.parse, urllib.error
from collections import defaultdict, Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta

ETAPA, OUT = sys.argv[1], sys.argv[2]
HIST = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
PRES = float(os.environ.get('PRESUPUESTO_MIN', '320')) * 60
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
S = 'https://statsapi.mlb.com/api'
TEMPORADAS = list(range(2010, 2027))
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
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=120) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b':
                    b = gzip.decompress(b)
                HTTP[host + ' ok'] += 1
                return json.loads(b)
        except urllib.error.HTTPError as e:
            HTTP[f'{host} {e.code}'] += 1
            if e.code == 429:
                time.sleep(espera429 * (i + 1)); continue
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


def wjsonl(nombre, filas):
    with gzip.open(os.path.join(OUT, nombre), 'wt') as f:
        for r in filas:
            f.write(json.dumps(r, separators=(',', ':')) + '\n')
    log('escrito', nombre, len(filas))


# ------------------------------------------------------------------ calendario (StatsAPI)
def calendario(temporadas=TEMPORADAS):
    juegos, estadios = [], {}
    for s in temporadas:
        n0 = len(juegos)
        for mes in range(2, 12):
            d0 = f'{s}-{mes:02d}-01'
            d1 = (datetime(s + (mes == 12), mes % 12 + 1, 1) - timedelta(days=1)).strftime('%Y-%m-%d')
            u = (f'{S}/v1/schedule?sportId=1&startDate={d0}&endDate={d1}&gameType=R,F,D,L,W'
                 '&hydrate=officials,venue(location,fieldInfo),weather,linescore,team,probablePitcher')
            d = get(u, rps=4)
            for dia in (d or {}).get('dates') or []:
                for g in dia.get('games') or []:
                    st = (g.get('status') or {})
                    v = g.get('venue') or {}
                    loc = v.get('location') or {}
                    co = loc.get('defaultCoordinates') or {}
                    fi = v.get('fieldInfo') or {}
                    if v.get('id') and v['id'] not in estadios:
                        estadios[v['id']] = dict(nombre=v.get('name'), lat=co.get('latitude'), lon=co.get('longitude'),
                                                 elev=loc.get('elevation'), azimut=loc.get('azimuthAngle'), ciudad=loc.get('city'),
                                                 estado=loc.get('stateAbbrev') or loc.get('state'), tz=(v.get('timeZone') or {}).get('id'),
                                                 techo=fi.get('roofType'), cesped=fi.get('turfType'), cf=fi.get('center'),
                                                 lf=fi.get('leftLine'), rf=fi.get('rightLine'))
                    t = g.get('teams') or {}
                    ls = g.get('linescore') or {}
                    ent = ls.get('innings') or []
                    ump = [o for o in g.get('officials') or [] if (o.get('officialType') or '').lower().startswith('home')]
                    w = g.get('weather') or {}
                    juegos.append(dict(
                        pk=g.get('gamePk'), tipo=g.get('gameType'), temp=s, fecha=g.get('officialDate'), hora=g.get('gameDate'),
                        dn=g.get('dayNight'), dh=g.get('doubleHeader'), gn=g.get('gameNumber'), estado=st.get('detailedState'),
                        codigo=st.get('codedGameState'), venue=v.get('id'),
                        loc=(t.get('home') or {}).get('team', {}).get('abbreviation'), vis=(t.get('away') or {}).get('team', {}).get('abbreviation'),
                        loc_id=(t.get('home') or {}).get('team', {}).get('id'), vis_id=(t.get('away') or {}).get('team', {}).get('id'),
                        loc_n=(t.get('home') or {}).get('team', {}).get('name'), vis_n=(t.get('away') or {}).get('team', {}).get('name'),
                        rl=(t.get('home') or {}).get('score'), rv=(t.get('away') or {}).get('score'),
                        pl=((t.get('home') or {}).get('probablePitcher') or {}).get('id'),
                        pv=((t.get('away') or {}).get('probablePitcher') or {}).get('id'),
                        ent_l=[(x.get('home') or {}).get('runs') for x in ent], ent_v=[(x.get('away') or {}).get('runs') for x in ent],
                        n_ent=ls.get('currentInning'), sched_ent=ls.get('scheduledInnings'),
                        ump=(ump[0].get('official') or {}).get('id') if ump else None,
                        ump_n=(ump[0].get('official') or {}).get('fullName') if ump else None,
                        w_cond=w.get('condition'), w_temp=w.get('temp'), w_viento=w.get('wind')))
        log(f'temporada {s}: {len(juegos) - n0} partidos · con tiempo {sum(1 for j in juegos[n0:] if j["w_viento"])} · con árbitro {sum(1 for j in juegos[n0:] if j["ump"])}')
    return juegos, estadios


def leer_calendario():
    f = os.path.join(OUT, 'partidos.jsonl.gz')
    if os.path.exists(f):
        return [json.loads(l) for l in gzip.open(f, 'rt')], {int(k): v for k, v in json.load(open(os.path.join(OUT, 'estadios.json'))).items()}
    j, e = calendario()
    return j, e


def etapa_calendario():
    j, e = calendario()
    wjsonl('partidos.jsonl.gz', j)
    json.dump(e, open(os.path.join(OUT, 'estadios.json'), 'w'))


# ------------------------------------------------------------------ boxscores
def outs(ip):
    try:
        a, b = str(ip).split('.') if '.' in str(ip) else (str(ip), '0')
        return int(a) * 3 + int(b)
    except Exception:
        return None


def etapa_box():
    juegos, _ = leer_calendario()
    js = [j for j in juegos if j.get('codigo') == 'F' and j.get('pk')]
    log('boxscores a pedir', len(js))
    out = []

    def uno(j):
        d = get(f"{S}/v1/game/{j['pk']}/boxscore", rps=20)
        if not d:
            return None
        r = {'pk': j['pk']}
        for lado, k in (('home', 'l'), ('away', 'v')):
            T = (d.get('teams') or {}).get(lado) or {}
            pl = T.get('players') or {}
            lst = []
            for pid in T.get('pitchers') or []:
                p = (pl.get(f'ID{pid}') or {}).get('stats', {}).get('pitching', {})
                lst.append([pid, p.get('numberOfPitches') or p.get('pitchesThrown'), outs(p.get('inningsPitched'))])
            r['p' + k] = lst
        info = {x.get('label'): x.get('value') for x in d.get('info') or [] if x.get('label')}
        r['w'] = info.get('Weather'); r['v'] = info.get('Wind'); r['hp'] = info.get('HP')
        r['ump'] = next(((o.get('official') or {}).get('id') for o in d.get('officials') or []
                         if (o.get('officialType') or '').lower().startswith('home')), None)
        return r

    with ThreadPoolExecutor(10) as ex:
        futs = []
        for j in js:
            futs.append(ex.submit(uno, j))
        for i, f in enumerate(as_completed(futs)):
            r = f.result()
            if r:
                out.append(r)
            if i % 5000 == 0:
                log('  box', i, '/', len(futs), dict(HTTP))
    wjsonl('box.jsonl.gz', out)


# ------------------------------------------------------------------ tiempo medido (NASA POWER) y previsto (Open-Meteo)
def sedes_temporada(juegos, estadios, temporadas):
    por = defaultdict(set)
    for j in juegos:
        e = estadios.get(j.get('venue')) or estadios.get(str(j.get('venue')))
        if j['temp'] in temporadas and e and e.get('lat') is not None and j.get('fecha'):
            por[(round(e['lat'], 3), round(e['lon'], 3), j['temp'])].add(j['fecha'])
    return por


def etapa_power():
    juegos, estadios = leer_calendario()
    por = sedes_temporada(juegos, estadios, TEMPORADAS)
    log('POWER: sedes-temporada', len(por))
    res = {}

    def uno(item):
        (la, lo, s), fs = item
        a = min(fs).replace('-', ''); b = min(max(fs), (datetime.utcnow() - timedelta(days=7)).strftime('%Y-%m-%d')).replace('-', '')
        d = get('https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=T2M,RH2M,PS,WS10M,WD10M,PRECTOTCORR&community=RE'
                f'&latitude={la}&longitude={lo}&start={a}&end={b}&format=JSON&time-standard=UTC', rps=2)
        P = (d or {}).get('properties', {}).get('parameter', {})
        if not P:
            return f'{la},{lo},{s}', None
        ks = sorted(P.get('T2M', {}))
        return f'{la},{lo},{s}', {'t': ks, **{v: [P[v].get(k) for k in ks] for v in P}}

    with ThreadPoolExecutor(3) as ex:
        for i, (k, v) in enumerate(ex.map(uno, por.items())):
            if v:
                res[k] = v
            if i % 50 == 0:
                log('  POWER', i, '/', len(por))
    json.dump(res, gzip.open(os.path.join(OUT, 'power.json.gz'), 'wt'))
    log('POWER hecho', len(res))


def etapa_meteo():
    juegos, estadios = leer_calendario()
    por = sedes_temporada(juegos, estadios, [2022, 2023, 2024, 2025, 2026])
    log('Open-Meteo previsto: sedes-temporada', len(por))
    res = {}
    hoy = datetime.utcnow().strftime('%Y-%m-%d')
    for i, ((la, lo, s), fs) in enumerate(sorted(por.items())):
        if time.time() - T0 > PRES:
            log('presupuesto agotado'); break
        u = (f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={la}&longitude={lo}&start_date={min(fs)}'
             f'&end_date={min(max(fs), hoy)}&hourly=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,'
             'wind_direction_10m,wind_gusts_10m,precipitation&wind_speed_unit=mph&timezone=UTC')
        d = get(u, rps=0.15, espera429=120)
        h = (d or {}).get('hourly')
        if h:
            res[f'{la},{lo},{s}'] = h
        if i % 10 == 0:
            log('  meteo', i, '/', len(por), dict(HTTP))
    json.dump(res, gzip.open(os.path.join(OUT, 'previsto.json.gz'), 'wt'))
    log('meteo hecho', len(res))


# ------------------------------------------------------------------ ESPN odds
def limpiar(x, prof=0):
    if isinstance(x, dict):
        return {k: limpiar(v, prof + 1) for k, v in x.items() if not k.startswith('$') and k not in ('links', 'propBets', 'details_')
                and not (isinstance(v, dict) and set(v) == {'$ref'})}
    if isinstance(x, list):
        return [limpiar(v, prof + 1) for v in x]
    return x


def etapa_espn():
    ids = []
    for f in sorted(glob.glob(os.path.join(HIST, '*.jsonl.gz'))):
        if os.path.basename(f)[:4] < '2019':
            continue
        for l in gzip.open(f, 'rt'):
            x = json.loads(l)
            if x.get('terminado'):
                ids.append((x['id'].split(':')[1], x))
    log('ESPN: partidos 2019+', len(ids))
    out = []

    def uno(item):
        i, x = item
        d = get(f'https://sports.core.api.espn.com/v2/sports/baseball/leagues/mlb/events/{i}/competitions/{i}/odds?limit=50', rps=8)
        its = (d or {}).get('items') or []
        r = dict(id=i, fecha=x['fecha'], local=x['local'], visitante=x['visitante'], gl=x['gl'], gv=x['gv'], periodos=x.get('periodos'),
                 sede=x.get('sede'), odds=limpiar(its))
        return r

    with ThreadPoolExecutor(8) as ex:
        futs = [ex.submit(uno, it) for it in ids]
        for k, f in enumerate(as_completed(futs)):
            out.append(f.result())
            if k % 3000 == 0:
                log('  espn', k, '/', len(futs), dict(HTTP))
            if k == 50:
                ej = [r for r in out if r['odds']]
                log('ejemplo odds:', json.dumps(ej[0]['odds'][:2])[:1500] if ej else 'ninguno con odds')
    wjsonl('espn_odds.jsonl.gz', out)
    log('con odds', sum(1 for r in out if r['odds']))


# ------------------------------------------------------------------ Kalshi
K = 'https://api.elections.kalshi.com/trade-api/v2'
ANTES = 30 * 60
RX_EV = re.compile(r'-(\d{2})([A-Z]{3})(\d{2})(\d{4})?([A-Z]+)(G\d)?$')
ALIAS = {'AZ': {'AZ', 'ARI'}, 'ATH': {'ATH', 'OAK', 'A'}, 'OAK': {'ATH', 'OAK'}, 'CWS': {'CWS', 'CHW'}, 'WSH': {'WSH', 'WAS'},
         'KC': {'KC', 'KCR'}, 'SD': {'SD', 'SDP'}, 'SF': {'SF', 'SFG'}, 'TB': {'TB', 'TBR'}}
MESES = {m: i + 1 for i, m in enumerate(['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'])}


def num(x):
    try:
        return None if x in (None, '') else float(x)
    except Exception:
        return None


def pc(dist, campo):
    if not isinstance(dist, dict):
        return None
    v = dist.get(campo + '_dollars')
    if v is None:
        v = dist.get(campo)
        if isinstance(v, int) and v > 1:
            v = v / 100
    return num(v)


def ts(s):
    try:
        return datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp()
    except Exception:
        return None


def etapa_kalshi():
    juegos, _ = calendario([2024, 2025, 2026])
    pordia = defaultdict(list)
    for j in juegos:
        if j.get('fecha') and j.get('hora'):
            pordia[j['fecha']].append(j)
    sers = []
    cur = None
    while True:
        d = get(K + '/series?category=Sports&limit=1000' + (f'&cursor={cur}' if cur else ''), rps=8)
        for s in (d or {}).get('series') or []:
            if 'MLB' in (s.get('ticker') or '') and 'ALLSTAR' not in s['ticker']:
                sers.append((s['ticker'], s.get('title')))
        cur = (d or {}).get('cursor')
        if not cur or not d:
            break
    log('series MLB de Kalshi:', sers)
    elegidas = [x for x in ('KXMLBTOTAL', 'KXMLBF5TOTAL', 'KXMLBRFI') if x in {t for t, _ in sers}]   # solo carreras
    log('series elegidas:', elegidas)
    filas = []
    for s in elegidas:
        n0 = len(filas)
        for path, q in (('/markets', {'series_ticker': s, 'status': 'settled', 'limit': 1000}),
                        ('/historical/markets', {'series_ticker': s, 'limit': 1000})):
            cur = None
            while True:
                qq = dict(q, **({'cursor': cur} if cur else {}))
                d = get(K + path + '?' + urllib.parse.urlencode(qq), rps=9)
                if not d:
                    break
                for m in d.get('markets') or []:
                    if m.get('result') in ('yes', 'no') and not m.get('mve_collection_ticker'):
                        filas.append(dict(ticker=m['ticker'], ev=m.get('event_ticker'), serie=s, titulo=m.get('title'),
                                          sub=m.get('yes_sub_title'), strike=num(m.get('floor_strike')), tipo=m.get('strike_type'),
                                          res=m['result'], close=m.get('close_time'), vol=num(m.get('volume_fp')) or num(m.get('volume')) or 0,
                                          hist=path.startswith('/hist')))
                cur = d.get('cursor')
                if not cur or not d.get('markets'):
                    break
        log(f'  {s}: {len(filas) - n0} liquidados')
    vistos, uniq = set(), []
    for r in filas:
        if r['ticker'] not in vistos:
            vistos.add(r['ticker']); uniq.append(r)
    filas = uniq
    sin = Counter()
    for r in filas:
        m = RX_EV.search(r['ev'] or '')
        if not m:
            sin['ticker'] += 1; continue
        f = f'20{m.group(1)}-{MESES.get(m.group(2), 0):02d}-{m.group(3)}'
        eq = m.group(5)
        cand = []
        for j in pordia.get(f, []):
            a = ALIAS.get(j['vis'], {j['vis']}); h = ALIAS.get(j['loc'], {j['loc']})
            if any(eq == x + y for x in a for y in h):
                cand.append(j)
        if not cand:
            sin['sin_partido'] += 1; continue
        if len(cand) > 1 and m.group(4):
            hh = int(m.group(4)[:2]) * 60 + int(m.group(4)[2:])

            def dif(j):
                t = datetime.fromisoformat(j['hora'].replace('Z', '+00:00')) - timedelta(hours=4)
                return abs(t.hour * 60 + t.minute - hh)
            cand.sort(key=dif)
        elif len(cand) > 1 and m.group(6):
            cand.sort(key=lambda j: abs((j.get('gn') or 1) - int(m.group(6)[1:])))
        j = cand[0]
        r['pk'] = j['pk']; r['ko'] = ts(j['hora'])
    filas = [r for r in filas if r.get('ko')]
    log('Kalshi con partido:', len(filas), dict(sin))
    # para no agotar el tiempo: por evento, solo las 3 líneas centrales (alrededor de la mediana de strikes)
    porev = defaultdict(list)
    for r in filas:
        porev[r['ev']].append(r)
    filas = []
    for ev, rs in porev.items():
        rs = sorted([r for r in rs if r.get('strike') is not None], key=lambda r: r['strike'])
        m = len(rs) // 2
        filas += rs[max(0, m - 1):m + 2]
    log('Kalshi tras quedarse con las 3 líneas centrales por evento:', len(filas))

    def precio(r, velas):
        T = r['ko'] - ANTES
        velas = sorted([v for v in velas if v.get('end_period_ts')], key=lambda v: v['end_period_ts'])
        ult, vol = None, 0.0
        for v in velas:
            if v['end_period_ts'] > T:
                break
            ult = v
            vol += num(v.get('volume_fp')) or num(v.get('volume')) or 0
        if ult:
            r['bid'], r['ask'] = pc(ult.get('yes_bid'), 'close'), pc(ult.get('yes_ask'), 'close')
            r['last'] = pc(ult.get('price'), 'close') or pc(ult.get('price'), 'previous')
            r['vela'], r['vol_pre'] = ult['end_period_ts'], round(vol, 1)

    def uno(r):
        if time.time() - T0 > PRES:   # presupuesto: lo pendiente queda sin precio, pero se escribe lo hecho
            r['sin_velas_tiempo'] = 1; return
        t1 = int(math.ceil(r['ko'] / 3600) * 3600); t0 = int((r['ko'] - 3 * 86400) // 3600 * 3600)
        if r['hist']:
            d = get(f"{K}/historical/markets/{r['ticker']}/candlesticks?start_ts={t0}&end_ts={t1}&period_interval=60", rps=9)
        else:
            d = get(f"{K}/series/{r['serie']}/markets/{r['ticker']}/candlesticks?start_ts={t0}&end_ts={t1}&period_interval=60"
                    '&include_latest_before_start=true', rps=9)
        precio(r, (d or {}).get('candlesticks') or [])

    filas.sort(key=lambda r: -r['ko'])   # primero lo más reciente (2026, luego 2025)
    with ThreadPoolExecutor(6) as ex:
        futs = []
        for r in filas:
            if r['vol'] <= 0:
                continue
            futs.append(ex.submit(uno, r))
        for i, f in enumerate(as_completed(futs)):
            if i % 5000 == 0:
                log('  velas', i, '/', len(futs), dict(HTTP))
            if time.time() - T0 > PRES:
                log('presupuesto agotado'); break
    wjsonl('kalshi_mlb.jsonl.gz', filas)
    log('con ask previo', sum(1 for r in filas if r.get('ask') is not None), Counter(r['serie'] for r in filas))


{'calendario': etapa_calendario, 'box': etapa_box, 'power': etapa_power, 'meteo': etapa_meteo, 'espn': etapa_espn,
 'kalshi': etapa_kalshi}[ETAPA]()
log('HTTP', dict(HTTP))
