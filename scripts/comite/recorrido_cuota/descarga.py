"""Solo descarga (GitHub Actions). Kalshi: mercados deportivos liquidados que duraron >= 5 días, con velas DIARIAS de compra y venta.
Uso: python3 -I descarga.py <trozo> <trozos> <salida.jsonl.gz>. Sin carteras ni datos personales. API pública, sin clave."""
import sys, json, gzip, re, time, threading, datetime as dt, urllib.request, urllib.parse, urllib.error, collections
from concurrent.futures import ThreadPoolExecutor
I, NT, OUT = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; T0 = time.time(); FIN = T0 + 75 * 60; lk = threading.Lock(); sig = [0.]; N = collections.Counter(); K = 'https://api.elections.kalshi.com/trade-api/v2'
def log(*a): print(f'[{(time.time() - T0) / 60:.1f}]', *a, flush=True)
def get(p, **a):
    u = K + p + '?' + urllib.parse.urlencode(a)
    for i in range(6):
        if time.time() > FIN: return None
        with lk: t = max(time.time(), sig[0]); sig[0] = t + 1 / 9
        time.sleep(max(0, t - time.time()))
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'investigacion-deportiva/1.0', 'Accept': 'application/json'}), timeout=60) as r: N['ok'] += 1; return json.loads(r.read())
        except urllib.error.HTTPError as e:
            N[e.code] += 1
            if e.code == 429: time.sleep(4 * (i + 1)); continue
            if e.code < 500: return None
        except Exception: N['err'] += 1
        time.sleep(2 * (i + 1))
def pag(p, k, **a):
    o = []; cur = None
    for _ in range(300):
        d = get(p, **(dict(a, cursor=cur) if cur else a)) or {}; o += d.get(k) or []; cur = d.get('cursor')
        if not cur: break
    return o
ts = lambda s: int(dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp())
def num(d, k):
    v = (d or {}).get(k + '_dollars'); 
    if v is not None: return round(float(v), 4)
    v = (d or {}).get(k); return None if v is None else round(float(v) / (100 if float(v) > 1 or isinstance(v, int) else 1), 4)
S = [s for s in (get('/series', category='Sports') or {}).get('series') or [] if not s['ticker'].startswith('KXMVE')]; S.sort(key=lambda s: s['ticker']); log('series', len(S)); S = S[I::NT]; M = {}
def lista(s):
    r = {}
    for p, e in (('/historical/markets', {}), ('/markets', {'status': 'settled'})):
        for m in pag(p, 'markets', series_ticker=s['ticker'], limit=1000, **e):
            try:
                v = float(m.get('volume_fp') or m.get('volume') or 0); a, b = ts(m['open_time']), ts(m['close_time'])
                if v > 0 and b - a >= 5 * 86400: r[m['ticker']] = dict(s=s['ticker'], st=s.get('title'), tg=s.get('tags'), e=m['event_ticker'], k=m['ticker'], t=m.get('title'), y=m.get('yes_sub_title') or m.get('subtitle'), r=m.get('result'), a=a, b=b, oc=m.get('occurrence_datetime'), ex=m.get('expected_expiration_time'), v=round(v), h=p[1] == 'h')
            except Exception: N['malo'] += 1
    return s['ticker'], r
with ThreadPoolExecutor(6) as ex:
    for k, r in ex.map(lista, S): M.update(r); N['series'] += 1; (len(r) > 400 and log(k, len(r)))
E = collections.Counter(m['e'] for m in M.values()); L = sorted(M.values(), key=lambda m: (E[m['e']] <= 3, -m['v'])); log('mercados', len(L), 'eventos', len(E), dict(N))   # primero los de muchos candidatos
visto = [0]
def velas(m):
    a, b = m['a'] - 86400, m['b'] + 86400; pp = [f"/historical/markets/{m['k']}/candlesticks", f"/series/{m['s']}/markets/{m['k']}/candlesticks"]
    for p in (pp if m['h'] else pp[::-1]):
        c = (get(p, start_ts=a, end_ts=b, period_interval=1440) or {}).get('candlesticks') or []
        if c:
            if not visto[0]: visto[0] = 1; log(json.dumps(c[len(c) // 2]))
            m['c'] = [[x['end_period_ts']] + [num(x.get('yes_bid'), q) for q in ('high', 'low', 'close')] + [num(x.get('yes_ask'), q) for q in ('high', 'low', 'close')] + [num(x.get('price'), 'close'), round(float(x.get('volume_fp') or x.get('volume') or 0))] for x in c]; return m
    return None
with gzip.open(OUT, 'wt') as g, ThreadPoolExecutor(8) as ex:
    for i, m in enumerate(ex.map(velas, L)):
        if m: g.write(json.dumps(m, separators=(',', ':'), ensure_ascii=False) + '\n'); N['velas'] += 1
        if i % 1000 == 999: log(i + 1, 'de', len(L), dict(N))
log('fin', len(L), dict(N))
