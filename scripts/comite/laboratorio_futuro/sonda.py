"""Sonda (una vez): qué tipos de mercado y campos da Smarkets por deporte, y qué devuelve ESPN. Solo lectura, 1 petición/s."""
import json, time, urllib.request, collections, datetime as dt
UA = {'User-Agent': 'Mozilla/5.0 (betpro-laboratorio)', 'Accept': 'application/json'}
def get(u):
    time.sleep(1.0)
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return json.loads(r.read())
    except urllib.error.HTTPError as e: print('HTTP', e.code, u[:120]); return None
    except Exception as e: print('ERR', e, u[:120]); return None
SM = 'https://api.smarkets.com/v3'
now = dt.datetime.now(dt.timezone.utc); iso = lambda t: t.strftime('%Y-%m-%dT%H:%M:%SZ')
for tipo in ['football_match', 'american_football_match', 'rugby_union_match', 'rugby_league_match', 'tennis_match', 'basketball_match', 'ice_hockey_match', 'baseball_match']:
    j = get(f'{SM}/events/?state=upcoming&type={tipo}&start_datetime_min={iso(now)}&start_datetime_max={iso(now + dt.timedelta(hours=96))}&sort=start_datetime,id&limit=50') or {}
    evs = j.get('events', []); print('\n####', tipo, len(evs), 'next', bool((j.get('pagination') or {}).get('next_page')))
    if not evs: continue
    print('venues', [json.dumps(e.get('venue'))[:200] for e in evs[:4]])
    ids = [e['id'] for e in evs[:3]]
    m = get(f'{SM}/events/{",".join(ids)}/markets/') or {}
    ms = m.get('markets', []); print('mercados', len(ms), 'pag', m.get('pagination'))
    c = collections.Counter((x.get('market_type') or {}).get('name') for x in ms); print('tipos', dict(c))
    vistos = set()
    for x in ms:
        k = (x.get('market_type') or {}).get('name')
        if k in vistos: continue
        vistos.add(k); print('  ', k, (x.get('market_type') or {}).get('param'), '|', x.get('name'), '|', x.get('slug'))
    for x in ms[:1] + [y for y in ms if (y.get('market_type') or {}).get('name') in ('OVER_UNDER','HANDICAP','ASIAN_HANDICAP')][:1]:
        q = get(f'{SM}/markets/{x["id"]}/quotes/'); print('quotes', json.dumps(q)[:400])
    if ms:
        cs = get(f'{SM}/markets/{ms[0]["id"]}/contracts/') or {}
        print('contrato', json.dumps((cs.get('contracts') or [{}])[0])[:700])
# contratos ya liquidados
j = get(f'{SM}/events/?state=settled&type=football_match&limit=5&start_datetime_min='+iso(now-dt.timedelta(days=2))+'') or {}
for e in (j.get('events') or [])[:1]:
    m = get(f'{SM}/events/{e["id"]}/markets/') or {}
    for x in (m.get('markets') or [])[:2]:
        cs = get(f'{SM}/markets/{x["id"]}/contracts/') or {}
        for c in (cs.get('contracts') or [])[:3]: print('liquidado', x.get('name'), json.dumps(c)[:500])
# ESPN
E = 'https://site.api.espn.com/apis/site/v2/sports'
d0 = (now - dt.timedelta(days=2)).strftime('%Y%m%d'); d1 = (now + dt.timedelta(days=2)).strftime('%Y%m%d')
for ruta in ['soccer/all', 'soccer/eng.1', 'soccer/eng.2', 'football/nfl', 'football/college-football', 'rugby/267979', 'rugby/270559', 'rugby/270557', 'rugby/271937',
             'rugby-league/3', 'basketball/nba', 'hockey/nhl', 'tennis/atp']:
    j = get(f'{E}/{ruta}/scoreboard?dates={d0}-{d1}') or get(f'{E}/{ruta}/scoreboard?dates={d1}') or {}
    evs = j.get('events', []); print('\nESPN', ruta, len(evs))
    if evs:
        c = evs[0]['competitions'][0]
        print('  venue', json.dumps(c.get('venue'))[:300]); print('  status', json.dumps(evs[0].get('status'))[:200])
        print('  comp0', json.dumps({k: v for k, v in c['competitors'][0].items() if k in ('homeAway', 'score', 'linescores')})[:300], c['competitors'][0].get('team', {}).get('displayName'))
w = get('https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=Highmark%20Stadium&gsrlimit=3&prop=coordinates')
print('\nwiki', json.dumps(w)[:600])
