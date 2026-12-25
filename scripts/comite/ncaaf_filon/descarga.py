"""Fútbol americano universitario (FBS y FCS), ESPN pública: cuerpo arbitral, sede, césped, público, estadísticas, cuotas.
También el tiempo de la hora del partido. Se ejecuta en GitHub Actions; el contenedor no llega a estas fuentes.
Uso: descarga.py espn <temporada> <salida.jsonl.gz> | descarga.py sondeo | descarga.py tiempo <temporada> <espn.jsonl.gz> <salida.json.gz>"""
import gzip, json, sys, time, datetime as dt, urllib.request, urllib.parse, urllib.error
from concurrent.futures import ThreadPoolExecutor
BASE = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football'
CORE = 'https://sports.core.api.espn.com/v2/sports/football/leagues/college-football'


def get(u, n=4):
    err = None
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'betpro-comite/1.0'}), timeout=60) as r: return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (400, 404): return None
            if e.code in (403, 429): print('LÍMITE', e.code, u[:110], flush=True); sys.exit(3)   # no se insiste
            err = e
        except Exception as e: err = e
        time.sleep(2 * (i + 1))
    print('FALLO', u[:130], err, flush=True); return None


def limpia(x):
    if isinstance(x, dict): return {k: limpia(v) for k, v in x.items() if not k.startswith('$') and k not in ('links', 'link', 'propBets', 'logos', 'team', 'displayValue', 'alternateDisplayValue', 'fraction', 'header', 'logo')}
    return [limpia(v) for v in x] if isinstance(x, list) else x


def ids(y):
    d, fin, D = dt.date(y, 8, 20), min(dt.date(y + 1, 1, 25), dt.date.today()), []
    while d <= fin: D.append(d); d += dt.timedelta(days=1)
    def dia(a):
        d, g = a; out = []
        for e in (get(f'{BASE}/scoreboard?dates={d:%Y%m%d}&limit=400&groups={g}') or {}).get('events', []):
            if ((e.get('status') or {}).get('type') or {}).get('completed'): out.append((e['id'], (e.get('week') or {}).get('number'), (e['competitions'][0].get('notes') or [{}])[0].get('headline')))
        return out
    with ThreadPoolExecutor(6) as ex: L = [x for l in ex.map(dia, [(d, g) for d in D for g in (80, 81)]) for x in l]
    return list({x[0]: x for x in L}.values())


def resumen(a, y):
    eid, sem, nota = a; j = get(f'{BASE}/summary?event={eid}')
    if not j: return None
    h = j.get('header', {}); c = (h.get('competitions') or [{}])[0]; gi = j.get('gameInfo', {}) or {}; v = gi.get('venue', {}) or {}; ad = v.get('address') or {}
    eq = {t.get('homeAway'): dict(id=(t.get('team') or {}).get('id'), nom=(t['team']).get('displayName'), abr=t['team'].get('abbreviation'), conf=((t['team'].get('groups') or {}).get('id')),
                                  pts=t.get('score'), lin=[p.get('displayValue') for p in t.get('linescores', [])], rank=t.get('rank')) for t in c.get('competitors', []) if t.get('team')}
    lado = {e['id']: k for k, e in eq.items()}
    box = {lado.get((t.get('team') or {}).get('id'), '?'): {s.get('name'): s.get('displayValue') for s in t.get('statistics', [])} for t in (j.get('boxscore', {}) or {}).get('teams', [])}
    dr = (j.get('drives') or {}).get('previous') or []
    core = None
    if y >= 2020:
        o = get(f'{CORE}/events/{eid}/competitions/{eid}/odds'); core = [limpia(i) for i in (o or {}).get('items', [])]
    return dict(id=eid, sem=sem, nota=nota, fecha=c.get('date'), tipo=(h.get('season') or {}).get('type'), neutral=c.get('neutralSite'), conf=c.get('conferenceCompetition'),
                sede=dict(id=v.get('id'), nom=v.get('fullName'), ciudad=ad.get('city'), estado=ad.get('state'), pais=ad.get('country'), cesped=v.get('grass'), cubierto=v.get('indoor')), publico=gi.get('attendance'), clima=gi.get('weather'),
                ofic=[dict(n=o.get('displayName') or o.get('fullName'), pos=(o.get('position') or {}).get('name') or (o.get('position') or {}).get('displayName')) for o in gi.get('officials', []) or []],
                eq=eq, box=box, ndr=len(dr), npl=sum(d.get('offensivePlays') or 0 for d in dr), pc=[limpia(p) for p in j.get('pickcenter', []) or []], core=core)


def espn(y, out):
    I = ids(y); print(y, 'partidos', len(I), flush=True); n = o = 0
    with gzip.open(out, 'wt') as f, ThreadPoolExecutor(8) as ex:
        for r in ex.map(lambda a: resumen(a, y), I):
            if r: n += 1; o += bool(r['ofic']); f.write(json.dumps(r, separators=(',', ':'), ensure_ascii=False) + '\n')
    print(y, 'escritos', n, 'con árbitros', o, flush=True)


def sondeo():
    for y in (2007, 2011, 2015, 2019, 2022, 2025, 2026):
        d = dt.date(y, 10, 1); d += dt.timedelta(days=(5 - d.weekday()) % 7)
        L = (get(f'{BASE}/scoreboard?dates={d:%Y%m%d}&limit=400&groups=80') or {}).get('events', [])
        print(y, d, 'partidos', len(L), flush=True)
        for e in L[::max(1, len(L) // 5)][:5]:
            r = resumen((e['id'], None, None), y)
            if not r: print('  sin resumen', e['id']); continue
            print('  ', e['id'], r['sede'], 'ofic', len(r['ofic']), r['ofic'][:2], 'pc', len(r['pc']), 'core', len(r['core'] or []), 'jug', r['npl'], str(r['box'].get('home', {}))[:160], flush=True)
            o = get(f'{CORE}/events/{e["id"]}/competitions/{e["id"]}/officials'); print('     core/officials', str((o or {}).get('items'))[:260], flush=True)


if __name__ == '__main__':
    m = sys.argv[1]
    if m == 'sondeo': sondeo()
    elif m == 'espn': espn(int(sys.argv[2]), sys.argv[3])
