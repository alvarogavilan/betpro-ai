"""Kalshi: lista de TODOS los mercados de partido y de jugador de la NBA ya liquidados (sin filtro de volumen: mirar el volumen final elige por resultado)."""
import gzip, json, os
from collections import Counter
from red import kal_pag, log, STATS
S = ('GAME SPREAD TOTAL TEAMTOTAL 1HTOTAL 1HSPREAD 1HWINNER 1HTEAMTOTAL 2HTOTAL 2HSPREAD 2HWINNER 2H 1Q 2Q 3Q 4Q 1QTOTAL 2QTOTAL 3QTOTAL 4QTOTAL 1QSPREAD 2QSPREAD 3QSPREAD 4QSPREAD '
     'PTS REB AST 3PT PRA STL BLK STOCK 2D 3D FTM PTSPROT REBPROT ASTPROT 3PTPROT OVERTIME WINMARGIN RACE').split()
C = ('ticker', 'event_ticker', 'title', 'yes_sub_title', 'open_time', 'close_time', 'expected_expiration_time', 'occurrence_datetime', 'settlement_ts', 'result', 'settlement_value_dollars', 'volume_fp',
     'floor_strike', 'cap_strike', 'strike_type')
n = Counter(); v = Counter()
with gzip.open(os.path.join(os.environ['SALIDA'], 'kalshi_mercados.jsonl.gz'), 'wt') as f:
    for s in S:
        vis = set()
        for path, q in (('/markets', dict(status='settled')), ('/historical/markets', {})):
            for m in kal_pag(path, 'markets', series_ticker='KXNBA' + s, limit=1000, **q):
                if m['ticker'] in vis: continue
                vis.add(m['ticker']); r = {k: m.get(k) for k in C if m.get(k) not in (None, '')}
                r['h'] = int(path != '/markets'); f.write(json.dumps(r, separators=(',', ':')) + '\n')
                k = (s, str(m.get('close_time'))[:7]); n[k] += 1; v[k] += float(m.get('volume_fp') or 0)
        log(s, len(vis), dict(STATS))
for k in sorted(n): log(k, n[k], round(v[k]))
