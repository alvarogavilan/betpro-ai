"""Descarga SIN FILTRO DE VOLUMEN el mercado de empate (y ganador) de todos los partidos de fútbol cerrados de Polymarket.
Motivo: el volumen de gamma es el total al cierre (incluye el directo) y los partidos que acaban en empate mueven más
dinero en directo; filtrar por volumen (≥2k o ≥10k $) elige partidos que acabaron en empate (mira al futuro).
Salida con el mismo formato que extraer.py (volumen guardado solo para describir, nunca para filtrar).
Uso: python3 descarga_empate.py <salida.jsonl.gz> [desde AAAA-MM-DD]   (env MINUTOS, HILOS)"""
import sys, os, json, gzip, time, urllib.request, urllib.error, urllib.parse, concurrent.futures as cf
from datetime import datetime
sys.path.insert(0, __file__.rsplit('/', 3)[0] + '/comite/polymarket_deportes')
API, CLOB = 'https://gamma-api.polymarket.com', 'https://clob.polymarket.com'
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
OUT = sys.argv[1]
DESDE = datetime.fromisoformat((sys.argv[2] if len(sys.argv) > 2 else '2025-01-01') + 'T00:00:00+00:00').timestamp()
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '200'))
import re
ESPORTS = re.compile(r'^(cs2|csgo|counter|lol|league-of|dota|val|valorant|r6|rainbow|ow|owq|overwatch|cod|rl|rocket|mlbb|hok|pubg|apex|sc2|starcraft|kog|esports?|fortnite|smite|wild|fifa|efootball|nba2k|halo|marvel|deadlock|lol-wild|chess|poker|darts|pdcdarts|cycling|rodeo|vb|tt|hb)', re.I)


def get(url, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                if r.headers.get('content-encoding', '').lower() == 'gzip' or b[:2] == b'\x1f\x8b':
                    import gzip as g; b = g.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504): return None
        except Exception: pass
        time.sleep(2 * 2 ** i)
    return None


import comite_poly as CP  # noqa: E402
arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])


def ts(s):
    try: return datetime.fromisoformat(str(s).replace('Z', '+00:00').replace(' ', 'T')).timestamp()
    except Exception: return None


def mercado(m):
    """igual que poly_datos.mercado (sin filtro de volumen)"""
    out, pr, tok = arr(m.get('outcomes')), arr(m.get('outcomePrices')), arr(m.get('clobTokenIds'))
    if len(out) != 2 or len(tok) != 2 or len(pr) != 2: return None
    try: g = [float(x) for x in pr]
    except Exception: return None
    d = dict(id=m.get('id'), tipo=m.get('sportsMarketType') or '', pregunta=m.get('question'), lados=out, final=g, tok=tok[0],
             linea=m.get('line'), inicio=ts(m.get('gameStartTime')), cierre=ts(m.get('closedTime') or m.get('endDate')),
             volumen=float(m.get('volumeNum') or m.get('volume') or 0), grupo=m.get('groupItemTitle'))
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


def eventos(item):
    serie, dep = item; out = []; cursor = None
    for _ in range(500):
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
            e = dict(clase='partido', deporte=dep, titulo=ev.get('title'))
            ms = []
            for m in ev.get('markets') or []:
                d = mercado(m)
                if not d or not (max(d['final']) >= 0.99): continue
                t = CP.tipo_de(e, d)
                if t in ('empate', 'ganador'): d['tipo_poly'] = d['tipo']; d['tipo'] = t; ms.append(d)
            if any(m['tipo'] == 'empate' for m in ms):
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
print('partidos con empate', len(P), '· min', round((time.time() - T0) / 60), flush=True)


def precios(e):
    if time.time() > LIMITE: return None
    ini = int(e['inicio']); ms = []
    for m in e['mercados']:
        h = get(f"{CLOB}/prices-history?market={m['tok']}&startTs={ini - 6 * 3600}&endTs={ini + 5 * 3600}&fidelity=5", n=4)
        s = [[round((int(x['t']) - ini) / 60), round(float(x['p']), 4)] for x in sorted((h or {}).get('history', []), key=lambda x: x['t'])]
        if s: ms.append(dict(tipo=m['tipo'], pregunta=m['pregunta'], lados=m['lados'], final=m['final'], volumen=m['volumen'], cierre=m['cierre'],
                             inicio=m['inicio'], fee=m.get('fee'), grupo=m.get('grupo'), tipo_poly=m.get('tipo_poly'), serie=s))
    if not any(m['tipo'] == 'empate' for m in ms): return None
    return json.dumps(dict(e, mercados=ms), ensure_ascii=False, separators=(',', ':'))


n = 0
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(int(os.environ.get('HILOS', '24'))) as ex:
    for i, l in enumerate(ex.map(precios, P)):
        if l: o.write(l + '\n'); n += 1
        if i % 2000 == 0: print('precios', i, '/', len(P), '· con serie', n, '· min', round((time.time() - T0) / 60), flush=True)
print('hecho', n, 'de', len(P), '· cortado' if time.time() > LIMITE else '· completo', flush=True)
