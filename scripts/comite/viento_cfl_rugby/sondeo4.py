"""Sondeo 4 (22/12/2026): ¿hay mercados de TOTAL de puntos de rugby (union o league/NRL) en Kalshi o Polymarket?
Recorre todas las series de Kalshi y se queda con las de rugby/NRL; en Polymarket mira etiquetas de rugby y NRL y cuenta
mercados O/U («Total», «O/U», «Over»). Solo lectura de APIs públicas.

Uso: python3 -I sondeo4.py <dir_salida>
"""
import sys, os, json, time, urllib.request, collections

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'research-client'}
def get(u, t=60):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t); return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, None
    except Exception as e:
        return str(e)[:80], None
def p(*a): print(*a, flush=True)

PAL = ('rugby', 'nrl', 'super league', 'six nations', 'top 14', 'state of origin', 'wallabies', 'all blacks')
K = 'https://api.elections.kalshi.com/trade-api/v2'
s, j = get(f'{K}/series?limit=10000')
series = (j or {}).get('series', []) if isinstance(j, dict) else []
p('kalshi series', s, len(series))
rug = [x for x in series if any(w in ((x.get('title') or '') + ' ' + (x.get('ticker') or '')).lower() for w in PAL)]
p('series de rugby', len(rug), [x.get('ticker') for x in rug])
for x in rug:
    t = x.get('ticker'); ms = []; cur = ''
    for _ in range(20):
        s2, m = get(f'{K}/markets?series_ticker={t}&limit=1000&status=settled' + (f'&cursor={cur}' if cur else ''))
        if not isinstance(m, dict): break
        ms += m.get('markets', []); cur = m.get('cursor')
        if not cur: break
    evs = collections.Counter(mm.get('event_ticker') for mm in ms)
    p(f'  kalshi {t} | {x.get("title")} | liquidados {len(ms)} eventos {len(evs)}', [mm.get('title') for mm in ms[:2]])
    time.sleep(0.2)

for tag in ('rugby', 'nrl', 'rugby-league', 'super-rugby', 'six-nations', 'premiership-rugby', 'top-14', 'urc', 'super-league', 'state-of-origin'):
    n = 0; nou = 0; ej = []
    for closed in ('true', 'false'):
        off = 0
        while off < 5000:
            s, j = get(f'https://gamma-api.polymarket.com/events?tag_slug={tag}&limit=100&offset={off}&closed={closed}')
            if not isinstance(j, list) or not j: break
            n += len(j)
            for e in j:
                for m in (e.get('markets') or []):
                    q = m.get('question') or ''
                    if any(w in q for w in ('O/U', 'Total', 'Over ', 'over/under', 'points scored')):
                        nou += 1; ej.append((e.get('endDate', '')[:10], q, m.get('volume')))
            off += 100
            if len(j) < 100: break
    p(f'poly tag {tag}: eventos {n} mercados total {nou}', ej[:5])
