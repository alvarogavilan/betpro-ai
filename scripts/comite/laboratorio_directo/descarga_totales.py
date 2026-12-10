"""Laboratorio de estados en directo · descarga de Polymarket (fútbol) de los mercados de GOLES: totales a 90' (todas las
líneas), totales de la 1ª parte y ambos marcan, SIN NINGÚN FILTRO DE VOLUMEN (el volumen de gamma incluye el directo y
está correlacionado con el resultado: filtrar por él mira al futuro). Precio por minuto (fidelity=1) desde 90 min antes
hasta 150 min después del inicio programado.
Serie compacta: [[t0, p, k], ...] = precio p en los minutos t0..t0+k-1 (puntos consecutivos de la API con el mismo precio);
así se sabe la antigüedad real de cada precio.
Reparto en trozos: SHARD/SHARDS (env) por id de evento.
Uso: python3 descarga_totales.py <salida.jsonl.gz> [desde AAAA-MM-DD]   (env MINUTOS, HILOS, SHARD, SHARDS, SOLO_SONDEO)"""
import sys, os, json, gzip, re, time, zlib, urllib.request, urllib.error, urllib.parse, concurrent.futures as cf
from datetime import datetime
sys.path.insert(0, __file__.rsplit('/', 2)[0] + '/polymarket_deportes')
import comite_poly as CP  # noqa: E402
API, CLOB = 'https://gamma-api.polymarket.com', 'https://clob.polymarket.com'
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
OUT = sys.argv[1]
DESDE = datetime.fromisoformat((sys.argv[2] if len(sys.argv) > 2 else '2024-01-01') + 'T00:00:00+00:00').timestamp()
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '300'))
SHARD, SHARDS = int(os.environ.get('SHARD', '0')), int(os.environ.get('SHARDS', '1'))
ESPORTS = re.compile(r'^(cs2|csgo|counter|lol|league-of|dota|val|valorant|r6|rainbow|ow|owq|overwatch|cod|rl|rocket|mlbb|hok|pubg|apex|sc2|starcraft|kog|esports?|fortnite|smite|wild|fifa|efootball|nba2k|halo|marvel|deadlock|lol-wild|chess|poker|darts|pdcdarts|cycling|rodeo|vb|tt|hb)', re.I)
arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])


def get(url, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                if r.headers.get('content-encoding', '').lower() == 'gzip' or b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504): return None
        except Exception: pass
        time.sleep(2 * 2 ** i)
    return None


def ts(s):
    try: return datetime.fromisoformat(str(s).replace('Z', '+00:00').replace(' ', 'T')).timestamp()
    except Exception: return None


TIPOS = {'totals': 'ft', 'first_half_totals': 'ht', 'second_half_totals': '2h', 'both_teams_to_score': 'btts'}


def clase_goles(m):
    """'ft' (total a 90'), 'ht' (total 1ª parte), '2h' (total 2ª parte), 'btts' o None. Por sportsMarketType; la pregunta
    solo si no hay tipo (fuera: goles por equipo, córners, tarjetas, ambos marcan por partes)."""
    t = (m.get('sportsMarketType') or '').lower(); q = str(m.get('question') or '').lower()
    if t: return TIPOS.get(t)
    if re.search(r'corner|card|team total|player', q): return None
    medio = re.search(r'1st half|first half|half[- ]?time|\b1h\b', q)
    if re.search(r'2nd half|second half|\b2h\b', q): return None
    if 'both teams' in q or 'btts' in q: return None if medio else 'btts'
    if re.search(r'\bo/u\b|over/under|total goals', q): return 'ht' if medio else 'ft'
    return None


def linea(m):
    for v in (m.get('line'),):
        try: return float(v)
        except Exception: pass
    x = re.search(r'(\d+(?:\.5))', str(m.get('question') or ''))
    return float(x.group(1)) if x else None


LINEAS = {'ft': {0.5, 1.5, 2.5, 3.5, 4.5, 5.5}, 'ht': {0.5, 1.5, 2.5, 3.5}, '2h': {0.5, 1.5, 2.5}}   # las demás no se piden (casi siempre 0/1)


def mercado(m):
    c = clase_goles(m)
    if not c: return None
    if c in LINEAS and linea(m) not in LINEAS[c]: return None
    out, pr, tok = arr(m.get('outcomes')), arr(m.get('outcomePrices')), arr(m.get('clobTokenIds'))
    if len(out) != 2 or len(tok) != 2 or len(pr) != 2: return None
    try: g = [float(x) for x in pr]
    except Exception: return None
    d = dict(id=m.get('id'), clase=c, tipo_poly=m.get('sportsMarketType') or '', pregunta=m.get('question'), lados=out, final=g, tok=tok[0],
             linea=linea(m) if c != 'btts' else None, inicio=ts(m.get('gameStartTime')), cierre=ts(m.get('closedTime') or m.get('endDate')),
             volumen=float(m.get('volumeNum') or m.get('volume') or 0))   # volumen: solo descriptivo, NUNCA para filtrar
    fee = {k: v for k, v in m.items() if 'fee' in k.lower() and v not in (None, '', 0, '0', False)}
    if fee: d['fee'] = fee
    return d


sports = get(f'{API}/sports') or []
SER = {}
for sp in sports:
    nombre = str(sp.get('sport', ''))
    if ESPORTS.search(nombre) or not sp.get('series') or CP.grupo(nombre) != 'futbol': continue
    for x in str(sp['series']).split(','):
        if x.strip(): SER.setdefault(x.strip(), nombre)
print('series de fútbol', len(SER), flush=True)

if os.environ.get('SOLO_SONDEO') == '1':
    from collections import Counter
    for serie in [k for k, v in SER.items() if v in ('epl', 'lal', 'ucl')][:3]:
        js = get(f'{API}/events/keyset?series_id={serie}&closed=true&limit=100&order=startDate&ascending=false')
        evs = (js or {}).get('events') or []
        print('serie', serie, SER[serie], 'eventos', len(evs), 'tipos', dict(Counter(m.get('sportsMarketType') for e in evs for m in e.get('markets') or [])), flush=True)
        evs = [e for e in evs if any(clase_goles(m) for m in e.get('markets') or [])]
        for ev in evs[:4]:
            ms = ev.get('markets') or []
            print('  ', ev.get('id'), ev.get('title'), '| tipos', dict(Counter(m.get('sportsMarketType') for m in ms)), flush=True)
            for m in ms:
                if clase_goles(m): print('     ', clase_goles(m), m.get('sportsMarketType'), m.get('line'), m.get('question'), m.get('outcomes'), flush=True)
        for ev in evs[:1]:
            m = next((m for m in ev.get('markets') or [] if clase_goles(m)), None)
            if m:
                ini = int(ts(m.get('gameStartTime')) or ts(ev.get('startTime')))
                for fid in (1, 5):
                    h = get(f"{CLOB}/prices-history?market={arr(m['clobTokenIds'])[0]}&startTs={ini - 5400}&endTs={ini + 9000}&fidelity={fid}")
                    hh = (h or {}).get('history') or []
                    print('  prices-history fidelity', fid, 'puntos', len(hh), 'primeros', hh[:4], 'pasos', sorted({hh[i + 1]['t'] - hh[i]['t'] for i in range(min(len(hh) - 1, 300))})[:10], flush=True)
    sys.exit(0)


def eventos(item):
    serie, dep = item; out = []; cursor = None
    for _ in range(600):
        url = f'{API}/events/keyset?series_id={serie}&closed=true&limit=100&order=startDate&ascending=false'
        if cursor: url += '&after_cursor=' + urllib.parse.quote(str(cursor))
        js = get(url)
        evs = (js or {}).get('events') if isinstance(js, dict) else (js if isinstance(js, list) else [])
        cursor = (js or {}).get('next_cursor') if isinstance(js, dict) else None
        if not evs: break
        viejo = True
        for ev in evs:
            ini = ts(ev.get('startTime') or ev.get('startDate'))
            if not ini or ini < DESDE: continue
            viejo = False
            ms = [d for d in map(mercado, ev.get('markets') or []) if d and max(d['final']) >= 0.99]
            if ms:
                ini = min([m['inicio'] for m in ms if m['inicio']] or [ini])
                out.append(dict(id=ev.get('id'), titulo=ev.get('title'), deporte=dep, serie=serie, inicio=ini, mercados=ms))
        if viejo or not cursor: break
    print(f'  {dep} ({serie}): {len(out)}', flush=True)
    return out


P, ids = [], set()
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(eventos, list(SER.items())):
        for e in r:
            if e['id'] not in ids: ids.add(e['id']); P.append(e)
from collections import Counter
cc = Counter((m['clase'], m['linea']) for e in P for m in e['mercados'])
print('partidos con mercados de goles', len(P), '· mercados', sum(cc.values()), '·', sorted(cc.items(), key=lambda x: -x[1])[:25], flush=True)
P = [e for e in P if zlib.crc32(str(e['id']).encode()) % SHARDS == SHARD]
print('trozo', SHARD, '/', SHARDS, '->', len(P), 'partidos · min', round((time.time() - T0) / 60), flush=True)


def compacta(h, ini):
    """[[t0, p, k]]: precio p en los minutos t0..t0+k-1 (si hay dos puntos en el mismo minuto, el último)."""
    pm = {}
    for x in sorted(h, key=lambda x: x['t']): pm[round((int(x['t']) - ini) / 60)] = round(float(x['p']), 4)
    out = []
    for t in sorted(pm):
        p = pm[t]
        if out and out[-1][1] == p and out[-1][0] + out[-1][2] == t: out[-1][2] += 1
        else: out.append([t, p, 1])
    return out


def precios(e):
    if time.time() > LIMITE: return None
    ini = int(e['inicio']); ms = []
    for m in e['mercados']:
        h = get(f"{CLOB}/prices-history?market={m['tok']}&startTs={ini - 90 * 60}&endTs={ini + 150 * 60}&fidelity=1", n=4)
        s = compacta((h or {}).get('history', []), ini)
        if s: ms.append(dict({k: v for k, v in m.items() if k != 'tok'}, serie=s))
    if not ms: return None
    return json.dumps(dict(e, mercados=ms), ensure_ascii=False, separators=(',', ':'))


n = 0
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(int(os.environ.get('HILOS', '24'))) as ex:
    for i, l in enumerate(ex.map(precios, P)):
        if l: o.write(l + '\n'); n += 1
        if i % 1000 == 0: print('precios', i, '/', len(P), '· con serie', n, '· min', round((time.time() - T0) / 60), flush=True)
print('hecho', n, 'de', len(P), '· cortado' if time.time() > LIMITE else '· completo', flush=True)
