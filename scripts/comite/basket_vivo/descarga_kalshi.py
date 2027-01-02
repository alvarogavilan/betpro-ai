"""Kalshi: compra/venta reales por minuto (yes_bid/yes_ask al cierre de cada vela) DURANTE el partido, sin filtro de volumen. Corre en GitHub Actions.
API pública, sin clave, a ritmo lento; ante 403 no se insiste. Uso: SALIDA=dir TROZO=0 TROZOS='[0,1]' python3 descarga_kalshi.py SERIE [SERIE…]
Salida: bvivo__<SERIE>_<TROZO>.jsonl.gz, una línea por mercado: {"k":ticker,"L":línea,"y":liquidación,"c":cierre,"m":[[ts,bid,ask,vol]…]} (céntimos; solo cuando cambia)."""
import gzip, json, os, sys, threading, time, zlib
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'nba_fondo'))
from red import kal, kal_pag, log, STATS
T, N = int(os.environ.get('TROZO', 0)), len(json.loads(os.environ.get('TROZOS', '[0]'))); LIM = time.time() + 300 * 60; W = int(3.5 * 3600)
DESDE = os.environ.get('DESDE', '').strip()   # AAAA-MM-DD: solo lo cerrado desde ese día, en ficheros aparte
ts = lambda s: int(datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp())
def cen(d): v = (d or {}).get('close_dollars'); v = (d or {}).get('close') if v is None else v; return None if v is None else round(float(v) * 100, 2)
def limpia(vs):
    r, u = [], None
    for v in sorted(vs or [], key=lambda v: v['end_period_ts']):
        x = [v['end_period_ts'], cen(v.get('yes_bid')), cen(v.get('yes_ask')), round(float(v.get('volume_fp') or v.get('volume') or 0), 1)]
        if x[3] or u is None or x[1:3] != u: r.append(x)
        u = x[1:3]
    return r
for S in sys.argv[1:]:
    M = {}
    for p, q in ((('/markets', dict(status='settled', min_close_ts=ts(DESDE + 'T00:00:00Z'))),) if DESDE else (('/historical/markets', {}), ('/markets', dict(status='settled')))):
        for m in kal_pag(p, 'markets', series_ticker=S, limit=1000, **q): m['_h'] = p[1] == 'h'; M[m['ticker']] = m
    G = defaultdict(list)
    for m in M.values():
        if zlib.crc32(m['event_ticker'].split('-')[1].encode()) % N == T: G[m['event_ticker']].append(m)
    log(S, 'mercados', len(M), 'partidos de este trozo', len(G)); f = gzip.open(os.path.join(os.environ['SALIDA'], f'bvivo__{S}_{"d" + DESDE.replace("-", "") + "_" if DESDE else ""}{T}.jsonl.gz'), 'wt', compresslevel=6); L = threading.Lock(); n = [0, 0]
    def guarda(m, v):
        r = dict(k=m['ticker'], L=m.get('floor_strike'), t=m.get('yes_sub_title'), y=m.get('settlement_value_dollars') or m.get('result'), c=m.get('close_time'), m=limpia(v))
        with L:
            n[0] += 1; n[1] += bool(r['m']); f.write(json.dumps(r, separators=(',', ':'), ensure_ascii=False) + '\n')
            if n[0] % 2000 == 0: log(S, n, dict(STATS))
    def partido(g):
        if time.time() > LIM: return
        ms = G[g]; e = max(ts(m['close_time']) for m in ms); viv = [m for m in ms if not m['_h']]
        for i in range(0, len(viv), 40):
            x = viv[i:i + 40]; d = kal('/markets/candlesticks', market_tickers=','.join(m['ticker'] for m in x), start_ts=e - W, end_ts=e, period_interval=1) or {}
            v = {q.get('market_ticker') or q.get('ticker'): q.get('candlesticks') for q in d.get('markets') or []}
            for m in x: guarda(m, v.get(m['ticker']))
        for m in ms:
            if m['_h']: d = kal(f'/historical/markets/{m["ticker"]}/candlesticks', start_ts=e - W, end_ts=e, period_interval=1) or {}; guarda(m, d.get('candlesticks'))
    with ThreadPoolExecutor(6) as ex: list(ex.map(partido, G))
    f.close(); log(S, 'FIN', n, dict(STATS), 'por tiempo' if time.time() > LIM else 'completo')
