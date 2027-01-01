"""Polymarket: partidos cerrados de cricket (todas las series de cricket) y de fútbol americano-latino (Liga MX, Brasileirão, Argentina,
MLS, Bolivia, Ecuador, Colombia, Perú, Chile, Libertadores, Sudamericana, eliminatorias CONMEBOL) con la serie de precios de cada
mercado principal (ganador, empate, totales, hándicap) de −24 h a +3 h del inicio (prices-history, fidelity 5).
Consulta: /events/keyset con Accept-Encoding: gzip (ver RESULTADOS.md, sección Polymarket).
Uso: python3 -I poly_fisico.py <salida.jsonl.gz>"""
import sys, os, json, gzip, time, urllib.request, urllib.error, urllib.parse, concurrent.futures as cf
from datetime import datetime
API, CLOB = 'https://gamma-api.polymarket.com', 'https://clob.polymarket.com'
OUT = sys.argv[1]; T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '150'))
CAB = {'User-Agent': 'research-client/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
FUTBOL = ['mex', 'bra', 'arg', 'mls', 'bol1', 'ecu1', 'col1', 'per1', 'chi1', 'lib', 'sud', 'con', 'ven1', 'par1', 'uru1']
TIPOS = {'moneyline', 'child_moneyline', 'draw', 'totals', 'spreads', ''}


def get(url, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504): time.sleep(2 * 2 ** i); continue
            return None
        except Exception:
            time.sleep(2 * 2 ** i)
    return None


arr = lambda x: x if isinstance(x, list) else (json.loads(x) if isinstance(x, str) and x.startswith('[') else [])
def ts(s):
    try: return datetime.fromisoformat(str(s).replace('Z', '+00:00').replace(' ', 'T')).timestamp()
    except Exception: return None


sports = get(f'{API}/sports') or []
SER = {}
for sp in sports:
    nom, tags = str(sp.get('sport', '')), ',' + str(sp.get('tags', '')) + ','
    if ',517,' in tags or nom.startswith('cr') or nom == 'ipl': dep = 'cricket'
    elif nom in FUTBOL: dep = nom
    else: continue
    for s in str(sp.get('series') or '').split(','):
        if s.strip(): SER.setdefault(s.strip(), (dep, nom))
print('series:', len(SER), SER, flush=True)


def eventos(serie):
    cur, out = None, []
    for _ in range(500):
        u = f'{API}/events/keyset?series_id={serie}&closed=true&limit=100&order=startDate&ascending=false'
        if cur: u += '&after_cursor=' + urllib.parse.quote(str(cur))
        js = get(u)
        if not js: break
        evs = js.get('events') or js.get('data') or [] if isinstance(js, dict) else js
        cur = js.get('next_cursor') if isinstance(js, dict) else None
        out += evs
        if not evs or not cur: break
    return out


def mercados(ev):
    ms = []
    for m in ev.get('markets') or []:
        out, pr, tok = arr(m.get('outcomes')), arr(m.get('outcomePrices')), arr(m.get('clobTokenIds'))
        if len(out) != 2 or len(tok) != 2 or len(pr) != 2 or (m.get('sportsMarketType') or '') not in TIPOS: continue
        try: g = [float(x) for x in pr]
        except Exception: continue
        if max(g) < 0.99: continue
        vol = float(m.get('volumeNum') or m.get('volume') or 0)
        if vol < 1000: continue
        ms.append(dict(id=m.get('id'), tipo=m.get('sportsMarketType') or '', pregunta=m.get('question'), lados=out, final=g, tok=tok[0], linea=m.get('line'),
                       inicio=ts(m.get('gameStartTime')), volumen=vol, grupo=m.get('groupItemTitle'), fee=bool(m.get('feesEnabled'))))
    return ms


EV, vistos = [], set()
with cf.ThreadPoolExecutor(6) as ex:
    for serie, evs in zip(SER, ex.map(eventos, list(SER))):
        n = 0
        for ev in evs:
            if ev.get('id') in vistos: continue
            ms = mercados(ev)
            if not ms: continue
            ini = min([m['inicio'] for m in ms if m['inicio']] or [ts(ev.get('startTime') or ev.get('startDate')) or 0])
            if not ini: continue
            vistos.add(ev.get('id')); n += 1
            EV.append(dict(deporte=SER[serie][0], liga=SER[serie][1], id=ev.get('id'), titulo=ev.get('title'), slug=ev.get('slug'), inicio=ini, mercados=ms))
        print(SER[serie], serie, 'eventos', n, flush=True)
print('eventos:', len(EV), flush=True)


def precios(e):
    if time.time() > LIMITE: return None
    ini = int(e['inicio'])
    for m in e['mercados']:
        h = get(f"{CLOB}/prices-history?market={m['tok']}&startTs={ini - 86400}&endTs={ini + 3 * 3600}&fidelity=5", n=4)
        m['serie'] = [[round((int(x['t']) - ini) / 60), round(float(x['p']), 4)] for x in sorted((h or {}).get('history', []), key=lambda x: x['t'])]
    e['mercados'] = [m for m in e['mercados'] if m['serie']]
    return json.dumps(e, separators=(',', ':')) if e['mercados'] else None


n = 0
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(16) as ex:
    for linea in ex.map(precios, EV):
        if linea: o.write(linea + '\n'); n += 1
print('con precio:', n, 'de', len(EV), '· min', round((time.time() - T0) / 60), flush=True)
