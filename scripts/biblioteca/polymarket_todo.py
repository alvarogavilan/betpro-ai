"""Polymarket completo (gratis, sin clave) para tenis, tenis de mesa y TODOS los esports.
1) /sports → lista de deportes con su serie; se guardan todos en sports.json y se eligen los que encajan con FILTRO.
2) Para cada serie: todos los eventos cerrados (paginando) → mercado ganador (moneyline) con sus dos lados y el ganador.
3) Serie de precios de cada mercado (CLOB prices-history): apertura, 24 h, 6 h, 1 h y cierre antes del inicio.
Uso: python3 polymarket_todo.py <salida.jsonl.gz> [desde AAAA-MM-DD]"""
import sys, json, gzip, re, time, urllib.request, concurrent.futures as cf
from datetime import datetime, timezone
API, CLOB = 'https://gamma-api.polymarket.com', 'https://clob.polymarket.com'
OUT = sys.argv[1]; DESDE = datetime.fromisoformat((sys.argv[2] if len(sys.argv) > 2 else '2023-01-01') + 'T00:00:00+00:00').timestamp()
FILTRO = re.compile(r'(atp|wta|tennis|tenis|itf|challenger|table|pong|tt|setka|cs|lol|dota|val|r6|rainbow|ow|overwatch|rl|rocket|sc2|starcraft|cod|mlbb|hok|honor|pubg|apex|fortnite|smite|wild|kings|esport|fifa|efootball|nba2k|chess|darts|snooker|badminton|volley|handball)', re.I)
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
sports = get(f'{API}/sports') or []
json.dump(sports, open(OUT + '.sports.json', 'w'), indent=1)
elegidos = [s for s in sports if FILTRO.search(str(s.get('sport', ''))) and s.get('series')]
print('deportes en Polymarket:', len(sports), '· elegidos:', ' '.join(f"{s['sport']}({s['series']})" for s in elegidos), flush=True)
filas = []
for s in elegidos:
    n = 0
    for serie in str(s['series']).split(','):
        for off in range(0, 200000, 100):
            evs = get(f'{API}/events?series_id={serie}&closed=true&limit=100&offset={off}&order=startDate&ascending=false')
            if not evs: break
            viejos = 0
            for ev in evs:
                for m in ev.get('markets') or []:
                    out, pr, tok = arr(m.get('outcomes')), arr(m.get('outcomePrices')), arr(m.get('clobTokenIds'))
                    if len(out) != 2 or len(tok) != 2 or len(pr) != 2: continue
                    tipo = m.get('sportsMarketType') or ''
                    if tipo and tipo not in ('moneyline', 'child_moneyline'): continue
                    ini = ts(m.get('gameStartTime') or ev.get('startTime') or ev.get('startDate'))
                    if not ini: continue
                    if ini < DESDE: viejos += 1; continue
                    try: g = [float(x) for x in pr]
                    except Exception: continue
                    if max(g) < 0.99: continue   # sin resolver
                    filas.append(dict(deporte=s['sport'], serie=serie, evento=ev.get('title'), mercado=m.get('question'), lados=out, ganador=int(g[1] > g[0]),
                                      inicio=ini, tok=tok[0], volumen=float(m.get('volumeNum') or m.get('volume') or 0), slug=ev.get('slug'),
                                      tags=[t.get('label') for t in ev.get('tags') or []][:6]))
                    n += 1
            if viejos >= len(evs) * 0.9: break
    print(f"{s['sport']}: {n} mercados", flush=True)
print('total mercados', len(filas), flush=True)
def precios(f):
    ini = int(f['inicio']); h = get(f"{CLOB}/prices-history?market={f['tok']}&startTs={ini - 7 * 86400}&endTs={ini + 60}&fidelity=10")
    serie = sorted([(int(x['t']), float(x['p'])) for x in (h or {}).get('history', []) if 0 < float(x['p']) < 1])
    if not serie:
        h = get(f"{CLOB}/prices-history?market={f['tok']}&interval=max&fidelity=60"); serie = sorted([(int(x['t']), float(x['p'])) for x in (h or {}).get('history', []) if 0 < float(x['p']) < 1])
    pre = [x for x in serie if x[0] < ini]
    def antes(s):
        v = None
        for t, p in pre:
            if t <= ini - s: v = p
            else: break
        return v
    f['p'] = dict(apertura=pre[0][1] if pre else None, p24=antes(86400), p6=antes(21600), p1=antes(3600), cierre=pre[-1][1] if pre else None, n=len(pre))
    return f
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(8) as ex:
    for k, f in enumerate(ex.map(precios, filas)):
        o.write(json.dumps(f, ensure_ascii=False) + '\n')
        if k % 2000 == 0: print('precios', k, flush=True)
print('hecho', OUT)
