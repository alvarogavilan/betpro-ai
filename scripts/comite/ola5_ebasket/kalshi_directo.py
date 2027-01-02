"""Descarga pública (sin clave) de Kalshi para deportes esport con MARCADOR POR CUARTOS y precio en directo minuto a minuto.
Uso: python3 -I kalshi_directo.py <carpeta> "<series>" [competición por serie, separadas por |]
Por cada serie deja: mercados_<S>.jsonl.gz (resultado), hitos_<S>.jsonl.gz (hora de inicio y marcador por periodos) y velas_<S>.jsonl.gz
(una línea por mercado: [fin_vela, bid_cierre, ask_cierre, ask_min, bid_max, precio_medio, volumen]). Solo lectura; no opera."""
import sys, os, json, gzip, time, re, urllib.request, urllib.parse, urllib.error, datetime, collections, concurrent.futures as cf
K = 'https://api.elections.kalshi.com/trade-api/v2'; D = sys.argv[1]; SER = sys.argv[2].split(); COMP = (sys.argv[3].split('|') if len(sys.argv) > 3 else []); T0 = time.time(); LIM = 320 * 60
os.makedirs(D, exist_ok=True)


def get(path, q=(), n=6):
    u = K + path + ('?' + urllib.parse.urlencode(q, doseq=True) if q else '')
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'research-client/1.0', 'Accept': 'application/json'}), timeout=60) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (400, 403, 404): print('  ', e.code, path, str(q)[:160], flush=True); return None
            time.sleep(3 * (i + 1))
        except Exception: time.sleep(3 * (i + 1))
    print('   agotado', path, flush=True); return None


def pag(path, q, clave):
    R, cur = [], None
    while True:
        j = get(path, dict(q, **({'cursor': cur} if cur else {})))
        if not j: break
        R += j.get(clave) or []; cur = j.get('cursor')
        if not cur: break
        time.sleep(.12)
    return R


def ts(s):
    try: return datetime.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
    except Exception: return None


def num(x, *ks):
    for k in ks:
        v = (x or {}).get(k)
        if v is not None:
            return float(v) if k.endswith('dollars') or (isinstance(v, str) and '.' in v) else float(v) / 100   # el histórico trae «close» ya en dólares, como texto
    return None


def vela(c):
    a, b, p = c.get('yes_ask'), c.get('yes_bid'), c.get('price')
    return [c.get('end_period_ts'), num(b, 'close_dollars', 'close'), num(a, 'close_dollars', 'close'), num(a, 'low_dollars', 'low'), num(b, 'high_dollars', 'high'), num(p, 'mean_dollars', 'mean'), float(c.get('volume_fp') or c.get('volume') or 0)]


def sonda():
    L = []
    for q in ({'category': 'Sports'}, {'category': 'Esports'}, {}):
        L += (get('/series', q) or {}).get('series') or []
    V = {}
    for s in L:
        if re.search(r'esport|e-sport|ebasket|esoccer|efoot|ehock|etennis|ebase|ecrick|nba ?2k|ea ?fc|virtual|cyber|h2h', json.dumps(s), re.I): V[s['ticker']] = [s.get('title'), s.get('category'), s.get('tags'), s.get('fee_type'), s.get('fee_multiplier')]
    json.dump(V, open(f'{D}/series_esport.json', 'w'), ensure_ascii=False, indent=0); print('series esport:', len(V), flush=True)


def serie(S, comp):
    M = {}
    for p, q in (('/historical/markets', {}), ('/markets', {'status': 'settled'})):
        for m in pag(p, dict(series_ticker=S, limit=1000, **q), 'markets'): M[m['ticker']] = dict(m, _h=p.startswith('/hist'))
    C = ('ticker', 'event_ticker', 'title', 'yes_sub_title', 'open_time', 'close_time', 'occurrence_datetime', 'expected_expiration_time', 'result', 'floor_strike', 'strike_type', 'volume_fp', 'volume', 'settlement_value_dollars', '_h')
    with gzip.open(f'{D}/mercados_{S}.jsonl.gz', 'wt') as o:
        for m in M.values(): o.write(json.dumps({k: m.get(k) for k in C}, ensure_ascii=False) + '\n')
    print(S, len(M), 'mercados', flush=True)
    ev = collections.defaultdict(list)
    for m in M.values(): ev[m['event_ticker']].append(m)
    # hitos: hora de inicio y marcador por periodos
    H = {}
    if comp:
        for h in pag('/milestones', dict(competition=comp, minimum_start_date='2026-09-01T00:00:00Z', limit=200), 'milestones'):
            for e in h.get('related_event_tickers') or []:
                if e in ev: H[e] = h
    falta = [e for e in ev if e not in H]; print('  hitos', len(H), 'faltan', len(falta), flush=True)
    for e in falta[:12000]:
        if time.time() - T0 > LIM * .4: break
        for h in (get('/milestones', dict(related_event_ticker=e, limit=5)) or {}).get('milestones') or []: H[e] = h
        time.sleep(.06)
    ids = sorted({h['id'] for h in H.values()}); V = {}
    for i in range(0, len(ids), 20):
        for x in (get('/live_data/batch', [('milestone_ids', z) for z in ids[i:i + 20]]) or {}).get('live_datas') or []: V[x.get('milestone_id')] = x.get('details')
        time.sleep(.08)
    with gzip.open(f'{D}/hitos_{S}.jsonl.gz', 'wt') as o:
        for e, h in H.items(): o.write(json.dumps(dict(ev=e, id=h['id'], ini=h.get('start_date'), fin=h.get('end_date'), tit=h.get('title'), det=h.get('details'), vivo=V.get(h['id'])), ensure_ascii=False) + '\n')
    print('  hitos', len(H), 'con marcador', len(V), f'{(time.time() - T0) / 60:.0f} min', flush=True)
    # velas de 1 minuto desde 40 min antes del inicio hasta el cierre
    E = []
    for e, ms in ev.items():
        a = ts((H.get(e) or {}).get('start_date') or ''); z = max((ts(m.get('close_time') or '') or 0) for m in ms)
        if not a: a = z - 75 * 60
        if z: E.append((a, max(z, a + 600), ms))
    E.sort(key=lambda x: x[0]); G = []
    for x in E:
        if G and len(G[-1]) < 10 and x[0] - G[-1][0][0] < 2 * 3600: G[-1].append(x)
        else: G.append([x])

    def uno(g):
        if time.time() - T0 > LIM: return None
        a = int(g[0][0] - 2400); z = int(min(max(x[1] for x in g), g[-1][0] + 3 * 3600) + 120); R = {}; ms = [m for x in g for m in x[2]]
        for i in range(0, len(ms), 30):
            j = get('/markets/candlesticks', dict(market_tickers=','.join(m['ticker'] for m in ms[i:i + 30]), start_ts=a, end_ts=z, period_interval=1)) or {}
            for y in j.get('markets') or []: R[y.get('market_ticker')] = [vela(c) for c in y.get('candlesticks') or []]
        for m in ms:
            if not R.get(m['ticker']) and m['_h']:
                j = get(f"/historical/markets/{m['ticker']}/candlesticks", dict(start_ts=a, end_ts=z, period_interval=1)) or {}
                R[m['ticker']] = [vela(c) for c in j.get('candlesticks') or []]
        return R
    n = k = 0
    with gzip.open(f'{D}/velas_{S}.jsonl.gz', 'wt') as o, cf.ThreadPoolExecutor(3) as ex:
        for R in ex.map(uno, G):
            if R is None: k += 1; continue
            for t, v in R.items():
                if v: o.write(json.dumps([t, v], separators=(',', ':')) + '\n'); n += 1
    print('  velas de', n, 'mercados; grupos sin tiempo', k, f'{(time.time() - T0) / 60:.0f} min', flush=True)


sonda()
for i, S in enumerate(SER): serie(S, COMP[i] if i < len(COMP) else '')
