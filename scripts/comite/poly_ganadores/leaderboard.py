"""Clasificación pública de Polymarket (data-api v2 /leaderboard, categoría SPORTS, todo el tiempo, por PnL y por volumen).
Solo se guardan el seudónimo (hash), el puesto, el PnL y el volumen: nunca nombres ni direcciones.
Uso: python3 leaderboard.py <salida.json> [N=2000]"""
import sys, os, json, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import D, http, hc
N = int(sys.argv[2]) if len(sys.argv) > 2 else 2000
out = {}
for orden in ('PNL', 'VOLUME'):
    filas, cur = [], None
    while len(filas) < N:
        q = dict(time_period='all', sort_by=orden, limit=500, category='SPORTS')
        if cur: q['cursor'] = cur
        js = http(f'{D}/v2/leaderboard?' + urllib.parse.urlencode(q))
        if not js or not js.get('data'): break
        filas += [[hc(r.get('user_id')), r.get('rank'), round(float(r.get('pnl') or 0)), round(float(r.get('volume') or 0))] for r in js['data']]
        cur = (js.get('pagination') or {}).get('next_cursor')
        if not cur: break
    out[orden] = filas[:N]
    print(orden, len(out[orden]), 'filas; PnL total de las', len(out[orden]), f'= {sum(x[2] for x in out[orden])/1e6:.0f} M$', flush=True)
json.dump(out, open(sys.argv[1], 'w'))
