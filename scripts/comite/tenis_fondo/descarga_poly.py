"""Tenis a fondo · descarga de Polymarket (API pública, sin clave): lo que faltaba en directo_mundial/tenis_ops.jsonl.gz.
 modo itf : partidos ITF cerrados desde 2024 con ganador, 1.er set, sets y juegos: operaciones reales del que toma (−2.880…+360 min).
 modo pre : resto del tenis (ATP/WTA/Challenger/Grand Slam/Davis): ganador del partido de −2.880 a −60 min (lo que no guardaba el
            fichero anterior) y, además, los tipos de mercado que quedaron fuera (hándicap de sets/juegos…) de −60 a +360.
Sin filtro de volumen (el volumen total mira al futuro). No guarda carteras.
Por mercado: ops = [[minuto respecto al inicio programado, índice comprado, precio pagado, acciones]].
Uso: python3 descarga_poly.py <itf|pre> <salida.jsonl.gz> [desde]   (env MINUTOS, HILOS)"""
import sys, os, re, json, gzip, time, urllib.parse, concurrent.futures as cf
from collections import Counter
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'directo_mundial'))
from descarga_futbol import get, ts, arr, API, DATA  # noqa: E402
MODO, OUT = sys.argv[1:3]
DESDE = ts((sys.argv[3] if len(sys.argv) > 3 else '2024-01-01') + 'T00:00:00+00:00')
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '300'))
TENIS = re.compile(r'atp|wta|tennis|tenis|wimbledon|usopen|us-open|roland|ausopen|aus-open|australian|frenchopen|challenger|davis|bjk|hopman|unitedcup|laver|itf|utr', re.I)
NO = re.compile(r'table|tabletennis|\btt', re.I)
YA = {'moneyline', 'tennis_first_set_winner', 'tennis_match_totals', 'tennis_set_totals', 'tennis_first_set_totals'}
sports = get(f'{API}/sports') or []
print('deportes', len(sports), [s.get('sport') for s in sports], flush=True)
SER = {}
for sp in sports:
    n = str(sp.get('sport', ''))
    if not TENIS.search(n) or NO.search(n) or not sp.get('series'): continue
    es_itf = bool(re.search(r'itf|utr', n, re.I))
    if es_itf != (MODO == 'itf'): continue
    for x in str(sp['series']).split(','):
        if x.strip(): SER.setdefault(x.strip(), n)
print('series', SER, flush=True)


def eventos(item):
    serie, dep = item; out = []; cursor = None
    for _ in range(1500):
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
            viejo = False; ms = []
            for m in ev.get('markets') or []:
                tok = arr(m.get('clobTokenIds'))
                if not m.get('conditionId') or len(tok) != 2: continue
                ms.append(dict(cond=m['conditionId'], tok=tok, pregunta=m.get('question'), grupo=m.get('groupItemTitle'), tipo=(m.get('sportsMarketType') or '').lower(),
                               linea=m.get('line'), lados=arr(m.get('outcomes')), final=arr(m.get('outcomePrices')), inicio=ts(m.get('gameStartTime')), creado=ts(m.get('createdAt')),
                               cierre=ts(m.get('closedTime')), vol=m.get('volumeNum'), fee=m.get('feesEnabled'), fee_s=m.get('feeSchedule'), res=m.get('resolutionSource')))
            if ms:
                ini2 = min([m['inicio'] for m in ms if m['inicio']] or [ini])
                out.append(dict(id=ev.get('id'), dep=dep, titulo=ev.get('title'), slug=ev.get('slug'), inicio=ini2, fin=ts(ev.get('finishedTimestamp')), marcador=ev.get('score'), periodo=ev.get('period'),
                                desc=(ev.get('markets') or [{}])[0].get('description', '')[:900] if len(out) % 500 == 0 else None, mercados=ms))
        if viejo or not cursor: break
    return out


P, ids = [], set()
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(eventos, list(SER.items())):
        for e in r:
            if e['id'] not in ids: ids.add(e['id']); P.append(e)
print('partidos', len(P), '· mercados', sum(len(e['mercados']) for e in P), '· min', round((time.time() - T0) / 60), flush=True)
print('por deporte', Counter(e['dep'] for e in P), '\npor mes', sorted(Counter(time.strftime('%Y-%m', time.gmtime(e['inicio'])) for e in P).items()),
      '\ntipos', Counter(m['tipo'] for e in P for m in e['mercados']).most_common(), flush=True)
for e in P[:15]: print('  ej', e['titulo'], e['marcador'], [(m['tipo'], m['pregunta'], m['linea']) for m in e['mercados']][:8], flush=True)
for e in P:
    if e.get('desc'): print('REGLAS', e['titulo'], '|', e['desc'], flush=True); break
MODOF = [None]


def trades(conds, tok, ini, a, b, paginas=80):
    """Compras reales del tomador en [ini+a, ini+b] minutos. Usa start/end del API y además filtra aquí."""
    filas = {c: [] for c in conds}; cur = None
    base = f"{DATA}/trades?condition={','.join(conds)}&limit=1000&start={int(ini + a * 60)}&end={int(ini + b * 60)}"
    for _ in range(paginas):
        js = get(base + (f'&cursor={urllib.parse.quote(str(cur))}' if cur else ''))
        if not isinstance(js, dict): break
        dat = js.get('data') or []
        for x in dat:
            try:
                c = x['condition_id']
                if c not in filas: continue
                t = (int(x['timestamp']) - ini) / 60
                if not a <= t <= b: FUERA[0] += 1; continue
                tk = tok[c]; oi = 0 if str(x['token_id']) == str(tk[0]) else 1 if str(x['token_id']) == str(tk[1]) else int(x.get('outcome_index'))
                sd = str(x.get('side')).upper(); p = float(x['price']); sz = float(x.get('size') or 0)
                filas[c].append([round(t, 2), oi, round(p, 4), round(sz, 1)] if sd == 'BUY' else [round(t, 2), 1 - oi, round(1 - p, 4), round(sz, 1)])
            except Exception: continue
        cur = (js.get('pagination') or {}).get('next_cursor')
        if not dat or not cur: break
        if min(int(x['timestamp']) for x in dat) < ini + a * 60: break
    return {c: sorted(v) for c, v in filas.items()}


FUERA = [0]


def uno(e):
    if time.time() > LIMITE: return None
    ms = e['mercados']; r = {}
    ml = [m for m in ms if m['tipo'] in ('moneyline', '')]; ot = [m for m in ms if m not in ml and (MODO == 'itf' or m['tipo'] not in YA)]
    T = {m['cond']: m['tok'] for m in ms}
    if ml: r.update(trades([m['cond'] for m in ml][:10], T, e['inicio'], -2880, 360 if MODO == 'itf' else -60))
    for i in range(0, len(ot), 15): r.update(trades([m['cond'] for m in ot[i:i + 15]], T, e['inicio'], -2880, 360, 40))
    for m in ms: m['ops'] = r.get(m['cond'], []); m.pop('tok', None)
    if MODO != 'itf': e['mercados'] = [m for m in ms if m in ml or m in ot]
    return json.dumps(e, separators=(',', ':'), ensure_ascii=False)


n = 0; P.sort(key=lambda e: -e['inicio'])
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(int(os.environ.get('HILOS', '12'))) as ex:
    for i, l in enumerate(ex.map(uno, P)):
        if l: o.write(l + '\n'); n += 1
        if i % 500 == 0: print('hechos', i, '/', len(P), '· min', round((time.time() - T0) / 60), '· fuera de ventana', FUERA[0], flush=True)
print('hecho', n, 'de', len(P), '· cortado' if time.time() > LIMITE else '· completo', flush=True)
