"""Polymarket: operaciones reales (data-api v2) de los mercados elegidos en poly_sel.json.gz (motor y cricket) y
detalles de cada evento en gamma (hora de inicio). Uso: python3 poly_ops.py <dir salida>"""
import os, sys, json, gzip, time
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import js, q
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
DA, G = 'https://data-api.polymarket.com', 'https://gamma-api.polymarket.com'
sel = json.load(gzip.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'poly_sel.json.gz'), 'rt'))


def trades(cid):
    out, url = [], q(DA + '/v2/trades', condition=cid, limit=1000)
    for _ in range(60):
        d = js(url)
        if not isinstance(d, dict):
            break
        dat = d.get('data') or []
        for x in dat:
            try:
                out.append([int(x['timestamp']), float(x['price']), float(x.get('size') or 0), str(x.get('side')).upper(),
                            int(x['outcome_index']) if x.get('outcome_index') is not None else None])
            except Exception:
                pass
        cur = (d.get('pagination') or {}).get('next_cursor')
        if not dat or not cur:
            break
        url = q(DA + '/v2/trades', condition=cid, cursor=cur)
    return cid, out


def evento(ev):
    d = js(q(G + '/events', id=ev))
    e = d[0] if isinstance(d, list) and d else None
    if not e:
        return ev, None
    gs = [m.get('gameStartTime') for m in (e.get('markets') or []) if m.get('gameStartTime')]
    return ev, {k: e.get(k) for k in ('startDate', 'endDate', 'startTime', 'eventDate', 'title', 'slug')} | {'gst': min(gs) if gs else None}


evs = sorted({x[1] for x in sel})
with ThreadPoolExecutor(6) as ex:
    E = dict(ex.map(evento, evs))
json.dump(E, open(os.path.join(OUT, 'poly_eventos.json'), 'w'))
print('eventos', len(E), 'con datos', sum(1 for v in E.values() if v), flush=True)
cids = [x[4] for x in sel]; n = 0
for b in range(0, len(cids), 1000):
    with gzip.open(os.path.join(OUT, f'poly_ops_{b // 1000:02d}.jsonl.gz'), 'wt') as f, ThreadPoolExecutor(8) as ex:
        for cid, tr in ex.map(trades, cids[b:b + 1000]):
            f.write(json.dumps({'cid': cid, 't': tr}) + '\n'); n += 1
    print(n, 'mercados', flush=True)
print('hecho', n)
