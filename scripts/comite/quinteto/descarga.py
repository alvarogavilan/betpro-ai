"""Quintetos, minutos y puntos por jugador (ESPN). Uso: descarga.py ncaab|ncaaw <año_inicio> <salida.jsonl.gz>"""
import gzip, json, sys, time, datetime as dt, urllib.request
from concurrent.futures import ThreadPoolExecutor
LIGA, Y, OUT = sys.argv[1], int(sys.argv[2]), sys.argv[3]
B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/' + {'ncaab': 'mens-college-basketball', 'ncaaw': 'womens-college-basketball'}[LIGA]


def get(u, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) research-script'}), timeout=30) as r:
                return json.loads(r.read())
        except Exception as e:
            err = e; time.sleep(1.5 * (i + 1))
    print('FALLO', u, err, flush=True)


def dia(d):
    return [e['id'] for e in (get(f'{B}/scoreboard?dates={d:%Y%m%d}&limit=500&groups=50') or {}).get('events', []) if ((e.get('status') or {}).get('type') or {}).get('completed')]


def uno(i):
    j = get(f'{B}/summary?event={i}')
    if not j: return None
    c = (j.get('header', {}).get('competitions') or [{}])[0]; o = dict(id=i, fecha=c.get('date'), eq={})
    lado = {str(t.get('team', {}).get('id')): t.get('homeAway') for t in c.get('competitors', [])}
    for t in (j.get('boxscore') or {}).get('players') or []:
        tid = str((t.get('team') or {}).get('id')); L = []
        for s in t.get('statistics') or []:
            k = [str(x).upper() for x in (s.get('names') or s.get('labels') or [])]; im = k.index('MIN') if 'MIN' in k else None; ip = k.index('PTS') if 'PTS' in k else None
            for a in s.get('athletes') or []:
                v = a.get('stats') or []; g = lambda q: v[q] if q is not None and q < len(v) else None
                L.append([(a.get('athlete') or {}).get('id'), int(bool(a.get('starter'))), g(im), g(ip), int(bool(a.get('didNotPlay')))])
        o['eq'][lado.get(tid, tid)] = dict(id=tid, j=L)
    return o


a, b = dt.date(Y, 11, 1), min(dt.date(Y + 1, 4, 10), dt.date.today()); D = [a + dt.timedelta(days=k) for k in range((b - a).days + 1)]; t0 = time.time()
with ThreadPoolExecutor(10) as ex:
    ids = list(dict.fromkeys(x for l in ex.map(dia, D) for x in l)); n = 0
    with gzip.open(OUT, 'wt') as f:
        for r in ex.map(uno, ids):
            if r: f.write(json.dumps(r, separators=(',', ':')) + '\n'); n += bool(r['eq'])
print(LIGA, Y, 'partidos', len(ids), 'con jugadores', n, f'{time.time()-t0:.0f}s')
