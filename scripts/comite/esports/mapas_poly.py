"""Todos los mercados de cada partido de esports en Polymarket (ganador, mapa 1/2/3, hándicap de mapas, total de mapas…)
con su serie de precios (CLOB prices-history) desde 1 día antes hasta 8 h después del inicio. Gratis y sin clave.
Sirve para probar a ciegas las familias de mapas (total de mapas, hándicap, mapa 1, directo tras el mapa 1).
Uso: python3 mapas_poly.py <salida.jsonl.gz> [desde AAAA-MM-DD]"""
import sys, json, gzip, time, urllib.request, urllib.error, concurrent.futures as cf
from datetime import datetime
API, CLOB = 'https://gamma-api.polymarket.com', 'https://clob.polymarket.com'
SERIES = {'cs2': 10310, 'lol': 10311, 'dota2': 10309, 'val': 10369}
OUT = sys.argv[1]; DESDE = datetime.fromisoformat((sys.argv[2] if len(sys.argv) > 2 else '2025-06-01') + 'T00:00:00+00:00').timestamp()
def get(url, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json'}), timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (400, 404): return None
            time.sleep(2 * 2 ** i)
        except Exception:
            time.sleep(2 * 2 ** i)
    return None
arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])
def ts(s):
    try: return datetime.fromisoformat(str(s).replace('Z', '+00:00').replace(' ', 'T')).timestamp()
    except Exception: return None
eventos = []
for juego, serie in SERIES.items():
    n = 0
    for off in range(0, 100000, 100):
        evs = get(f'{API}/events?series_id={serie}&closed=true&limit=100&offset={off}&order=startDate&ascending=false')
        if not evs: break
        viejos = 0
        for ev in evs:
            ms = []
            for m in ev.get('markets') or []:
                out, pr, tok = arr(m.get('outcomes')), arr(m.get('outcomePrices')), arr(m.get('clobTokenIds'))
                if len(out) != 2 or len(tok) != 2 or len(pr) != 2: continue
                try: g = [float(x) for x in pr]
                except Exception: continue
                ms.append(dict(tipo=m.get('sportsMarketType') or '', pregunta=m.get('question'), lados=out, final=g, tok=tok[0],
                               linea=m.get('line'), inicio=ts(m.get('gameStartTime')), cierre=ts(m.get('closedTime')),
                               volumen=float(m.get('volumeNum') or m.get('volume') or 0)))
            ini = ts(ev.get('startTime') or ev.get('startDate'))
            if not ms or not ini: continue
            if ini < DESDE: viejos += 1; continue
            eventos.append(dict(juego=juego, id=ev.get('id'), titulo=ev.get('title'), inicio=ini, mercados=ms)); n += 1
        if viejos >= len(evs) * 0.9: break
    print(juego, n, 'eventos', flush=True)
tipos = {}
for e in eventos:
    for m in e['mercados']: tipos[m['tipo']] = tipos.get(m['tipo'], 0) + 1
print('tipos de mercado:', tipos, flush=True)
def precios(e):
    ini = int(e['inicio'])
    for m in e['mercados']:
        h = get(f"{CLOB}/prices-history?market={m['tok']}&startTs={ini - 86400}&endTs={ini + 8 * 3600}&fidelity=5")
        m['serie'] = sorted([(int(x['t']), round(float(x['p']), 4)) for x in (h or {}).get('history', [])])
    return e
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(6) as ex:
    for k, e in enumerate(ex.map(precios, eventos)):
        o.write(json.dumps(e, ensure_ascii=False) + '\n')
        if k % 500 == 0: print('precios', k, '/', len(eventos), flush=True)
print('hecho', OUT, flush=True)
