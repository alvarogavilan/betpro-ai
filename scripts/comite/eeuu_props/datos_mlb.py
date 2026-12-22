"""StatsAPI (oficial, pública): actas completas de la MLB por jugador (bateo, lanzamiento, orden de la alineación), árbitro de home, tiempo, marcador por entradas.
Uso: datos_mlb.py <dir_salida> <año_desde> <año_hasta>. Salida: mlb_<año>.jsonl.gz y mlb_manos_<año>.json"""
import sys, json, gzip, time, threading, urllib.request
from concurrent.futures import ThreadPoolExecutor
OUT, A0, A1 = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
B = 'https://statsapi.mlb.com/api/v1'
lock, prox, ST = threading.Lock(), [0.0], {}


def get(u, n=6):
    for i in range(n):
        with lock:
            a = time.time(); w = max(0, prox[0] - a); prox[0] = max(a, prox[0]) + 1 / 12
        time.sleep(w)
        try:
            r = urllib.request.Request(u, headers={'User-Agent': 'comite-investigacion/1.0', 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(r, timeout=60) as f:
                b = f.read()
                if f.headers.get('Content-Encoding') == 'gzip':
                    b = gzip.decompress(b)
                return json.loads(b)
        except Exception as e:
            ST[repr(e)[:40]] = ST.get(repr(e)[:40], 0) + 1
            time.sleep(1.7 ** i)
    return None


BA = ['plateAppearances', 'atBats', 'hits', 'doubles', 'triples', 'homeRuns', 'runs', 'rbi', 'baseOnBalls', 'strikeOuts', 'stolenBases', 'totalBases']
PI = ['outs', 'hits', 'runs', 'earnedRuns', 'baseOnBalls', 'strikeOuts', 'homeRuns', 'battersFaced', 'numberOfPitches', 'gamesStarted', 'wins']


def juego(g):
    b = get(f'{B}/game/{g["gamePk"]}/boxscore')
    if not b:
        return None
    ls = g.get('linescore') or {}
    r = {'pk': g['gamePk'], 't': g['gameDate'], 'd': g['officialDate'], 'dn': g.get('dayNight'), 'tipo': g.get('gameType'), 'dh': g.get('gameNumber'), 'sede': g['venue']['name'],
         'tiempo': g.get('weather'), 'ent': [[(i.get('away') or {}).get('runs'), (i.get('home') or {}).get('runs')] for i in ls.get('innings') or []],
         'arb': next((o['official']['fullName'] for o in b.get('officials') or [] if o.get('officialType') == 'Home Plate'), None)}
    for l in ('away', 'home'):
        t = b['teams'][l]
        r[l] = {'id': t['team']['id'], 'n': t['team']['name'], 'r': g['teams'][l].get('score'), 'prob': (g['teams'][l].get('probablePitcher') or {}).get('id'), 'bat': [], 'pit': []}
        for p in t['players'].values():
            s = p.get('stats') or {}
            if (s.get('batting') or {}).get('plateAppearances') is not None and p.get('battingOrder'):
                r[l]['bat'].append([p['person']['id'], p['person']['fullName'], p['battingOrder'], (p.get('position') or {}).get('abbreviation')] + [s['batting'].get(k, 0) for k in BA])
            if s.get('pitching') and s['pitching'].get('outs') is not None:
                r[l]['pit'].append([p['person']['id'], p['person']['fullName']] + [s['pitching'].get(k, 0) for k in PI])
    return r


for a in range(A0, A1 + 1):
    d = get(f'{B}/sports/1/players?season={a}') or {}
    json.dump({p['id']: [p.get('fullName'), (p.get('batSide') or {}).get('code'), (p.get('pitchHand') or {}).get('code')] for p in d.get('people') or []}, open(f'{OUT}/mlb_manos_{a}.json', 'w'))
    gs = []
    for m0, m1 in (('03-15', '04-30'), ('05-01', '05-31'), ('06-01', '06-30'), ('07-01', '07-31'), ('08-01', '08-31'), ('09-01', '09-30'), ('10-01', '11-15')):
        d = get(f'{B}/schedule?sportId=1&startDate={a}-{m0}&endDate={a}-{m1}&gameType=R,F,D,L,W&hydrate=linescore,probablePitcher,weather') or {}
        for x in d.get('dates') or []:
            gs += [g for g in x['games'] if g['status'].get('codedGameState') in ('F', 'O')]
    vis = {}
    for g in gs:
        vis[g['gamePk']] = g
    with gzip.open(f'{OUT}/mlb_{a}.jsonl.gz', 'wt') as o, ThreadPoolExecutor(12) as ex:
        n = 0
        for r in ex.map(juego, vis.values()):
            if r:
                o.write(json.dumps(r, separators=(',', ':')) + '\n'); n += 1
    print(a, len(vis), n, ST, flush=True)
