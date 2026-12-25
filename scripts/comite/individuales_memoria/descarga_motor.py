"""Datos para el estudio de memoria por circuito y sala (motor, ciclismo, invierno, bádminton, snooker). Corre en GitHub Actions.
Solo API públicas sin clave (Kalshi y ESPN); ante un 403 no se insiste y ante un 429 se espera. Deja en <dir>:
  motor__kalshi_series.json    series encontradas con número de mercados y volumen
  motor__kalshi.jsonl.gz       mercados liquidados con velas horarias (bid, ask, último, volumen) de los 6 días previos al cierre
  motor__espn.jsonl.gz         carreras de ESPN 2012-2026: hora, circuito, parrilla y puesto final
Uso: python3 -I descarga_motor.py <dir>"""
import sys, os, json, gzip, time, re, urllib.request, urllib.error, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
DIR = sys.argv[1]; T0 = time.time(); LIM = 60 * float(os.environ.get('MINUTOS', '200'))
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
K = 'https://api.elections.kalshi.com/trade-api/v2'; os.makedirs(DIR, exist_ok=True)
RX = re.compile(r'nascar|formula ?(1|one)|\bf1\b|KXF1|motogp|indy ?car|supercross|motocross|grand prix|cycl|tour de france|giro|vuelta|\bski\b|skiing|biathlon|badminton|\bbwf\b|snooker|surf|chess', re.I)


def get(url, n=6, calla=False):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read(); return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1: time.sleep(3 * 2 ** i); continue
            if not calla: print('HTTP', e.code, url[:150], flush=True)
            return None
        except Exception as ex:
            if i < n - 1: time.sleep(2 * 2 ** i); continue
            print('fallo', type(ex).__name__, url[:120], flush=True); return None


def ts(s):
    try: return int(datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp())
    except Exception: return None


def pag(path, params):
    cur, out = None, []
    while True:
        d = get(f'{K}{path}?' + urllib.parse.urlencode(dict(params, **({'cursor': cur} if cur else {})))); time.sleep(.05)
        if not d: break
        out += d.get('markets') or []; cur = d.get('cursor')
        if not cur or time.time() - T0 > LIM: break
    return out


def f2(x):
    try: return round(float(x), 4)
    except Exception: return None


def val(o, k):
    o = o or {}; v = o.get(k + '_dollars')
    return f2(v) if v is not None else (o[k] / 100 if isinstance(o.get(k), int) else f2(o.get(k)))


def kalshi():
    S = {r['ticker']: r for r in (get(f'{K}/series?category=Sports') or {}).get('series') or []}
    X = sorted(t for t, r in S.items() if RX.search(' '.join([t, str(r.get('title'))] + (r.get('tags') or []))))
    print('series', len(S), 'elegidas', len(X), flush=True); SAL = []; L = []
    for t in X:
        ms = {}
        for p, extra in (('/historical/markets', {}), ('/markets', {'status': 'settled'})):
            for m in pag(p, dict(series_ticker=t, limit=1000, **extra)): m['_h'] = p.startswith('/hist'); ms[m['ticker']] = m
        v = [m for m in ms.values() if float(m.get('volume_fp') or m.get('volume') or 0) > 0]; ct = sorted(str(m.get('close_time'))[:10] for m in v)
        SAL.append(dict(serie=t, titulo=S[t].get('title'), n=len(ms), con_vol=len(v), ev=len({m.get('event_ticker') for m in v}), vol=round(sum(float(m.get('volume_fp') or m.get('volume') or 0) for m in v)), desde=ct[:1], hasta=ct[-1:]))
        if v: print(json.dumps(SAL[-1], ensure_ascii=False), flush=True)
        L += [(t, m) for m in v]
    json.dump(SAL, open(f'{DIR}/motor__kalshi_series.json', 'w'), ensure_ascii=False)
    def uno(a):
        t, m = a
        if time.time() - T0 > LIM: return t, m, None
        b = ts(m.get('close_time')); q = f"start_ts={max(ts(m.get('open_time')) or 0, b - 6 * 86400)}&end_ts={b}&period_interval=60"; h = f"/historical/markets/{m['ticker']}/candlesticks?{q}"
        for u in ([h] if m['_h'] else [f"/series/{t}/markets/{m['ticker']}/candlesticks?{q}", h]):
            d = get(K + u, calla=True)
            if d and d.get('candlesticks'): return t, m, [[c.get('end_period_ts'), val(c.get('yes_bid'), 'close'), val(c.get('yes_ask'), 'close'), val(c.get('price'), 'close'), f2(c.get('volume_fp') or c.get('volume') or 0)] for c in d['candlesticks']]
        return t, m, None
    n = 0
    with gzip.open(f'{DIR}/motor__kalshi.jsonl.gz', 'wt') as o, ThreadPoolExecutor(5) as ex:
        for t, m, r in ex.map(uno, L):
            n += bool(r); o.write(json.dumps(dict({a: m.get(a) for a in ('ticker', 'event_ticker', 'title', 'yes_sub_title', 'open_time', 'close_time', 'expected_expiration_time', 'occurrence_datetime', 'result', 'floor_strike', 'cap_strike', 'volume_fp', 'rules_primary')}, serie=t, v=r), ensure_ascii=False) + '\n')
    print('mercados', len(L), 'con velas', n, f'{(time.time() - T0) / 60:.0f} min', flush=True)


def espn():
    C = 'https://site.api.espn.com/apis/site/v2/sports/racing'
    with gzip.open(f'{DIR}/motor__espn.jsonl.gz', 'wt') as o:
        for lig in ('f1', 'nascar-premier', 'nascar-secondary', 'nascar-truck', 'irl', 'motogp'):
            n = 0
            for an in range(2012, 2027):
                for r in (get(f'{C}/{lig}/scoreboard?dates={an}&limit=200', n=3, calla=True) or {}).get('events') or []:
                    cs = [dict(id=c.get('id'), f=c.get('date'), tipo=(c.get('type') or {}).get('abbreviation'), est=((c.get('status') or {}).get('type') or {}).get('name'), sede=(c.get('venue') or {}).get('fullName'),
                               p=[[(p.get('athlete') or {}).get('displayName'), p.get('order'), p.get('startOrder'), p.get('winner'), {s.get('name'): s.get('displayValue') for s in p.get('statistics') or []}] for p in c.get('competitors') or []]) for c in r.get('competitions') or []]
                    o.write(json.dumps(dict(lig=lig, an=an, id=r.get('id'), n=r.get('name'), f=r.get('date'), circ=(r.get('circuit') or {}).get('fullName'), c=cs), ensure_ascii=False) + '\n'); n += 1
            print('ESPN', lig, n, flush=True)


for fn in (espn, kalshi):
    try: fn()
    except Exception as ex: print('ERROR', fn.__name__, type(ex).__name__, ex, flush=True)
