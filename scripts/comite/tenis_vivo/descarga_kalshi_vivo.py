"""Tenis en directo · Kalshi (API pública, sin clave): libro minuto a minuto (oferta y demanda reales) de lo que no se había bajado:
 dobles (ganador; un solo lado por partido), totales de juegos y ganador de set (un lado). Lista de mercados: release tenis-fondo.
Salida: una línea por mercado {t: ticker, i: inicio, m1: [[min, bid, ask, last, vol]]} de −15 min a la liquidación. Al azar, para que un corte no sesgue.
Uso: python3 descarga_kalshi_vivo.py <kalshi_mercados.jsonl.gz> <dobles|totales|sets> <salida.jsonl.gz>   (env MINUTOS)"""
import sys, os, json, gzip, time, random, threading, urllib.request, urllib.parse, urllib.error
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
BASE = 'https://api.elections.kalshi.com/trade-api/v2'; LISTA, MODO, OUT = sys.argv[1:4]
T0 = time.time(); LIM = T0 + 60 * float(os.environ.get('MINUTOS', '200')); _l = threading.Lock(); _n = [0.]; _i = [.12]; ST = Counter()
def get(path, params, n=6):
    for i in range(n):
        with _l: a = time.time(); esp = _n[0] - a; _n[0] = max(a, _n[0]) + _i[0]
        if esp > 0: time.sleep(esp)
        try:
            with urllib.request.urlopen(urllib.request.Request(BASE + path + '?' + urllib.parse.urlencode(params), headers={'Accept': 'application/json', 'User-Agent': 'comite-investigacion/1.0'}), timeout=60) as r:
                ST['ok'] += 1; _i[0] = max(.12, _i[0] * .995); return json.loads(r.read())
        except urllib.error.HTTPError as e:
            ST[e.code] += 1
            if e.code == 429: _i[0] = min(2., _i[0] * 1.4)
            if e.code == 429 or e.code >= 500: time.sleep(min(60, 2 ** i + random.random())); continue
            return None
        except Exception: ST['exc'] += 1; time.sleep(min(30, 2 ** i))
    return None
ts = lambda s: datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp()
def num(x):
    try: return float(x)
    except Exception: return None
def pr(d, c):
    if not isinstance(d, dict): return None
    v = d.get(c + '_dollars'); v = d.get(c) if v is None else v; v = num(v); return v / 100 if v is not None and v > 1 else v
SER = {'dobles': lambda s: 'DOUBLES' in s and 'ROMENS' not in s, 'totales': lambda s: s in ('KXATPGTOTAL', 'KXWTAGTOTAL', 'KXATPGAMETOTAL'), 'sets': lambda s: 'SETWINNER' in s}[MODO]
L, visto = [], set()
for l in gzip.open(LISTA, 'rt'):
    m = json.loads(l)
    if not SER(m['serie']) or not m.get('ini') or m.get('result') not in ('yes', 'no') or not (num(m.get('volume_fp')) or 0) > 0: continue
    if MODO != 'totales':
        if m['event_ticker'] in visto: continue
        visto.add(m['event_ticker'])
    L.append(m)
random.seed(11); random.shuffle(L); print(MODO, len(L), Counter(m['serie'] for m in L), flush=True)
def uno(m):
    if time.time() > LIM: return None
    i = m['ini']; fin = min(i + 300 * 60, ts(m['close_time']) + 120)
    if fin <= i: return None
    q = dict(start_ts=int(i - 900), end_ts=int(fin), period_interval=1)
    d = get(f"/historical/markets/{m['ticker']}/candlesticks", q) if m['hist'] else get('/markets/candlesticks', dict(q, market_tickers=m['ticker']))
    cs = (d or {}).get('candlesticks') if m['hist'] else ((d or {}).get('markets') or [{}])[0].get('candlesticks'); o = []
    for c in cs or []:
        f = [round((c['end_period_ts'] - i) / 60, 1), pr(c.get('yes_bid'), 'close'), pr(c.get('yes_ask'), 'close'), pr(c.get('price'), 'close'), round(num(c.get('volume_fp') or c.get('volume')) or 0, 1)]
        if len(o) > 1 and o[-1][1:4] == f[1:4] and not f[4] and o[-2][1:4] == f[1:4]: o[-1] = f
        else: o.append(f)
    return json.dumps(dict(t=m['ticker'], i=i, m1=o), separators=(',', ':')) if o else None
n = 0
with gzip.open(OUT, 'wt') as f, ThreadPoolExecutor(8) as ex:
    for j, l in enumerate(ex.map(uno, L)):
        if l: f.write(l + '\n'); n += 1
        if j % 1000 == 0: print(j, n, round((time.time() - T0) / 60), dict(ST), flush=True)
print('fin', n, 'de', len(L), dict(ST), 'cortado' if time.time() > LIM else 'completo')
