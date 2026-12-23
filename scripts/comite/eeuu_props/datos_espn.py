"""Descarga de la API pública de ESPN los props de jugador y mercados derivados (propBets) con su cuota de APERTURA y la última guardada,
las cuotas del partido y el acta (boxscore) de cada partido.
Uso: datos_espn.py <dir_salida> <liga> <desde AAAAMMDD> <hasta AAAAMMDD>
Salida: espn_<liga>_<desde>.jsonl.gz, una línea por partido:
 {e, t (inicio), cab (equipos, marcador por periodos), odds [compacto por casa], props {casa: [[tipo, jugador|e<equipo>|'', cuota_ap, linea_ap, lado, cuota_ult, linea_ult, ts]]}, box, info}
Trampa: 'value' puede ser posterior al inicio; la apertura no. Las casas «Live Odds» se descartan."""
import sys, json, gzip, time, threading, urllib.request, urllib.error
from datetime import datetime, timedelta
from concurrent.futures import ThreadPoolExecutor
OUT, LIGA, D0, D1 = sys.argv[1:5]
LINEAS = 'lineas' in sys.argv[5:]   # NFL desde dic-2025: ESPN guarda la línea pero no la cuota
DEP = {'mlb': 'baseball', 'nhl': 'hockey', 'nfl': 'football', 'college-football': 'football'}[LIGA]
C = f'https://sports.core.api.espn.com/v2/sports/{DEP}/leagues/{LIGA}'
S = f'https://site.api.espn.com/apis/site/v2/sports/{DEP}/{LIGA}'
lock, prox = threading.Lock(), [0.0]
RPS = 12.0
ST = {}


def get(u, n=5):
    for i in range(n):
        with lock:
            a = time.time(); w = max(0, prox[0] - a); prox[0] = max(a, prox[0]) + 1 / RPS
        time.sleep(w)
        try:
            r = urllib.request.Request(u, headers={'User-Agent': 'comite-investigacion/1.0', 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(r, timeout=60) as f:
                b = f.read()
                if f.headers.get('Content-Encoding') == 'gzip':
                    b = gzip.decompress(b)
                ST['ok'] = ST.get('ok', 0) + 1
                return json.loads(b)
        except urllib.error.HTTPError as e:
            ST[e.code] = ST.get(e.code, 0) + 1
            if e.code in (400, 404):
                return None
            if e.code in (403, 429):
                time.sleep(20 * (i + 1))
        except Exception:
            ST['exc'] = ST.get('exc', 0) + 1
        time.sleep(1.5 ** i)
    return None


def ident(o):
    r = (o or {}).get('$ref') or ''
    return r.split('?')[0].rsplit('/', 1)[-1]


def n(x):
    try:
        return float(x)
    except Exception:
        return x if x not in ('', None) else None


def partido(ev):
    e = ev['id']
    r = {'e': e, 't': ev.get('date'), 'n': ev.get('shortName'), 'temp': (ev.get('season') or {}).get('type')}
    c = ev['competitions'][0]
    r['est'] = ((c.get('status') or {}).get('type') or {}).get('name')
    r['per'] = (c.get('status') or {}).get('period')
    r['neutral'] = c.get('neutralSite')
    v = c.get('venue') or {}
    r['sede'] = [v.get('id'), v.get('fullName'), v.get('indoor')]
    r['cab'] = [[k['homeAway'], k['team']['id'], k['team'].get('abbreviation'), k.get('score'), [q.get('value') for q in k.get('linescores') or []],
                 [[p.get('athlete', {}).get('id') if isinstance(p.get('athlete'), dict) else p.get('playerId'), p.get('athlete', {}).get('displayName') if isinstance(p.get('athlete'), dict) else None] for p in k.get('probables') or []]]
                for k in c['competitors']]
    od = get(f'{C}/events/{e}/competitions/{e}/odds?limit=50') or {}
    r['odds'], r['props'] = [], {}
    for o in od.get('items') or []:
        p = o.get('provider') or {}
        if 'live' in (p.get('name') or '').lower() or p.get('id') in ('1001', '1002', '1003', '1004') and p.get('name') not in ('Bet365',):
            continue
        q = {k: v for k, v in o.items() if k not in ('links', 'propBets', '$ref', 'provider')}
        for lado in ('homeTeamOdds', 'awayTeamOdds'):
            if isinstance(q.get(lado), dict):
                q[lado].pop('team', None)
        r['odds'].append([p.get('id'), p.get('name'), q])
        ref = (o.get('propBets') or {}).get('$ref')
        if not ref:
            continue
        ref = ref.replace('http://', 'https://')
        fil, pg = [], 1
        while True:
            d = get(ref + ('&' if '?' in ref else '?') + f'limit=1000&page={pg}') or {}
            for i in d.get('items') or []:
                tn = (i.get('type') or {}).get('name') or ''
                if tn.endswith(' Prop'):
                    continue
                x = i.get('odds') or {}
                dec, tot = x.get('decimal') or {}, x.get('total') or {}
                op, cu = i.get('open') or {}, i.get('current') or {}
                lado = 'o' if 'over' in op or 'over' in cu else 'u' if 'under' in op or 'under' in cu else ''
                quien = ident(i['athlete']) if i.get('athlete') else ('e' + ident(i['team']) if i.get('team') else '')
                l2 = {'o': 'over', 'u': 'under'}.get(lado)
                def pr(d1, k, src):
                    if d1.get(k) not in (None, ''):
                        return n(d1.get(k))
                    return (src.get(l2) or {}).get('value') if l2 else None
                do, dv = pr(dec, 'open', op), pr(dec, 'value', cu)
                lo = n(tot.get('open')) if tot.get('open') not in (None, '') else (op.get('target') or {}).get('value')
                lv = n(tot.get('value')) if tot.get('value') not in (None, '') else (cu.get('target') or {}).get('value')
                if do is None and dv is None and not (LINEAS and tn.startswith(('Total ', 'Longest', '1st Half Total')) and lo is not None):
                    continue
                fil.append([tn.replace(' (incl. overtime)', ''), quien, do, lo, lado, dv, lv, i.get('lastUpdated')])
            if pg >= (d.get('pageCount') or 1):
                break
            pg += 1
        if fil:
            r['props'][p.get('id')] = fil
    s = get(f'{S}/summary?event={e}') or {}
    box = []
    for t in (s.get('boxscore') or {}).get('players') or []:
        for st in t.get('statistics') or []:
            cl = st.get('labels') or st.get('names') or st.get('keys')
            for a in st.get('athletes') or []:
                at = a.get('athlete') or {}
                box.append([t['team']['id'], st.get('name') or st.get('type'), at.get('id'), at.get('displayName'), (at.get('position') or a.get('position') or {}).get('abbreviation'),
                            a.get('starter'), a.get('batOrder'), a.get('stats'), a.get('didNotPlay')])
            box.append(['#', st.get('name') or st.get('type'), cl])
    r['box'] = box
    gi = s.get('gameInfo') or {}
    r['info'] = {'tiempo': gi.get('weather'), 'arb': [[o.get('displayName'), (o.get('position') or {}).get('name')] for o in gi.get('officials') or []]}
    r['les'] = [[(t.get('team') or {}).get('id'), [[(i.get('athlete') or {}).get('id'), i.get('status'), (i.get('details') or {}).get('type')] for i in t.get('injuries') or []]] for t in s.get('injuries') or []]
    r['lid'] = [[(l.get('team') or {}).get('id'), [[k.get('name'), [[(x.get('athlete') or {}).get('id'), x.get('displayValue')] for x in (k.get('leaders') or [])[:1]]] for k in l.get('leaders') or []]] for l in s.get('leaders') or []]
    return r


d, fin = datetime.strptime(D0, '%Y%m%d'), datetime.strptime(D1, '%Y%m%d')
evs, vis = [], set()
grupo = '&groups=80' if LIGA == 'college-football' else ''
while d <= fin:
    j = get(f'{S}/scoreboard?dates={d:%Y%m%d}&limit=400{grupo}') or {}
    for ev in j.get('events') or []:
        if ev['id'] not in vis and ((ev.get('status') or {}).get('type') or {}).get('completed'):
            vis.add(ev['id']); evs.append(ev)
    d += timedelta(days=1)
print(LIGA, D0, D1, 'partidos', len(evs), ST, flush=True)
T0 = time.time()
res = 0
with gzip.open(f'{OUT}/espn_{LIGA}_{D0}{"_lin" if LINEAS else ""}.jsonl.gz', 'wt') as o, ThreadPoolExecutor(12) as ex:
    def f(ev):
        try:
            return partido(ev)
        except Exception as x:
            ST['err'] = ST.get('err', 0) + 1
            if ST['err'] < 6:
                print('ERR', ev.get('id'), repr(x), flush=True)
    for i, r in enumerate(ex.map(f, evs)):
        if r:
            o.write(json.dumps(r, separators=(',', ':')) + '\n'); res += bool(r['props'])
        if i % 250 == 0:
            print(i, ev_t := (r or {}).get('t'), 'con props', res, ST, round((time.time() - T0) / 60, 1), 'min', flush=True)
print('FIN', len(evs), 'con props', res, ST)
