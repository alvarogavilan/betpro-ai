"""Tenis a fondo · Kalshi (API pública de datos, sin clave): TODAS las series de tenis (ATP, WTA, Challenger, ITF, sets, juegos, aces…).
 1) lista de series y mercados liquidados (con resultado);  2) hora de inicio (milestones);  3) velas de 1 minuto con el yes_bid / yes_ask
 reales de −120 min a +300 min y velas horarias de −72 h a −2 h (ganador). Sin filtro de volumen (el volumen total mira al futuro); solo se
 saltan los mercados sin ninguna operación ni oferta.
Salida: <dir>/kalshi_mercados.jsonl.gz (metadatos) y <dir>/kalshi_velas.jsonl.gz ({t: ticker, i: inicio, m1: [[min, bid, ask, last, vol]], h1: […]})
Uso: python3 descarga_kalshi.py <dir> <lista|todo>   (env MINUTOS, RPS, HILOS)"""
import sys, os, json, gzip, time, random, re, threading, urllib.request, urllib.parse, urllib.error
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
BASE = 'https://api.elections.kalshi.com/trade-api/v2'; DIR, MODO = sys.argv[1:3]; os.makedirs(DIR, exist_ok=True)
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '320')); RPS = float(os.environ.get('RPS', '9')); HILOS = int(os.environ.get('HILOS', '8'))
_l = threading.Lock(); _n = [0.0]; _i = [1 / RPS]; ST = Counter()
def log(*a): print(f'[{(time.time() - T0) / 60:6.1f}]', *a, flush=True)
def get(path, params=None, n=6):
    url = BASE + path + ('?' + urllib.parse.urlencode({k: v for k, v in (params or {}).items() if v is not None}) if params else '')
    for i in range(n):
        with _l:
            a = time.time(); esp = _n[0] - a; _n[0] = max(a, _n[0]) + _i[0]
        if esp > 0: time.sleep(esp)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': 'comite-investigacion/1.0'}), timeout=60) as r:
                ST['ok'] += 1; _i[0] = max(1 / RPS, _i[0] * .995); return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            ST[f'http{e.code}'] += 1
            if e.code == 429: _i[0] = min(2., _i[0] * 1.4)
            if e.code == 429 or e.code >= 500: time.sleep(min(60, 2 ** i + random.random())); continue
            if ST[f'http{e.code}'] <= 6: log('HTTP', e.code, path, str(params)[:200], (e.read() or b'')[:200])
            return None
        except Exception: ST['exc'] += 1; time.sleep(min(30, 2 ** i))
    return None
def pag(path, params, clave):
    c = None
    while True:
        d = get(path, dict(params, cursor=c) if c else params)
        if not d: return
        yield from d.get(clave) or []
        c = d.get('cursor')
        if not c: return
def ts(s):
    try: return datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp()
    except Exception: return None
def num(x):
    try: return float(x)
    except Exception: return None
ser = (get('/series', {'category': 'Sports'}) or {}).get('series') or []
RT = re.compile(r'ATP|WTA|TENNIS|WIMBLEDON|USOMENS|USOWOMENS|FRENCHOPEN|ROLAND|AUSOPEN|DAVISCUP|BJKCUP|ITF|CHALLENGER|UNITEDCUP|LAVER')
S = [s for s in ser if (RT.search((s.get('ticker') or '').upper()) or 'tennis' in [str(t).lower() for t in s.get('tags') or []] or 'tennis' in (s.get('title') or '').lower())
     and 'TABLE' not in (s.get('ticker') or '').upper() and 'table tennis' not in (s.get('title') or '').lower()]
log('series deportivas', len(ser), '· tenis', len(S))
cut = get('/historical/cutoff') or {}; log('corte', cut); CUT = ts(cut.get('market_settled_ts'))
K = ['ticker', 'event_ticker', 'title', 'subtitle', 'yes_sub_title', 'open_time', 'close_time', 'expected_expiration_time', 'occurrence_datetime', 'settlement_ts', 'result',
     'volume_fp', 'volume', 'strike_type', 'floor_strike', 'cap_strike', 'last_price_dollars', 'custom_strike', 'settlement_value_dollars']
M = {}
def serie(s):
    f = []
    for path, p in (('/markets', dict(series_ticker=s['ticker'], status='settled', limit=1000)), ('/historical/markets', dict(series_ticker=s['ticker'], limit=1000))):
        for m in pag(path, p, 'markets'):
            r = {k: m.get(k) for k in K if m.get(k) not in (None, '')}; r['hist'] = path.startswith('/hist'); r['serie'] = s['ticker']; f.append(r)
    return s, f
with ThreadPoolExecutor(HILOS) as ex:
    for s, f in ex.map(serie, S):
        for r in f: M.setdefault(r['ticker'], r)
        if f: log(f"{s['ticker']:34s} {len(f):7d} fee {s.get('fee_type')} x{s.get('fee_multiplier')} · {str(s.get('title'))[:60]} · ej. {f[0].get('title')} | {f[0].get('yes_sub_title')}")
log('mercados', len(M), 'resultado', Counter(m.get('result') for m in M.values()), 'hist', Counter(m['hist'] for m in M.values()), dict(ST))
INI = {}
for ms in pag('/milestones', {'category': 'Sports', 'limit': 500, 'minimum_start_date': '2024-06-01T00:00:00Z'}, 'milestones'):
    st = ts(ms.get('start_date'))
    ev = (ms.get('primary_event_tickers') or []) + (ms.get('related_event_tickers') or [])
    if not st or not any(RT.search(e.upper()) for e in ev): continue
    if len(INI) < 3: log('milestone ej.', json.dumps(ms)[:900])
    for e in ev: INI.setdefault(e, [st, ms.get('type')])
log('eventos con milestone', len(INI), dict(ST))
EV = defaultdict(list)
for m in M.values(): EV[m['event_ticker']].append(m)
log('eventos', len(EV), 'con milestone', sum(e in INI for e in EV))
with gzip.open(f'{DIR}/kalshi_mercados.jsonl.gz', 'wt') as o:
    for m in M.values():
        m['ini'] = (INI.get(m['event_ticker']) or [None])[0]; o.write(json.dumps(m, separators=(',', ':')) + '\n')
json.dump([dict(t=s['ticker'], n=s.get('title'), fee=s.get('fee_type'), mult=s.get('fee_multiplier')) for s in S], open(f'{DIR}/kalshi_series.json', 'w'))
if MODO == 'lista': sys.exit()
def pr(d, c):
    if not isinstance(d, dict): return None
    v = d.get(c + '_dollars'); v = d.get(c) if v is None else v; v = num(v)
    return v / 100 if v is not None and v > 1 else v
def limpia(cs, ini):
    out = []
    for c in cs or []:
        t = (c['end_period_ts'] - ini) / 60; b, a = pr(c.get('yes_bid'), 'close'), pr(c.get('yes_ask'), 'close'); p = pr(c.get('price'), 'close'); v = num(c.get('volume_fp') or c.get('volume')) or 0
        if b is None and a is None and p is None: continue
        f = [round(t, 1), b, a, p, round(v, 1), pr(c.get('yes_ask'), 'high'), pr(c.get('yes_bid'), 'low')]
        if out and out[-1][1:4] == f[1:4] and not v and len(out) > 1 and out[-2][1:4] == f[1:4]: out[-1] = f; continue
        out.append(f)
    return out
def inicio(m):
    if m.get('ini'): return m['ini']
    o = ts(m.get('occurrence_datetime'))
    return o
GAN = re.compile(r'MATCH$|MATCH-|WINNER$|GAME$|WINS?$')
TODO = [m for m in M.values() if inicio(m) and (num(m.get('volume_fp') or m.get('volume')) or 0) > 0 and m.get('result') in ('yes', 'no')]
# ganador primero (un solo lado por partido basta: el otro es el complementario pero con su propio libro → se bajan los dos), luego el resto al azar
random.seed(5); random.shuffle(TODO); TODO.sort(key=lambda m: not (GAN.search(m['serie']) is not None))
log('mercados con hora y operaciones', len(TODO), 'ganador', sum(GAN.search(m['serie']) is not None for m in TODO), Counter(m['serie'] for m in TODO).most_common(40))
def vela_hist(m):
    i = inicio(m); fin = min(i + 300 * 60, (ts(m.get('close_time')) or 9e9) + 60)
    r = {'t': m['ticker'], 'i': i}
    d = get(f"/historical/markets/{m['ticker']}/candlesticks", dict(start_ts=int(i - 7200), end_ts=int(fin), period_interval=1)); r['m1'] = limpia((d or {}).get('candlesticks'), i)
    if GAN.search(m['serie']):
        d = get(f"/historical/markets/{m['ticker']}/candlesticks", dict(start_ts=int(i - 72 * 3600), end_ts=int(i), period_interval=60)); r['h1'] = limpia((d or {}).get('candlesticks'), i)
    return [r]
def velas_lote(ms):
    if time.time() > LIMITE: return []
    if ms[0]['hist']: return [x for m in ms for x in vela_hist(m)]
    out = {m['ticker']: {'t': m['ticker'], 'i': inicio(m)} for m in ms}; i = inicio(ms[0])
    fin = min(i + 300 * 60, max((ts(m.get('close_time')) or 9e9) for m in ms) + 60)
    tk = ','.join(out)
    d = get('/markets/candlesticks', dict(market_tickers=tk, start_ts=int(i - 7200), end_ts=int(fin), period_interval=1))
    for x in (d or {}).get('markets') or []: out[x['market_ticker']]['m1'] = limpia(x.get('candlesticks'), i)
    if any(GAN.search(m['serie']) for m in ms):
        d = get('/markets/candlesticks', dict(market_tickers=tk, start_ts=int(i - 72 * 3600), end_ts=int(i), period_interval=60))
        for x in (d or {}).get('markets') or []: out[x['market_ticker']]['h1'] = limpia(x.get('candlesticks'), i)
    return list(out.values())
# lotes por evento/hora (10.000 periodos por petición → hasta 20 mercados de 420 min)
G = defaultdict(list)
for m in TODO: G[(GAN.search(m['serie']) is None, m['hist'], int(inicio(m)))].append(m)
L = []
for k in sorted(G, key=lambda k: (k[0], random.random())):
    n = 4 if k[1] else 20
    for j in range(0, len(G[k]), n): L.append(G[k][j:j + n])
log('lotes', len(L)); n = 0; con = 0
with gzip.open(f'{DIR}/kalshi_velas.jsonl.gz', 'wt') as o, ThreadPoolExecutor(HILOS) as ex:
    for j, r in enumerate(ex.map(velas_lote, L)):
        for x in r: o.write(json.dumps(x, separators=(',', ':')) + '\n'); n += 1; con += bool(x.get('m1'))
        if j % 500 == 0: log('lote', j, '/', len(L), 'mercados', n, 'con velas', con, dict(ST))
log('fin', n, con, 'cortado' if time.time() > LIMITE else 'completo', dict(ST))
