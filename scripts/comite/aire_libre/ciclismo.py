"""Ciclismo · Kalshi KXCYCLINGSTAGE (ganador de etapa): mercados liquidados, operaciones reales de los que tienen volumen,
datos del evento (título de la etapa) y viento en la llegada (ciudad geocodificada con Open-Meteo, ERA5 horario y
previsión del día anterior). Uso: python3 ciclismo.py <dir>"""
import os, sys, json, gzip, re, time
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import js, q
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
K = 'https://api.elections.kalshi.com/trade-api/v2'


def pag(path, params, clave):
    out, cur = [], None
    for _ in range(300):
        p = dict(params)
        if cur:
            p['cursor'] = cur
        d = js(q(K + path, **p))
        if not d:
            break
        out += d.get(clave) or []
        cur = d.get('cursor')
        if not cur:
            break
    return out


ms = pag('/markets', {'series_ticker': 'KXCYCLINGSTAGE', 'status': 'settled', 'limit': 1000}, 'markets') + \
     pag('/historical/markets', {'series_ticker': 'KXCYCLINGSTAGE', 'limit': 1000}, 'markets')
print('mercados', len(ms), flush=True)
evs = sorted({m['event_ticker'] for m in ms})
E = {}
for e in evs:
    d = js(q(K + f'/events/{e}')) or {}
    E[e] = {k: (d.get('event') or {}).get(k) for k in ('title', 'sub_title', 'strike_date', 'category')}
    time.sleep(0.2)
vol = lambda m: float(m.get('volume_fp') or m.get('volume') or 0)


def tr(m):
    if vol(m) < 50:
        return []
    for path in ('/markets/trades', '/historical/trades'):
        t = pag(path, {'ticker': m['ticker'], 'limit': 1000}, 'trades')
        if t:
            return [[x.get('created_time'), x.get('yes_price') if x.get('yes_price') is not None else round(float(x.get('yes_price_dollars') or 0) * 100, 2),
                     x.get('count') or x.get('count_fp'), x.get('taker_side')] for x in t]
    return []


with ThreadPoolExecutor(6) as ex:
    trs = list(ex.map(tr, ms))
json.dump({'eventos': E, 'mercados': [{k: m.get(k) for k in ('ticker', 'event_ticker', 'title', 'yes_sub_title', 'result', 'open_time', 'close_time',
                                                            'occurrence_datetime', 'expected_expiration_time', 'volume_fp')} | {'trades': t}
                                      for m, t in zip(ms, trs)]}, gzip.open(os.path.join(OUT, 'ciclismo_kalshi.json.gz'), 'wt'))
print('eventos', len(E), json.dumps(list(E.values())[:5], ensure_ascii=False), flush=True)
# viento en la llegada: ciudad tras «→», «to», «-» o la última palabra con mayúscula del título
geo, tiempo = {}, {}
for e, v in E.items():
    t = ' '.join(x for x in (v.get('title'), v.get('sub_title')) if x) or ''
    m = re.search(r'(?:→|->|\bto\b|–|-)\s*([A-ZÀ-Ý][\w\'À-ÿ.\- ]+?)(?:\)|,|$| \()', t)
    ciudad = m.group(1).strip() if m else None
    if not ciudad:
        continue
    g = (js(q('https://geocoding-api.open-meteo.com/v1/search', count=1, name=ciudad)) or {}).get('results') or []
    if not g:
        continue
    geo[e] = [ciudad, g[0]['latitude'], g[0]['longitude']]
    fecha = (v.get('strike_date') or '')[:10]
    if fecha:
        base = dict(latitude=g[0]['latitude'], longitude=g[0]['longitude'], start_date=fecha, end_date=fecha, timezone='UTC')
        tiempo[e] = {'era5': js(q('https://archive-api.open-meteo.com/v1/archive', hourly='wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation', **base)),
                     'prev': js(q('https://previous-runs-api.open-meteo.com/v1/forecast', hourly='wind_speed_10m_previous_day1,wind_gusts_10m_previous_day1,precipitation_previous_day1', **base))}
    time.sleep(1)
json.dump({'geo': geo, 'tiempo': tiempo}, open(os.path.join(OUT, 'ciclismo_tiempo.json'), 'w'))
print('etapas con llegada geocodificada', len(geo))
