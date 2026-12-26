"""Fútbol americano universitario (FBS y FCS), ESPN pública: cuerpo arbitral, sede, césped, público, estadísticas, cuotas.
También el tiempo de la hora del partido. Se ejecuta en GitHub Actions; el contenedor no llega a estas fuentes.
Uso: descarga.py espn <temporada> <salida.jsonl.gz> | descarga.py sondeo | descarga.py tiempo <temporada> <espn.jsonl.gz> <salida.json.gz>"""
import gzip, json, sys, time, datetime as dt, urllib.request, urllib.parse, urllib.error
from concurrent.futures import ThreadPoolExecutor
BASE = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football'
CORE = 'https://sports.core.api.espn.com/v2/sports/football/leagues/college-football'


def get(u, n=4, seg=60):
    err = None
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'betpro-comite/1.0'}), timeout=seg) as r: return json.loads(r.read())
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


EST = dict(AL='Alabama',AK='Alaska',AZ='Arizona',AR='Arkansas',CA='California',CO='Colorado',CT='Connecticut',DE='Delaware',FL='Florida',GA='Georgia',HI='Hawaii',ID='Idaho',IL='Illinois',IN='Indiana',IA='Iowa',KS='Kansas',KY='Kentucky',LA='Louisiana',ME='Maine',MD='Maryland',MA='Massachusetts',MI='Michigan',MN='Minnesota',MS='Mississippi',MO='Missouri',MT='Montana',NE='Nebraska',NV='Nevada',NH='New Hampshire',NJ='New Jersey',NM='New Mexico',NY='New York',NC='North Carolina',ND='North Dakota',OH='Ohio',OK='Oklahoma',OR='Oregon',PA='Pennsylvania',RI='Rhode Island',SC='South Carolina',SD='South Dakota',TN='Tennessee',TX='Texas',UT='Utah',VT='Vermont',VA='Virginia',WA='Washington',WV='West Virginia',WI='Wisconsin',WY='Wyoming',DC='District of Columbia')


def lee(f): return [json.loads(l) for l in gzip.open(f, 'rt')]


def sedes(fs, out):
    """coordenadas, altitud, huso y si es cubierto, de cada estadio (sin adivinar: estado o país tienen que coincidir)"""
    V = {}
    for f in sorted(fs):
        for g in lee(f):
            if g['sede'].get('id') and (g.get('core') or g['sede'].get('estado') in EST): V[g['sede']['id']] = g['sede']
    print('sedes por mirar', len(V), flush=True); t0 = time.time()
    def una(i):
        v = V[i]; c = get(f'{CORE}/venues/{i}', 2, 15); v['cubierto'] = (c or {}).get('indoor'); v['aforo'] = (c or {}).get('capacity')
    with ThreadPoolExecutor(8) as ex: list(ex.map(una, V))
    print('ESPN', round(time.time() - t0), 's', flush=True); C = {}
    for i, v in V.items():
        if not v.get('ciudad'): continue
        q = v['ciudad'].replace('St. ', 'Saint ')
        if q not in C: C[q] = (get('https://geocoding-api.open-meteo.com/v1/search?count=20&name=' + urllib.parse.quote(q), 2, 15) or {}).get('results') or []; time.sleep(.1)
        r = C[q]
        if v.get('estado') in EST: r = [x for x in r if x.get('country_code') == 'US' and x.get('admin1') == EST[v['estado']]]
        if r: v.update(lat=r[0]['latitude'], lon=r[0]['longitude'], alt=r[0].get('elevation'), tz=r[0].get('timezone'), geo=f"{r[0]['name']}, {r[0].get('admin1')}, {r[0].get('country_code')}")
    print('mapas', round(time.time() - t0), 's', flush=True)
    print('sedes', len(V), 'con coordenadas', sum('lat' in v for v in V.values()), 'cubiertas', sum(v['cubierto'] is True for v in V.values()), flush=True)
    json.dump(V, open(out, 'w'), ensure_ascii=False)


def tiempo(y, fe, fs, fl, out):
    """NASA POWER por estadio y temporada (medido, 2006-2026) y ráfagas de Open-Meteo por partido (archivo 2015-21; previsión 2026)"""
    import csv
    V = json.load(open(fs)); L = set()
    for r in csv.DictReader(gzip.open(fl, 'rt')):
        if r['market_type'] == 'total':
            try: L.add(str(int(float(r['game_id']))))
            except ValueError: pass
    P = [g for g in lee(fe) if (g['id'] in L or (y >= 2026 and g.get('core'))) and V.get(g['sede'].get('id'), {}).get('lat') is not None and V[g['sede']['id']].get('cubierto') is not True]
    G = {}; W = {}
    for g in P: v = V[g['sede']['id']]; G.setdefault((round(v['lat'], 2), round(v['lon'], 2)), []).append(g)
    print(y, 'partidos', len(P), 'puntos', len(G), flush=True)
    for (la, lo), gs in G.items():
        f = sorted(g['fecha'][:10].replace('-', '') for g in gs); a = min(f); b = min((dt.datetime.strptime(max(f), '%Y%m%d') + dt.timedelta(days=1)).strftime('%Y%m%d'), dt.date.today().strftime('%Y%m%d'))
        d = get(f'https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=WS10M,T2M,T2MDEW,RH2M,PRECTOTCORR,PS&community=RE&latitude={la}&longitude={lo}&start={a}&end={b}&format=JSON&time-standard=UTC')
        pa = ((d or {}).get('properties') or {}).get('parameter') or {}
        for g in gs:
            t = g['fecha'][:13].replace('-', '').replace('T', ''); h1 = (dt.datetime.strptime(t, '%Y%m%d%H') + dt.timedelta(hours=1)).strftime('%Y%m%d%H')
            W[g['id']] = {k: [None if (pa.get(k) or {}).get(h) in (None, -999, -999.0) else pa[k][h] for h in (t, h1)] for k in pa}
        time.sleep(.5)
    if 2015 <= y <= 2021 or y >= 2026:
        for g in P:
            v = V[g['sede']['id']]; d1 = g['fecha'][:10]; h = 'archive-api.open-meteo.com/v1/archive' if y <= 2021 else 'historical-forecast-api.open-meteo.com/v1/forecast'
            d = (get(f"https://{h}?latitude={v['lat']}&longitude={v['lon']}&start_date={d1}&end_date={d1}&hourly=wind_speed_10m,wind_gusts_10m,temperature_2m,dew_point_2m,precipitation&wind_speed_unit=mph&timezone=UTC") or {}).get('hourly')
            if d: i = int(g['fecha'][11:13]); W.setdefault(g['id'], {})['om'] = {k: d[k][i] for k in d if k != 'time'}
            time.sleep(.8)
    print(y, 'con tiempo', len(W), 'con ráfaga', sum('om' in w for w in W.values()), flush=True)
    json.dump(W, gzip.open(out, 'wt'))


if __name__ == '__main__':
    m = sys.argv[1]
    if m == 'sondeo': sondeo()
    elif m == 'espn': espn(int(sys.argv[2]), sys.argv[3])
    elif m == 'sedes': sedes(sys.argv[3:], sys.argv[2])
    elif m == 'tiempo': tiempo(int(sys.argv[2]), *sys.argv[3:7])
