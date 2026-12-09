"""Descarga los mercados deportivos YA LIQUIDADOS de Kalshi (API pública de datos, sin clave) con su resultado y el precio
antes del inicio y a mitad de partido.

Fuentes (API v2, https://api.elections.kalshi.com/trade-api/v2; parámetros comprobados en el SDK oficial kalshi-typescript):
  GET /series?category=Sports                          → series deportivas
  GET /markets?series_ticker=S&status=settled&mve_filter=exclude&limit=1000&cursor=…   (liquidados recientes)
  GET /historical/markets?series_ticker=S&mve_filter=exclude&limit=1000&cursor=…        (liquidados antes del corte /historical/cutoff)
  GET /milestones?category=Sports&limit=…&minimum_start_date=…   → hora real de inicio de cada partido (related/primary_event_tickers)
  GET /markets/candlesticks?market_tickers=a,b,…&start_ts&end_ts&period_interval=60&include_latest_before_start=true
        (hasta 100 mercados y 10.000 periodos por petición; solo mercados posteriores al corte)
  GET /historical/markets/{ticker}/candlesticks?start_ts&end_ts&period_interval=60   (mercados anteriores al corte)
Precio en un momento T = vela horaria que termina en o antes de T: último trade (price.close) o, si no hubo, el anterior
(price.previous); además la horquilla compra/venta (yes_bid/yes_ask close).
Inicio del partido: hora del «milestone» de Kalshi; si no existe, expected_expiration_time − desfase mediano por deporte
aprendido de los partidos que sí tienen milestone (y entonces el precio «previo» se toma 1 h antes, por seguridad).
Combinadas (MVE) excluidas. Futuros de temporada sin hora de inicio → sin precio (se cuentan pero no se usan).

Uso: python3 kalshi_datos.py <dir_salida> [--sonda]
Salida: <dir>/kalshi_mercados.jsonl.gz (un mercado por línea) y <dir>/kalshi_resumen.json
Variables: PRESUPUESTO_MIN (def. 260), VOL_MIN (def. 100 contratos), RPS (def. 12 peticiones/s), HILOS (def. 8)."""
import sys, os, json, gzip, time, math, random, re, threading, statistics
import urllib.request, urllib.parse, urllib.error
from collections import defaultdict, Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone

BASE = 'https://api.elections.kalshi.com/trade-api/v2'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'kalshi_out'
SONDA = '--sonda' in sys.argv
T0 = time.time()
PRESUPUESTO = float(os.environ.get('PRESUPUESTO_MIN', '260')) * 60
VOL_MIN = float(os.environ.get('VOL_MIN', '1'))   # solo quita mercados sin ningún trade (el volumen total depende del resultado: no filtrar más aquí)
RPS = float(os.environ.get('RPS', '9'))
HILOS = int(os.environ.get('HILOS', '6'))
os.makedirs(OUT, exist_ok=True)


def log(*a):
    print(f'[{(time.time() - T0) / 60:6.1f} min]', *a, flush=True)


# ------------------------------------------------------------------ HTTP con límite de ritmo y reintentos
_lock = threading.Lock()
_next = [0.0]
_int = [1.0 / RPS]   # intervalo entre peticiones: sube ×1,5 con cada 429 y baja poco a poco con cada éxito
STATS = Counter()


def get(path, params=None, intentos=6):
    url = BASE + path + ('?' + urllib.parse.urlencode({k: v for k, v in (params or {}).items() if v is not None}) if params else '')
    for i in range(intentos):
        with _lock:
            ahora = time.time()
            espera = _next[0] - ahora
            _next[0] = max(ahora, _next[0]) + _int[0]
        if espera > 0:
            time.sleep(espera)
        try:
            req = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': 'comite-investigacion/1.0'})
            with urllib.request.urlopen(req, timeout=40) as r:
                STATS['ok'] += 1
                _int[0] = max(1.0 / RPS, _int[0] * 0.995)
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            STATS[f'http{e.code}'] += 1
            if e.code == 429:
                _int[0] = min(2.0, _int[0] * 1.5)
            if e.code == 429 or e.code >= 500:
                time.sleep(min(60, 2 ** i + random.random()))
                continue
            cuerpo = ''
            try:
                cuerpo = e.read().decode()[:300]
            except Exception:
                pass
            if STATS[f'http{e.code}'] <= 5:
                log('HTTP', e.code, path, json.dumps(params)[:200], cuerpo)
            return None
        except Exception as e:
            STATS['exc'] += 1
            time.sleep(min(30, 2 ** i))
    return None


def paginar(path, params, clave, max_pag=100000):
    cursor, n = None, 0
    while n < max_pag:
        p = dict(params)
        if cursor:
            p['cursor'] = cursor
        d = get(path, p)
        if not d:
            return
        for x in d.get(clave) or []:
            yield x
        cursor = d.get('cursor')
        n += 1
        if not cursor:
            return


def ts(s):
    if not s:
        return None
    if isinstance(s, (int, float)):
        return float(s)
    try:
        return datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp()
    except Exception:
        return None


def num(x):
    try:
        if x is None or x == '':
            return None
        return float(x)
    except Exception:
        return None


# ------------------------------------------------------------------ clasificación
DEPORTES = [
    ('NCAAF', ['NCAAF', 'CFB', 'COLLEGEFOOTBALL', 'HEISMAN']),
    ('NCAAB', ['NCAAMB', 'NCAAWB', 'NCAAB', 'MARMAD', 'MARCHMADNESS', 'CBB']),
    ('WNBA', ['WNBA']),
    ('NBA', ['NBA']),
    ('NFL', ['NFL', 'SUPERBOWL', 'SB']),
    ('MLB', ['MLB', 'WORLDSERIES', 'WS']),
    ('NHL', ['NHL', 'STANLEY']),
    ('tenis', ['ATP', 'WTA', 'TENNIS', 'USOPEN', 'WIMBLEDON', 'FRENCHOPEN', 'AUSOPEN', 'ROLANDGARROS', 'DAVIS']),
    ('golf', ['PGA', 'GOLF', 'MASTERS', 'LIVGOLF', 'RYDER', 'OPENCHAMP', 'USOPENGOLF', 'LPGA']),
    ('motor', ['F1', 'FORMULA1', 'NASCAR', 'INDY', 'MOTOGP']),
    ('UFC', ['UFC', 'MMA']),
    ('boxeo', ['BOX']),
    ('futbol', ['EPL', 'PREMIERLEAGUE', 'LALIGA', 'SERIEA', 'BUNDES', 'LIGUE1', 'UCL', 'UEL', 'UECL', 'MLS', 'SOCCER', 'FIFA',
                'WORLDCUP', 'CLUBWC', 'EREDIV', 'LIGAMX', 'CHAMPIONSLEAGUE', 'FACUP', 'COPA', 'EUROS', 'NWSL', 'SAUDIPL',
                'BRASILEIRO', 'EFL', 'CARABAO', 'SUPERLIG', 'PRIMEIRA', 'ARGPD', 'KLEAGUE', 'JLEAGUE']),
    ('cricket', ['CRICKET', 'IPL', 'T20']),
    ('esports', ['ESPORT', 'LOL', 'CS2', 'CSGO', 'VALORANT', 'DOTA', 'OVERWATCH']),
    ('rugby', ['RUGBY', 'NRL', 'SIXNATIONS']),
    ('AFL', ['AFL']),
    ('ciclismo', ['TOUR', 'CYCLING']),
    ('ajedrez', ['CHESS']),
    ('olimpiadas', ['OLYMPIC']),
]
TAGS = {'basketball': 'baloncesto', 'football': 'futbol_am', 'soccer': 'futbol', 'baseball': 'MLB', 'hockey': 'NHL',
        'tennis': 'tenis', 'golf': 'golf', 'mma': 'UFC', 'boxing': 'boxeo', 'racing': 'motor', 'motorsport': 'motor',
        'cricket': 'cricket', 'esports': 'esports'}


def deporte_de(serie):
    t = (serie.get('ticker') or '').upper().replace('KX', '', 1)
    tit = re.sub(r'[^A-Z0-9]', '', (serie.get('title') or '').upper())
    for dep, claves in DEPORTES:
        for c in claves:
            if len(c) <= 2:
                if t.startswith(c):
                    return dep
            elif c in t or c in tit:
                return dep
    for tg in serie.get('tags') or []:
        d = TAGS.get(str(tg).lower())
        if d:
            return d
    return 'otro'


def tipo_de(serie_t, serie_tit, m):
    t = tipo_base(serie_t, serie_tit, m)
    s = (serie_t or '').upper()
    if t in ('ganador', 'spread', 'total', 'total_equipo') and re.search(r'1H|2H|1Q|2Q|3Q|4Q|F5|1P|2P|3P|HALF|QUARTER|PERIOD|INNING|SET\d|1ST|FIRST5', s):
        t += '_parcial'
    return t


def tipo_base(serie_t, serie_tit, m):
    s = (serie_t or '').upper() + ' ' + re.sub(r'[^A-Z0-9 ]', '', (serie_tit or '').upper())
    mt = ((m.get('title') or '') + ' ' + (m.get('yes_sub_title') or '')).lower()
    if 'SPREAD' in s or 'wins by' in mt or 'spread' in mt:
        return 'spread'
    if 'TEAMTOTAL' in s:
        return 'total_equipo'
    if 'TOTAL' in s or 'OVERUNDER' in s or re.search(r'\b(over|under)\b', mt) and 'points' in mt and 'player' not in mt:
        return 'total'
    if re.search(r'WINS(-|$|\s)|ADVANCE|RELEGAT|PROMOT|QUALIF|TOPSCORER|GOLDENBOOT', s):
        return 'futuro'
    if re.search(r'CHAMP|MVP|ROY\b|DPOY|SEASONWINS|WINTOTAL|PLAYOFF|DIVISION|CONFERENCE|SUPERBOWL|WORLDSERIES|STANLEYCUP|FINALS|DRAFT|'
                 r'AWARD|COACH|TRADE|HEISMAN|PENNANT|SEED|RECORD|CUTLINE|ALLSTAR|HALLOF', s):
        return 'futuro'
    if re.search(r'PTS|REB|AST|3PT|THREES|ANYTD|FIRSTTD|TD\b|YDS|PASS|RUSH|RECEIV|HR\b|HOMER|HITS|KS\b|STRIKEOUT|SOG|SHOTS|'
                 r'PLAYER|SCORER|GOALSCORER|ASSIST|REBOUND|POINTS|SACK|INT\b|SAVES|ACES', s):
        return 'prop'
    if re.search(r'GAME|MATCH|WINNER|FIGHT|BOUT|\bWIN|MONEYLINE|ML\b|H2H', s) or ' win ' in f' {mt} ' or 'winner' in mt:
        return 'ganador'
    if re.search(r'GOAL|BTTS|BOTHTEAMS|CORNER|CARD|HALF|QUARTER|PERIOD|INNING|SET|ROUND|METHOD|KO\b|DISTANCE', s):
        return 'otro_partido'
    return 'otro'


DUR_H = {'NFL': 3.2, 'NCAAF': 3.4, 'NBA': 2.3, 'WNBA': 2.0, 'NCAAB': 2.1, 'baloncesto': 2.2, 'MLB': 3.0, 'NHL': 2.5,
         'futbol': 1.9, 'tenis': 2.0, 'UFC': 0.5, 'boxeo': 0.7, 'esports': 1.5, 'cricket': 3.5, 'futbol_am': 3.2}


# ------------------------------------------------------------------ 1) series
log('Inicio. Base', BASE, '| presupuesto', PRESUPUESTO / 60, 'min | VOL_MIN', VOL_MIN, '| RPS', RPS)
d = get('/series', {'category': 'Sports'})
series = (d or {}).get('series') or []
log('Series deportivas:', len(series))
if not series:
    log('SIN DATOS: /series?category=Sports no devolvió nada. Fin.')
    json.dump({'error': 'sin series', 'stats': STATS}, open(os.path.join(OUT, 'kalshi_resumen.json'), 'w'))
    sys.exit(2)
if SONDA:
    log('Ejemplo de serie:', json.dumps(series[0])[:800])
    log('Categorías:', Counter(s.get('category') for s in series).most_common(10))
    log('Tags:', Counter(t for s in series for t in (s.get('tags') or [])).most_common(30))
    log('fee_type:', Counter(s.get('fee_type') for s in series).most_common(), 'fee_multiplier:',
        Counter(s.get('fee_multiplier') for s in series).most_common(8))
series = [s for s in series if not (s.get('ticker') or '').upper().startswith('KXMVE')]
dep_serie = {s['ticker']: deporte_de(s) for s in series}
log('Series por deporte:', Counter(dep_serie.values()).most_common())

cut = get('/historical/cutoff') or {}
CUTOFF = ts(cut.get('market_settled_ts'))
log('Corte histórico:', cut)

# ------------------------------------------------------------------ 2) mercados liquidados
CAMPOS = ['ticker', 'event_ticker', 'market_type', 'title', 'subtitle', 'yes_sub_title', 'open_time', 'close_time',
          'expected_expiration_time', 'latest_expiration_time', 'occurrence_datetime', 'settlement_ts', 'result',
          'volume_fp', 'volume', 'strike_type', 'floor_strike', 'cap_strike', 'status']
mercados = {}


LISTA_MAX = float(os.environ.get('LISTA_MAX_MIN', '90')) * 60


def bajar_serie(s):
    st = s['ticker']
    filas = []
    if time.time() - T0 > LISTA_MAX:
        STATS['series_sin_listar_por_tiempo'] += 1
        return s, filas
    for path, params in (('/markets', {'series_ticker': st, 'status': 'settled', 'mve_filter': 'exclude', 'limit': 1000}),
                         ('/historical/markets', {'series_ticker': st, 'limit': 1000})):
        for m in paginar(path, params, 'markets', max_pag=3 if SONDA else 100000):
            if m.get('mve_collection_ticker'):
                continue
            r = {k: m.get(k) for k in CAMPOS if m.get(k) is not None}
            r['_hist'] = path.startswith('/historical')
            filas.append(r)
    return s, filas


random.seed(3)
random.shuffle(series)
lim_series = series[:25] if SONDA else series
with ThreadPoolExecutor(HILOS) as ex:
    futs = [ex.submit(bajar_serie, s) for s in lim_series]
    for i, f in enumerate(as_completed(futs)):
        s, filas = f.result()
        for r in filas:
            if r.get('result') not in ('yes', 'no'):
                continue
            if r['ticker'] in mercados:
                continue
            r['series'] = s['ticker']
            r['sport'] = dep_serie[s['ticker']]
            r['tipo'] = tipo_de(s['ticker'], s.get('title'), r)
            r['series_title'] = s.get('title')
            r['fee_mult'] = s.get('fee_multiplier')
            r['fee_type'] = s.get('fee_type')
            mercados[r['ticker']] = r
        if i % 100 == 0:
            log(f'series {i + 1}/{len(lim_series)} · mercados liquidados {len(mercados)}')
        if SONDA and filas and i < 3:
            log('Ejemplo de mercado:', json.dumps(filas[0])[:1200])
log('Mercados liquidados (sí/no, sin combinadas):', len(mercados))
for r in mercados.values():
    r['vol'] = num(r.get('volume_fp')) or num(r.get('volume')) or 0.0
tab = Counter((r['sport'], r['tipo']) for r in mercados.values())
log('Por deporte × tipo:', tab.most_common(60))
top_series = Counter(r['series'] for r in mercados.values()).most_common(80)
log('Series con más mercados:')
tipos_serie = defaultdict(Counter)
for r in mercados.values():
    tipos_serie[r['series']][r['tipo']] += 1
for s, n in top_series:
    tipos = tipos_serie[s]
    log(f'   {s:28s} {n:7d} {dep_serie.get(s):10s} {dict(tipos)}')

# ------------------------------------------------------------------ 3) milestones → hora de inicio
inicio = {}
t_ms = time.time()
lim = 500
prim = get('/milestones', {'category': 'Sports', 'limit': lim, 'minimum_start_date': '2023-06-01T00:00:00Z'})
if prim is None:
    lim = 100
cnt = 0
for ms in paginar('/milestones', {'category': 'Sports', 'limit': lim, 'minimum_start_date': '2023-06-01T00:00:00Z'},
                  'milestones', max_pag=2 if SONDA else 100000):
    cnt += 1
    if SONDA and cnt <= 2:
        log('Ejemplo de milestone:', json.dumps(ms)[:900])
    st = ts(ms.get('start_date'))
    if not st:
        continue
    for e in (ms.get('primary_event_tickers') or []) + (ms.get('related_event_tickers') or []):
        if e not in inicio:
            inicio[e] = (st, ms.get('type'))
    if time.time() - t_ms > 40 * 60:
        log('Milestones: límite de tiempo alcanzado')
        break
log('Milestones leídos:', cnt, '| eventos con hora de inicio:', len(inicio))

# hora de inicio codificada en el ticker del evento: SERIE-26NOV171430... = 17-nov-2026 14:30 hora de Nueva York
try:
    from zoneinfo import ZoneInfo
    NY = ZoneInfo('America/New_York')
except Exception:
    NY = None
MESES = {m: i + 1 for i, m in enumerate(['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'])}
_ht = {}


def hora_ticker(e):
    if e in _ht:
        return _ht[e]
    v = None
    m = re.search(r'-(\d{2})([A-Z]{3})(\d{2})(\d{4})', e or '')
    if m and m.group(2) in MESES:
        try:
            hh, mi = int(m.group(4)[:2]), int(m.group(4)[2:])
            dt = datetime(2000 + int(m.group(1)), MESES[m.group(2)], int(m.group(3)), hh, mi,
                          tzinfo=NY or timezone.utc)
            v = dt.timestamp() + (0 if NY else 5 * 3600)
        except Exception:
            v = None
    _ht[e] = v
    return v


# comprobación: hora del ticker frente al milestone
dif = [(hora_ticker(e) - inicio[e][0]) / 3600 for e in inicio if hora_ticker(e)]
if dif:
    dif.sort()
    log(f'Hora del ticker − milestone: n {len(dif)} · mediana {dif[len(dif) // 2]:+.2f} h · p10 {dif[len(dif) // 10]:+.2f} · '
        f'p90 {dif[9 * len(dif) // 10]:+.2f} · |dif| ≤ 0,25 h: {sum(abs(x) <= 0.25 for x in dif) / len(dif):.0%}')
ej = [e for e in {r['event_ticker'] for r in list(mercados.values())[:20000]} if hora_ticker(e)][:3]
log('Ejemplos de hora en ticker:', [(e, datetime.fromtimestamp(hora_ticker(e), timezone.utc).isoformat()) for e in ej])

# desfase expected_expiration − inicio por deporte (calibración)
desf = defaultdict(list)
for r in mercados.values():
    e = r['event_ticker']
    st0 = inicio[e][0] if e in inicio else hora_ticker(e)
    if st0 and r['tipo'] != 'futuro':
        x = ts(r.get('expected_expiration_time'))
        if x:
            desf[r['sport']].append((x - st0) / 3600)
DESF = {}
for dep, v in desf.items():
    v = [x for x in v if -2 < x < 48]
    if len(v) >= 20:
        DESF[dep] = statistics.median(v)
        log(f'Desfase expected_expiration − inicio · {dep}: mediana {DESF[dep]:.2f} h (n {len(v)}, p10 '
            f'{sorted(v)[len(v) // 10]:.2f}, p90 {sorted(v)[9 * len(v) // 10]:.2f})')

usables = []
sin_inicio = Counter()
for r in mercados.values():
    if r['vol'] < VOL_MIN:
        sin_inicio['vol_baja'] += 1
        continue
    e = r['event_ticker']
    if e in inicio:
        r['start'], r['start_src'] = inicio[e][0], 'milestone'
    elif hora_ticker(e):
        r['start'], r['start_src'] = hora_ticker(e), 'ticker'
    else:
        x = ts(r.get('expected_expiration_time'))
        o, c = ts(r.get('open_time')), ts(r.get('close_time'))
        if r['tipo'] == 'futuro' or not x or (o and c and c - o > 21 * 86400 and r['tipo'] not in ('ganador', 'spread', 'total', 'prop')):
            sin_inicio['futuro_o_sin_hora'] += 1
            continue
        off = DESF.get(r['sport'], 3.0 + DUR_H.get(r['sport'], 2.5))
        r['start'], r['start_src'] = x - off * 3600, 'estimado'
    st = ts(r.get('settlement_ts'))
    if st and st < r['start']:
        sin_inicio['liquidado_antes_de_inicio'] += 1
        sin_inicio['liq_antes_' + r['sport'] + '_' + r['start_src']] += 1
        continue
    usables.append(r)
log('Mercados con volumen ≥', VOL_MIN, 'y hora de inicio:', len(usables), '| descartados:', dict(sin_inicio))
log('Origen de la hora:', Counter(r['start_src'] for r in usables))


# ------------------------------------------------------------------ 4) velas
def g(d, *ks):
    for k in ks:
        if d is None:
            return None
        d = d.get(k) if isinstance(d, dict) else None
    return d


def precio_campo(dist, campo):
    if not isinstance(dist, dict):
        return None
    v = dist.get(campo + '_dollars')
    if v is None:
        v = dist.get(campo)
        if isinstance(v, (int,)) and v > 1:
            v = v / 100.0
    return num(v)


def momentos(r):
    s = r['start']
    marg = 3600 if r['start_src'] == 'estimado' else 0
    dur = DUR_H.get(r['sport'], 2.0) * 3600
    out = {'pre': s - marg}
    if r['tipo'] != 'futuro':
        out['mid'] = s + dur / 2
    return out


def extraer(r, velas):
    velas = sorted([v for v in velas if v.get('end_period_ts')], key=lambda v: v['end_period_ts'])
    fin = ts(r.get('settlement_ts')) or ts(r.get('close_time'))
    close_t = ts(r.get('close_time'))
    res = {}
    for nombre, t in momentos(r).items():
        if close_t and t > close_t - 300:
            continue
        if fin and t > fin - 600:
            continue
        ult, ult_trade, vol_ac = None, None, 0.0
        for v in velas:
            if v['end_period_ts'] > t:
                break
            ult = v
            pc = precio_campo(v.get('price'), 'close')
            if pc is not None:
                ult_trade = (pc, v['end_period_ts'])
            vol_ac += num(v.get('volume_fp')) or num(v.get('volume')) or 0.0
        if not ult:
            continue
        p = precio_campo(ult.get('price'), 'close')
        if p is None:
            p = precio_campo(ult.get('price'), 'previous')
        if p is None and ult_trade:
            p = ult_trade[0]
        bid = precio_campo(ult.get('yes_bid'), 'close')
        ask = precio_campo(ult.get('yes_ask'), 'close')
        fuente = 'trade'
        if p is None and bid is not None and ask is not None and 0 < bid < ask < 1 and ask - bid <= 0.10:
            p, fuente = (bid + ask) / 2, 'medio'
        if p is None:
            continue
        res[nombre] = {'p': round(p, 4), 'src': fuente, 'bid': bid, 'ask': ask, 'ts': ult['end_period_ts'], 'vol_hasta': round(vol_ac, 2)}
    return res


filas_out = []
lock_out = threading.Lock()
hechos = Counter()


def guardar(r, velas):
    pr = extraer(r, velas)
    with lock_out:
        hechos['con_velas' if velas else 'sin_velas'] += 1
        if pr:
            hechos['con_precio'] += 1
        r2 = {k: r.get(k) for k in ('ticker', 'event_ticker', 'series', 'series_title', 'sport', 'tipo', 'title',
                                     'yes_sub_title', 'result', 'vol', 'start', 'start_src', 'open_time', 'close_time',
                                     'expected_expiration_time', 'settlement_ts', 'floor_strike', 'strike_type',
                                     'fee_mult', 'fee_type', '_hist')}
        r2.update(pr)
        filas_out.append(r2)


def lote_vivo(grupo):
    t0 = min(momentos(r)['pre'] for r in grupo) - 24 * 3600
    t1 = max(max(momentos(r).values()) for r in grupo) + 3600
    t0 = int(t0 // 3600 * 3600)
    t1 = int(math.ceil(t1 / 3600) * 3600)
    d = get('/markets/candlesticks', {'market_tickers': ','.join(r['ticker'] for r in grupo), 'start_ts': t0, 'end_ts': t1,
                                      'period_interval': 60, 'include_latest_before_start': 'true'})
    porm = {}
    for x in (d or {}).get('markets') or []:
        porm[x.get('market_ticker') or x.get('ticker')] = x.get('candlesticks') or []
    if SONDA and d and hechos['sonda_lote'] < 1:
        hechos['sonda_lote'] += 1
        ej = next(iter(porm.values()), [])
        log('Ejemplo de velas (lote):', json.dumps(ej[-3:])[:1500])
    if d is None:
        return grupo  # para reintentar por separado
    for r in grupo:
        guardar(r, porm.get(r['ticker'], []))
    return []


def uno(r):
    t0 = int((momentos(r)['pre'] - 24 * 3600) // 3600 * 3600)
    t1 = int(math.ceil((max(momentos(r).values()) + 3600) / 3600) * 3600)
    if r.get('_hist'):
        d = get(f'/historical/markets/{r["ticker"]}/candlesticks', {'start_ts': t0, 'end_ts': t1, 'period_interval': 60})
    else:
        d = get(f'/series/{r["series"]}/markets/{r["ticker"]}/candlesticks',
                {'start_ts': t0, 'end_ts': t1, 'period_interval': 60, 'include_latest_before_start': 'true'})
    if SONDA and d and hechos['sonda_uno'] < 2:
        hechos['sonda_uno'] += 1
        log('Ejemplo de velas (una):', r['ticker'], json.dumps((d.get('candlesticks') or [])[-3:])[:1500])
    guardar(r, (d or {}).get('candlesticks') or [])


random.seed(7)
vivos = [r for r in usables if not r.get('_hist')]
hist = [r for r in usables if r.get('_hist')]
if SONDA:
    vivos, hist = vivos[:300], random.sample(hist, min(30, len(hist)))
log('Velas: mercados recientes (por lotes de 100):', len(vivos), '| históricos (uno a uno):', len(hist))
# lotes: mismo día de inicio (ventana común ≤ 10.000 periodos)
pordia = defaultdict(list)
for r in vivos:
    pordia[int(r['start'] // 86400)].append(r)
lotes = []
for dia, rs in pordia.items():
    rs.sort(key=lambda r: r['start'])
    for i in range(0, len(rs), 100):
        lotes.append(rs[i:i + 100])
random.shuffle(lotes)
fallidos = []
with ThreadPoolExecutor(HILOS) as ex:
    futs = [ex.submit(lote_vivo, l) for l in lotes]
    for i, f in enumerate(as_completed(futs)):
        fallidos += f.result()
        if i % 200 == 0:
            log(f'lotes {i + 1}/{len(lotes)} · {dict(hechos)} · http {dict(STATS)}')
log('Lotes terminados. Fallidos a reintentar uno a uno:', len(fallidos))
# históricos: orden aleatorio pero equilibrado — por turnos entre series y, dentro de cada serie, primero un mercado de cada
# evento (partido) y luego los demás; así, si se acaba el tiempo, quedan cubiertos todos los deportes y el máximo de partidos.
porserie = defaultdict(lambda: defaultdict(list))
for r in hist + fallidos:
    porserie[r['series']][r['event_ticker']].append(r)
colas_s = {}
for s_, evs in porserie.items():
    evs = list(evs.values())
    for v in evs:
        random.shuffle(v)
    random.shuffle(evs)
    orden = []
    k = 0
    while True:
        capa = [v[k] for v in evs if len(v) > k]
        if not capa:
            break
        orden += capa
        k += 1
    colas_s[s_] = orden[::-1]
cola = []
while colas_s:
    for s_ in list(colas_s):
        cola.append(colas_s[s_].pop())
        if not colas_s[s_]:
            del colas_s[s_]
cortado = 0
with ThreadPoolExecutor(HILOS) as ex:
    futs = {}
    it = iter(cola)
    for r in it:
        if time.time() - T0 > PRESUPUESTO:
            cortado = 1 + sum(1 for _ in it)
            break
        futs[ex.submit(uno, r)] = r
        enviados = hechos['enviados'] = hechos['enviados'] + 1
        if len(futs) >= HILOS * 4:
            hecho = next(as_completed(futs))
            futs.pop(hecho)
        if enviados % 3000 == 0:
            log(f'uno a uno {enviados}/{len(cola)} · {dict(hechos)} · http {dict(STATS)}')
    for f in as_completed(futs):
        pass
if cortado:
    log(f'PRESUPUESTO AGOTADO: {cortado} mercados históricos sin velas (no se usan).')

# ------------------------------------------------------------------ 5) salida
ruta = os.path.join(OUT, 'kalshi_mercados.jsonl.gz')
with gzip.open(ruta, 'wt') as f:
    for r in filas_out:
        f.write(json.dumps(r, separators=(',', ':')) + '\n')
con_pre = [r for r in filas_out if 'pre' in r]
con_mid = [r for r in filas_out if 'mid' in r]
resumen = {
    'series': len(series), 'mercados_liquidados': len(mercados), 'usables': len(usables), 'guardados': len(filas_out),
    'con_precio_previo': len(con_pre), 'con_precio_mitad': len(con_mid), 'sin_velas_por_tiempo': cortado,
    'corte_historico': cut, 'desfase_h': DESF, 'http': dict(STATS),
    'liquidados_por_deporte_tipo': {f'{a}|{b}': n for (a, b), n in tab.most_common()},
    'con_previo_por_deporte_tipo': {f'{a}|{b}': n for (a, b), n in Counter((r['sport'], r['tipo']) for r in con_pre).most_common()},
}
json.dump(resumen, open(os.path.join(OUT, 'kalshi_resumen.json'), 'w'), indent=1)
log('RESUMEN DESCARGA:', json.dumps({k: v for k, v in resumen.items() if 'por_deporte' not in k}))
log('Con precio previo por deporte × tipo:', resumen['con_previo_por_deporte_tipo'])
log('Fichero:', ruta, os.path.getsize(ruta), 'bytes')
