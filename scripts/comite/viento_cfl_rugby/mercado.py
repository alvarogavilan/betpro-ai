"""CFL: líneas de total con precio REAL ejecutado.
 - Polymarket (gamma, etiqueta cfl): mercados «O/U x» de cada partido + TODAS sus operaciones (data-api /trades).
 - Kalshi (series KXCFLTOTAL): escalera de «más de x» + sus operaciones (/markets/trades e /historical/trades).
 - Rugby: Polymarket y Kalshi solo tienen ganador (sondeo 17/12), así que no hay nada que bajar.
Uso: python3 -I mercado.py <dir_datos>
Salida: <dir_datos>/mercado/poly_cfl.json.gz, kalshi_cfl.json.gz (crudos con operaciones)."""
import sys, os, json, gzip, time, urllib.request, urllib.parse

OUT = os.path.join(sys.argv[1], 'mercado'); os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'research-client', 'Accept': 'application/json'}
def get(u, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60) as r: return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504): time.sleep(3 * (i + 1)); continue
            return None
        except Exception:
            time.sleep(3 * (i + 1))
    return None

# ---------------- Polymarket
evs = {}
for closed in ('true', 'false'):
    off = 0
    while off < 5000:
        j = get(f'https://gamma-api.polymarket.com/events?tag_slug=cfl&limit=50&offset={off}&closed={closed}')
        if not isinstance(j, list) or not j: break
        for e in j: evs[e['id']] = e
        off += 50
print('poly eventos cfl', len(evs), flush=True)
salida = []
for e in evs.values():
    for m in e.get('markets') or []:
        q = m.get('question') or ''
        if 'O/U' not in q and 'Spread' not in q and ' vs' not in q: continue
        tipo = 'ou' if 'O/U' in q else ('spread' if 'Spread' in q else 'ganador')
        tr = []
        if tipo == 'ou':
            # data-api v2: operaciones del que TOMA; BUY del token i = compra el lado i a p; SELL del token i = compra el otro a 1 − p
            outs = json.loads(m['outcomes']) if isinstance(m.get('outcomes'), str) else (m.get('outcomes') or [])
            toks = json.loads(m['clobTokenIds']) if isinstance(m.get('clobTokenIds'), str) else (m.get('clobTokenIds') or [])
            lado = {str(t): ('u' if str(o).lower().startswith('under') else 'o') for t, o in zip(toks, outs)}
            url = f'https://data-api.polymarket.com/v2/trades?condition={m["conditionId"]}&limit=1000'
            for _ in range(40):
                js = get(url)
                if not isinstance(js, dict): break
                dat = js.get('data') or []
                for x in dat:
                    try:
                        l = lado.get(str(x['token_id']))
                        if l is None: l = 'o' if int(x.get('outcome_index', 0)) == outs.index('Over') else 'u'
                        p = float(x['price']); sz = float(x.get('size') or 0); sd = str(x.get('side')).upper()
                        if sd == 'BUY': tr.append([int(x['timestamp']), l, round(p, 4), sz])
                        elif sd == 'SELL': tr.append([int(x['timestamp']), 'u' if l == 'o' else 'o', round(1 - p, 4), sz])
                    except Exception: continue
                cur = (js.get('pagination') or {}).get('next_cursor')
                if not dat or not cur: break
                url = f'https://data-api.polymarket.com/v2/trades?condition={m["conditionId"]}&cursor={urllib.parse.quote(str(cur))}'
            time.sleep(0.2)
        salida.append(dict(evento=e.get('title'), ev_id=e.get('id'), slug=e.get('slug'), inicio=e.get('startTime') or m.get('gameStartTime'),
                           game_start=m.get('gameStartTime'), score=e.get('score'), tipo=tipo, pregunta=q, linea=m.get('line'),
                           outcomes=m.get('outcomes'), precios_finales=m.get('outcomePrices'), cerrado=m.get('closed'),
                           resolucion=m.get('umaResolutionStatus'), volumen=m.get('volume'), condition=m.get('conditionId'), trades=tr))
print('poly mercados', len(salida), 'O/U', sum(1 for x in salida if x['tipo'] == 'ou'),
      'operaciones O/U', sum(len(x['trades']) for x in salida), flush=True)
with gzip.open(f'{OUT}/poly_cfl.json.gz', 'wt') as fh: json.dump(salida, fh)

# ---------------- Kalshi
K = 'https://api.elections.kalshi.com/trade-api/v2'
def pag(path, params, clave):
    out, cur = [], None
    for _ in range(200):
        p = dict(params)
        if cur: p['cursor'] = cur
        d = get(K + path + '?' + urllib.parse.urlencode(p))
        if not d: break
        out += d.get(clave) or []; cur = d.get('cursor')
        if not cur: break
    return out
ks = []
for ser in ('KXCFLTOTAL', 'KXCFLGAME'):
    ms = {m['ticker']: m for m in pag('/markets', {'series_ticker': ser, 'limit': 1000}, 'markets')}
    for m in pag('/historical/markets', {'series_ticker': ser, 'limit': 1000}, 'markets'): ms.setdefault(m['ticker'], dict(m, _hist=1))
    for tk, m in ms.items():
        tr = []
        for path in ('/markets/trades', '/historical/trades'):
            tr = pag(path, {'ticker': tk, 'limit': 1000}, 'trades')
            if tr: break
        m = {k: v for k, v in m.items() if k not in ('rules_secondary', 'rules_primary', 'price_ranges', 'price_level_structure')}
        m['trades'] = [[t.get('created_time'), t.get('yes_price_dollars'), t.get('count_fp') or t.get('count'), t.get('taker_side')] for t in tr]
        ks.append(m)
    print('kalshi', ser, len(ms), flush=True)
with gzip.open(f'{OUT}/kalshi_cfl.json.gz', 'wt') as fh: json.dump(ks, fh)
print('hecho', flush=True)
