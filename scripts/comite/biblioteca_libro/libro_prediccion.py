"""Biblioteca · registro hacia delante del LIBRO REAL (bid/ask, no último precio) de Polymarket y Kalshi en TODOS sus
mercados de deportes: partidos (ganador, hándicap, totales, props, parciales…), directo y futuros (golf, F1, MMA/UFC,
especiales, campeones…). Cubre lo que el registro de Smarkets no tiene (golf, F1, especiales, props de NFL/MLB, esports
menores, directo de todos los mercados).

Cada «barrido» (el workflow lo repite cada 15 min):
  Polymarket  eventos abiertos con la etiqueta Sports (gamma /events/keyset) → libro del lado 0 (CLOB POST /books; el lado
              1 es el espejo: bid1 = 1 − ask0). Partidos con inicio entre hace 3 h y dentro de 30 h: en cada barrido
              (antes del partido y en directo). Partidos más lejanos: solo la primera vez que aparecen (apertura).
              Futuros: cada 6 h (cada hora si terminan en menos de 4 días: golf/F1 en juego).
  Kalshi      eventos abiertos de la categoría Sports (/events con mercados) cada 30 min: yes_bid / yes_ask.
  Se guarda SOLO lo que cambia respecto a la foto anterior (y todo en la primera foto de cada relevo), con una línea de
  cabecera por barrido: el precio de un mercado a la hora t es el último guardado antes de t (y la cabecera dice qué
  barridos se hicieron, así se ven los huecos).
  Liquidación: los mercados ya vencidos se consultan (gamma /markets/{id}, Kalshi /markets?tickers=) hasta que se
  resuelven con el resultado oficial.

Formato de cada fichero fotos/<AAAA-MM-DD>/<HHMMSS>.jsonl.gz (una línea JSON por fila):
  {"tipo":"barrido","t":…,"fuente":"poly|kalshi",…}                      cabecera (hora de las filas que siguen)
  {"tipo":"m","f":"poly","id":…,"ev":…,"titulo":…,"q":…,"mt":…,"linea":…,"lados":[…],"inicio":…,"fin":…,"dep":…}  catálogo
  ["P", id_mercado, bid0, tam_bid0, ask0, tam_ask0]                            foto Polymarket (precios del lado 0)
  ["K", ticker, yes_bid, yes_ask, ultimo, volumen]                             foto Kalshi
  ["R", "poly"|"kalshi", id, resultado]                                        liquidación (poly: precio final del lado 0)
Los días cerrados se empaquetan en la release «biblioteca-libro» (libro_<AAAA-MM-DD>.jsonl.gz).

Uso: python3 -I libro_prediccion.py <dir_registro> barrido|prueba [poly,kalshi]
"""
import sys, os, json, gzip, re, time, urllib.request, urllib.error, urllib.parse
from datetime import datetime, timezone

DIR = sys.argv[1] if len(sys.argv) > 1 else 'reg'
MODO = sys.argv[2] if len(sys.argv) > 2 else 'barrido'
FUENTES = set((sys.argv[3] if len(sys.argv) > 3 else 'poly,kalshi').split(','))
PG, PC = 'https://gamma-api.polymarket.com', 'https://clob.polymarket.com'
K = 'https://api.elections.kalshi.com/trade-api/v2'
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
ESTADO = os.environ.get('LIBRO_ESTADO') or os.path.join(os.environ.get('RUNNER_TEMP') or '/tmp', 'libro_estado.json')
AHORA = time.time()
PASO_KALSHI = 30 * 60
PEND = os.path.join(DIR, 'pendientes.json.gz')
stats = {'peticiones': 0, 'http': {}}


def http(url, data=None, n=4):
    for i in range(n):
        stats['peticiones'] += 1
        try:
            h = dict(CAB, **({'Content-Type': 'application/json'} if data is not None else {}))
            req = urllib.request.Request(url, headers=h, data=json.dumps(data).encode() if data is not None else None)
            with urllib.request.urlopen(req, timeout=45) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b':
                    b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            stats['http'][e.code] = stats['http'].get(e.code, 0) + 1
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep((10 if e.code == 429 else 2) * (i + 1)); continue
            return None
        except Exception:
            stats['http']['red'] = stats['http'].get('red', 0) + 1
            if i < n - 1:
                time.sleep(2 * (i + 1)); continue
            return None
    return None


arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])


def num(x):
    try:
        return None if x in (None, '') else round(float(x), 4)
    except Exception:
        return None


def ts(s):
    s = str(s or '').strip().replace(' ', 'T').replace('Z', '+00:00')
    if re.search(r'[+-]\d\d$', s):
        s += ':00'
    try:
        d = datetime.fromisoformat(s)
        return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).timestamp()
    except Exception:
        return None


def cargar_json(p, defecto):
    try:
        with (gzip.open(p, 'rt') if p.endswith('.gz') else open(p)) as f:
            return json.load(f)
    except Exception:
        return defecto


# ------------------------------------------------------------------ Polymarket
def poly_eventos():
    evs, cur = [], None
    for _ in range(400):
        u = f'{PG}/events/keyset?tag_id=1&closed=false&limit=100' + (f'&after_cursor={urllib.parse.quote(str(cur))}' if cur else '')
        js = http(u)
        if js is None:
            break
        lote = js.get('events') if isinstance(js, dict) else js
        evs += lote or []
        cur = js.get('next_cursor') if isinstance(js, dict) else None
        if not cur or not lote:
            break
    return evs


def deporte_poly(ev):
    for s in ev.get('series') or []:
        if isinstance(s, dict) and s.get('slug'):
            return s['slug']
    tags = [t.get('slug') for t in ev.get('tags') or [] if isinstance(t, dict) and t.get('slug') not in (None, 'sports', 'games')]
    return tags[0] if tags else None


def poly_barrido(est, salida):
    evs = poly_eventos()
    vistos = est.setdefault('poly_vistos', {})       # id mercado -> [bid, ask]
    ult_fut = est.get('poly_futuros', 0)
    toca_fut = AHORA - ult_fut >= 6 * 3600
    elegidos, nuevos_cat = [], []
    n_part = n_fut = 0
    for ev in evs:
        ms = [m for m in ev.get('markets') or [] if not m.get('closed') and m.get('enableOrderBook', True) and len(arr(m.get('clobTokenIds'))) == 2]
        if not ms:
            continue
        ini_ev = ts(ev.get('startTime'))
        partido = any(m.get('gameStartTime') for m in ms) or bool(re.search(r'\bvs\.?\b', str(ev.get('title')), re.I) and ini_ev)
        fin_ev = ts(ev.get('endDate'))
        n_part += partido
        n_fut += not partido
        for m in ms:
            mid = str(m.get('id'))
            ini = ts(m.get('gameStartTime')) or (ini_ev if partido else None)
            nuevo = mid not in vistos
            if partido:
                falta = (ini - AHORA) if ini else None
                toca = nuevo or (falta is not None and -3 * 3600 <= falta <= 30 * 3600)
            else:
                fin = ts(m.get('endDate')) or fin_ev
                toca = nuevo or toca_fut or (fin is not None and fin - AHORA < 4 * 86400 and AHORA - est.get('poly_fut_cerca', 0) >= 3300)
            if not toca:
                continue
            tok0 = arr(m.get('clobTokenIds'))[0]
            elegidos.append((mid, tok0))
            if nuevo:
                vistos[mid] = None
                nuevos_cat.append(dict(tipo='m', f='poly', id=mid, ev=str(ev.get('id')), titulo=ev.get('title'), q=m.get('question'),
                                       slug=m.get('slug'), mt=m.get('sportsMarketType') or None, linea=num(m.get('line')),
                                       grupo=m.get('groupItemTitle') or None, lados=arr(m.get('outcomes')), tok0=tok0,
                                       inicio=ini, fin=ts(m.get('endDate')) or fin_ev, partido=partido, dep=deporte_poly(ev),
                                       vol=num(m.get('volumeNum') or m.get('volume')),
                                       fee=bool(m.get('feesEnabled')) or bool(m.get('feeType'))))
    libros = {}
    toks = [t for _, t in elegidos]
    for i in range(0, len(toks), 100):
        d = http(f'{PC}/books', data=[{'token_id': t} for t in toks[i:i + 100]])
        for b in d or []:
            libros[b.get('asset_id')] = b
    filas = []
    for mid, tok in elegidos:
        b = libros.get(tok)
        if b is None:
            continue
        bids = sorted(((float(x['price']), float(x['size'])) for x in b.get('bids') or []), key=lambda x: -x[0])
        asks = sorted(((float(x['price']), float(x['size'])) for x in b.get('asks') or []), key=lambda x: x[0])
        bb, bs = (bids[0] if bids else (None, None))
        aa, as_ = (asks[0] if asks else (None, None))
        clave = [bb, aa]
        if vistos.get(mid) == clave:
            continue
        vistos[mid] = clave
        filas.append(['P', mid, bb, round(bs) if bs else bs, aa, round(as_) if as_ else as_])
    if toca_fut:
        est['poly_futuros'] = AHORA
    if AHORA - est.get('poly_fut_cerca', 0) >= 3300:
        est['poly_fut_cerca'] = AHORA
    cab = dict(tipo='barrido', t=round(AHORA), fuente='poly', eventos=len(evs), partidos=n_part, futuros=n_fut,
               consultados=len(elegidos), libros=len(libros), cambios=len(filas), nuevos=len(nuevos_cat), futuros_completo=toca_fut)
    salida += [cab] + nuevos_cat + filas
    pend = []
    for c in nuevos_cat:
        vence = (c['inicio'] + 3 * 3600) if (c['partido'] and c['inicio']) else c['fin']
        pend.append(('poly', c['id'], vence or AHORA + 86400))
    print('Polymarket:', json.dumps(cab, ensure_ascii=False))
    return pend


# ------------------------------------------------------------------ Kalshi
def kalshi_barrido(est, salida):
    if AHORA - est.get('kalshi_ult', 0) < PASO_KALSHI - 120:
        return []
    vistos = est.setdefault('kalshi_vistos', {})
    evs, cur, paginas = [], None, 0
    for _ in range(300):
        q = {'status': 'open', 'with_nested_markets': 'true', 'limit': 200}
        if cur:
            q['cursor'] = cur
        d = http(K + '/events?' + urllib.parse.urlencode(q))
        paginas += 1
        if not d:
            break
        evs += [e for e in d.get('events') or [] if str(e.get('category') or '').lower() == 'sports']
        cur = d.get('cursor')
        if not cur or not d.get('events'):
            break
    nuevos_cat, filas, pend, n_m = [], [], [], 0
    for e in evs:
        for m in e.get('markets') or []:
            tk = m.get('ticker')
            if not tk or m.get('status') not in (None, 'active', 'open'):
                continue
            n_m += 1
            yb = num(m.get('yes_bid_dollars')) if m.get('yes_bid_dollars') is not None else (num(m.get('yes_bid')) or 0) / 100
            ya = num(m.get('yes_ask_dollars')) if m.get('yes_ask_dollars') is not None else (num(m.get('yes_ask')) or 0) / 100
            last = num(m.get('last_price_dollars')) if m.get('last_price_dollars') is not None else (num(m.get('last_price')) / 100 if num(m.get('last_price')) is not None else None)
            vol = num(m.get('volume_fp')) if m.get('volume_fp') is not None else num(m.get('volume'))
            if tk not in vistos:
                vistos[tk] = None
                ini = ts(m.get('occurrence_datetime')) or ts(e.get('strike_date'))
                vence = ts(m.get('expected_expiration_time')) or ts(m.get('close_time'))
                nuevos_cat.append(dict(tipo='m', f='kalshi', id=tk, ev=e.get('event_ticker'), serie=e.get('series_ticker'), titulo=e.get('title'),
                                       sub=e.get('sub_title'), q=m.get('title'), lado=m.get('yes_sub_title'), strike=num(m.get('floor_strike')),
                                       strike_tipo=m.get('strike_type'), inicio=ini, fin=vence, cierre=ts(m.get('close_time'))))
                pend.append(('kalshi', tk, vence or AHORA + 86400))
            clave = [yb, ya]
            if vistos.get(tk) == clave:
                continue
            vistos[tk] = clave
            filas.append(['K', tk, yb, ya, last, vol])
    est['kalshi_ult'] = AHORA
    cab = dict(tipo='barrido', t=round(AHORA), fuente='kalshi', eventos=len(evs), mercados=n_m, paginas=paginas, cambios=len(filas), nuevos=len(nuevos_cat))
    salida += [cab] + nuevos_cat + filas
    print('Kalshi:', json.dumps(cab, ensure_ascii=False))
    return pend


# ------------------------------------------------------------------ liquidación
def liquidar(pend, salida, maximo=800):
    """pend: {(fuente, id): [vence, próximo_intento]}. Lo no resuelto se vuelve a mirar a las 6 h; a los 21 días se abandona."""
    vencidos = sorted((v[1], f, i) for (f, i), v in pend.items() if v[1] < AHORA)
    hechos = 0
    reintento = lambda k: pend[k].__setitem__(1, AHORA + 6 * 3600)
    lote_k = [i for _, f, i in vencidos if f == 'kalshi'][:maximo * 4]
    for j in range(0, len(lote_k), 100):
        trozo = lote_k[j:j + 100]
        d = http(K + '/markets?' + urllib.parse.urlencode({'tickers': ','.join(trozo), 'limit': 200}))
        if d is None:
            continue
        ok = set()
        for m in d.get('markets') or []:
            r = m.get('result')
            if r not in (None, ''):
                salida.append(['R', 'kalshi', m['ticker'], r if r != 'scalar' else num(m.get('settlement_value_dollars'))])
                pend.pop(('kalshi', m['ticker']), None)
                ok.add(m['ticker'])
                hechos += 1
        for t in trozo:
            if t not in ok and ('kalshi', t) in pend:
                reintento(('kalshi', t))
    lote_p = [i for _, f, i in vencidos if f == 'poly'][:maximo * 4]
    mercados = {}
    for j in range(0, len(lote_p), 50):     # gamma acepta varios id=… en /markets (si no, de uno en uno)
        trozo = lote_p[j:j + 50]
        d = http(f'{PG}/markets?' + '&'.join(f'id={i}' for i in trozo) + f'&limit={len(trozo)}')
        if isinstance(d, list) and d:
            for m in d:
                mercados[str(m.get('id'))] = m
        elif len(mercados) < maximo:
            for i in trozo:
                m = http(f'{PG}/markets/{i}')
                if isinstance(m, dict):
                    mercados[i] = m
    for i in lote_p:
        m = mercados.get(i)
        if m is None:
            if i in lote_p[:maximo] and ('poly', i) in pend:
                reintento(('poly', i))
            continue
        pr = [num(x) for x in arr(m.get('outcomePrices'))]
        if m.get('closed') and pr and pr[0] is not None and (pr[0] >= 0.99 or pr[0] <= 0.01 or m.get('umaResolutionStatus') == 'resolved'):
            salida.append(['R', 'poly', i, pr[0]])
            pend.pop(('poly', i), None)
            hechos += 1
        else:
            fin = ts(m.get('endDate'))
            pend[('poly', i)][1] = max(AHORA + 6 * 3600, (fin + 3 * 3600) if fin else 0)
    for (f, i), v in list(pend.items()):
        if v[0] < AHORA - 21 * 86400:
            salida.append(['R', f, i, 'sin_resolver'])
            pend.pop((f, i))
    print(f'liquidados {hechos} · vencidos mirados {len(vencidos)} · pendientes totales {len(pend)}')


def main():
    prueba = MODO == 'prueba'
    est = {} if prueba else cargar_json(ESTADO, {})
    salida = []
    pend_nuevos = []
    if 'poly' in FUENTES:
        pend_nuevos += poly_barrido(est, salida)
    if 'kalshi' in FUENTES:
        pend_nuevos += kalshi_barrido(est, salida)
    if prueba:
        for x in salida[:12]:
            print('  ', json.dumps(x, ensure_ascii=False)[:300])
        print('filas:', len(salida), '· peticiones', stats['peticiones'], json.dumps(stats['http']))
        return
    pend = {(x[0], x[1]): [x[2], x[3] if len(x) > 3 else x[2]] for x in cargar_json(PEND, [])}
    for f, i, v in pend_nuevos:
        pend.setdefault((f, i), [v, v])
    liquidar(pend, salida)
    os.makedirs(DIR, exist_ok=True)
    with gzip.open(PEND, 'wt') as fo:
        json.dump([[f, i, round(v[0]), round(v[1])] for (f, i), v in pend.items()], fo, separators=(',', ':'))
    if salida:
        d = datetime.fromtimestamp(AHORA, timezone.utc)
        p = os.path.join(DIR, 'fotos', d.strftime('%Y-%m-%d'), d.strftime('%H%M%S') + '.jsonl.gz')
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with gzip.open(p, 'wt') as fo:
            for x in salida:
                fo.write(json.dumps(x, ensure_ascii=False, separators=(',', ':')) + '\n')
    # lo ya liquidado o abandonado sale del estado (ya no está abierto)
    for clave, f in (('poly_vistos', 'poly'), ('kalshi_vistos', 'kalshi')):
        if clave in est:
            est[clave] = {i: v for i, v in est[clave].items() if (f, i) in pend}
    with open(ESTADO, 'w') as fo:
        json.dump(est, fo)
    print('filas guardadas', len(salida), '· peticiones', stats['peticiones'], json.dumps(stats['http']))


if __name__ == '__main__':
    main()
