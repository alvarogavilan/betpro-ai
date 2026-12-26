"""Kalshi, tenis ANTES del partido: libro (bid/ask) hora a hora de −26 h al inicio, de todas las series con partido.
Parte de la lista de mercados ya bajada (release tenis-fondo, kalshi_mercados.jsonl.gz). Una petición por mercado antiguo; por lotes los recientes.
En los mercados de dos lados (ganador) basta un lado: el otro es el complementario. Respeta los 429 (baja el ritmo y espera).
Uso: python3 descarga_kalshi_previo.py <kalshi_mercados.jsonl.gz> <salida.jsonl.gz>   (env MINUTOS, RPS)"""
import sys, os, json, gzip, time, random, threading, urllib.request, urllib.parse, urllib.error
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
BASE = 'https://api.elections.kalshi.com/trade-api/v2'; T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '325')); RPS = float(os.environ.get('RPS', '6'))
_l = threading.Lock(); _n = [0.0]; _i = [1 / RPS]; ST = Counter()
def log(*a): print(f'[{(time.time() - T0) / 60:6.1f}]', *a, flush=True)
def get(path, params, n=6):
    url = BASE + path + '?' + urllib.parse.urlencode(params)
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
            if ST[f'http{e.code}'] <= 5: log('HTTP', e.code, path, (e.read() or b'')[:200])
            return None
        except Exception: ST['exc'] += 1; time.sleep(min(30, 2 ** i))
    return None
def ts(s):
    try: return datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp()
    except Exception: return None
def num(x):
    try: return float(x)
    except Exception: return None
def pr(d, c):
    if not isinstance(d, dict): return None
    v = d.get(c + '_dollars'); return num(d.get(c) if v is None else v)
def limpia(cs, ini):
    out = []
    for c in cs or []:
        t = (c['end_period_ts'] - ini) / 3600; b, a = pr(c.get('yes_bid'), 'close'), pr(c.get('yes_ask'), 'close')
        if t > 0.01 or (b is None and a is None): continue
        out.append([round(t, 2), b, a, pr(c.get('price'), 'close'), round(num(c.get('volume_fp') or c.get('volume')) or 0, 1)])
    return out
DOS = ('MATCH', 'DOUBLES')   # un lado basta
PRIO = {s: i for i, s in enumerate(['KXATPACES', 'KXATPTOTALSETS', 'KXATPSSPREAD', 'KXATPGAMETOTAL', 'KXDAVISCUPMATCH', 'KXUNITEDCUPMATCH', 'KXATPGTOTAL', 'KXWTAGTOTAL', 'KXATPMATCH', 'KXWTAMATCH',
        'KXATPGSPREAD', 'KXWTACHALLENGERMATCH', 'KXATPCHALLENGERMATCH', 'KXATPDOUBLES', 'KXWTADOUBLES', 'KXATPCHALLENGERDOUBLES', 'KXITFDOUBLES', 'KXITFWDOUBLES', 'KXATPEXACTMATCH', 'KXWTAEXACTMATCH', 'KXITFWMATCH', 'KXITFMATCH'])}
SETS = os.environ.get('SOLO') == 'set1'   # segunda tanda: solo el ganador del 1.er set
if SETS: PRIO = {s: i for i, s in enumerate(['KXATPSETWINNER', 'KXWTASETWINNER', 'KXATPCHALLENGERSETWINNER', 'KXWTACHALLENGERSETWINNER', 'KXITFWSETWINNER', 'KXITFSETWINNER'])}
M, visto = [], set()
for l in gzip.open(sys.argv[1], 'rt'):
    m = json.loads(l); s = m['serie']; i = m.get('ini') or ts(m.get('occurrence_datetime'))
    if s not in PRIO or not i or m.get('result') not in ('yes', 'no', 'scalar'): continue
    if SETS and m['ticker'].split('-')[2] != '1': continue
    if SETS or (s.endswith(DOS) and 'EXACT' not in s):
        if m['event_ticker'] in visto: continue
        visto.add(m['event_ticker'])
    M.append((PRIO[s], random.Random(m['ticker']).random(), m['ticker'], i, bool(m.get('hist')), s))
M.sort(); log('mercados', len(M), Counter(x[5] for x in M).most_common(30))
L, G = [], defaultdict(list)
for p, r, t, i, h, s in M:
    if h: L.append((p, r, [(t, i)], True))
    else: G[(p, int(i))].append((t, i))
for (p, i), v in G.items():
    for j in range(0, len(v), 50): L.append((p, -1, v[j:j + 50], False))
L.sort(key=lambda x: (x[0], x[1])); log('peticiones', len(L))
def pide(x):
    if time.time() > LIMITE: return []
    _, _, v, h = x; i = v[0][1]
    if h:
        t = v[0][0]; d = get(f'/historical/markets/{t}/candlesticks', dict(start_ts=int(i - 26 * 3600), end_ts=int(i), period_interval=60)); return [(t, i, limpia((d or {}).get('candlesticks'), i))]
    d = get('/markets/candlesticks', dict(market_tickers=','.join(t for t, _ in v), start_ts=int(i - 26 * 3600), end_ts=int(i), period_interval=60)); r = {y['market_ticker']: limpia(y.get('candlesticks'), i) for y in (d or {}).get('markets') or []}
    out = []
    for t, i in v:
        c = r.get(t)
        if not c: d = get(f'/historical/markets/{t}/candlesticks', dict(start_ts=int(i - 26 * 3600), end_ts=int(i), period_interval=60)); c = limpia((d or {}).get('candlesticks'), i)
        out.append((t, i, c))
    return out
n = con = 0
with gzip.open(sys.argv[2], 'wt') as o, ThreadPoolExecutor(6) as ex:
    for j, r in enumerate(ex.map(pide, L)):
        for t, i, c in r: n += 1; con += bool(c); o.write(json.dumps({'t': t, 'i': i, 'h': c}, separators=(',', ':')) + '\n')
        if j % 1000 == 0: log(j, '/', len(L), 'mercados', n, 'con libro', con, dict(ST))
log('fin', n, con, 'cortado' if time.time() > LIMITE else 'completo', dict(ST))
