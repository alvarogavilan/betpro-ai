"""Pretemporada NFL 2010-26 de ESPN: marcador por equipo, hándicap y total publicados con su cuota (sin directo). Uso: python3 pretemporada_datos.py <salida.json>"""
import sys, json, time, threading, urllib.request, datetime as dt, concurrent.futures as cf
lk = threading.Lock(); paso = [0.]
def g(u):
    for i in range(5):
        with lk: t = max(time.time(), paso[0]); paso[0] = t + .1
        time.sleep(max(0, t - time.time()))
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'betpro-biblioteca/1.0'}), timeout=40).read())
        except Exception as e:
            if getattr(e, 'code', 0) in (400, 401, 403, 404, 429): return {}   # si el servidor dice que no, no se insiste
            time.sleep(3 * (i + 1))
    return {}
D = [f'{dt.date(y, 8, 1) + dt.timedelta(k):%Y%m%d}' for y in range(2010, 2027) for k in range(40)]; E = {}
with cf.ThreadPoolExecutor(6) as ex:
    for r in ex.map(lambda d: g(f'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates={d}&limit=100'), D):
        for e in r.get('events') or []:
            c = e['competitions'][0]
            if not e['status']['type'].get('completed') or (e.get('season') or {}).get('type') != 1: continue
            q = {x['homeAway']: x for x in c['competitors']}; v = c.get('venue') or {}
            E[e['id']] = dict(id=e['id'], f=e['date'], temp=e['season']['year'], sem=(e.get('week') or {}).get('number'), h=q['home']['team']['abbreviation'], a=q['away']['team']['abbreviation'], ph=int(float(q['home']['score'])), pa=int(float(q['away']['score'])), campo=v.get('fullName'), dentro=v.get('indoor'), neutral=c.get('neutralSite'))
    print('partidos', len(E))
    def cuota(e):
        o = g(f"https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/{e['id']}/competitions/{e['id']}/odds?limit=50")
        e['cu'] = [dict(casa=x['provider']['name'], hcp=x.get('spread'), tot=x.get('overUnder'), qo=x.get('overOdds'), qu=x.get('underOdds'), qh=(x.get('homeTeamOdds') or {}).get('spreadOdds'), qa=(x.get('awayTeamOdds') or {}).get('spreadOdds')) for x in o.get('items') or [] if 'live' in x['provider']['name'].lower() or True]
        return e
    L = list(ex.map(cuota, E.values()))
n = {}
for e in L: a = n.setdefault(e['temp'], [0, 0, 0]); a[0] += 1; a[1] += any(c['tot'] for c in e['cu']); a[2] += any(c['hcp'] is not None for c in e['cu'])
print('temporada: partidos, con total, con hándicap', n); json.dump(L, open(sys.argv[1], 'w'))
