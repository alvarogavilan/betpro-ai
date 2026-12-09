"""Polymarket: TODOS los deportes que no son esports (fútbol, NFL, NBA, MLB, NHL, NCAA, tenis, UFC, F1, golf, cricket…).
Descarga eventos cerrados desde DESDE con todos sus mercados binarios (ganador, empate, hándicap, totales, ambos marcan,
props…), el tipo de mercado (sportsMarketType + línea), el resultado final y la serie de precios del lado 0
(CLOB prices-history, fidelity 5) desde 1 día antes hasta 8 h después del inicio. Futuros: precio diario de los últimos 60 días.
Gratis y sin clave. Empieza con un SONDEO que imprime el código HTTP de cada variante de consulta (en dic-2026 la consulta
/events?...&offset=N&order=startDate devolvía 406) y usa la primera que de verdad filtra por serie.
Uso: python3 poly_datos.py <salida.jsonl.gz> [desde AAAA-MM-DD]   (env MINUTOS = minutos máximos, por defecto 270)"""
import sys, os, json, gzip, re, time, random, urllib.request, urllib.error, urllib.parse, concurrent.futures as cf, threading
from datetime import datetime
API = os.environ.get('POLY_API', 'https://gamma-api.polymarket.com'); CLOB = os.environ.get('POLY_CLOB', 'https://clob.polymarket.com')
OUT = sys.argv[1]
DESDE = datetime.fromisoformat((sys.argv[2] if len(sys.argv) > 2 else '2024-01-01') + 'T00:00:00+00:00').timestamp()
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '270'))
VOL_MIN = float(os.environ.get('VOL_MIN', '2000'))   # mercados sin dinero no tienen precio ejecutable
# dic-2026: gamma responde 406 {"error":"gzip_required"} a /events y /events/keyset con limit>50 si no se pide gzip
CABECERAS = [{'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'},
             {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json'},
             {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64)', 'Accept-Encoding': 'gzip'}]
CAB = CABECERAS[0]
BASICOS = {'moneyline', 'child_moneyline', 'spreads', 'totals', 'both_teams_to_score', 'draw', 'first_half_moneyline', 'first_half_spreads', 'first_half_totals'}
ESPORTS = re.compile(r'^(cs2|csgo|counter|lol|league-of|dota|val|valorant|r6|rainbow|ow|owq|overwatch|cod|rl|rocket|mlbb|hok|pubg|apex|sc2|starcraft|kog|esports?|fortnite|smite|wild|fifa|efootball|nba2k|halo|marvel|deadlock|lol-wild)', re.I)


def http(url, cab=None, n=1):
    """(código, content-type, cuerpo) — nunca lanza."""
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB if cab is None else cab), timeout=60) as r:
                cuerpo = r.read()
                if r.headers.get('content-encoding', '').lower() == 'gzip' or cuerpo[:2] == b'\x1f\x8b': cuerpo = gzip.decompress(cuerpo)
                return r.status, r.headers.get('content-type', ''), cuerpo
        except urllib.error.HTTPError as e:
            cod, cuerpo = e.code, (e.read() or b'')[:400]
            if cod in (429, 500, 502, 503, 504) and i < n - 1: time.sleep(2 * 2 ** i); continue
            return cod, e.headers.get('content-type', '') if e.headers else '', cuerpo
        except Exception as e:
            if i < n - 1: time.sleep(2 * 2 ** i); continue
            return -1, '', repr(e)[:300].encode()
    return -1, '', b''


def get(url, n=5):
    cod, _, cuerpo = http(url, n=n)
    if cod != 200: return None
    try: return json.loads(cuerpo)
    except Exception: return None


def lista(js):
    """La lista de eventos/mercados venga como venga (lista o dict con data/events/markets) y el cursor siguiente."""
    if isinstance(js, list): return js, None
    if isinstance(js, dict):
        cur = js.get('next_cursor') or js.get('nextCursor') or js.get('cursor')
        for k in ('events', 'data', 'markets', 'results'):
            if isinstance(js.get(k), list): return js[k], cur
    return [], None


arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])


def ts(s):
    try: return datetime.fromisoformat(str(s).replace('Z', '+00:00').replace(' ', 'T')).timestamp()
    except Exception: return None


def series_de(ev):
    return {str(s.get('id')) for s in ev.get('series') or [] if isinstance(s, dict)} | ({str(ev['seriesId'])} if ev.get('seriesId') else set())


# ---------------------------------------------------------------- 1) deportes
cod, _, cuerpo = http(f'{API}/sports', n=5)
print('GET /sports ->', cod, flush=True)
sports = json.loads(cuerpo) if cod == 200 else []
json.dump(sports, open(OUT + '.sports.json', 'w'), indent=1)
SER = {}   # serie -> código del deporte
for sp in sports:
    nombre = str(sp.get('sport', ''))
    if ESPORTS.search(nombre) or not sp.get('series'): continue
    for x in str(sp['series']).split(','):
        if x.strip(): SER.setdefault(x.strip(), nombre)
print('deportes en /sports:', len(sports), '· series no esports:', len(SER), flush=True)
print('lista:', ' '.join(f'{v}({k})' for k, v in SER.items()), flush=True)
print('ejemplo /sports:', json.dumps(sports[:2])[:600] if sports else '-', flush=True)

# ---------------------------------------------------------------- 2) sondeo de consultas
prueba = next((k for k, v in SER.items() if v.lower() == 'nba'), next(iter(SER), '10345'))
TAG_SPORTS = '1'
VARIANTES = [
    ('offset_orden', '{API}/events?series_id={s}&closed=true&limit=100&offset={off}&order=startDate&ascending=false'),
    ('offset', '{API}/events?series_id={s}&closed=true&limit=100&offset={off}'),
    ('offset_lim50', '{API}/events?series_id={s}&closed=true&limit=50&offset={off}'),
    ('offset_id', '{API}/events?series_id={s}&closed=true&limit=100&offset={off}&order=id&ascending=false'),
    ('keyset', '{API}/events/keyset?series_id={s}&closed=true&limit=100'),
    ('keyset_orden', '{API}/events/keyset?series_id={s}&closed=true&limit=100&order=startDate&ascending=false'),
    ('keyset_fecha', '{API}/events/keyset?series_id={s}&closed=true&limit=100&start_date_min=2024-01-01T00:00:00Z'),
    ('pagination', '{API}/events/pagination?series_id={s}&closed=true&limit=100&offset={off}'),
    ('sin_closed', '{API}/events?series_id={s}&limit=100&offset={off}'),
]
EXTRA = [
    ('keyset_tag_sports', f'{API}/events/keyset?tag_id={TAG_SPORTS}&closed=true&limit=100'),
    ('offset_tag_sports', f'{API}/events?tag_id={TAG_SPORTS}&closed=true&limit=100&offset=0'),
    ('markets_keyset', f'{API}/markets/keyset?closed=true&limit=20'),
    ('markets_offset', f'{API}/markets?closed=true&limit=20&offset=0'),
    ('series', f'{API}/series/{prueba}'),
]
print(f'\n=== SONDEO (serie de prueba {prueba} = {SER.get(prueba)}) ===', flush=True)
buenas, dudosas = [], []
for nombre, pl in VARIANTES:
    url = pl.format(API=API, s=prueba, off=0)
    for ic, cab in enumerate(CABECERAS):
        cod, ct, cuerpo = http(url, cab)
        info = ''
        evs, cur = [], None
        if cod == 200:
            try: evs, cur = lista(json.loads(cuerpo))
            except Exception as e: info = 'json? ' + repr(e)[:80]
            ok = sum(1 for e in evs if prueba in series_de(e))
            fechas = sorted(str(e.get('startDate') or '')[:10] for e in evs)
            info += f'eventos {len(evs)} · de la serie {ok} · cursor {"sí" if cur else "no"} · fechas {fechas[:1]}..{fechas[-1:]}'
            if evs and ok >= 0.8 * len(evs): buenas.append((nombre, pl, ic, bool(cur)))
            elif evs and not any(series_de(e) for e in evs): dudosas.append((nombre, pl, ic, bool(cur)))
        else:
            info = cuerpo[:160].decode('utf-8', 'replace').replace('\n', ' ')
        print(f'  {nombre:15s} cab{ic} HTTP {cod} {ct[:30]:30s} {info}', flush=True)
        if cod == 200: break
for nombre, url in EXTRA:
    cod, ct, cuerpo = http(url)
    info = cuerpo[:200].decode('utf-8', 'replace').replace('\n', ' ') if cod != 200 else ''
    if cod == 200:
        try:
            js = json.loads(cuerpo); evs, cur = lista(js)
            info = f'{type(js).__name__} claves {list(js)[:8] if isinstance(js, dict) else "-"} · elementos {len(evs)} · cursor {"sí" if cur else "no"}'
            if evs and isinstance(evs[0], dict):
                fee = {k: v for k, v in evs[0].items() if 'fee' in k.lower()}
                info += f' · campos fee {fee}' if fee else ''
        except Exception as e: info = repr(e)[:100]
    print(f'  {nombre:18s} HTTP {cod} {info}', flush=True)
print('variantes que filtran por serie:', [b[0] for b in buenas], flush=True)
if not buenas and dudosas:
    print('AVISO: ninguna variante trae el campo series; se usa una que responde sin poder verificar el filtro:', [d[0] for d in dudosas], flush=True)
    buenas = dudosas
if not buenas:
    print('NINGUNA variante devuelve eventos de la serie; abortando', flush=True); sys.exit(2)
# preferencia: keyset (la documentada para paginar a fondo) y después offset
buenas.sort(key=lambda b: (not b[3], b[0] != 'keyset_orden', b[0] != 'keyset', b[0] != 'offset_orden', b[0] != 'offset'))
NOMBRE, PLANTILLA, ICAB, KEYSET = buenas[0]
CAB = CABECERAS[ICAB]
print(f'CONSULTA ELEGIDA: {NOMBRE} · {PLANTILLA} · cabecera {ICAB} · keyset {KEYSET}\n', flush=True)
if os.environ.get('SOLO_SONDEO') == '1':
    evs, _ = lista(get(PLANTILLA.format(API=API, s=prueba, off=0)))
    ms = [m for e in evs for m in e.get('markets') or []]
    print('primera página:', len(evs), 'eventos ·', len(ms), 'mercados · tipos', dict(__import__('collections').Counter(m.get('sportsMarketType') for m in ms)), flush=True)
    if ms: print('claves de un mercado:', sorted(ms[0])[:80], flush=True); print('campos fee:', {k: ms[0][k] for k in ms[0] if 'fee' in k.lower()}, flush=True)
    sys.exit(0)


def eventos_serie(serie):
    vistos, cursor, off = set(), None, 0
    for _ in range(3000):
        url = PLANTILLA.format(API=API, s=serie, off=off)
        if KEYSET and cursor: url += '&after_cursor=' + urllib.parse.quote(str(cursor))
        js = get(url)
        evs, cursor = lista(js)
        nuevos = [e for e in evs if e.get('id') not in vistos and (not series_de(e) or serie in series_de(e))]
        if not evs or (not nuevos and not KEYSET): return
        for e in nuevos: vistos.add(e.get('id')); yield e
        if 'order=startDate' in PLANTILLA and 'ascending=false' in PLANTILLA and all((ts(e.get('startDate')) or 0) < DESDE - 86400 * 30 for e in evs): return
        if KEYSET:
            if not cursor: return
        else:
            off += len(evs)


def mercado(m):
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


# ---------------------------------------------------------------- 3) eventos de partidos (por serie)
def listar(item):
    serie, dep = item
    res, nm = [], 0
    for ev in eventos_serie(serie):
        if time.time() > T0 + 3600 * 1.75: break
        ini = ts(ev.get('startTime') or ev.get('startDate'))
        if not ini or ini < DESDE: continue
        ms = [x for x in map(mercado, ev.get('markets') or []) if x and max(x['final']) >= 0.99 or (x and x['final'] == [0.5, 0.5])]
        ms = [m for m in ms if m['volumen'] >= VOL_MIN * (1 if m['tipo'] in BASICOS or not m['tipo'] else 4)]   # props: solo los de más dinero
        if not ms: continue
        ini = min([m['inicio'] for m in ms if m['inicio']] or [ini])
        res.append(dict(clase='partido', deporte=dep, serie=serie, id=ev.get('id'), titulo=ev.get('title'), inicio=ini, mercados=ms))
        nm += len(ms)
    print(f'{dep} ({serie}): {len(res)} eventos, {nm} mercados', flush=True)
    return res


eventos, ids = [], set()
with cf.ThreadPoolExecutor(6) as ex:
    for res in ex.map(listar, list(SER.items())):
        for e in res:
            if e['id'] not in ids: ids.add(e['id']); eventos.append(e)
print('eventos de partidos:', len(eventos), '· minutos', round((time.time() - T0) / 60, 1), flush=True)

# ---------------------------------------------------------------- 4) futuros (etiqueta Sports, fuera de las series de partidos)
FUT = []
if os.environ.get('FUTUROS', '1') == '1':
    pl = next((v for k, v in [('keyset', f'{API}/events/keyset?tag_id={TAG_SPORTS}&closed=true&limit=100'),
                               ('offset', f'{API}/events?tag_id={TAG_SPORTS}&closed=true&limit=100&offset={{off}}')]
               if (k == 'keyset') == KEYSET), None)
    cursor, off, paginas = None, 0, 0
    while pl and paginas < 2000 and time.time() < T0 + 3600 * 2:
        url = pl.replace('{off}', str(off)) + ('&after_cursor=' + urllib.parse.quote(str(cursor)) if KEYSET and cursor else '')
        evs, cursor = lista(get(url)); paginas += 1
        if not evs: break
        off += len(evs)
        for ev in evs:
            if ev.get('id') in ids or series_de(ev) & set(SER): continue
            slug = ' '.join([str(ev.get('slug')), str(ev.get('title'))] + [str(s.get('slug')) for s in ev.get('series') or [] if isinstance(s, dict)])
            if ESPORTS.search(str(ev.get('slug') or '')) or re.search(r'esport|counter-strike|league of legends|dota|valorant', slug, re.I): continue
            ini, fin = ts(ev.get('startDate')), ts(ev.get('closedTime') or ev.get('endDate'))
            if not fin or fin < DESDE: continue
            ms = [x for x in map(mercado, ev.get('markets') or []) if x and (max(x['final']) >= 0.99)]
            if any(m['inicio'] for m in ms) or re.search(r'\bvs\.?\b', str(ev.get('title')), re.I): continue   # partidos sueltos
            ms = [m for m in ms if m['volumen'] >= VOL_MIN * 4]
            if not ms: continue
            ids.add(ev.get('id'))
            FUT.append(dict(clase='futuro', deporte='futuros', serie='', id=ev.get('id'), titulo=ev.get('title'), inicio=fin, mercados=ms,
                            tags=[t.get('label') for t in ev.get('tags') or [] if isinstance(t, dict)][:8]))
        if KEYSET and not cursor: break
    print('futuros:', len(FUT), 'eventos ·', sum(len(e['mercados']) for e in FUT), 'mercados · páginas', paginas, flush=True)
eventos += FUT

# resumen por deporte/tipo
tipos = {}
for e in eventos:
    for m in e['mercados']:
        k = (e['deporte'], m['tipo'] or '-'); tipos[k] = tipos.get(k, 0) + 1
print('mercados por deporte/tipo:', flush=True)
for (d, t), c in sorted(tipos.items(), key=lambda x: -x[1])[:150]: print(f'  {d:14s} {t:28s} {c}', flush=True)
nfee = sum(1 for e in eventos for m in e['mercados'] if m.get('fee'))
print('mercados con campos de comisión no nulos:', nfee, flush=True)
for e in eventos:
    for m in e['mercados']:
        if m.get('fee'): print('  ejemplo comisión:', e['deporte'], m['tipo'], m['fee'], flush=True); break
    else: continue
    break
# CLOB: tasa de comisión de un token reciente
recientes = sorted((e for e in eventos if e['clase'] == 'partido'), key=lambda e: -e['inicio'])[:3]
for e in recientes:
    cod, _, cuerpo = http(f"{CLOB}/fee-rate?token_id={e['mercados'][0]['tok']}")
    print('CLOB /fee-rate', e['deporte'], cod, cuerpo[:200], flush=True)

# ---------------------------------------------------------------- 5) precios
random.seed(7); random.shuffle(eventos)   # orden al azar: si se acaba el tiempo, la muestra sigue repartida en el tiempo
lock = threading.Lock()


def precios(e):
    """Devuelve la línea JSON del evento con sus series; no guarda nada en memoria (el run anterior murió sin memoria)."""
    if time.time() > LIMITE: return None, 0
    ini = int(e['inicio'])
    ms = []
    for m in e['mercados']:
        if m['volumen'] < VOL_MIN: continue
        if e['clase'] == 'futuro':
            q = f"{CLOB}/prices-history?market={m['tok']}&startTs={ini - 60 * 86400}&endTs={ini}&fidelity=720"
        else:
            q = f"{CLOB}/prices-history?market={m['tok']}&startTs={ini - 86400}&endTs={ini + 8 * 3600}&fidelity=5"
        h = get(q, n=4)
        serie = [[round((int(x['t']) - ini) / 60), round(float(x['p']), 4)] for x in sorted((h or {}).get('history', []), key=lambda x: x['t'])]
        if serie: ms.append(dict(m, serie=serie))
    if not ms: return None, 0
    return json.dumps(dict(e, mercados=ms), ensure_ascii=False, separators=(',', ':')), len(ms)


def rss_mb():
    try:
        import resource; return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024
    except Exception: return -1


hechos = nm = 0
TOTAL = len(eventos)
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(int(os.environ.get('HILOS', '24'))) as ex:
    for ini_lote in range(0, TOTAL, 1000):
        if time.time() > LIMITE: break
        lote = eventos[ini_lote:ini_lote + 1000]
        for linea, k in ex.map(precios, lote):
            if linea: o.write(linea + '\n'); hechos += 1; nm += k
        for i in range(ini_lote, min(TOTAL, ini_lote + 1000)): eventos[i] = None   # liberar memoria
        print('precios', ini_lote + len(lote), '/', TOTAL, '· con precio', hechos, '· mercados', nm, '· min', round((time.time() - T0) / 60), '· MB', rss_mb(), flush=True)
print(f'hecho {OUT}: {hechos} eventos con precio de {TOTAL} ({nm} mercados) · {"CORTADO por tiempo" if time.time() > LIMITE else "completo"}', flush=True)
