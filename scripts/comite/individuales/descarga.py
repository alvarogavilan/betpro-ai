"""Datos para el estudio de deportes individuales (UFC/MMA, boxeo, golf, dardos, snooker; 22/12/2026). Corre en GitHub Actions.
Solo API públicas sin clave; ante 403 no se insiste. Etapas:
  sondeo    series de Kalshi de estos deportes con nº de mercados y volumen; sonda de ESPN (cuotas MMA) y de la data-api de Polymarket
  kalshi    mercados liquidados de KALSHI_SERIES + velas horarias (bid/ask/último) de los 5 días previos al cierre
  poly      operaciones reales (tomador) de los mercados de poly_sel.json.gz anteriores al inicio
  espn      UFC y PFL en ESPN: cartelera, recinto, resultados y cuota por combate
Uso: python3 -I descarga.py <etapa> <dir>"""
import sys, os, json, gzip, time, re, urllib.request, urllib.error, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
AQUI = os.path.dirname(os.path.abspath(__file__))
ET, DIR = sys.argv[1], sys.argv[2]
T0 = time.time(); LIM = 60 * float(os.environ.get('MINUTOS', '150'))
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
os.makedirs(DIR, exist_ok=True)
K = 'https://api.elections.kalshi.com/trade-api/v2'
DA = 'https://data-api.polymarket.com/v2'


def get(url, n=6, pausa=0.0, calla=False):
    for i in range(n):
        if pausa: time.sleep(pausa)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            c = e.read()[:200]
            if e.code in (429, 500, 502, 503, 504) and i < n - 1: time.sleep(3 * 2 ** i); continue
            if not calla: print('HTTP', e.code, url[:170], c, flush=True)
            return None
        except Exception as ex:
            if i < n - 1: time.sleep(2 * 2 ** i); continue
            print('fallo', type(ex).__name__, url[:120], flush=True); return None


def ts(s):
    try: return int(datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp())
    except Exception: return None


def pag(path, params, clave, tope=10 ** 9):
    cur, out = None, []
    while len(out) < tope:
        d = get(f'{K}{path}?' + urllib.parse.urlencode(dict(params, **({'cursor': cur} if cur else {}))), pausa=0.05)
        if not d: break
        out += d.get(clave) or []; cur = d.get('cursor')
        if not cur or time.time() - T0 > LIM: break
    return out


RX = re.compile(r'ufc|mma|\bpfl|bellator|box(ing|eo)|fight|knockout|golf|\bpga|\bliv\b|dpw|lpga|ryder|presidents cup|masters|dart|\bpdc|snooker|billiard|KXUFC|KXPGA|KXBOX|KXDART|KXSNOO|KXZUFFA|power slap|bkfc|wrestl|kickbox|one championship', re.I)


def sondeo():
    s = []
    for cat in ('Sports', 'Entertainment', 'Mentions'):
        s += (get(f'{K}/series?category={cat}') or {}).get('series') or []
    print('series', len(s))
    x = {r['ticker']: r for r in s if RX.search(r['ticker'] + ' ' + str(r.get('title')) + ' ' + ' '.join(r.get('tags') or []))}
    out = []
    def una(t):
        r = x[t]
        ms = pag('/markets', dict(series_ticker=t, limit=1000, status='settled'), 'markets', 30000)
        hs = pag('/historical/markets', dict(series_ticker=t, limit=1000), 'markets', 30000)
        v = [float(m.get('volume_fp') or m.get('volume') or 0) for m in ms + hs]
        ct = sorted(str(m.get('close_time'))[:10] for m in ms + hs)
        return dict(serie=t, titulo=r.get('title'), tags=r.get('tags'), n=len(ms), n_hist=len(hs), ev=len({m.get('event_ticker') for m in ms + hs}), con_vol=sum(z > 0 for z in v),
                    vol=round(sum(v)), desde=ct[:1], hasta=ct[-1:], ej=[(m.get('title'), m.get('yes_sub_title')) for m in (ms + hs)[:2]])
    with ThreadPoolExecutor(3) as ex:
        for o in ex.map(una, sorted(x)): out.append(o); print(json.dumps(o, ensure_ascii=False), flush=True)
    json.dump(out, open(f'{DIR}/kalshi_series.json', 'w'), ensure_ascii=False)
    # ESPN: ¿hay cuota por combate?
    C = 'https://sports.core.api.espn.com/v2/sports/mma/leagues'
    for lig in ('ufc', 'pfl', 'bellator'):
        for an in (2019, 2021, 2023, 2025, 2026):
            d = get(f'{C}/{lig}/events?dates={an}&limit=200', n=2) or {}
            it = d.get('items') or []; print('ESPN', lig, an, 'eventos', d.get('count'), flush=True)
            if it and an in (2021, 2023, 2026):
                e = get(it[len(it) // 2]['$ref'].replace('http:', 'https:'), n=2) or {}
                c = (e.get('competitions') or [{}])[0]
                print(' ', e.get('name'), e.get('date'), 'claves', list(c), 'odds', json.dumps(get(c['odds']['$ref'].replace('http:', 'https:'), n=2) if c.get('odds') else None)[:1500], flush=True)
                if an == 2026: print('  venue', json.dumps(e.get('venues'))[:300], 'comp0', json.dumps((c.get('competitors') or [None])[0])[:600])
    # Polymarket: ¿admite la v2 filtro de tiempo?
    sel = json.load(gzip.open(f'{AQUI}/poly_sel.json.gz', 'rt')); m = max(sel, key=lambda z: z['v']); print('mercado', m)
    for q in ('', f"&end={m['gi']}", f"&before={m['gi']}", f"&end_ts={m['gi']}", f"&to={m['gi']}", f"&max_timestamp={m['gi']}", f"&timestamp_lt={m['gi']}", f"&end_time={m['gi']}", '&order=asc', '&sort=asc', '&direction=asc'):
        d = get(f"{DA}/trades?condition={m['cid']}&limit=100{q}", n=2) or {}
        dat = d.get('data') or []; print(repr(q), len(dat), [(x.get('timestamp'), x.get('timestamp') and int(x['timestamp']) - m['gi']) for x in dat[:1] + dat[-1:]], flush=True)
    print(json.dumps((get(f"{DA}/trades?condition={m['cid']}&limit=1", n=2)))[:900])
    for u in ('prices-history?market=' + m['tok'][0] if m.get('tok') else 'prices-history?condition=' + m['cid'],): print(json.dumps(get(f'{DA}/{u}&interval=max&fidelity=60', n=2))[:500])


def f2(x):
    try: return round(float(x), 4)
    except Exception: return None


def vela(c):
    g = lambda o, k: (o or {}).get(k + '_dollars') if (o or {}).get(k + '_dollars') is not None else ((o or {}).get(k) if not isinstance((o or {}).get(k), int) else (o or {}).get(k) / 100)
    return [c.get('end_period_ts'), f2(g(c.get('yes_bid'), 'close')), f2(g(c.get('yes_ask'), 'close')), f2(g(c.get('price'), 'close')), f2(c.get('volume_fp') or c.get('volume') or 0), f2(g(c.get('yes_ask'), 'high'))]


def kalshi():
    DIAS = float(os.environ.get('DIAS', '5'))
    for t in os.environ.get('KALSHI_SERIES', '').split():
        f = f'{DIR}/k_{t}.jsonl.gz'
        if os.path.exists(f): continue
        ms = {}
        for p, extra in (('/historical/markets', {}), ('/markets', {'status': 'settled'})):
            for m in pag(p, dict(series_ticker=t, limit=1000, **extra), 'markets'): m['_h'] = p.startswith('/hist'); ms[m['ticker']] = m
        L = [m for m in ms.values() if float(m.get('volume_fp') or m.get('volume') or 0) > 0]
        def uno(m):
            if time.time() - T0 > LIM: return m, None
            b = ts(m.get('close_time')); a = max(ts(m.get('open_time')) or 0, b - int(DIAS * 86400)); r = None
            q = f'start_ts={a}&end_ts={b}&period_interval=60'
            for u in ([f"/historical/markets/{m['ticker']}/candlesticks?{q}"] if m['_h'] else [f"/series/{t}/markets/{m['ticker']}/candlesticks?{q}", f"/historical/markets/{m['ticker']}/candlesticks?{q}"]):
                d = get(K + u, calla=True)
                if d and d.get('candlesticks'): r = [vela(c) for c in d['candlesticks']]; break
            return m, r
        k = 0
        with gzip.open(f + '.tmp', 'wt') as o, ThreadPoolExecutor(5) as ex:
            for m, r in ex.map(uno, L):
                k += bool(r)
                o.write(json.dumps(dict({a: m.get(a) for a in ('ticker', 'event_ticker', 'title', 'subtitle', 'yes_sub_title', 'open_time', 'close_time', 'expected_expiration_time', 'occurrence_datetime', 'result', 'floor_strike', 'cap_strike', 'volume_fp', 'volume', 'settlement_value_dollars')}, c=r), ensure_ascii=False) + '\n')
        fin = time.time() - T0 > LIM
        os.replace(f + '.tmp', f.replace('.jsonl', '.parcial.jsonl') if fin else f); print(t, 'mercados', len(ms), 'con volumen', len(L), 'con velas', k, f'{(time.time() - T0) / 60:.0f} min', flush=True)
        if fin: break


def poly():
    sel = json.load(gzip.open(f'{AQUI}/poly_sel.json.gz', 'rt')); H = float(os.environ.get('HORAS_PRE', '72')); PAG = int(os.environ.get('PAGINAS', '40'))
    filt = os.environ.get('POLY_FILTRO', '')   # nombre del parámetro de tiempo que admita la API ('' = ninguno)
    f = f'{DIR}/poly_ops.jsonl.gz'; ya = set()
    if os.path.exists(f):
        for l in gzip.open(f, 'rt'): ya.add(json.loads(l)['cid'])
    L = [m for m in sel if m['cid'] not in ya and m['gi']]; print('por bajar', len(L), flush=True)
    def uno(m):
        if time.time() - T0 > LIM: return m, None, 0
        out = []; base = f"{DA}/trades?condition={m['cid']}&limit=1000" + (f"&{filt}={m['gi']}" if filt else ''); url = base; pp = 0; llega = False
        for _ in range(PAG):
            d = get(url); pp += 1
            if not isinstance(d, dict): break
            dat = d.get('data') or []
            for x in dat:
                try:
                    dt = int(x['timestamp']) - m['gi']
                    if -H * 3600 <= dt < 0: out.append([dt, 'B' if str(x.get('side')).upper() == 'BUY' else 'S', int(x['outcome_index']), round(float(x['price']), 4), round(float(x.get('size') or 0), 1)])
                except Exception: pass
            cur = (d.get('pagination') or {}).get('next_cursor')
            if not dat or not cur or int(dat[-1]['timestamp']) < m['gi'] - H * 3600: llega = True; break
            url = base + '&cursor=' + urllib.parse.quote(str(cur))
        return m, out, int(llega)
    n = 0
    with gzip.open(f, 'at') as o, ThreadPoolExecutor(6) as ex:
        for m, out, ok in ex.map(uno, L):
            if out is None: continue
            o.write(json.dumps(dict(cid=m['cid'], ok=ok, t=out)) + '\n'); n += 1
            if n % 500 == 0: print(n, f'{(time.time() - T0) / 60:.0f} min', flush=True)
    print('hecho', n)


def espn():
    C = 'https://sports.core.api.espn.com/v2/sports/mma/leagues'; h = lambda r: r['$ref'].replace('http:', 'https:') if isinstance(r, dict) and '$ref' in r else None
    f = f'{DIR}/espn_mma.jsonl.gz'; ya = set(); A = {}
    if os.path.exists(f):
        for l in gzip.open(f, 'rt'): ya.add(json.loads(l)['ref'])
    fa = f'{DIR}/espn_atletas.json.gz'
    if os.path.exists(fa): A = json.load(gzip.open(fa, 'rt'))
    refs = []
    for lig in os.environ.get('ESPN_LIGAS', 'ufc').split():
        for an in range(int(os.environ.get('ESPN_DESDE', '2016')), 2027):
            d = get(f'{C}/{lig}/events?dates={an}&limit=300') or {}; refs += [(lig, h(i)) for i in d.get('items') or []]
    refs = [r for r in dict.fromkeys(refs) if r[1].split('?')[0] not in ya]; print('eventos', len(refs), flush=True)
    def ev(r):
        if time.time() - T0 > LIM: return None
        e = get(r[1])
        if not e: return None
        o = dict(ref=r[1].split('?')[0], lig=r[0], id=e.get('id'), n=e.get('name'), f=e.get('date'), v=[{k: v.get(k) for k in ('id', 'fullName', 'address', 'indoor')} for v in e.get('venues') or [] if isinstance(v, dict)], c=[])
        for c in e.get('competitions') or []:
            st = get(h(c.get('status'))) if c.get('status') else None
            od = get(h(c.get('odds')), calla=True) if c.get('odds') else None
            o['c'].append(dict(id=c.get('id'), f=c.get('date'), tipo=(c.get('type') or {}).get('text'), rds=((c.get('format') or {}).get('regulation') or {}).get('periods'), seg=(c.get('cardSegment') or {}).get('name'), mn=c.get('matchNumber'),
                              st={k: (st or {}).get(k) for k in ('period', 'displayClock', 'result')}, p=[dict(id=p.get('id'), w=p.get('winner'), o=p.get('order')) for p in c.get('competitors') or []],
                              odds=[{k: v for k, v in i.items() if k not in ('links', '$ref', 'propBets')} for i in (od or {}).get('items') or []]))
        return o
    with gzip.open(f, 'at') as o, ThreadPoolExecutor(5) as ex:
        for i, e in enumerate(ex.map(ev, refs)):
            if e: o.write(json.dumps(e) + '\n')
            if i % 50 == 0: print(i, f'{(time.time() - T0) / 60:.0f} min', flush=True)
    ids = {p['id'] for l in gzip.open(f, 'rt') for c in json.loads(l)['c'] for p in c['p']} - set(A)
    def at(i):
        if time.time() - T0 > LIM: return i, None
        a = get(f'https://sports.core.api.espn.com/v2/sports/mma/athletes/{i}') or {}
        return i, dict({k: a.get(k) for k in ('fullName', 'dateOfBirth', 'citizenship', 'height', 'weight', 'reach', 'birthPlace')}, st=(a.get('stance') or {}).get('text'), as_=(a.get('association') or {}).get('name'), asl=(a.get('association') or {}).get('location'))
    with ThreadPoolExecutor(6) as ex:
        for i, a in ex.map(at, sorted(ids)):
            if a: A[i] = a
    json.dump(A, gzip.open(fa, 'wt')); print('atletas', len(A))


def wiki():
    """Artículos de Wikipedia de los eventos de UFC desde el volcado oficial (dumps.wikimedia.org), que es la vía prevista para lecturas
    en bloque (la API responde 429 desde estas redes y no se fuerza). Una sola conexión: índice y luego solo los bloques necesarios."""
    import bz2
    B = 'https://dumps.wikimedia.org/enwiki/latest/enwiki-latest-pages-articles-multistream'
    ab = lambda u, h={}: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'betpro-biblioteca/1.0', **h}), timeout=300)
    rx = re.compile(os.environ.get('WIKI_RX', r'^(UFC \d|UFC on |UFC Fight Night|UFC Freedom|\d{4} in UFC|The Ultimate Fighter: .*Finale|UFC: )'))
    d = bz2.BZ2Decompressor(); resto = b''; off = []; q = {}; ult = None; esp = []
    with ab(B + '-index.txt.bz2') as r:
        while True:
            b = r.read(1 << 20)
            if not b: break
            while b:
                if d.eof: d = bz2.BZ2Decompressor()
                x = resto + d.decompress(b); b = d.unused_data if d.eof else b''
                ls = x.split(b'\n'); resto = ls.pop()
                for l in ls:
                    o, _, t = l.decode('utf8', 'replace').split(':', 2)
                    if o != ult:
                        for z in esp: q[z] = int(o)
                        esp = []; ult = o
                    if rx.match(t):
                        o = int(o)
                        if o not in q: esp.append(o); q[o] = None
    print('bloques', len(q), f'{(time.time() - T0) / 60:.0f} min', flush=True); O = {}
    for a, z in sorted(q.items()):
        if not z: continue
        with ab(B + '.xml.bz2', {'Range': f'bytes={a}-{z - 1}'}) as r: x = bz2.decompress(r.read()).decode('utf8', 'replace')
        for p in re.findall(r'<page>.*?</page>', x, re.S):
            t = re.search(r'<title>(.*?)</title>', p).group(1)
            if rx.match(t) and '<redirect ' not in p:
                m = re.search(r'<text[^>]*>(.*?)</text>', p, re.S)
                if m: O[t] = m.group(1)
        time.sleep(0.3)
    json.dump(O, gzip.open(f'{DIR}/wiki_ufc.json.gz', 'wt')); print('artículos', len(O), sum(map(len, O.values())))


dict(sondeo=sondeo, kalshi=kalshi, poly=poly, espn=espn, wiki=wiki)[ET]()
print(ET, f'{(time.time() - T0) / 60:.1f} min')
