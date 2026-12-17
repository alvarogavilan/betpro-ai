"""Directo mundial · ideas 3 y 4 (tenis en Polymarket): todos los partidos cerrados de ATP/WTA/Grand Slam/Challenger desde
2024 con TODOS sus mercados (ganador, set 1, total de juegos, tie-break, hándicap…) y sus OPERACIONES REALES (data-api v2,
solo el que toma) de -60 a +360 min del inicio programado. Sin filtro de volumen.
Primero imprime el sondeo (deportes de tenis y tipos de mercado) para saber qué existe.
Por mercado: ops = [[minuto, índice del resultado comprado, precio pagado, acciones]].
Uso: python3 descarga_tenis.py <salida.jsonl.gz> [desde AAAA-MM-DD]   (env MINUTOS, HILOS, SOLO_SONDEO)"""
import sys, os, re, json, gzip, time, urllib.parse, concurrent.futures as cf
from collections import Counter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from descarga_futbol import get, ts, trades, arr, API  # noqa: E402
OUT = sys.argv[1]
DESDE = ts((sys.argv[2] if len(sys.argv) > 2 else '2024-01-01') + 'T00:00:00+00:00')
TIPOS_SOLO = os.environ.get('SOLO_SONDEO') != '1'
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '320'))
TENIS = re.compile(r'atp|wta|tennis|tenis|wimbledon|usopen|us-open|rolandgarros|roland|ausopen|aus-open|australian|frenchopen|challenger|davis|bjk|hopman|unitedcup|laver', re.I)
NO = re.compile(r'itf|utr|table|tt|doubles', re.I)
TIPOS = {'moneyline', 'tennis_first_set_winner', 'tennis_match_totals', 'tennis_set_totals', 'tennis_first_set_totals'}

sports = get(f'{API}/sports') or []
SER = {}
for sp in sports:
    nombre = str(sp.get('sport', ''))
    if not TENIS.search(nombre) or NO.search(nombre) or not sp.get('series'): continue
    for x in str(sp['series']).split(','):
        if x.strip(): SER.setdefault(x.strip(), nombre)
print('deportes de tenis:', sorted(set(SER.values())), '· series', len(SER), flush=True)


def eventos(item):
    serie, dep = item; out = []; cursor = None
    for _ in range(800):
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
                tok = arr(m.get('clobTokenIds'))
                tipo = (m.get('sportsMarketType') or '').lower()
                if not m.get('conditionId') or len(tok) != 2 or (TIPOS_SOLO and tipo not in TIPOS): continue
                ms.append(dict(cond=m['conditionId'], tok=tok, pregunta=m.get('question'), grupo=m.get('groupItemTitle'), tipo=tipo, linea=m.get('line'), lados=arr(m.get('outcomes')),
                               final=arr(m.get('outcomePrices')), inicio=ts(m.get('gameStartTime')), vol=m.get('volumeNum')))
            if ms:
                ini2 = min([m['inicio'] for m in ms if m['inicio']] or [ini])
                out.append(dict(id=ev.get('id'), dep=dep, titulo=ev.get('title'), slug=ev.get('slug'), inicio=ini2, mercados=ms))
        if viejo or not cursor: break
    return out


P, ids = [], set()
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(eventos, list(SER.items())):
        for e in r:
            if e['id'] not in ids: ids.add(e['id']); P.append(e)
print('partidos', len(P), '· mercados', sum(len(e['mercados']) for e in P), '· min', round((time.time() - T0) / 60), flush=True)
c = Counter(); q = Counter(); dep = Counter(); anos = Counter()
for e in P:
    dep[e['dep']] += 1; anos[time.gmtime(e['inicio']).tm_year] += 1
    for m in e['mercados']:
        c[m['tipo']] += 1; q[re.sub(r'\d+(\.\d+)?', 'N', re.sub(r'[A-Z][\w.\'-]*', 'X', str(m['pregunta'])))[:70]] += 1
print('por deporte', dep.most_common(), '\npor año', sorted(anos.items()), '\ntipos', c.most_common(), flush=True)
print('plantillas de pregunta', q.most_common(60), flush=True)
for e in P[:40]: print('  ejemplo', e['dep'], '|', e['titulo'], '|', [(m['tipo'], m['pregunta'], m['linea']) for m in e['mercados']][:6], flush=True)
if os.environ.get('SOLO_SONDEO') == '1': sys.exit(0)


def uno(e):
    if time.time() > LIMITE: return None
    ms = e['mercados'][:20]
    tr = trades([m['cond'] for m in ms], {m['cond']: m['tok'] for m in ms}, e['inicio'], -60, 360, paginas=60)
    for m in ms: m['ops'] = tr.get(m['cond'], []); m.pop('tok', None)
    e['mercados'] = ms
    return json.dumps(e, separators=(',', ':'))


n = 0
P.sort(key=lambda e: -e['inicio'])
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(int(os.environ.get('HILOS', '12'))) as ex:
    for i, l in enumerate(ex.map(uno, P)):
        if l: o.write(l + '\n'); n += 1
        if i % 500 == 0: print('hechos', i, '/', len(P), '· min', round((time.time() - T0) / 60), flush=True)
print('hecho', n, 'de', len(P), '· cortado' if time.time() > LIMITE else '· completo', flush=True)
