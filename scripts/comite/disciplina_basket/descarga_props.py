"""ESPN (API pública): cuotas de jugador (propBets) y líneas de partido de baloncesto, con apertura y última guardada.
Uso: descarga_props.py <nba|wnba|mens-college-basketball> <desde AAAAMMDD> <hasta AAAAMMDD> <salida.jsonl.gz>
Una línea por partido: {e,t,n,tipo,est,eq:[[lado,id,abr,pts]],odds:[[casa_id,casa,{...}]],props:{casa:[[tipo,jugador|e<equipo>,cuota_ap,linea_ap,lado,cuota_ult,linea_ult,hora]]}}. Solo lectura."""
import sys, json, gzip, time, threading, collections, urllib.request, urllib.error
from datetime import datetime, timedelta
from concurrent.futures import ThreadPoolExecutor
L, D0, D1, OUT = sys.argv[1:5]
C = f'https://sports.core.api.espn.com/v2/sports/basketball/leagues/{L}'; S = f'https://site.api.espn.com/apis/site/v2/sports/basketball/{L}'
lock, prox, ST, T0 = threading.Lock(), [0.0], collections.Counter(), time.time()


def get(u, n=5):
    for i in range(n):
        with lock: a = time.time(); w = max(0, prox[0] - a); prox[0] = max(a, prox[0]) + 1 / 12
        time.sleep(w)
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'comite-investigacion/1.0', 'Accept-Encoding': 'gzip'}), timeout=60); b = r.read(); ST['ok'] += 1
            return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            ST[e.code] += 1
            if e.code in (400, 404): return None
            if e.code in (403, 429): time.sleep(20 * (i + 1))
        except Exception: ST['exc'] += 1
        time.sleep(1.5 ** i)


idd = lambda o: ((o or {}).get('$ref') or '').split('?')[0].rsplit('/', 1)[-1]


def num(x):
    try: return float(x)
    except Exception: return x if x not in ('', None) else None


def fila(i):
    x = i.get('odds') or {}; dec, tot = x.get('decimal') or {}, x.get('total') or {}; op, cu = i.get('open') or {}, i.get('current') or {}
    l = 'o' if 'over' in op or 'over' in cu else 'u' if 'under' in op or 'under' in cu else ''; l2 = {'o': 'over', 'u': 'under'}.get(l)
    pr = lambda k, s: num(dec[k]) if dec.get(k) not in (None, '') else (s.get(l2) or {}).get('value') if l2 else None
    li = lambda k, s: num(tot[k]) if tot.get(k) not in (None, '') else (s.get('target') or {}).get('value')
    q = idd(i['athlete']) if i.get('athlete') else 'e' + idd(i['team']) if i.get('team') else ''
    return [((i.get('type') or {}).get('name') or '').replace(' (incl. overtime)', ''), q, pr('open', op), li('open', op), l, pr('value', cu), li('value', cu), i.get('lastUpdated')]


def partido(ev):
    if time.time() - T0 > 9000: return None
    e = ev['id']; c = ev['competitions'][0]
    r = dict(e=e, t=ev.get('date'), n=ev.get('shortName'), tipo=(ev.get('season') or {}).get('type'), est=((ev.get('status') or {}).get('type') or {}).get('name'),
             eq=[[k['homeAway'], k['team']['id'], k['team'].get('abbreviation'), k.get('score')] for k in c['competitors']], odds=[], props={})
    for o in (get(f'{C}/events/{e}/competitions/{e}/odds?limit=50') or {}).get('items') or []:
        p = o.get('provider') or {}
        if 'live' in (p.get('name') or '').lower(): continue
        q = {k: v for k, v in o.items() if k not in ('links', 'propBets', '$ref', 'provider')}
        for l in ('homeTeamOdds', 'awayTeamOdds'):
            if isinstance(q.get(l), dict): q[l].pop('team', None)
        r['odds'].append([p.get('id'), p.get('name'), q]); ref = (o.get('propBets') or {}).get('$ref')
        if not ref: continue
        ref = ref.replace('http://', 'https://'); F, g = [], 1
        while True:
            d = get(ref + ('&' if '?' in ref else '?') + f'limit=1000&page={g}') or {}
            for i in d.get('items') or []:
                f = fila(i)
                if f[2] is None and f[5] is None and f[3] is None and f[6] is None: ST['vacia'] += 1; continue
                F.append(f)
            if g >= (d.get('pageCount') or 1): break
            g += 1
        if F: r['props'][str(p.get('id'))] = F
    return r


d, fin, evs = datetime.strptime(D0, '%Y%m%d'), datetime.strptime(D1, '%Y%m%d'), {}
while d <= fin:
    for ev in (get(f'{S}/scoreboard?dates={d:%Y%m%d}&limit=400' + ('&groups=50' if 'college' in L else '')) or {}).get('events') or []:
        if ((ev.get('status') or {}).get('type') or {}).get('completed'): evs[ev['id']] = ev
    d += timedelta(1)
print(L, D0, D1, 'partidos', len(evs), dict(ST), flush=True); np_, tipos = 0, collections.Counter()
with gzip.open(OUT, 'wt') as o, ThreadPoolExecutor(12) as ex:
    for k, r in enumerate(ex.map(partido, evs.values())):
        if r:
            o.write(json.dumps(r, separators=(',', ':')) + '\n'); np_ += bool(r['props'])
            for h, v in r['props'].items(): tipos.update((h, x[0], x[5] is not None) for x in v)
        if k % 250 == 0: print(k, (r or {}).get('t'), 'con props', np_, dict(ST), round((time.time() - T0) / 60, 1), 'min', flush=True)
print('FIN', len(evs), 'con props', np_, dict(ST)); print(tipos.most_common(60))
