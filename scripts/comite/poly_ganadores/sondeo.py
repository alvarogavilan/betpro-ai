"""Sondeo de la data-api de Polymarket (operaciones con cartera) antes de descargar el histórico.
Imprime códigos HTTP, campos, límites de limit/offset, filtros de tiempo, takerOnly, /positions, /activity y leaderboard.
Las carteras se imprimen anonimizadas (hash)."""
import json, gzip, hashlib, re, time, urllib.request, urllib.error
G = 'https://gamma-api.polymarket.com'; D = 'https://data-api.polymarket.com'
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
H = lambda a: 'w' + hashlib.sha256(('betpro|' + str(a).lower()).encode()).hexdigest()[:12]
ADDR = re.compile(r'0x[0-9a-fA-F]{40}')
def http(url, data=None, cab=None):
    t = time.time()
    try:
        req = urllib.request.Request(url, headers=cab or CAB, data=data)
        with urllib.request.urlopen(req, timeout=60) as r:
            b = r.read()
            if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
            return r.status, b, time.time() - t
    except urllib.error.HTTPError as e: return e.code, (e.read() or b'')[:300], time.time() - t
    except Exception as e: return -1, repr(e)[:200].encode(), time.time() - t
def limpio(x): return ADDR.sub(lambda m: H(m.group(0)), x)
def j(url):
    c, b, dt = http(url)
    try: js = json.loads(b)
    except Exception: js = None
    n = len(js) if isinstance(js, list) else (len(js.get('data', [])) if isinstance(js, dict) and isinstance(js.get('data'), list) else '-')
    print(f'HTTP {c} {dt:4.1f}s n={n} {limpio(url.replace(D, "D").replace(G, "G"))[:150]}', flush=True)
    if c != 200: print('   ', limpio(b[:200].decode('utf-8', 'replace')))
    return js
evs = j(f'{G}/events?tag_id=1&closed=true&limit=20&order=volume&ascending=false&end_date_min=2025-10-01T00:00:00Z')
ms = [m for e in evs or [] for m in e.get('markets') or []]
print('ejemplo evento:', (evs or [{}])[0].get('title'), '| claves mercado:', sorted(ms[0])[:90] if ms else '-')
ms.sort(key=lambda m: -float(m.get('volumeNum') or 0))
grande = ms[0] if ms else {}; peque = ms[-1] if ms else {}

def v2(path, **q):
    qs = '&'.join(f'{k}={v}' for k, v in q.items())
    js = j(f'{D}{path}?{qs}')
    if isinstance(js, dict): print('    claves', list(js)[:8], '| pagination', js.get('pagination'))
    return js if isinstance(js, dict) else {}
def muestra(rows, n=2):
    for r in rows[:n]: print('    fila:', limpio(json.dumps({k: v for k, v in r.items() if k not in ('name', 'pseudonym', 'bio', 'profile_image', 'profileImage', 'profile_image_optimized', 'icon')}))[:600])
ev0 = (evs or [{}])[0]
for nombre, m in [('grande', grande), ('pequeño', peque)]:
    cid = m.get('conditionId'); print(f'\n=== mercado {nombre}: {m.get("question")} vol {m.get("volumeNum")} cid {str(cid)[:10]}…')
    print('  fee:', {k: m[k] for k in m if 'fee' in k.lower()}, '| outcomePrices', m.get('outcomePrices'), '| gameStartTime', m.get('gameStartTime'), m.get('sportsMarketType'))
    a = v2('/v2/trades', condition=cid, limit=5); muestra(a.get('data') or [])
    for q in [dict(limit=1000), dict(limit=5000), dict(limit=1000, taker_only='false'), dict(limit=100, start=1767225600, end=1767312000),
              dict(limit=100, sort_direction='ASC'), dict(limit=100, side='BUY')]:
        a = v2('/v2/trades', condition=cid, **q); d = a.get('data') or []
        if d:
            tk = [x.get('timestamp') for x in d]
            print(f'      n {len(d)} t {min(tk)}..{max(tk)} · wallets {len({x.get("proxy_wallet") for x in d})} · tx {len({x.get("transaction_hash") for x in d})}')
            if q.get('taker_only') == 'false': muestra(d, 4)
    # profundidad con cursor: 5 páginas y tiempo
    cur, n, t0 = None, 0, time.time()
    for _ in range(5):
        a = v2('/v2/trades', condition=cid, limit=1000, taker_only='false', **({'cursor': cur} if cur else {})); n += len(a.get('data') or [])
        cur = (a.get('pagination') or {}).get('next_cursor')
        if not cur: break
    print(f'  5 páginas: {n} filas en {time.time()-t0:.1f}s, cursor final {"sí" if cur else "no"}')
a = v2('/v2/trades', event_id=ev0.get('id'), limit=5); print('  por event_id', len(a.get('data') or []))
d = (v2('/v2/trades', condition=grande.get('conditionId'), limit=1).get('data') or [{}])
w = d[0].get('proxy_wallet')
print('\n=== por cartera', H(w))
for path, q in [('/v2/positions', dict(user=w, limit=5)), ('/v2/positions', dict(user=w, limit=5, status='REDEEMABLE')), ('/v2/closed-positions', dict(user=w, limit=5)),
                ('/v2/activity', dict(user=w, limit=5, start=1)), ('/v2/trades', dict(user=w, limit=5)), ('/v2/value', dict(user=w)), ('/v2/traded', dict(user=w)),
                ('/v2/leaderboard', dict(user=w, time_period='all'))]:
    a = v2(path, **q); muestra(a.get('data') or [] if isinstance(a.get('data'), list) else [a], 1)
print('\n=== leaderboard')
for q in [dict(time_period='all', sort_by='PNL', limit=5), dict(time_period='all', sort_by='PNL', limit=5, category='SPORTS'), dict(time_period='month', sort_by='PNL', limit=500, category='SPORTS')]:
    a = v2('/v2/leaderboard', **q); muestra(a.get('data') or [], 2)
a = v2('/v2/biggest-winners', limit=5); muestra(a.get('data') or [], 2)
print('\n=== gamma: páginas de eventos de deportes cerrados')
for u in [f'{G}/events/keyset?tag_id=1&closed=true&limit=100', f'{G}/events?tag_id=1&closed=true&limit=100&offset=5000',
          f'{G}/events?tag_id=1&closed=true&limit=100&offset=50000', f'{G}/events?tag_id=1&closed=true&limit=100&start_date_min=2024-01-01T00:00:00Z&end_date_max=2024-02-01T00:00:00Z',
          f'{G}/events?tag_id=1&closed=true&limit=500&offset=0&order=id&ascending=true', f'{G}/sports']:
    a = j(u)
    if isinstance(a, dict): print('    claves', list(a)[:6], 'cursor', a.get('next_cursor'))
    if isinstance(a, list) and a: print('    fechas', sorted(str(e.get('startDate'))[:10] for e in a)[:1], sorted(str(e.get('startDate'))[:10] for e in a)[-1:])
