"""Laboratorio en directo · OPERACIONES REALES (data-api de Polymarket) de los mercados de goles de fútbol.
Motivo: el precio de prices-history es el último cruzado o el MEDIO del libro; en las líneas poco negociadas en directo
(1ª parte 2,5/3,5, totales lejos de 0,5…) el medio de un libro abierto (p. ej. 0,01-0,50) da «precios» de 0,2 en estados
muertos y crea ventajas falsas enormes. Con las operaciones reales se sabe a qué precio COMPRÓ alguien de verdad cada lado.
Guarda por mercado: [[minuto desde el inicio, lado comprado ('o' = Más/Sí, 'u' = Menos/No), precio pagado por ese lado, acciones]]
de -30 a +150 min (ventana del directo). Sin filtro de volumen. Reparto en trozos SHARD/SHARDS como descarga_totales.py.
Uso: python3 descarga_trades.py <salida.jsonl.gz> [desde]   (env MINUTOS, HILOS, SHARD, SHARDS, SOLO_SONDEO)"""
import sys, os, json, gzip, re, time, zlib, urllib.request, urllib.error, urllib.parse, concurrent.futures as cf
from datetime import datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
DATA = os.environ.get('POLY_DATA', 'https://data-api.polymarket.com/v2')   # dic-2026: la v1 responde 410 «retired»
API = 'https://gamma-api.polymarket.com'
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
OUT = sys.argv[1]
DESDE = datetime.fromisoformat((sys.argv[2] if len(sys.argv) > 2 else '2024-01-01') + 'T00:00:00+00:00').timestamp()
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '300'))
SHARD, SHARDS = int(os.environ.get('SHARD', '0')), int(os.environ.get('SHARDS', '1'))
QUIERO = {('ft', 0.5), ('ft', 1.5), ('ft', 2.5), ('ft', 3.5), ('ht', 0.5), ('ht', 1.5), ('ht', 2.5), ('btts', None)}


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


# reutiliza el listado y la clasificación de mercados de descarga_totales.py
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'descarga_totales.py')).read()
ns = {'__file__': os.path.join(os.path.dirname(os.path.abspath(__file__)), 'descarga_totales.py')}
exec(src[:src.index("sports = get(f'{API}/sports')")], ns)
clase_goles, linea, arr, ts = ns['clase_goles'], ns['linea'], ns['arr'], ns['ts']
CP = ns['CP']; ESPORTS = ns['ESPORTS']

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
    for _ in range(600):
        url = f'{API}/events/keyset?series_id={serie}&closed=true&limit=100&order=startDate&ascending=false'
        if cursor: url += '&after_cursor=' + urllib.parse.quote(str(cursor))
        js = get(url)
        evs = (js or {}).get('events') if isinstance(js, dict) else []
        cursor = (js or {}).get('next_cursor') if isinstance(js, dict) else None
        if not evs: break
        viejo = True
        for ev in evs:
            ini = ts(ev.get('startTime') or ev.get('startDate'))
            if not ini or ini < DESDE: continue
            viejo = False
            ms = []
            for m in ev.get('markets') or []:
                c = clase_goles(m)
                if not c: continue
                L = linea(m) if c != 'btts' else None
                if (c, L) not in QUIERO or not m.get('conditionId'): continue
                ms.append(dict(id=m.get('id'), clase=c, linea=L, cond=m['conditionId'], tok=arr(m.get('clobTokenIds')), inicio=ts(m.get('gameStartTime'))))
            if ms:
                ini = min([m['inicio'] for m in ms if m['inicio']] or [ini])
                out.append(dict(id=ev.get('id'), inicio=ini, mercados=ms))
        if viejo or not cursor: break
    return out


P, ids = [], set()
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(eventos, list(SER.items())):
        for e in r:
            if e['id'] not in ids: ids.add(e['id']); P.append(e)
P = [e for e in P if zlib.crc32(str(e['id']).encode()) % SHARDS == SHARD]
print('trozo', SHARD, '/', SHARDS, '->', len(P), 'partidos · mercados', sum(len(e['mercados']) for e in P), '· min', round((time.time() - T0) / 60), flush=True)


def ops(e):
    """Operaciones del que TOMA (taker_only, por defecto en la v2) de todos los mercados del partido en una consulta
    (hasta 20 condition ids), página a página (de la más reciente a la más antigua) hasta 30 min antes del inicio."""
    if time.time() > LIMITE: return None
    ini = e['inicio']; por = {m['cond']: m for m in e['mercados']}; filas = {m['cond']: [] for m in e['mercados']}
    url = f"{DATA}/trades?condition={','.join(por)}&limit=1000"
    for _ in range(60):
        js = get(url)
        if not isinstance(js, dict): break
        dat = js.get('data') or []
        for x in dat:
            try:
                m = por.get(x['condition_id'])
                if not m: continue
                t = (int(x['timestamp']) - ini) / 60
                if not -30 <= t <= 150: continue
                oi = 0 if str(x['token_id']) == str(m['tok'][0]) else 1 if str(x['token_id']) == str(m['tok'][1]) else int(x.get('outcome_index'))
                sd = str(x.get('side')).upper(); p = float(x['price']); sz = float(x.get('size') or 0)
                # lado que se COMPRA de hecho: BUY del token 0 = Más/Sí a p; SELL del token 0 = Menos/No a 1 − p (y al revés con el token 1)
                if sd == 'BUY': filas[m['cond']].append([round(t, 2), 'o' if oi == 0 else 'u', round(p, 4), round(sz, 1)])
                elif sd == 'SELL': filas[m['cond']].append([round(t, 2), 'u' if oi == 0 else 'o', round(1 - p, 4), round(sz, 1)])
            except Exception: continue
        cur = (js.get('pagination') or {}).get('next_cursor')
        if not dat or not cur: break
        if min(int(x['timestamp']) for x in dat) < ini - 1800: break   # de más reciente a más antigua
        url = f"{DATA}/trades?condition={','.join(por)}&cursor={urllib.parse.quote(str(cur))}"
    out = [dict(id=m['id'], clase=m['clase'], linea=m['linea'], ops=sorted(filas[c])) for c, m in por.items()]
    return json.dumps(dict(id=e['id'], inicio=ini, mercados=out), separators=(',', ':'))


if os.environ.get('SOLO_SONDEO') == '1':
    for e in sorted(P, key=lambda e: -e['inicio'])[5:8]:
        r = json.loads(ops(e))
        for m in r['mercados']: print(m['clase'], m['linea'], 'ops', len(m['ops']), m['ops'][:3], m['ops'][-3:], flush=True)
    sys.exit(0)

n = 0
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(int(os.environ.get('HILOS', '16'))) as ex:
    for i, l in enumerate(ex.map(ops, P)):
        if l: o.write(l + '\n'); n += 1
        if i % 1000 == 0: print('operaciones', i, '/', len(P), '· min', round((time.time() - T0) / 60), flush=True)
print('hecho', n, 'de', len(P), '· cortado' if time.time() > LIMITE else '· completo', flush=True)
