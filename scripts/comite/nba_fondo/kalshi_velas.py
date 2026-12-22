"""Kalshi: compra/venta reales (yes_bid/yes_ask de cierre de vela) de los mercados NBA, sin filtro de volumen.
 - velas de 60 min desde 30 h antes del final del partido; velas de 1 min en las 5 h finales (previo + directo).
 - se guarda solo cuando cambia: partido y parciales cada 1 min, jugador cada 5 min.
Después del corte histórico van por lotes (/markets/candlesticks); antes, uno a uno (/historical/markets/T/candlesticks).
Uso: SALIDA=dir python3 kalshi_velas.py <kalshi_mercados.jsonl.gz> <solo: rec|hist> [series,separadas,por,comas]
Salida: velas_<rec|hist>_<TROZO>.jsonl.gz con {"k":ticker,"h":[[ts,bid,ask,vol]],"m":[[ts,bid,ask,vol]]} (céntimos)."""
import gzip, json, os, sys, time, threading, zlib
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from red import kal, log, STATS
F, QUE = sys.argv[1], sys.argv[2]
SER = (sys.argv[3] if len(sys.argv) > 3 else 'GAME,SPREAD,TOTAL,TEAMTOTAL,1HTOTAL,1HSPREAD,1HWINNER,1HTEAMTOTAL,2HTOTAL,2HSPREAD,2HWINNER,2H,1Q,1QTOTAL,1QSPREAD,2QTOTAL,3QTOTAL,3QSPREAD,4Q,4QTOTAL,4QSPREAD,PTS,REB,AST,3PT,PRA,STL,BLK,2D,3D').split(',')
JUG = {'PTS', 'REB', 'AST', '3PT', 'PRA', 'STL', 'BLK', '2D', '3D'}
T, N = int(os.environ.get('TROZO', 0)), len(json.loads(os.environ.get('TROZOS', '[0]')))
LIM = time.time() + 60 * float(os.environ.get('MINUTOS', '315'))
ts = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
M = defaultdict(list); fin = {}
for l in gzip.open(F, 'rt'):
    m = json.loads(l); s, g = m['ticker'].split('-')[:2]; s = s[5:]; c = ts(m['close_time'])
    if s in ('GAME', 'TOTAL', 'SPREAD'): fin[g] = max(fin.get(g, 0), c)
    if s in SER and m['h'] == (QUE == 'hist') and zlib.crc32(g.encode()) % N == T: M[g].append((s, m['ticker']))
log('partidos', len(M), 'mercados', sum(map(len, M.values())))
f = gzip.open(os.path.join(os.environ['SALIDA'], f'velas_{QUE}_{T}.jsonl.gz'), 'wt', compresslevel=6); L = threading.Lock(); n = [0, 0]


def cen(d): v = (d or {}).get('close_dollars'); v = (d or {}).get('close') if v is None else v; return None if v is None else round(float(v) * 100, 2)


def limpia(vs, paso):
    out = {}
    for v in sorted(vs or [], key=lambda v: v['end_period_ts']):
        t = v['end_period_ts']; k = -(-t // paso) * paso; vol = float(v.get('volume_fp') or v.get('volume') or 0)
        out[k] = [k, cen(v.get('yes_bid')), cen(v.get('yes_ask')), round(out[k][3] + vol if k in out else vol, 1)]
    r, ult = [], None
    for x in out.values():
        if x[3] or ult is None or x[1:3] != ult: r.append(x)
        ult = x[1:3]
    return r


def guarda(s, k, h, m):
    r = dict(k=k, h=limpia(h, 3600), m=limpia(m, 300 if s in JUG else 60))
    with L:
        n[0] += 1; n[1] += bool(r['m'])
        f.write(json.dumps(r, separators=(',', ':')) + '\n')
        if n[0] % 3000 == 0: log(n, dict(STATS)); f.flush()


def lote(a):
    g, xs, per = a
    if time.time() > LIM: return {}
    e = int(fin[g]); q = dict(market_tickers=','.join(k for _, k in xs), end_ts=e, period_interval=per, start_ts=e - (30 * 3600 if per == 60 else 5 * 3600))
    d = kal('/markets/candlesticks', **q) or {}
    return {x.get('market_ticker') or x.get('ticker'): x.get('candlesticks') or [] for x in d.get('markets') or []}


def uno(a):
    g, (s, k) = a
    if time.time() > LIM: return
    e = int(fin[g]); r = []
    for per, w in ((60, 30 * 3600), (1, 5 * 3600)):
        d = kal(f'/historical/markets/{k}/candlesticks', start_ts=e - w, end_ts=e, period_interval=per) or {}; r.append(d.get('candlesticks') or [])
    guarda(s, k, *r)


G = sorted((g for g in M if g in fin), key=lambda g: zlib.crc32((g + 'x').encode()))
if QUE == 'rec':
    def partido(g):
        xs = M[g]; h, m = {}, {}
        for i in range(0, len(xs), 100): h.update(lote((g, xs[i:i + 100], 60)))
        for i in range(0, len(xs), 33): m.update(lote((g, xs[i:i + 33], 1)))
        if h or m:
            for s, k in xs: guarda(s, k, h.get(k), m.get(k))
    with ThreadPoolExecutor(6) as ex: list(ex.map(partido, G))
else:
    with ThreadPoolExecutor(8) as ex: list(ex.map(uno, [(g, x) for g in G for x in M[g]]))
f.close(); log('FIN', n, dict(STATS), 'por tiempo' if time.time() > LIM else 'completo')
