"""Registro hacia delante del LIBRO DE ÓRDENES REAL de Polymarket en fútbol (empate «sí», local y visitante).

El comité de Polymarket (exploracion_8dic/RESULTADOS.md) aprobó el empate «sí» en directo a +30/+60 min con precios de
prices-history (último/medio, no ejecutables). Esto guarda el mejor ask, el tamaño a ese ask, el mejor bid y la hora,
a ~+30, +45, +60 y +75 min del inicio, para validarlo con precios a los que de verdad se podía comprar.

Solo APIs públicas de Polymarket (gamma y CLOB), sin claves.

Uso: python3 registro.py <dir_registro> fotos|resultados|prueba
  fotos       catálogo de partidos (refresco cada ~25 min) + fotos del libro de los partidos que tocan + resultados pendientes
  resultados  solo resultados de los partidos ya terminados
  prueba      catálogo + una foto de TODOS los partidos en juego ahora mismo (sin ventana de minuto), imprime y no guarda nada
Estructura de <dir_registro>:
  partidos.json        catálogo {id_evento: {titulo, serie, liga, inicio, mercados{empate,local,visitante}, hechos[]}}
  fotos/AAAA-MM-DD.jsonl  una línea por partido × minuto objetivo (fecha UTC de la foto)
  resultados.json      {id_mercado: {final:[p0,p1], ganador_si: bool, cerrado, hora}}
"""
import sys, os, json, gzip, re, time, urllib.request, urllib.error, urllib.parse, concurrent.futures as cf
from datetime import datetime, timezone

API = os.environ.get('POLY_API', 'https://gamma-api.polymarket.com')
CLOB = os.environ.get('POLY_CLOB', 'https://clob.polymarket.com')
CAB = {'User-Agent': 'betpro-registro/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
MINUTOS = [30, 45, 60, 75]          # minutos objetivo desde el inicio programado
VENTANA = 10                        # una foto vale si está en [M, M+VENTANA) min
REFRESCO = 25 * 60                  # catálogo
HORIZONTE = (-150 * 60, 100 * 60)   # partidos con inicio entre hace 2,5 h y dentro de 100 min
ESPORTS = re.compile(r'^(cs2|csgo|counter|lol|league-of|dota|val|valorant|r6|rainbow|ow|owq|overwatch|cod|rl|rocket|mlbb|hok|pubg|apex|sc2|starcraft|kog|esports?|fortnite|smite|wild|fifa|efootball|nba2k|halo|marvel|deadlock)', re.I)
NO_FUTBOL = re.compile(r'nba|wnba|ncaab|cbb|bkn|basket|euroleague|acb|bbl|kbl|nbl|cba|wcbb|nfl|ncaaf|cfb|cfl|ufl|xfl|mlb|kbo|npb|baseball|wbc|'
                       r'nhl|khl|shl|hockey|ahl|liiga|atp|wta|tennis|itf|challenger|ufc|mma|box|pfl|bellator|^f1|formula|nascar|indy|motogp|'
                       r'golf|pga|liv|lpga|cri|ipl|t20|odi|test|psl|cpl|rugby|nrl|six|afl|^del$', re.I)


def http(url, n=4):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=30) as r:
                b = r.read()
                if r.headers.get('content-encoding', '').lower() == 'gzip' or b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return r.status, json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1: time.sleep(2 * 2 ** i); continue
            return e.code, None
        except Exception:
            if i < n - 1: time.sleep(2 * 2 ** i); continue
            return -1, None
    return -1, None


arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])


def ts(s):
    s = str(s or '').strip().replace(' ', 'T').replace('Z', '+00:00')
    if re.search(r'[+-]\d\d$', s): s += ':00'   # gameStartTime viene como '2026-12-09 20:00:00+00'
    try:
        d = datetime.fromisoformat(s)
        return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).timestamp()
    except Exception: return None


def lista(js):
    if isinstance(js, list): return js, None
    if isinstance(js, dict):
        cur = js.get('next_cursor') or js.get('nextCursor')
        for k in ('events', 'data', 'markets'):
            if isinstance(js.get(k), list): return js[k], cur
    return [], None


def cargar(ruta, defecto):
    try: return json.load(open(ruta))
    except Exception: return defecto


def guardar(ruta, obj):
    tmp = ruta + '.tmp'; json.dump(obj, open(tmp, 'w'), ensure_ascii=False, separators=(',', ':')); os.replace(tmp, ruta)


# ------------------------------------------------------------------ catálogo
def series_futbol():
    cod, sports = http(f'{API}/sports')
    out = {}
    for sp in sports or []:
        nom = str(sp.get('sport', ''))
        if ESPORTS.search(nom) or NO_FUTBOL.search(nom) or not sp.get('series'): continue
        for x in str(sp['series']).split(','):
            if x.strip(): out.setdefault(x.strip(), nom)
    print(f'/sports HTTP {cod} · series candidatas a fútbol: {len(out)}', flush=True)
    return out


def norm(s): return re.sub(r'[^a-z0-9]', '', str(s or '').lower())


def partido(ev, serie, liga):
    """Mercados empate/local/visitante de un evento de fútbol, o None."""
    ms = ev.get('markets') or []
    emp, gan = None, []
    for m in ms:
        t = (m.get('sportsMarketType') or '').lower(); q = str(m.get('question') or '').lower()
        tok, out = arr(m.get('clobTokenIds')), arr(m.get('outcomes'))
        if len(tok) != 2 or len(out) != 2 or m.get('closed'): continue
        if t not in ('', 'moneyline', 'child_moneyline', 'draw'): continue
        d = dict(id=str(m.get('id')), cond=m.get('conditionId'), tok_si=tok[0], tok_no=tok[1], lados=out, pregunta=m.get('question'),
                 grupo=m.get('groupItemTitle'), volumen=float(m.get('volumeNum') or m.get('volume') or 0),
                 fees=bool(m.get('feesEnabled')), inicio=ts(m.get('gameStartTime')))
        if str(out[0]).lower() != 'yes': continue
        if re.search(r'\bdraw\b|\btie\b', q): emp = d
        elif t in ('moneyline', 'child_moneyline', ''): gan.append(d)
    if not emp or len(gan) != 2: return None
    tit = str(ev.get('title') or '')
    if re.search(r"\btest\b|cricket|\bt20\b|\bodi\b", tit, re.I): return None   # críquet (también tiene «draw»)
    eq = [norm(x) for x in re.split(r'\s+vs\.?\s+', tit, flags=re.I)]
    loc = vis = None
    if len(eq) == 2:
        for g in gan:
            n = norm(g['grupo'])
            if n and (n == eq[0] or n in eq[0] or eq[0] in n): loc = g
            elif n and (n == eq[1] or n in eq[1] or eq[1] in n): vis = g
    if not loc or not vis or loc is vis: loc, vis = gan[0], gan[1]   # orden de gamma: local primero
    ini = emp['inicio'] or loc['inicio'] or ts(ev.get('startTime'))
    if not ini: return None
    return dict(id=str(ev.get('id')), titulo=tit, slug=ev.get('slug'), serie=serie, liga=liga, inicio=ini,
                mercados=dict(empate=emp, local=loc, visitante=vis), hechos=[])


def eventos_abiertos(item):
    serie, liga = item
    out, cursor = [], None
    for _ in range(6):
        url = f'{API}/events/keyset?series_id={serie}&closed=false&limit=100'
        if cursor: url += '&after_cursor=' + urllib.parse.quote(str(cursor))
        cod, js = http(url)
        evs, cursor = lista(js)
        for ev in evs:
            p = partido(ev, serie, liga)
            if p: out.append(p)
        if not evs or not cursor: break
    return out


def catalogo(cat, forzar=False):
    ahora = time.time()
    if not forzar and ahora - cat.get('_refresco', 0) < REFRESCO: return cat
    ser = series_futbol()
    if not ser: return cat
    nuevos = 0; total = 0
    with cf.ThreadPoolExecutor(8) as ex:
        for res in ex.map(eventos_abiertos, ser.items()):
            for p in res:
                total += 1
                if not (HORIZONTE[0] <= p['inicio'] - ahora <= HORIZONTE[1]): continue
                if p['id'] in cat:   # conservar lo hecho; actualizar inicio (puede cambiar)
                    cat[p['id']]['inicio'] = p['inicio']
                else:
                    cat[p['id']] = p; nuevos += 1
    cat['_refresco'] = ahora
    print(f'catálogo: {total} partidos abiertos con empate/local/visitante · en ventana nuevos {nuevos} · en catálogo {len(cat) - 1}', flush=True)
    return cat


# ------------------------------------------------------------------ libro
def libro(tok):
    t0 = time.time()
    cod, b = http(f'{CLOB}/book?token_id={tok}', n=3)
    if cod != 200 or not isinstance(b, dict): return dict(err=cod, t=round(t0, 1))
    asks = sorted(((float(x['price']), float(x['size'])) for x in b.get('asks') or []), key=lambda x: x[0])
    bids = sorted(((float(x['price']), float(x['size'])) for x in b.get('bids') or []), key=lambda x: -x[0])
    r = dict(t=round(t0, 1), ts_libro=b.get('timestamp'),
             ask=asks[0][0] if asks else None, ask_size=asks[0][1] if asks else None,
             bid=bids[0][0] if bids else None, bid_size=bids[0][1] if bids else None,
             ask_size_2c=round(sum(s for p, s in asks if p <= asks[0][0] + 0.0201), 2) if asks else 0,
             niveles=[len(asks), len(bids)], tick=b.get('tick_size'), ultimo=b.get('last_trade_price'))
    return r


def foto(p, M, ahora):
    toks = [(k, p['mercados'][k]['tok_si']) for k in ('empate', 'local', 'visitante')]
    with cf.ThreadPoolExecutor(3) as ex:
        libros = dict(zip([k for k, _ in toks], ex.map(libro, [t for _, t in toks])))
    return dict(ev=p['id'], titulo=p['titulo'], liga=p['liga'], serie=p['serie'], inicio=int(p['inicio']), min_obj=M,
                min_real=round((ahora - p['inicio']) / 60, 1), hora=datetime.fromtimestamp(ahora, timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
                mercado_empate=p['mercados']['empate']['id'], **libros)


def fotos(reg, cat, prueba=False):
    ahora = time.time()
    tareas = []
    for k, p in cat.items():
        if k.startswith('_'): continue
        m = (ahora - p['inicio']) / 60
        if prueba:
            if 0 <= m < 130: tareas.append((p, round(m)))
            continue
        for M in MINUTOS:
            if M <= m < M + VENTANA and M not in p['hechos']: tareas.append((p, M))
    filas = []
    with cf.ThreadPoolExecutor(6) as ex:
        for (p, M), f in zip(tareas, ex.map(lambda t: foto(t[0], t[1], time.time()), tareas)):
            filas.append(f)
            if not prueba: p['hechos'].append(M)
    if filas and not prueba:
        os.makedirs(f'{reg}/fotos', exist_ok=True)
        with open(f'{reg}/fotos/{datetime.now(timezone.utc):%Y-%m-%d}.jsonl', 'a') as o:
            for f in filas: o.write(json.dumps(f, ensure_ascii=False, separators=(',', ':')) + '\n')
    vacias = sum(1 for f in filas if f['empate'].get('ask') is None)
    print(f'fotos: {len(filas)} (empate sin ask: {vacias}) · minutos {sorted(set(M for _, M in tareas))}', flush=True)
    for f in filas[:8 if prueba else 3]:
        e = f['empate']
        print(f"  {f['titulo'][:45]:45s} +{f['min_real']:5.1f}' empate ask {e.get('ask')} x{e.get('ask_size')} bid {e.get('bid')} · "
              f"local {f['local'].get('bid')}/{f['local'].get('ask')} · visit {f['visitante'].get('bid')}/{f['visitante'].get('ask')}", flush=True)
    return filas


# ------------------------------------------------------------------ resultados
def resultados(reg, cat):
    res = cargar(f'{reg}/resultados.json', {})
    ahora = time.time()
    pend = [(k, p) for k, p in cat.items() if not k.startswith('_') and p['hechos'] and ahora - p['inicio'] > 150 * 60
            and any(m['id'] not in res for m in p['mercados'].values())]
    if not pend: return res
    def uno(mid):
        cod, m = http(f'{API}/markets/{mid}')
        return mid, m if cod == 200 and isinstance(m, dict) else None
    ids = [m['id'] for _, p in pend for m in p['mercados'].values() if m['id'] not in res]
    nuevos = 0
    with cf.ThreadPoolExecutor(6) as ex:
        for mid, m in ex.map(uno, ids):
            if not m: continue
            try: fin = [float(x) for x in arr(m.get('outcomePrices'))]
            except Exception: continue
            if not m.get('closed') or len(fin) != 2 or max(fin) < 0.99: continue
            res[mid] = dict(final=fin, gana_si=fin[0] >= 0.99, cerrado=m.get('closedTime'), uma=m.get('umaResolutionStatus'))
            nuevos += 1
    # borrar del catálogo los partidos resueltos o muy viejos
    for k, p in list(cat.items()):
        if k.startswith('_'): continue
        hecho = all(m['id'] in res for m in p['mercados'].values())
        if (hecho and ahora - p['inicio'] > 3 * 3600) or ahora - p['inicio'] > 5 * 86400 or (not p['hechos'] and ahora - p['inicio'] > 3 * 3600):
            del cat[k]
    guardar(f'{reg}/resultados.json', res)
    print(f'resultados: {nuevos} mercados nuevos resueltos · total {len(res)} · pendientes {len(pend)} partidos', flush=True)
    return res


def main():
    reg, modo = sys.argv[1], sys.argv[2]
    os.makedirs(reg, exist_ok=True)
    cat = cargar(f'{reg}/partidos.json', {})
    cat = {k: v for k, v in cat.items() if k.startswith('_') or not re.search(r"\btest\b|cricket", v.get('titulo', ''), re.I)}
    if modo == 'prueba':
        cat = catalogo({}, forzar=True)
        fotos(reg, cat, prueba=True); return
    if modo == 'fotos':
        cat = catalogo(cat)
        fotos(reg, cat)
    resultados(reg, cat)
    guardar(f'{reg}/partidos.json', cat)


if __name__ == '__main__':
    main()
