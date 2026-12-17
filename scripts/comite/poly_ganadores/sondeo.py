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
for nombre, m in [('grande', grande), ('pequeño', peque)]:
    cid = m.get('conditionId'); print(f'\n=== mercado {nombre}: {m.get("question")} vol {m.get("volumeNum")} cid {str(cid)[:10]}…')
    print('  fee:', {k: m[k] for k in m if 'fee' in k.lower()}, '| umaResolutionStatus', m.get('umaResolutionStatus'), '| outcomePrices', m.get('outcomePrices'), '| gameStartTime', m.get('gameStartTime'), m.get('sportsMarketType'))
    a = j(f'{D}/trades?market={cid}&limit=5')
    if a: print('  campos trade:', sorted(a[0]), '\n  ejemplo:', limpio(json.dumps({k: a[0][k] for k in a[0] if k not in ('name', 'pseudonym', 'bio', 'profileImage', 'profileImageOptimized')}))[:500])
    for q in ['takerOnly=false&limit=5', 'takerOnly=true&limit=5', 'limit=500', 'limit=1000', 'limit=10000', 'limit=500&offset=1000', 'limit=500&offset=3000',
              'limit=500&offset=10000', 'limit=500&offset=20000', 'limit=500&offset=100000', 'limit=100&start=1700000000', 'limit=100&end=1760000000',
              'limit=100&before=1760000000', 'limit=100&endTs=1760000000', 'limit=100&sortDirection=ASC', 'limit=100&side=BUY',
              'limit=100&filterType=CASH&filterAmount=100']:
        a = j(f'{D}/trades?market={cid}&{q}')
        if isinstance(a, list) and a:
            ts = [x.get('timestamp') for x in a]
            print(f'      t {min(ts)}..{max(ts)} · wallets {len({x.get("proxyWallet") for x in a})} · tx únicos {len({x.get("transactionHash") for x in a})}')
    # mismo tx con takerOnly false/true para ver si aparecen los makers
    f = j(f'{D}/trades?market={cid}&takerOnly=false&limit=1000') or []
    t = j(f'{D}/trades?market={cid}&takerOnly=true&limit=1000') or []
    print(f'  takerOnly=false {len(f)} filas / true {len(t)} filas; tx en false {len({x.get("transactionHash") for x in f})}, en true {len({x.get("transactionHash") for x in t})}')
w = (j(f'{D}/trades?market={grande.get("conditionId")}&limit=1') or [{}])[0].get('proxyWallet')
print('\n=== por cartera', H(w))
for q in [f'/positions?user={w}&limit=5', f'/positions?user={w}&limit=5&closed=true', f'/closed-positions?user={w}&limit=5', f'/activity?user={w}&limit=5',
          f'/activity?user={w}&limit=5&type=TRADE&start=1735689600', f'/trades?user={w}&limit=5', f'/value?user={w}', f'/traded?user={w}']:
    a = j(D + q)
    if a: print('   ', limpio(json.dumps(a if not isinstance(a, list) else {k: a[0][k] for k in a[0] if k not in ('name', 'pseudonym', 'bio', 'profileImage', 'profileImageOptimized', 'icon')})[:400]))
print('\n=== leaderboard')
for u in [f'{D}/v1/leaderboard?category=SPORTS&timePeriod=ALL&orderBy=PNL&limit=5', f'{D}/v1/leaderboard?timePeriod=ALL&orderBy=PNL&limit=5',
          'https://lb-api.polymarket.com/profit?window=all&limit=5', 'https://lb-api.polymarket.com/volume?window=all&limit=5',
          f'{D}/leaderboard?window=all&limit=5', f'{D}/v1/leaderboard?category=SPORTS&timePeriod=ALL&orderBy=PNL&limit=50&offset=1000']:
    a = j(u)
    if a: print('   ', limpio(json.dumps(a[:2] if isinstance(a, list) else a)[:400]))
print('\n=== gamma: páginas de eventos de deportes cerrados')
for u in [f'{G}/events/keyset?tag_id=1&closed=true&limit=100', f'{G}/events?tag_id=1&closed=true&limit=100&offset=5000',
          f'{G}/events?tag_id=1&closed=true&limit=100&offset=50000', f'{G}/events?tag_id=1&closed=true&limit=100&start_date_min=2024-01-01T00:00:00Z&end_date_max=2024-02-01T00:00:00Z',
          f'{G}/markets?tag_id=1&closed=true&limit=100&offset=0', f'{G}/markets/keyset?tag_id=1&closed=true&limit=100', f'{G}/sports']:
    a = j(u)
    if isinstance(a, dict): print('    claves', list(a)[:6])
print('\n=== subgrafo público de órdenes (solo código, para saber si hay creador/tomador explícito)')
q = json.dumps({'query': '{orderFilledEvents(first:2){id timestamp maker taker makerAssetId takerAssetId makerAmountFilled takerAmountFilled fee}}'}).encode()
c, b, dt = http('https://api.goldsky.com/api/public/project_cl6mb8i9h0003e201j6li0diw/subgraphs/orderbook-subgraph/0.0.1/gn', q, {'Content-Type': 'application/json', 'User-Agent': 'betpro-biblioteca/1.0'})
print('goldsky orderbook', c, limpio(b[:300].decode('utf-8', 'replace')))
