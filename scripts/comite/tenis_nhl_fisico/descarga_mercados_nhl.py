"""NHL · precio REAL ejecutable en mercados de predicción (temporadas 2025-26 y 2026-27): operaciones reales antes del inicio.
Kalshi (API pública v2): mercados de ganador del partido (serie KXNHLGAME), operaciones /markets/trades (o /historical/trades)
  en las 6 h previas al inicio. Cada operación se guarda como compra del lado que tomó el «taker»: [min antes del inicio, lado, precio, contratos]
  lado 'y' = compra del SÍ (gana el equipo del mercado) a yes_price; 'n' = compra del NO a no_price.
Polymarket (gamma + data-api v2, solo operaciones taker): mercados «moneyline» de partidos NHL; [min, índice del resultado comprado, precio, acciones].
Hora de inicio: calendario de la NHL API (nhl_calendario.csv.gz de descarga_nhl.py); la Kalshi se casa por fecha + siglas del ticker.
Sin filtro de volumen (el volumen total incluye el directo y depende del resultado).
Uso: python3 descarga_mercados_nhl.py <nhl_calendario.csv.gz> <dir_salida>"""
import sys, os, json, gzip, time, re, urllib.request, urllib.parse, urllib.error
from datetime import datetime, timezone, timedelta
import pandas as pd

CAL, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
CAB = {'User-Agent': 'comite-investigacion/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
K = 'https://api.elections.kalshi.com/trade-api/v2'
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '150'))


def get(url, n=6):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (404, 400, 410):
                return None
            if e.code == 429: time.sleep(5 + 5 * i); continue
            print('HTTP', e.code, url[:160], flush=True)
        except Exception as e:
            print('error', type(e).__name__, url[:160], flush=True)
        time.sleep(2 * 2 ** i)
    return None


def ts(s):
    try: return datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp()
    except Exception: return None


cal = pd.read_csv(CAL)
cal = cal[cal.inicio_utc.notna()].copy()
cal['t0'] = cal.inicio_utc.map(ts)
cal['fecha'] = pd.to_datetime(cal.fecha).dt.date
ALIAS = {'LAK': ['LAK', 'LA'], 'NJD': ['NJD', 'NJ'], 'SJS': ['SJS', 'SJ'], 'TBL': ['TBL', 'TB'], 'UTA': ['UTA', 'UTAH', 'UT'],
         'VGK': ['VGK', 'VEG', 'LV'], 'WSH': ['WSH', 'WAS'], 'MTL': ['MTL', 'MON'], 'CBJ': ['CBJ', 'CLB'], 'NSH': ['NSH', 'NAS'],
         'WPG': ['WPG', 'WIN'], 'CGY': ['CGY', 'CAL'], 'ANA': ['ANA'], 'ARI': ['ARI', 'ARZ']}
al = lambda a: ALIAS.get(a, [a])


def casar(fecha_txt, siglas):
    """fecha AAMMMDD del ticker + cadena de siglas → fila del calendario."""
    try: f = datetime.strptime(fecha_txt, '%y%b%d').date()
    except Exception: return None
    for df in (0, -1, 1):
        dd = f + timedelta(days=df)
        for _, g in cal[cal.fecha == dd].iterrows():
            for a in al(g.fuera):
                for h in al(g.casa):
                    if siglas in (a + h, h + a): return g
    return None


# ------------------------------------------------------------------ Kalshi
def paginar(path, params, clave):
    cursor = None
    for _ in range(500):
        p = dict(params)
        if cursor: p['cursor'] = cursor
        js = get(K + path + '?' + urllib.parse.urlencode(p))
        if not js: return
        for x in js.get(clave) or []: yield x
        cursor = js.get('cursor')
        if not cursor: return


mercados = {}
for serie in ('KXNHLGAME',):
    for path, extra in (('/markets', {'status': 'settled'}), ('/historical/markets', {})):
        n0 = len(mercados)
        for m in paginar(path, dict(series_ticker=serie, limit=1000, **extra), 'markets'):
            mercados[m['ticker']] = m
        print('kalshi', serie, path, len(mercados) - n0, 'mercados', flush=True)
print('kalshi mercados', len(mercados), flush=True)


def precio(x, c):
    v = x.get(c + '_dollars')
    if v is not None:
        try: return float(v)
        except Exception: pass
    v = x.get(c)
    try: return float(v) / 100 if v is not None and float(v) > 1 else float(v)
    except Exception: return None


kal = []
for i, (tk, m) in enumerate(sorted(mercados.items())):
    if time.time() > LIMITE: print('tiempo agotado kalshi', flush=True); break
    ev = m.get('event_ticker') or ''
    mm = re.match(r'KXNHLGAME-(\d{2}[A-Z]{3}\d{2})([A-Z]+)$', ev)
    g = casar(mm.group(1), mm.group(2)) if mm else None
    reg = dict(ticker=tk, evento=ev, titulo=m.get('title'), equipo=m.get('yes_sub_title'), resultado=m.get('result'),
               cierre=m.get('close_time'), exp=m.get('expected_expiration_time'))
    if g is None: reg['sin_casar'] = True; kal.append(reg); continue
    t0 = g.t0
    reg.update(gameId=int(g.gameId), inicio=t0, casa=g.casa, fuera=g.fuera)
    sufijo = tk.rsplit('-', 1)[-1]
    reg['lado_equipo'] = 'casa' if sufijo in al(g.casa) else 'fuera' if sufijo in al(g.fuera) else None
    ops = []
    for path in ('/markets/trades', '/historical/trades'):
        for x in paginar(path, dict(ticker=tk, limit=1000, min_ts=int(t0 - 6 * 3600), max_ts=int(t0)), 'trades'):
            t = ts(x.get('created_time'))
            if t is None or t > t0: continue
            side = str(x.get('taker_side') or '').lower()
            p = precio(x, 'yes_price') if side == 'yes' else precio(x, 'no_price')
            c = x.get('count_fp') or x.get('count')
            try: c = float(c)
            except Exception: c = None
            if p is None or side not in ('yes', 'no'): continue
            ops.append([round((t0 - t) / 60, 1), side[0], round(p, 4), c])
        if ops: break
    reg['ops'] = sorted(ops)
    kal.append(reg)
    if i % 200 == 0: print('kalshi', i, '/', len(mercados), 'ops', len(ops), flush=True)
with gzip.open(os.path.join(OUT, 'kalshi_nhl.jsonl.gz'), 'wt') as f:
    for r in kal: f.write(json.dumps(r) + '\n')
print('kalshi guardados', len(kal), 'casados', sum(1 for r in kal if 'gameId' in r), 'con ops', sum(1 for r in kal if r.get('ops')), flush=True)

# ------------------------------------------------------------------ Polymarket
G, D = 'https://gamma-api.polymarket.com', os.environ.get('POLY_DATA', 'https://data-api.polymarket.com/v2')
arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])
series = []
for sp in get(f'{G}/sports') or []:
    if str(sp.get('sport', '')).lower() == 'nhl':
        series += [s.strip() for s in str(sp.get('series') or '').split(',') if s.strip()]
print('polymarket series nhl', series, flush=True)
evs, ids = [], set()
for s in series:
    cursor = None
    for _ in range(300):
        url = f'{G}/events/keyset?series_id={s}&closed=true&limit=100&order=startDate&ascending=false'
        if cursor: url += '&after_cursor=' + urllib.parse.quote(str(cursor))
        js = get(url)
        lote = (js or {}).get('events') if isinstance(js, dict) else None
        if not lote: break
        for e in lote:
            if e.get('id') not in ids: ids.add(e.get('id')); evs.append(e)
        cursor = js.get('next_cursor')
        if not cursor: break
print('polymarket eventos', len(evs), flush=True)
poly = []
for i, e in enumerate(evs):
    if time.time() > LIMITE + 3600: print('tiempo agotado poly', flush=True); break
    for m in e.get('markets') or []:
        tipo = (m.get('sportsMarketType') or '').lower()
        if tipo and tipo != 'moneyline': continue
        out = arr(m.get('outcomes'))
        if len(out) != 2 or any(o.lower() in ('yes', 'no', 'over', 'under') for o in out): continue
        t0 = ts(m.get('gameStartTime')) or ts(e.get('startTime'))
        if not t0 or t0 < ts('2024-09-01T00:00:00Z'): continue
        tok = [str(t) for t in arr(m.get('clobTokenIds'))]
        ops, url = [], f"{D}/trades?condition={m.get('conditionId')}&limit=1000"
        for _ in range(80):
            js = get(url)
            if not isinstance(js, dict): break
            dat = js.get('data') or []
            for x in dat:
                try:
                    t = int(x['timestamp'])
                    if not (t0 - 6 * 3600 <= t <= t0): continue
                    oi = tok.index(str(x['token_id'])) if str(x.get('token_id')) in tok else int(x.get('outcome_index'))
                    p, sz = float(x['price']), float(x.get('size') or 0)
                    if str(x.get('side')).upper() == 'BUY': ops.append([round((t0 - t) / 60, 1), oi, round(p, 4), round(sz, 1)])
                    else: ops.append([round((t0 - t) / 60, 1), 1 - oi, round(1 - p, 4), round(sz, 1)])
                except Exception: continue
            cur = (js.get('pagination') or {}).get('next_cursor')
            if not dat or not cur: break
            if min(int(x['timestamp']) for x in dat) < t0 - 6 * 3600: break
            url = f"{D}/trades?condition={m.get('conditionId')}&limit=1000&cursor={urllib.parse.quote(str(cur))}"
        poly.append(dict(evento=e.get('id'), titulo=e.get('title'), pregunta=m.get('question'), resultados=out,
                         final=arr(m.get('outcomePrices')), inicio=t0, ops=sorted(ops)))
    if i % 200 == 0: print('poly', i, '/', len(evs), flush=True)
with gzip.open(os.path.join(OUT, 'poly_nhl.jsonl.gz'), 'wt') as f:
    for r in poly: f.write(json.dumps(r) + '\n')
print('poly guardados', len(poly), 'con ops', sum(1 for r in poly if r['ops']), flush=True)
