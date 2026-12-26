"""ESPN (API pública): ligas de baloncesto menores con oficiales, sede, box y cuotas si existen. Se ejecuta en GitHub Actions.
Uso: python3 -I descarga_ligas.py <liga ESPN> <año 1> <año 2> <salida.jsonl.gz>"""
import gzip, json, sys, time, datetime as dt, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
LIGA, Y0, Y1, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
S = f'https://site.api.espn.com/apis/site/v2/sports/basketball/{LIGA}'
C = f'https://sports.core.api.espn.com/v2/sports/basketball/leagues/{LIGA}'
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) research-script'}
VER = 'summer' in LIGA


def get(u, n=4):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (400, 403, 404, 429): return None
        except Exception:
            pass
        time.sleep(1.5 * (i + 1))


def limpia(x):
    if isinstance(x, dict):
        return {k: limpia(v) for k, v in x.items() if not k.startswith('$') and k not in ('links', 'link', 'propBets', 'logos', 'team', 'displayValue', 'alternateDisplayValue', 'fraction', 'decimal')}
    return [limpia(v) for v in x] if isinstance(x, list) else x


def dias():
    d, hoy = (dt.date(Y0, 6, 25) if VER else dt.date(Y0, 1, 1)), dt.date.today()
    while d <= min(hoy, dt.date(Y1, 12, 31)):
        if not VER or (d.month == 6 and d.day >= 25) or d.month == 7 or (d.month == 8 and (d.day < 25)): yield d
        d += dt.timedelta(1)


def dia(d):
    return [e for e in ((get(f'{S}/scoreboard?dates={d:%Y%m%d}&limit=300') or {}).get('events') or []) if ((e.get('status') or {}).get('type') or {}).get('completed')]


def uno(e):
    i = e['id']; j = get(f'{S}/summary?event={i}') or {}; o = get(f'{C}/events/{i}/competitions/{i}/odds?limit=50', 2) or {}
    c = (e.get('competitions') or [{}])[0]; v = c.get('venue') or {}; gi = j.get('gameInfo') or {}
    eq = {t.get('homeAway'): dict(id=t['team'].get('id'), nom=t['team'].get('displayName'), pts=t.get('score'), lin=[z.get('value') for z in t.get('linescores') or []]) for t in c.get('competitors') or []}
    box = {t.get('homeAway') or (t.get('team') or {}).get('id'): {s.get('name') or s.get('label'): s.get('displayValue') for s in t.get('statistics') or []} for t in (j.get('boxscore') or {}).get('teams') or []}
    pc = [{k: x for k, x in p.items() if k not in ('links', 'link', 'header')} for p in j.get('pickcenter') or []]
    return dict(id=i, liga=LIGA, fecha=e.get('date'), tipo=(e.get('season') or {}).get('type'), temp=(e.get('season') or {}).get('year'), neutral=c.get('neutralSite'),
                nota=((c.get('notes') or [{}])[0] or {}).get('headline'), sede=dict(id=v.get('id'), nom=v.get('fullName'), ciudad=(v.get('address') or {}).get('city'), estado=(v.get('address') or {}).get('state')),
                publico=c.get('attendance'), ofic=[dict(n=x.get('displayName') or x.get('fullName'), ord=x.get('order')) for x in gi.get('officials') or []], eq=eq, box=box, pc=pc, core=[limpia(x) for x in o.get('items') or []])


with ThreadPoolExecutor(6) as ex:
    ev = {e['id']: e for l in ex.map(dia, dias()) for e in l}
n = c = 0
with gzip.open(OUT, 'wt') as f, ThreadPoolExecutor(6) as ex:
    for r in ex.map(uno, ev.values()):
        f.write(json.dumps(r, separators=(',', ':')) + '\n'); n += 1; c += bool(r['core'] or r['pc'])
print(LIGA, Y0, Y1, 'partidos', n, 'con cuotas', c)
