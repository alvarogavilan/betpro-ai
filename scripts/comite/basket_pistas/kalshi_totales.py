"""Kalshi (API pública): totales de ligas de baloncesto; los 6 mercados con más volumen de cada partido y sus operaciones previas.
Uso: kalshi_totales.py <salida.jsonl.gz> <serie> [<serie> …]"""
import sys, json, gzip, time, urllib.request, urllib.parse, urllib.error, collections, calendar
K = 'https://api.elections.kalshi.com/trade-api/v2'; H = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json'}; ul = [0.]; T0 = time.time()
def get(p, q):
    for i in range(6):
        time.sleep(max(0, ul[0] + .13 - time.time())); ul[0] = time.time()
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(f'{K}{p}?' + urllib.parse.urlencode(q), headers=H), timeout=60).read())
        except urllib.error.HTTPError as e:
            if e.code == 403: raise SystemExit('403: no se insiste')
            if e.code not in (429, 500, 502, 503, 504): return {}
        except Exception: pass
        time.sleep(3 * 2 ** i)
    return {}
def pag(p, q, k):
    o, c = [], None
    while True:
        d = get(p, dict(q, **({'cursor': c} if c else {}))); o += d.get(k) or []; c = d.get('cursor')
        if not c: return o
ts = lambda s: calendar.timegm(time.strptime(s[:19], '%Y-%m-%dT%H:%M:%S'))
with gzip.open(sys.argv[1], 'wt') as f:
    for s in sys.argv[2:]:
        M = {}
        for p, ex in (('/historical/markets', {}), ('/markets', {'status': 'settled'})):
            for m in pag(p, dict(series_ticker=s, limit=1000, **ex), 'markets'): m['_h'] = p.startswith('/hist'); M[m['ticker']] = m
        ev = collections.defaultdict(list)
        for m in M.values(): ev[m['event_ticker']].append(m)
        n = 0
        for e, L in ev.items():
            for m in sorted(L, key=lambda m: -float(m.get('volume_fp') or 0))[:6]:
                x = m.get('occurrence_datetime') or m.get('expected_expiration_time') or m.get('close_time')
                if not x or not float(m.get('volume_fp') or 0): continue
                g = ts(x); tr = pag('/historical/trades' if m['_h'] else '/markets/trades', dict(ticker=m['ticker'], limit=1000, min_ts=g - 14 * 3600, max_ts=g), 'trades'); n += 1
                f.write(json.dumps({k: m.get(k) for k in ('ticker', 'event_ticker', 'title', 'yes_sub_title', 'occurrence_datetime', 'expected_expiration_time', 'close_time', 'result', 'floor_strike', 'volume_fp', 'expiration_value')} | dict(serie=s, tr=[[t.get('created_time'), t.get('yes_price_dollars') or t.get('yes_price'), t.get('count_fp') or t.get('count'), t.get('taker_side')] for t in tr])) + '\n')
        print(s, 'partidos', len(ev), 'mercados', len(M), 'bajados', n, f'{(time.time() - T0) / 60:.0f} min', flush=True)
