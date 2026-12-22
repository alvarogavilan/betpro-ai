"""Sondeo 5 (22/12/2026): series de TOTALES de Kalshi en deportes al aire libre (¿AFL, NRL, rugby?), con cuántos
partidos liquidados tienen. Busca alternativas automáticas al rugby (sin línea gratis).

Uso: python3 -I sondeo5.py <dir_salida>
"""
import sys, os, json, time, urllib.request, collections
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'research-client'}
def get(u, t=60):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t); return json.loads(r.read())
    except Exception:
        return None
K = 'https://api.elections.kalshi.com/trade-api/v2'
series = (get(f'{K}/series?limit=20000') or {}).get('series', [])
tot = [x for x in series if 'TOTAL' in (x.get('ticker') or '') and (x.get('category') or '').lower() == 'sports']
print('series de totales deportivos', len(tot), flush=True)
filas = []
for x in tot:
    t = x['ticker']; n = 0; ev = set(); cur = ''; primero = None
    for _ in range(10):
        m = get(f'{K}/markets?series_ticker={t}&limit=1000&status=settled' + (f'&cursor={cur}' if cur else '')) or {}
        ms = m.get('markets', []); n += len(ms); ev |= {y.get('event_ticker') for y in ms}
        for y in ms:
            c = (y.get('close_time') or '')[:10]
            if c and (primero is None or c < primero): primero = c
        cur = m.get('cursor')
        if not cur: break
    filas.append((len(ev), t, x.get('title'), primero))
    time.sleep(0.15)
for f in sorted(filas, reverse=True): print(f'{f[0]:6d} eventos | {f[1]} | {f[2]} | desde {f[3]}', flush=True)
