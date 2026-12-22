"""Sondeo de mercados con precio en deportes al aire libre: Kalshi (series deportivas por palabra clave + mercados
liquidados y sus operaciones reales) y Polymarket (eventos cerrados por etiqueta). Uso: python3 sondeo.py <dir>"""
import os, sys, json, gzip, re, time
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import js, q
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
K = 'https://api.elections.kalshi.com/trade-api/v2'
RX = re.compile(r'formula|\bf1\b|grand prix|nascar|indy|motogp|racing|cycl|tour de france|giro|vuelta|cricket|ipl|sail|regatta|'
                r'rowing|ski|slalom|downhill|water ?polo|beach|marathon|athlet|track|olympic|surf|triathlon|horse|derby', re.I)
G = 'https://gamma-api.polymarket.com'
pm = {}
for tag in ('formula1', 'f1', 'nascar', 'indycar', 'motogp', 'motorsport', 'cycling', 'tour-de-france', 'cricket', 'sailing', 'sailgp',
            'rowing', 'skiing', 'alpine-skiing', 'water-polo', 'beach-volleyball', 'athletics', 'track-and-field', 'marathon', 'surfing',
            'triathlon', 'horse-racing'):
    n = 0; ej = []
    for off in range(0, 3000, 100):
        r = js(q(G + '/events', tag_slug=tag, closed='true', limit=100, offset=off))
        if not r:
            break
        n += len(r); ej += [e.get('title') for e in r[:3]]
        if len(r) < 100:
            break
    pm[tag] = {'cerrados': n, 'ejemplos': ej[:6]}
    print('poly', tag, n, ej[:3], flush=True)
json.dump(pm, open(os.path.join(OUT, 'poly_tags.json'), 'w'), indent=0)

S = (js(q(K + '/series', category='Sports')) or {}).get('series') or []
sel = [s for s in S if RX.search((s.get('title') or '') + ' ' + (s.get('ticker') or ''))]
print('series deportivas', len(S), 'elegidas', len(sel), flush=True)


def pag(path, params, clave):
    out, cur = [], None
    for _ in range(200):
        p = dict(params)
        if cur:
            p['cursor'] = cur
        d = js(q(K + path, **p))
        if not d:
            break
        out += d.get(clave) or []
        cur = d.get('cursor')
        if not cur:
            break
    return out


res = []
for s in sel:
    ms = pag('/markets', {'series_ticker': s['ticker'], 'status': 'settled', 'limit': 1000}, 'markets') + \
         pag('/historical/markets', {'series_ticker': s['ticker'], 'limit': 1000}, 'markets')
    res.append({'ticker': s['ticker'], 'title': s.get('title'), 'n': len(ms), 'vol': sum(float(m.get('volume') or m.get('volume_fp') or 0) for m in ms),
                'eventos': len({m.get('event_ticker') for m in ms})})
    print(s['ticker'], s.get('title'), len(ms), flush=True)
    json.dump(res, open(os.path.join(OUT, 'kalshi_series.json'), 'w'), indent=0)
    if ms and re.search(r'formula|\bf1\b|grand prix|nascar|indy|motogp|cricket', (s.get('title') or '') + s['ticker'], re.I):
        def tr(m):
            for path in ('/markets/trades', '/historical/trades'):
                t = pag(path, {'ticker': m['ticker'], 'limit': 1000}, 'trades')
                if t:
                    return [[x.get('created_time'), x.get('yes_price') if x.get('yes_price') is not None else round(float(x.get('yes_price_dollars') or 0) * 100, 2),
                             x.get('count') or x.get('count_fp'), x.get('taker_side')] for x in t]
            return []
        with ThreadPoolExecutor(6) as ex:
            trs = list(ex.map(tr, ms))
        with gzip.open(os.path.join(OUT, f"kalshi_{s['ticker']}.json.gz"), 'wt') as f:
            json.dump([{k: m.get(k) for k in ('ticker', 'event_ticker', 'title', 'subtitle', 'yes_sub_title', 'result', 'open_time', 'close_time',
                                              'expected_expiration_time', 'occurrence_datetime', 'volume', 'volume_fp')} | {'trades': t} for m, t in zip(ms, trs)], f)
json.dump(res, open(os.path.join(OUT, 'kalshi_series.json'), 'w'), indent=0)
