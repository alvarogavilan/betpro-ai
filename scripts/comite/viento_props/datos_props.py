"""Descarga props y mercados parciales de NFL/NCAAF YA LIQUIDADOS de Kalshi (con ASK/BID real de la vela previa al saque) y de
Polymarket (precio de prices-history, último/medio), los cruza con el partido (nflverse / ESPN), el estadio (aire libre o
cubierto) y el viento PREVISTO a la hora del saque (Open-Meteo historical-forecast, igual que la regla NFL del repo).
Salida (una fila por mercado): <dir>/kalshi_props.jsonl.gz, <dir>/poly_props.jsonl.gz, <dir>/resumen.json
Uso: python3 -I datos_props.py <dir_salida> <games.csv> [stats_player_week_2025.csv stats_player_week_2026.csv ...]
Variables: PRESUPUESTO_MIN (def. 300)."""
import sys, os, json, gzip, re, time, math, random, threading, unicodedata, csv
import urllib.request, urllib.parse, urllib.error
from collections import defaultdict, Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo

OUT, GAMES = sys.argv[1], sys.argv[2]
STATS = sys.argv[3:]
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
PRES = float(os.environ.get('PRESUPUESTO_MIN', '300')) * 60
NY, UTC = ZoneInfo('America/New_York'), timezone.utc
K = 'https://api.elections.kalshi.com/trade-api/v2'
PG, PC = 'https://gamma-api.polymarket.com', 'https://clob.polymarket.com'
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
ANTES = 30 * 60   # precio: última vela/punto que termina 30 min (o más) antes del saque


def log(*a):
    print(f'[{(time.time() - T0) / 60:6.1f} min]', *a, flush=True)


_lock = threading.Lock()
_next = {}
HTTP = Counter()


def get(url, rps=8, n=6):
    host = urllib.parse.urlparse(url).netloc
    for i in range(n):
        with _lock:
            ahora = time.time(); t = max(ahora, _next.get(host, 0)); _next[host] = t + 1 / rps
        if t > ahora:
            time.sleep(t - ahora)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b':
                    b = gzip.decompress(b)
                HTTP[host + ' ok'] += 1
                return json.loads(b)
        except urllib.error.HTTPError as e:
            HTTP[f'{host} {e.code}'] += 1
            if e.code in (429, 500, 502, 503, 504):
                time.sleep(min(60, 2 ** i + random.random())); continue
            if HTTP[f'{host} {e.code}'] <= 3:
                log('HTTP', e.code, url[:200], (e.read() or b'')[:200])
            return None
        except Exception as e:
            HTTP[host + ' exc'] += 1
            time.sleep(min(30, 2 ** i))
    return None


def num(x):
    try:
        return None if x in (None, '') else float(x)
    except Exception:
        return None


def ts(s):
    if s is None:
        return None
    if isinstance(s, (int, float)):
        return float(s)
    try:
        return datetime.fromisoformat(str(s).replace('Z', '+00:00').replace(' ', 'T')).timestamp()
    except Exception:
        return None


def norm(s):
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]', '', re.sub(r'\b(jr|sr|ii|iii|iv)\b', '', s))


# ------------------------------------------------------------------ NFL: partidos, estadios, viento previsto
EST = {'BUF': (42.774, -78.787), 'MIA': (25.958, -80.239), 'NE': (42.091, -71.264), 'NYJ': (40.814, -74.074), 'NYG': (40.814, -74.074),
       'BAL': (39.278, -76.623), 'CIN': (39.095, -84.516), 'CLE': (41.506, -81.700), 'PIT': (40.447, -80.016), 'JAX': (30.324, -81.637),
       'TEN': (36.166, -86.771), 'DEN': (39.744, -105.020), 'KC': (39.049, -94.484), 'PHI': (39.901, -75.168), 'WAS': (38.908, -76.864),
       'CHI': (41.862, -87.617), 'GB': (44.501, -88.062), 'CAR': (35.226, -80.853), 'TB': (27.976, -82.503), 'SF': (37.403, -121.970),
       'SEA': (47.595, -122.332)}
ALIAS = {'LA': ['LA', 'LAR'], 'JAX': ['JAX', 'JAC'], 'WAS': ['WAS', 'WSH'], 'LV': ['LV', 'LVR'], 'ARI': ['ARI', 'ARZ']}
NICK = {}   # apodo → abreviatura nflverse (para títulos de Polymarket «Cowboys vs. Seahawks»)
for ab, nk in {'ARI': 'cardinals', 'ATL': 'falcons', 'BAL': 'ravens', 'BUF': 'bills', 'CAR': 'panthers', 'CHI': 'bears', 'CIN': 'bengals',
               'CLE': 'browns', 'DAL': 'cowboys', 'DEN': 'broncos', 'DET': 'lions', 'GB': 'packers', 'HOU': 'texans', 'IND': 'colts',
               'JAX': 'jaguars', 'KC': 'chiefs', 'LV': 'raiders', 'LAC': 'chargers', 'LA': 'rams', 'MIA': 'dolphins', 'MIN': 'vikings',
               'NE': 'patriots', 'NO': 'saints', 'NYG': 'giants', 'NYJ': 'jets', 'PHI': 'eagles', 'PIT': 'steelers', 'SF': '49ers',
               'SEA': 'seahawks', 'TB': 'buccaneers', 'TEN': 'titans', 'WAS': 'commanders'}.items():
    NICK[nk] = ab
NFLG = {}
for r in csv.DictReader(open(GAMES)):
    if int(r['season']) < 2023:
        continue
    t = datetime.fromisoformat(f"{r['gameday']}T{r['gametime'] or '13:00'}").replace(tzinfo=NY)
    NFLG[r['game_id']] = dict(gid=r['game_id'], season=int(r['season']), fecha=r['gameday'], ko=t.timestamp(), home=r['home_team'],
                              away=r['away_team'], roof=r['roof'], neutral=r['location'] == 'Neutral', wind_med=num(r['wind']),
                              total=num(r['total']), tl=num(r['total_line']), sl=num(r['spread_line']),
                              hs=num(r['home_score']), as_=num(r['away_score']))
POR_CLAVE = {}
for g in NFLG.values():
    d = datetime.fromisoformat(g['fecha'])
    for dd in (0, -1, 1):
        k = (d + timedelta(days=dd)).strftime('%y%b%d').upper()
        for a in ALIAS.get(g['away'], [g['away']]):
            for h in ALIAS.get(g['home'], [g['home']]):
                POR_CLAVE.setdefault((k, a + h), g)
log('Partidos NFL 2023+:', len(NFLG))

_viento = {}


def viento_serie(lat, lon, d0, d1):
    k = (round(lat, 3), round(lon, 3), d0, d1)
    if k not in _viento:
        u = (f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&start_date={d0}&end_date={d1}'
             f'&hourly=wind_speed_10m,wind_gusts_10m,precipitation&wind_speed_unit=mph&timezone=UTC')
        d = get(u, rps=2)
        h = (d or {}).get('hourly') or {}
        _viento[k] = {t: (w, gu, p) for t, w, gu, p in zip(h.get('time') or [], h.get('wind_speed_10m') or [], h.get('wind_gusts_10m') or [],
                                                         h.get('precipitation') or [])}
    return _viento[k]


def nfl_viento():
    por = defaultdict(list)
    for g in NFLG.values():
        if g['home'] in EST and g['roof'] in ('outdoors', 'open') and not g['neutral'] and g['ko'] < time.time():
            por[(g['home'], g['season'])].append(g)
    for (eq, s), gs in por.items():
        lat, lon = EST[eq]
        ser = viento_serie(lat, lon, min(g['fecha'] for g in gs), max(g['fecha'] for g in gs))
        for g in gs:
            h = datetime.fromtimestamp(g['ko'], UTC).strftime('%Y-%m-%dT%H:00')
            v = ser.get(h)
            if v:
                g['wind'], g['gust'], g['lluvia'] = v
    log('NFL con viento previsto:', sum('wind' in g for g in NFLG.values()))


# ------------------------------------------------------------------ Kalshi
SER_NFL = ['KXNFLPASSYDS', 'KXNFLPASSCOMP', 'KXNFLPASSATT', 'KXNFLRECYDS', 'KXNFLRSHYDS', 'KXNFLFG', 'KXNFLTEAMTOTAL', 'KXNFL1HTOTAL',
           'KXNFL1HTEAMTOTAL', 'KXNFL2HTOTAL', 'KXNFLTOTAL', 'KXNFLTEAMYDS']
SER_CFB = ['KXNCAAFTOTAL', 'KXNCAAF1HTOTAL', 'KXNCAAF2HTOTAL', 'KXNCAAFTEAMTOTAL', 'KXNCAAF1HTEAMTOTAL', 'KXNCAAFTEAMRECYDS',
           'KXNCAAFTEAMRSHYDS']
CAMPOS = ['ticker', 'event_ticker', 'title', 'yes_sub_title', 'floor_strike', 'strike_type', 'open_time', 'close_time', 'result',
          'volume_fp', 'volume', 'settlement_ts', 'expected_expiration_time']
RX_EV = re.compile(r'-(\d{2})([A-Z]{3})(\d{2})(\d{4})?([A-Z0-9]+)$')


def kalshi_mercados(series):
    out = []
    for s in series:
        n0 = len(out)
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
                        r = {k: m.get(k) for k in CAMPOS if m.get(k) is not None}
                        r['series'], r['_hist'] = s, path.startswith('/hist')
                        r['vol'] = num(m.get('volume_fp')) or num(m.get('volume')) or 0
                        out.append(r)
                cur = d.get('cursor')
                if not cur or not d.get('markets'):
                    break
        log(f'  {s}: {len(out) - n0} liquidados')
    vistos, uniq = set(), []
    for r in out:
        if r['ticker'] not in vistos:
            vistos.add(r['ticker']); uniq.append(r)
    return uniq


def pc(dist, campo):
    if not isinstance(dist, dict):
        return None
    v = dist.get(campo + '_dollars')
    if v is None:
        v = dist.get(campo)
        if isinstance(v, int) and v > 1:
            v = v / 100
    return num(v)


def precio_previo(r, velas):
    """Vela horaria que termina ≤ saque − 30 min: bid/ask reales, último precio, volumen previo, nº de precios distintos."""
    T = r['ko'] - ANTES
    ct = ts(r.get('close_time'))
    if ct and ct <= T:
        r['cerrado_antes'] = 1
        return
    velas = sorted([v for v in velas if v.get('end_period_ts')], key=lambda v: v['end_period_ts'])
    ult, vol, precios, asks, ntr = None, 0.0, set(), set(), 0
    for v in velas:
        if v['end_period_ts'] > T:
            break
        ult = v
        p = pc(v.get('price'), 'close')
        vv = num(v.get('volume_fp')) or num(v.get('volume')) or 0
        vol += vv
        if p is not None and vv > 0:
            precios.add(round(p, 2)); ntr += 1
        a = pc(v.get('yes_ask'), 'close')
        if a is not None:
            asks.add(round(a, 2))
    if not ult:
        return
    r['bid'], r['ask'] = pc(ult.get('yes_bid'), 'close'), pc(ult.get('yes_ask'), 'close')
    r['last'] = pc(ult.get('price'), 'close') or pc(ult.get('price'), 'previous')
    r['vela_ts'], r['vol_pre'], r['n_precios'], r['n_asks'], r['velas_trade'] = ult['end_period_ts'], round(vol, 1), len(precios), len(asks), ntr


def kalshi_velas(filas):
    vivos = [r for r in filas if not r['_hist']]
    hist = [r for r in filas if r['_hist']]
    log(f'Velas Kalshi: {len(vivos)} recientes (lotes) + {len(hist)} históricos (uno a uno)')
    lotes = []
    pordia = defaultdict(list)
    for r in vivos:
        pordia[int(r['ko'] // 86400)].append(r)
    for rs in pordia.values():
        for i in range(0, len(rs), 100):
            lotes.append(rs[i:i + 100])

    def lote(g):
        t1 = int(math.ceil(max(r['ko'] for r in g) / 3600) * 3600)
        t0 = int((min(r['ko'] for r in g) - 3 * 86400) // 3600 * 3600)   # tope de Kalshi: 10.000 velas por petición
        d = get(K + '/markets/candlesticks?' + urllib.parse.urlencode({'market_tickers': ','.join(r['ticker'] for r in g), 'start_ts': t0,
                                                                          'end_ts': t1, 'period_interval': 60,
                                                                          'include_latest_before_start': 'true'}), rps=9)
        if d is None:
            return g
        porm = {(x.get('market_ticker') or x.get('ticker')): x.get('candlesticks') or [] for x in d.get('markets') or []}
        for r in g:
            precio_previo(r, porm.get(r['ticker'], []))
        return []

    def uno(r):
        t1 = int(math.ceil(r['ko'] / 3600) * 3600)
        t0 = int((r['ko'] - 3 * 86400) // 3600 * 3600)
        if r['_hist']:
            d = get(f"{K}/historical/markets/{r['ticker']}/candlesticks?start_ts={t0}&end_ts={t1}&period_interval=60", rps=9)
        else:
            d = get(f"{K}/series/{r['series']}/markets/{r['ticker']}/candlesticks?start_ts={t0}&end_ts={t1}&period_interval=60"
                    f"&include_latest_before_start=true", rps=9)
        precio_previo(r, (d or {}).get('candlesticks') or [])

    fall = []
    with ThreadPoolExecutor(6) as ex:
        for i, f in enumerate(as_completed([ex.submit(lote, g) for g in lotes])):
            fall += f.result()
    log('lotes hechos; a uno a uno:', len(hist) + len(fall))
    cola = hist + fall
    random.shuffle(cola)
    with ThreadPoolExecutor(6) as ex:
        futs = []
        for r in cola:
            if time.time() - T0 > PRES:
                r['sin_velas_tiempo'] = 1
                continue
            futs.append(ex.submit(uno, r))
            if len(futs) % 2000 == 0:
                log('  uno a uno enviados', len(futs), dict(HTTP))
        for f in as_completed(futs):
            pass


def kalshi_nfl():
    filas = kalshi_mercados(SER_NFL)
    sin = Counter()
    out = []
    for r in filas:
        m = RX_EV.search(r['event_ticker'])
        if not m:
            sin['ticker'] += 1; continue
        g = POR_CLAVE.get((m.group(1) + m.group(2) + m.group(3), m.group(5)))
        if not g:
            sin['sin_partido'] += 1; continue
        r['gid'] = g['gid']; r['ko'] = g['ko']
        # jugador/equipo del sufijo del ticker: ...-SEASDARNOLD14-125 → SEA; ...-SEA4 → SEA
        suf = r['ticker'][len(r['event_ticker']) + 1:]
        r['quien'] = re.sub(r'-?\d+$', '', suf) or None
        r['nombre'] = (r.get('yes_sub_title') or r.get('title') or '').split(':')[0].strip()
        out.append(r)
    log('Kalshi NFL: mercados', len(filas), '· con partido', len(out), '·', dict(sin))
    log('  por serie y temporada:', Counter((r['series'], NFLG[r['gid']]['season']) for r in out).most_common())
    return out


# ------------------------------------------------------------------ NCAAF: ESPN (equipos, estadio, cubierto) + geocodificación
ESPN_CFB = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard'
CFBG = {}
_geo = {}
ESTADOS = {'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California', 'CO': 'Colorado', 'CT': 'Connecticut', 'DE': 'Delaware', 'FL': 'Florida', 'GA': 'Georgia', 'HI': 'Hawaii', 'ID': 'Idaho', 'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas', 'KY': 'Kentucky', 'LA': 'Louisiana', 'ME': 'Maine', 'MD': 'Maryland', 'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota', 'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana', 'NE': 'Nebraska', 'NV': 'Nevada', 'NH': 'New Hampshire', 'NJ': 'New Jersey', 'NM': 'New Mexico', 'NY': 'New York', 'NC': 'North Carolina', 'ND': 'North Dakota', 'OH': 'Ohio', 'OK': 'Oklahoma', 'OR': 'Oregon', 'PA': 'Pennsylvania', 'RI': 'Rhode Island', 'SC': 'South Carolina', 'SD': 'South Dakota', 'TN': 'Tennessee', 'TX': 'Texas', 'UT': 'Utah', 'VT': 'Vermont', 'VA': 'Virginia', 'WA': 'Washington', 'WV': 'West Virginia', 'WI': 'Wisconsin', 'WY': 'Wyoming', 'DC': 'District of Columbia'}


def espn_cfb(fechas):
    for d in sorted(fechas):
        for grp in (80, 81):
            js = get(f'{ESPN_CFB}?dates={d}&groups={grp}&limit=400', rps=4)
            for ev in (js or {}).get('events') or []:
                c = (ev.get('competitions') or [{}])[0]
                h = next((x for x in c.get('competitors') or [] if x.get('homeAway') == 'home'), None)
                a = next((x for x in c.get('competitors') or [] if x.get('homeAway') == 'away'), None)
                if not h or not a:
                    continue
                v = c.get('venue') or {}
                CFBG[ev['id']] = dict(gid=ev['id'], ko=ts(ev.get('date')), fecha=d, neutral=bool(c.get('neutralSite')),
                                      indoor=v.get('indoor'), ciudad=(v.get('address') or {}).get('city'),
                                      estado=(v.get('address') or {}).get('state'), estadio=v.get('fullName'),
                                      home=h['team'].get('abbreviation'), away=a['team'].get('abbreviation'),
                                      hn=[h['team'].get(k) for k in ('location', 'displayName', 'shortDisplayName', 'name')],
                                      an=[a['team'].get(k) for k in ('location', 'displayName', 'shortDisplayName', 'name')],
                                      hs=num(h.get('score')), as_=num(a.get('score')),
                                      fin=((c.get('status') or {}).get('type') or {}).get('completed'))


def geocodifica(ciudad, estado):
    k = (ciudad, estado)
    if k not in _geo:
        _geo[k] = None
        d = get('https://geocoding-api.open-meteo.com/v1/search?' + urllib.parse.urlencode({'name': ciudad, 'count': 10, 'country': 'US'}), rps=4)
        for x in (d or {}).get('results') or []:
            est = ESTADOS.get(str(estado).upper().strip(), estado)
            if not estado or norm(x.get('admin1')) == norm(est):
                _geo[k] = (x['latitude'], x['longitude']); break
    return _geo[k]


def cfb_viento():
    por = defaultdict(list)
    for g in CFBG.values():
        if 'wind' in g or 'lat' in g:
            continue
        if g['indoor'] or not g['ciudad'] or not g['ko'] or g['ko'] > time.time():
            continue
        ll = geocodifica(g['ciudad'], g['estado'])
        if ll:
            g['lat'], g['lon'] = ll
            por[(round(ll[0], 2), round(ll[1], 2), datetime.fromtimestamp(g['ko'], UTC).year)].append(g)
    for (la, lo, y), gs in por.items():
        fs = [datetime.fromtimestamp(g['ko'], UTC).strftime('%Y-%m-%d') for g in gs]
        ser = viento_serie(gs[0]['lat'], gs[0]['lon'], min(fs), max(fs))
        for g in gs:
            v = ser.get(datetime.fromtimestamp(g['ko'], UTC).strftime('%Y-%m-%dT%H:00'))
            if v:
                g['wind'], g['gust'], g['lluvia'] = v
    log('NCAAF con viento previsto:', sum('wind' in g for g in CFBG.values()), 'de', len(CFBG))


def kalshi_cfb():
    filas = kalshi_mercados(SER_CFB)
    fechas = set()
    for r in filas:
        m = RX_EV.search(r['event_ticker'])
        if m:
            d = datetime.strptime(m.group(1) + m.group(2) + m.group(3), '%y%b%d')
            for dd in (0, -1):
                fechas.add((d + timedelta(days=dd)).strftime('%Y%m%d'))
    log('ESPN NCAAF: fechas', len(fechas))
    espn_cfb(fechas)
    idx = {}
    for g in CFBG.values():
        d = datetime.strptime(g['fecha'], '%Y%m%d')
        for dd in (0, 1):
            idx.setdefault(((d + timedelta(days=dd)).strftime('%y%b%d').upper(), (g['away'] or '') + (g['home'] or '')), g)
    out, sin = [], Counter()
    for r in filas:
        m = RX_EV.search(r['event_ticker'])
        g = idx.get((m.group(1) + m.group(2) + m.group(3), m.group(5))) if m else None
        if not g:
            sin['sin_partido'] += 1; continue
        r['gid'], r['ko'] = g['gid'], g['ko']
        suf = r['ticker'][len(r['event_ticker']) + 1:]
        r['quien'] = re.sub(r'-?\d+$', '', suf) or None
        out.append(r)
    log('Kalshi NCAAF: mercados', len(filas), '· con partido ESPN', len(out), '·', dict(sin))
    # comprobación del cruce con el total final de ESPN
    ok = Counter()
    for r in out:
        g = CFBG[r['gid']]
        if r['series'] == 'KXNCAAFTOTAL' and g.get('hs') is not None and r.get('floor_strike') is not None and g.get('fin'):
            ok[(g['hs'] + g['as_'] > r['floor_strike']) == (r['result'] == 'yes')] += 1
    log('  comprobación total ESPN vs resultado Kalshi (True = coincide):', dict(ok))
    return out


# ------------------------------------------------------------------ Polymarket
TIPOS_POLY = {'passing_yards', 'passing_completions', 'passing_attempts', 'receiving_yards', 'receptions', 'rushing_yards',
              'longest_reception', 'totals', 'first_half_totals', 'second_half_totals', 'team_totals', 'first_half_team_totals',
              'football_team_total_pass_yards', 'football_team_total_rush_yards', 'football_team_total_field_goals_made',
              'football_team_total_40_plus_yard_field_goals_made', 'football_team_total_receptions', 'football_team_total_scrimmage_yards',
              'football_game_total_touchdowns', 'passing_touchdowns', 'q1_totals', 'q2_totals', 'q3_totals', 'q4_totals'}
arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])


def poly(serie, liga):
    evs, cur = [], None
    for _ in range(200):
        js = get(f'{PG}/events/keyset?series_id={serie}&closed=true&limit=100&order=startDate&ascending=false' +
                 (f'&after_cursor={cur}' if cur else ''), rps=5)
        if js is None:
            break
        e = js.get('events') or js.get('data') or []
        evs += e
        cur = js.get('next_cursor')
        if not cur or not e:
            break
    log(f'Polymarket {liga}: eventos cerrados {len(evs)}')
    filas = []
    for e in evs:
        for m in e.get('markets') or []:
            t = m.get('sportsMarketType')
            if t not in TIPOS_POLY:
                continue
            vol = num(m.get('volume')) or 0
            out, pr, tok = arr(m.get('outcomes')), arr(m.get('outcomePrices')), arr(m.get('clobTokenIds'))
            if len(out) != 2 or len(tok) != 2 or len(pr) != 2:
                continue
            pf = [num(x) for x in pr]
            if not (pf[0] is not None and (pf[0] > 0.98 or pf[0] < 0.02)):
                continue
            ko = ts(m.get('gameStartTime')) or ts(e.get('startTime')) or ts(e.get('startDate'))
            filas.append(dict(liga=liga, tipo=t, q=m.get('question'), ev=e.get('title'), slug=m.get('slug'), vol=vol, ko=ko,
                              line=num(m.get('line')), outcomes=out, gana0=pf[0] > 0.5, tok0=tok[0], fees=m.get('feesEnabled'),
                              closed_t=ts(m.get('closedTime')), cerrado_ok=True))
    log(f'  mercados de interés: {len(filas)} · por tipo {Counter(f["tipo"] for f in filas).most_common()}')
    return filas


def poly_precios(filas):
    def uno(f):
        if not f['ko'] or f['vol'] < 200 or time.time() - T0 > PRES + 40 * 60:
            return
        T = f['ko'] - ANTES
        d = get(f"{PC}/prices-history?market={f['tok0']}&startTs={int(T - 2 * 86400)}&endTs={int(T)}&fidelity=5", rps=8)
        h = [(x['t'], x['p']) for x in (d or {}).get('history') or [] if x.get('t') and x.get('p') is not None and x['t'] <= T]
        if not h:
            return
        f['p0'], f['p_ts'] = h[-1][1], h[-1][0]
        f['n_precios'] = len({round(p, 3) for _, p in h})
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(uno, filas))


def poly_partidos(filas, liga):
    sin = Counter()
    for f in filas:
        m = re.match(r'^(.*?) vs\.? (.*?)(?: - .*)?$', f['ev'] or '')
        if not m or not f['ko']:
            sin['titulo'] += 1; continue
        a, b = m.group(1).strip(), m.group(2).strip()
        if liga == 'NFL':
            ea, eb = NICK.get(a.split()[-1].lower()), NICK.get(b.split()[-1].lower())
            g = next((g for g in NFLG.values() if {g['home'], g['away']} == {ea, eb} and abs(g['ko'] - f['ko']) < 2 * 86400), None)
        else:
            na, nb = norm(a), norm(b)
            g = next((g for g in CFBG.values() if g['ko'] and abs(g['ko'] - f['ko']) < 1.5 * 86400 and
                      {na, nb} <= {norm(x) for x in g['hn'] + g['an'] if x}), None)
        if not g:
            sin['sin_partido'] += 1; continue
        f['gid'] = g['gid']
        f['ko'] = g['ko']
    log(f'  Polymarket {liga}: con partido {sum("gid" in f for f in filas)} · {dict(sin)}')


# ------------------------------------------------------------------ jugadores: resultado real (comprobación de cruce)
def comprobar_jugadores(filas):
    if not STATS:
        return
    st = {}
    for fn in STATS:
        for r in csv.DictReader(open(fn)):
            st[(r['game_id'], norm(r['player_display_name']))] = r
    campo = {'KXNFLPASSYDS': 'passing_yards', 'KXNFLPASSCOMP': 'completions', 'KXNFLPASSATT': 'attempts', 'KXNFLRECYDS': 'receiving_yards',
             'KXNFLREC': 'receptions', 'KXNFLRSHYDS': 'rushing_yards'}
    ok = Counter()
    for r in filas:
        c = campo.get(r['series'])
        if not c or r.get('floor_strike') is None:
            continue
        x = st.get((r['gid'], norm(r['nombre'])))
        if not x:
            ok[(r['series'], 'sin_stats')] += 1; continue
        real = num(x[c])
        r['real'] = real
        ok[(r['series'], (real > r['floor_strike']) == (r['result'] == 'yes'))] += 1
    log('Comprobación jugador (nflverse vs resultado Kalshi):', sorted((str(k), v) for k, v in ok.items()))


def guardar(nombre, filas):
    with gzip.open(os.path.join(OUT, nombre), 'wt') as f:
        for r in filas:
            f.write(json.dumps(r, separators=(',', ':'), default=str) + '\n')
    log('guardado', nombre, len(filas))


if __name__ == '__main__':
    nfl_viento()
    kn = kalshi_nfl()
    comprobar_jugadores(kn)
    kc = kalshi_cfb()
    cfb_viento()
    for r in kn:
        g = NFLG[r['gid']]
        r.update(liga='NFL', roof=g['roof'], wind=g.get('wind'), gust=g.get('gust'), lluvia=g.get('lluvia'), wind_med=g.get('wind_med'),
                 season=g['season'], home=g['home'], away=g['away'], tl=g['tl'], sl=g['sl'])
    for r in kc:
        g = CFBG[r['gid']]
        r.update(liga='NCAAF', roof='indoor' if g['indoor'] else 'outdoors', wind=g.get('wind'), gust=g.get('gust'), lluvia=g.get('lluvia'),
                 home=g['home'], away=g['away'], neutral=g['neutral'])
    # velas solo para mercados con algún trade y saque conocido
    # 1.ª vuelta (6 h no daban para todo): velas solo de partidos con viento previsto ≥ 8 mph al aire libre y de una muestra
    # de control de 1 de cada 3 partidos (cubiertos o en calma), elegida por el id del partido (no por el resultado)
    def interesa(r):
        if r.get('wind') is not None and r['wind'] >= 8 and r.get('roof') in ('outdoors', 'open'):
            return True
        return sum(map(ord, str(r['gid']))) % 3 == 0
    todas = [r for r in kn + kc if r.get('vol', 0) > 0 and r.get('ko') and interesa(r)]
    log('Mercados para velas (ventosos + control 1/3):', len(todas), 'de', len(kn + kc))
    kalshi_velas(todas)
    guardar('kalshi_props.jsonl.gz', [r for r in kn + kc if interesa(r)])
    pf = []
    for serie, liga in (('12185', 'NFL'), ('12756', 'NCAAF')):
        f = poly(serie, liga)
        if liga == 'NCAAF':
            hechas = {g['fecha'] for g in CFBG.values()}
            nuevas = {datetime.fromtimestamp(x['ko'] + dd * 86400, NY).strftime('%Y%m%d') for x in f if x['ko'] for dd in (0, -1)} - hechas
            log('ESPN NCAAF: fechas nuevas para Polymarket', len(nuevas))
            espn_cfb(nuevas)
        poly_partidos(f, liga)
        pf += f
    if any(f['liga'] == 'NCAAF' and f.get('gid') for f in pf):
        cfb_viento()
    for f in pf:
        g = (NFLG if f['liga'] == 'NFL' else CFBG).get(f.get('gid'))
        if g:
            f.update(wind=g.get('wind'), roof=g.get('roof') or ('indoor' if g.get('indoor') else 'outdoors'), home=g['home'], away=g['away'])
    poly_precios([f for f in pf if f.get('gid')])
    guardar('poly_props.jsonl.gz', pf)
    json.dump({'http': dict(HTTP), 'kalshi_nfl': len(kn), 'kalshi_cfb': len(kc), 'poly': len(pf),
               'kalshi_con_precio': sum('ask' in r for r in kn + kc), 'poly_con_precio': sum('p0' in f for f in pf)},
              open(os.path.join(OUT, 'resumen.json'), 'w'), indent=1)
    log('FIN', dict(HTTP))
