"""Directo mundial · idea 2 (Choi y Hui 2014): gol sorpresa del no favorito -> volver al favorito.
Descarga las OPERACIONES REALES (data-api v2 de Polymarket, solo el que toma) de los mercados de GANADOR y EMPATE de los
partidos de fútbol de ids_gol_sorpresa.txt (partidos con ESPN casado y algún gol de un equipo con precio previo <= 0,40;
selección hecha solo con el precio previo y los goles, nada del final del partido ni del volumen).
Por mercado: [[minuto desde el inicio programado, índice del resultado comprado, precio pagado, acciones]] de -30 a +150.
Uso: python3 descarga_futbol.py <ids.txt> <salida.jsonl.gz>   (env MINUTOS, HILOS)"""
import sys, os, json, gzip, time, urllib.request, urllib.error, urllib.parse, concurrent.futures as cf
from datetime import datetime
DATA = 'https://data-api.polymarket.com/v2'
API = 'https://gamma-api.polymarket.com'
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '300'))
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


def trades(conds, tok, ini, desde, hasta, paginas=80):
    """{cond: [[t, oi_comprado, precio, acciones]]} de las operaciones entre ini+desde y ini+hasta minutos."""
    filas = {c: [] for c in conds}
    url = f"{DATA}/trades?condition={','.join(conds)}&limit=1000"
    for _ in range(paginas):
        js = get(url)
        if not isinstance(js, dict): break
        dat = js.get('data') or []
        for x in dat:
            try:
                c = x['condition_id']
                if c not in filas: continue
                t = (int(x['timestamp']) - ini) / 60
                if not desde <= t <= hasta: continue
                tk = tok[c]
                oi = 0 if str(x['token_id']) == str(tk[0]) else 1 if str(x['token_id']) == str(tk[1]) else int(x.get('outcome_index'))
                sd = str(x.get('side')).upper(); p = float(x['price']); sz = float(x.get('size') or 0)
                if sd == 'BUY': filas[c].append([round(t, 2), oi, round(p, 4), round(sz, 1)])
                elif sd == 'SELL': filas[c].append([round(t, 2), 1 - oi, round(1 - p, 4), round(sz, 1)])
            except Exception: continue
        cur = (js.get('pagination') or {}).get('next_cursor')
        if not dat or not cur: break
        if min(int(x['timestamp']) for x in dat) < ini + desde * 60: break
        url = f"{DATA}/trades?condition={','.join(conds)}&cursor={urllib.parse.quote(str(cur))}"
    return {c: sorted(v) for c, v in filas.items()}


def uno(eid):
    if time.time() > LIMITE: return None
    ev = get(f'{API}/events/{eid}')
    if not isinstance(ev, dict): return json.dumps(dict(id=eid, ok=False))
    ms = []
    for m in ev.get('markets') or []:
        t = (m.get('sportsMarketType') or '').lower()
        if t not in ('moneyline', 'child_moneyline', 'draw', ''): continue
        tok = arr(m.get('clobTokenIds'))
        if not m.get('conditionId') or len(tok) != 2: continue
        ms.append(dict(cond=m['conditionId'], tok=tok, pregunta=m.get('question'), grupo=m.get('groupItemTitle'), tipo=t,
                       lados=arr(m.get('outcomes')), final=arr(m.get('outcomePrices')), inicio=ts(m.get('gameStartTime'))))
    if not ms: return json.dumps(dict(id=eid, ok=False))
    ini = min([m['inicio'] for m in ms if m['inicio']] or [ts(ev.get('startTime') or ev.get('startDate')) or 0])
    tr = trades([m['cond'] for m in ms][:20], {m['cond']: m['tok'] for m in ms}, ini, -30, 150)
    for m in ms: m['ops'] = tr.get(m['cond'], []); m.pop('tok')
    return json.dumps(dict(id=eid, ok=True, titulo=ev.get('title'), inicio=ini, mercados=ms), separators=(',', ':'))


if __name__ == '__main__':
    IDS, OUT = sys.argv[1:3]
    ids = [x.strip() for x in open(IDS) if x.strip()]
    print('partidos', len(ids), flush=True)
    n = 0
    with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(int(os.environ.get('HILOS', '12'))) as ex:
        for i, l in enumerate(ex.map(uno, ids)):
            if l: o.write(l + '\n'); n += 1
            if i % 500 == 0: print('hechos', i, '/', len(ids), '· min', round((time.time() - T0) / 60), flush=True)
    print('hecho', n, 'de', len(ids), '· cortado' if time.time() > LIMITE else '· completo', flush=True)
