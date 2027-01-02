"""Descarga ESPN (API pública, sin registro) de una temporada NBA o NCAAB: partidos, oficiales (trío arbitral),
marcador por periodos, sede, estadísticas de equipo (tiros libres, faltas) y pickcenter (línea de la casa de ESPN).
Uso: python3 descarga_espn.py nba|ncaab|ncaaw|wnba <año_inicio> <salida.jsonl.gz> [dias_max]
Se ejecuta en GitHub Actions (red abierta); el contenedor de la sesión no llega a ESPN."""
import gzip, json, os, sys, time, datetime as dt, urllib.request
from concurrent.futures import ThreadPoolExecutor

LIGA, Y0, OUT = sys.argv[1], int(sys.argv[2]), sys.argv[3]
DMAX = int(sys.argv[4]) if len(sys.argv) > 4 else 10 ** 6
SP = {'nba': 'nba', 'ncaab': 'mens-college-basketball', 'ncaaw': 'womens-college-basketball', 'wnba': 'wnba'}[LIGA]
BASE = f'https://site.api.espn.com/apis/site/v2/sports/basketball/{SP}'
CORE = f'https://sports.core.api.espn.com/v2/sports/basketball/leagues/{SP}'
CON_CORE = Y0 >= 2017   # las cuotas históricas del API «core» solo existen en temporadas recientes


def limpia(x):
    if isinstance(x, dict):
        return {k: limpia(v) for k, v in x.items() if not k.startswith('$') and k not in (
            'links', 'link', 'propBets', 'logos', 'team', 'displayValue', 'alternateDisplayValue', 'fraction', 'decimal')}
    if isinstance(x, list):
        return [limpia(v) for v in x]
    return x
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) research-script'}


def get(url, tries=5):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                return json.loads(r.read())
        except Exception as e:
            err = e
            time.sleep(1.5 * (i + 1))
    print('FALLO', url, err, flush=True)
    return None


def dias():
    if LIGA == 'nba':
        a, b = dt.date(Y0, 9, 25), dt.date(Y0 + 1, 6, 25)
        if Y0 == 2019: b = dt.date(2020, 10, 15)    # burbuja
        if Y0 == 2020: a, b = dt.date(2020, 12, 1), dt.date(2021, 7, 25)
    elif LIGA == 'wnba':
        a, b = dt.date(Y0, 5, 1), dt.date(Y0, 11, 1)
    else:
        a, b = dt.date(Y0, 11, 1), dt.date(Y0 + 1, 4, 10)
        if Y0 == 2020: a = dt.date(2020, 11, 20)
    if os.environ.get('DESDE'): a = max(a, dt.date.fromisoformat(os.environ['DESDE']))   # solo los partidos nuevos
    hoy = dt.date.today()
    d, out = a, []
    while d <= min(b, hoy) and len(out) < DMAX:
        out.append(d); d += dt.timedelta(days=1)
    return out


def ids_del_dia(d):
    q = f'{BASE}/scoreboard?dates={d:%Y%m%d}&limit=500' + ('&groups=50' if LIGA in ('ncaab', 'ncaaw') else '')
    j = get(q)
    if not j: return []
    out = []
    for e in j.get('events', []):
        c = (e.get('competitions') or [{}])[0]
        st = ((e.get('status') or {}).get('type') or {})
        if not st.get('completed'): continue
        out.append((e['id'], c.get('odds')))
    return out


def stats_equipo(t):
    return {s.get('name') or s.get('label'): s.get('displayValue') for s in t.get('statistics', [])}


def resumen(arg):
    eid, odds_sb = arg
    j = get(f'{BASE}/summary?event={eid}')
    if not j: return None
    h = j.get('header', {}); c = (h.get('competitions') or [{}])[0]
    eq = {}
    for t in c.get('competitors', []):
        tm = t.get('team', {})
        eq[t.get('homeAway')] = dict(id=tm.get('id'), abr=tm.get('abbreviation'), nom=tm.get('displayName'), loc=tm.get('location'),
                                     pts=t.get('score'), lin=[p.get('displayValue') for p in t.get('linescores', [])], gana=t.get('winner'))
    gi = j.get('gameInfo', {}); v = gi.get('venue', {}) or {}
    box = {}
    for t in (j.get('boxscore', {}) or {}).get('teams', []):
        box[t.get('homeAway') or t.get('team', {}).get('id')] = stats_equipo(t)
    pc = []
    for p in j.get('pickcenter', []) or []:
        p = {k: v2 for k, v2 in p.items() if k not in ('links', 'link', 'header')}
        pc.append(p)
    core = None
    if CON_CORE:
        o = get(f'{CORE}/events/{eid}/competitions/{eid}/odds', tries=2)
        if o: core = [limpia(i) for i in o.get('items', [])]
    return dict(core=core, id=eid, fecha=c.get('date'), tipo=(h.get('season') or {}).get('type'), temp=(h.get('season') or {}).get('year'),
                neutral=c.get('neutralSite'), conf=c.get('conferenceCompetition'),
                sede=dict(nom=v.get('fullName'), ciudad=(v.get('address') or {}).get('city'), estado=(v.get('address') or {}).get('state'),
                          id=v.get('id')), publico=gi.get('attendance'),
                ofic=[dict(n=o.get('displayName') or o.get('fullName'), pos=(o.get('position') or {}).get('displayName'), ord=o.get('order'))
                      for o in gi.get('officials', []) or []],
                eq=eq, box=box, pc=pc, odds_sb=odds_sb)


def main():
    D = dias(); t0 = time.time()
    with ThreadPoolExecutor(8) as ex:
        ids = [x for lst in ex.map(ids_del_dia, D) for x in lst]
    vistos, uniq = set(), []
    for x in ids:
        if x[0] not in vistos: vistos.add(x[0]); uniq.append(x)
    print(LIGA, Y0, 'días', len(D), 'partidos', len(uniq), f'{time.time()-t0:.0f}s', flush=True)
    n = 0
    with gzip.open(OUT, 'wt') as f, ThreadPoolExecutor(10) as ex:
        for r in ex.map(resumen, uniq):
            if r: f.write(json.dumps(r, separators=(',', ':')) + '\n'); n += 1
            if n % 1000 == 0 and r: print(n, f'{time.time()-t0:.0f}s', flush=True)
    print('escritos', n, 'de', len(uniq), f'{time.time()-t0:.0f}s', flush=True)


main()
