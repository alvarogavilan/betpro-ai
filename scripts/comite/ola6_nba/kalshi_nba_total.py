"""Kalshi público (sin clave, solo lectura): velas de 1 minuto de los totales de la NBA de partidos NUEVOS. Adaptado de ola5_ebasket/kalshi_directo.py.
Uso: python3 -I kalshi_nba_total.py <carpeta> "<series>" <desde AAAA-MM-DD>   p. ej.  d "KXNBATOTAL" 2026-12-22
Deja mercados_<S>.jsonl.gz y velas_<S>.jsonl.gz con {"k":ticker,"m":[[fin_vela,bid,ask,volumen]]} en céntimos (mismo formato que nba-fondo, sin quitar velas repetidas)."""
import sys, os, json, gzip, time, urllib.request, urllib.parse, urllib.error, datetime, collections, concurrent.futures as cf
K = 'https://api.elections.kalshi.com/trade-api/v2'; T0 = time.time()
ts = lambda s: datetime.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()


def get(path, q=(), n=6):
    u = K + path + ('?' + urllib.parse.urlencode(q, doseq=True) if q else '')
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'research-client/1.0', 'Accept': 'application/json'}), timeout=60) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404): print('  ', e.code, path, str(q)[:160], flush=True); return None   # si dice que no, no se insiste
            time.sleep(3 * (i + 1))
        except Exception: time.sleep(3 * (i + 1))
    print('   agotado', path, flush=True); return None


def cen(d):
    v = (d or {}).get('close_dollars'); v = (d or {}).get('close') if v is None else v
    return None if v is None else round(float(v) * 100, 2)


def serie(D, S, desde):
    M, cur = [], None
    while True:
        j = get('/markets', dict(series_ticker=S, status='settled', limit=1000, min_close_ts=int(desde), **({'cursor': cur} if cur else {})))
        if not j: break
        M += j.get('markets') or []; cur = j.get('cursor')
        if not cur: break
        time.sleep(.15)
    C = ('ticker', 'event_ticker', 'yes_sub_title', 'open_time', 'close_time', 'result', 'settlement_value_dollars', 'volume_fp', 'floor_strike')
    with gzip.open(f'{D}/mercados_{S}.jsonl.gz', 'wt') as o:
        for m in M: o.write(json.dumps({k: m.get(k) for k in C}, ensure_ascii=False) + '\n')
    ev = collections.defaultdict(list)
    for m in M: ev[m['event_ticker']].append(m)
    print(S, len(M), 'mercados', len(ev), 'partidos', flush=True)

    def uno(ms):   # 5 h antes del último cierre del partido (previo + directo), 30 mercados por llamada
        e = int(max(ts(m['close_time']) for m in ms)); R = []
        for i in range(0, len(ms), 30):
            j = get('/markets/candlesticks', dict(market_tickers=','.join(m['ticker'] for m in ms[i:i + 30]), start_ts=e - 5 * 3600, end_ts=e, period_interval=1)) or {}
            for y in j.get('markets') or []:
                R.append(dict(k=y.get('market_ticker') or y.get('ticker'), m=[[c['end_period_ts'], cen(c.get('yes_bid')), cen(c.get('yes_ask')), float(c.get('volume_fp') or c.get('volume') or 0)] for c in y.get('candlesticks') or []]))
        return R
    n = 0
    with gzip.open(f'{D}/velas_{S}.jsonl.gz', 'wt') as o, cf.ThreadPoolExecutor(3) as ex:
        for R in ex.map(uno, ev.values()):
            for r in R: o.write(json.dumps(r, separators=(',', ':')) + '\n'); n += bool(r['m'])
    print('  velas de', n, 'mercados', f'{(time.time() - T0) / 60:.1f} min', flush=True)


if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    for s in sys.argv[2].split(): serie(sys.argv[1], s, ts(sys.argv[3] + 'T00:00:00+00:00'))
