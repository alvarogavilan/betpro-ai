"""Descarga (solo desde GitHub Actions). Uso: python3 -I descarga.py <etapa> <salida.jsonl.gz>
primavera : MLB StatsAPI, partidos de entrenamiento (S y E) 2015-26 con tiempo oficial, sede, árbitro y entradas + Open-Meteo por sede (ERA5 y previsión archivada 2022+)
espn      : líneas de ESPN de los partidos de febrero a abril (2015-19 y 2026, los que faltan)
nhl       : ganador (línea de dinero) de ESPN, oct-2022 a feb-2024
series    : lista de series de béisbol y hockey de Kalshi con nº de mercados
kalshi:SERIE,SERIE : mercados liquidados de esas series con velas horarias de las 48 h previas"""
import sys, json, gzip, time, threading, datetime as dt, urllib.request, urllib.parse, urllib.error
from concurrent.futures import ThreadPoolExecutor
ET, OUT = sys.argv[1:3]; T0 = time.time(); lk = threading.Lock(); sig = {}; F = gzip.open(OUT, 'wt'); N = {}
def log(*a): print(f'[{(time.time() - T0) / 60:.1f}]', *a, flush=True)
def get(u, rps=8, n=5):
    h = urllib.parse.urlparse(u).netloc
    for i in range(n):
        with lk: t = max(time.time(), sig.get(h, 0)); sig[h] = t + 1 / rps
        time.sleep(max(0, t - time.time()))
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'betpro-biblioteca/1.0', 'Accept': 'application/json'}), timeout=90) as r: N[h] = N.get(h, 0) + 1; return json.loads(r.read())
        except urllib.error.HTTPError as e:
            N[f'{h} {e.code}'] = N.get(f'{h} {e.code}', 0) + 1
            if e.code == 429: time.sleep(45 * (i + 1)); continue
            if e.code < 500: return None
        except Exception: pass
        time.sleep(3 * (i + 1))
def w(r): F.write(json.dumps(r, separators=(',', ':')) + '\n')
def primavera():
    S = {}
    for y in range(2015, 2027):
        n = 0
        for a, b in ((f'{y}-02-15', f'{y}-03-10'), (f'{y}-03-11', f'{y}-04-08')):
            d = get(f'https://statsapi.mlb.com/api/v1/schedule?sportId=1&startDate={a}&endDate={b}&gameType=S,E&hydrate=officials,venue(location,fieldInfo),weather,linescore,team,probablePitcher', 2) or {}
            for D in d.get('dates') or []:
                for g in D['games']:
                    v = g.get('venue') or {}; L = v.get('location') or {}; c = L.get('defaultCoordinates') or {}; ls = g.get('linescore') or {}; t = g['teams']; e = ls.get('innings') or []; x = g.get('weather') or {}; f = v.get('fieldInfo') or {}
                    pp = lambda k: ((t[k].get('probablePitcher') or {}).get('id')); up = [o['official'] for o in g.get('officials') or [] if o.get('officialType', '').startswith('Home')]
                    w(dict(q='p', pk=g['gamePk'], tipo=g.get('gameType'), temp=y, fecha=g.get('officialDate'), hora=g['gameDate'], est=(g.get('status') or {}).get('codedGameState'), dn=g.get('dayNight'), sede=v.get('id'), sn=v.get('name'), lat=c.get('latitude'), lon=c.get('longitude'), az=L.get('azimuthAngle'), edo=L.get('stateAbbrev'), techo=f.get('roofType'),
                           h=t['home']['team'].get('name'), a=t['away']['team'].get('name'), rl=t['home'].get('score'), rv=t['away'].get('score'), ph=pp('home'), pa=pp('away'), eh=[i.get('home', {}).get('runs') for i in e], ea=[i.get('away', {}).get('runs') for i in e], prog=ls.get('scheduledInnings'), ump=up[0].get('id') if up else None, cond=x.get('condition'), tmp=x.get('temp'), viento=x.get('wind'))); n += 1
                    if c.get('latitude') and L.get('stateAbbrev') in ('AZ', 'FL', 'NV'): S.setdefault((round(c['latitude'], 2), round(c['longitude'], 2)), set()).add(y)
        log(y, n)
    V = 'temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation'
    for (la, lo), ys in S.items():
        for y in sorted(ys & set(range(2020, 2026))):
            for q, u in (('era5', 'https://archive-api.open-meteo.com/v1/archive'), ('prev', 'https://historical-forecast-api.open-meteo.com/v1/forecast')):
                if (q == 'prev') != (y >= 2022) or time.time() - T0 > 3000: continue
                d = get(f'{u}?latitude={la}&longitude={lo}&start_date={y}-02-18&end_date={y}-04-07&hourly={V}&wind_speed_unit=mph&timezone=UTC', .25, 2)
                if d and d.get('hourly'): w(dict(q=q, lat=la, lon=lo, temp=y, **d['hourly']))
    log('sedes', len(S))
def espn():
    J = []
    dias = [dt.date(y, 2, 18) + dt.timedelta(k) for y in (2015, 2016, 2017, 2018, 2019, 2026) for k in range(44)]
    with ThreadPoolExecutor(6) as ex:
        for d, r in zip(dias, ex.map(lambda d: get(f'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard?dates={d:%Y%m%d}&limit=200', 6), dias)):
            for e in (r or {}).get('events') or []:
                if (e.get('season') or {}).get('type') == 1: J.append(e)
        log('partidos', len(J)); c = {}
        for e, o in zip(J, ex.map(lambda e: get(f"https://sports.core.api.espn.com/v2/sports/baseball/leagues/mlb/events/{e['id']}/competitions/{e['id']}/odds?limit=50", 8), J)):
            C = e['competitions'][0]; q = {x['homeAway']: x for x in C['competitors']}
            it = [{k: x.get(k) for k in ('overUnder', 'overOdds', 'underOdds', 'spread')} | dict(casa=(x.get('provider') or {}).get('name'), ml=(x.get('homeTeamOdds') or {}).get('moneyLine'), mv=(x.get('awayTeamOdds') or {}).get('moneyLine')) for x in (o or {}).get('items') or []]
            y = e['date'][:4]; c.setdefault(y, [0, 0]); c[y][0] += 1; c[y][1] += bool(it)
            w(dict(id=e['id'], t=e['date'], est=e['status']['type']['name'], sede=(C.get('venue') or {}).get('fullName'), h=q['home']['team']['displayName'], a=q['away']['team']['displayName'], gl=q['home'].get('score'), gv=q['away'].get('score'), el=[x.get('value') for x in q['home'].get('linescores') or []], ev=[x.get('value') for x in q['away'].get('linescores') or []], odds=it))
    log('con líneas por año', c)
def viento():                                                               # todos los parques de primavera de una vez, 2020-25
    A = [[25.78,-80.22],[26.54,-81.84],[26.55,-81.76],[26.75,-80.11],[26.89,-80.12],[27.0,-82.18],[27.04,-82.24],[27.32,-80.41],[27.35,-82.52],[27.49,-82.57],[27.77,-82.65],[27.97,-82.79],[27.97,-82.73],[27.98,-82.51],[28.07,-81.95],[28.34,-81.56],[29.62,-95.65],[29.76,-95.36],[32.71,-117.16],[32.75,-97.08],[33.4,-111.97],[33.43,-112.39],[33.43,-111.88],[33.44,-111.83],[33.45,-112.07],[33.49,-112.17],[33.49,-111.92],[33.51,-112.3],[33.55,-111.89],[33.63,-112.38],[33.63,-112.23],[33.8,-117.88],[34.07,-118.24],[35.14,-90.05],[35.71,139.75],[36.15,-115.33],[36.16,-94.19],[37.5,126.87],[37.75,-122.2],[37.78,-122.39],[38.58,-121.51],[38.87,-77.01],[39.76,-84.19]]
    for y in range(2020, 2026):
        for i in range(0, len(A), 12):
            B = A[i:i + 12]; u = 'https://historical-forecast-api.open-meteo.com/v1/forecast' if y >= 2022 else 'https://archive-api.open-meteo.com/v1/archive'
            d = get(f"{u}?latitude={','.join(str(a) for a, _ in B)}&longitude={','.join(str(b) for _, b in B)}&start_date={y}-02-20&end_date={y}-04-06&hourly=temperature_2m,wind_speed_10m,wind_direction_10m&wind_speed_unit=mph&timezone=UTC", .03)
            for (a, b), h in zip(B, d if isinstance(d, list) else [d] if d else []): w(dict(q='v', lat=a, lon=b, temp=y, **h['hourly']))
            log(y, i, bool(d), N)
def nhl():
    dias = [dt.date(2022, 10, 7) + dt.timedelta(k) for k in range(512)]; J = []
    with ThreadPoolExecutor(6) as ex:
        for r in ex.map(lambda d: get(f'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates={d:%Y%m%d}&limit=100', 6), dias): J += [e for e in (r or {}).get('events') or [] if (e.get('season') or {}).get('type') in (2, 3)]
        log('partidos', len(J)); c = {}
        for e, o in zip(J, ex.map(lambda e: get(f"https://sports.core.api.espn.com/v2/sports/hockey/leagues/nhl/events/{e['id']}/competitions/{e['id']}/odds?limit=50", 8), J)):
            C = e['competitions'][0]; q = {x['homeAway']: x for x in C['competitors']}
            it = [dict(casa=(x.get('provider') or {}).get('name'), ml=(x.get('homeTeamOdds') or {}).get('moneyLine'), mv=(x.get('awayTeamOdds') or {}).get('moneyLine')) for x in (o or {}).get('items') or []]
            for x in it: c[x['casa']] = c.get(x['casa'], 0) + 1
            w(dict(id=e['id'], t=e['date'], est=e['status']['type']['name'], h=q['home']['team']['abbreviation'], a=q['away']['team']['abbreviation'], gl=q['home'].get('score'), gv=q['away'].get('score'), odds=it))
    log('casas', c)
K = 'https://api.elections.kalshi.com/trade-api/v2'
def mercados(s, tope=99):
    for p in ('markets', 'historical/markets'):
        c = None
        for _ in range(tope):
            d = get(f'{K}/{p}?' + urllib.parse.urlencode(dict(series_ticker=s, limit=1000, **({'status': 'settled'} if p == 'markets' else {}), **({'cursor': c} if c else {}))), 7) or {}
            for m in d.get('markets') or []:
                if not m.get('mve_collection_ticker'): yield p[0] == 'h', m
            c = d.get('cursor')
            if not c or not d.get('markets'): break
def series():
    d = get(f'{K}/series?category=Sports&limit=5000') or {}; Q = [s for s in d.get('series') or [] if set(s.get('tags') or []) & {'Baseball', 'Hockey'} or 'MLB' in s['ticker'] or 'NHL' in s['ticker']]; log('series', len(d.get('series') or []), len(Q))
    for s in Q:
        n = 0; f = []; ej = None
        for _, m in mercados(s['ticker'], 1): n += 1; f.append(m.get('close_time') or ''); ej = ej or m.get('title')
        r = dict(serie=s['ticker'], titulo=s.get('title'), n=n, desde=min(f, default='')[:10], hasta=max(f, default='')[:10], ej=ej); w(r)
        if n: log(r)
def kalshi(L):
    nu = lambda x: None if x in (None, '') else float(x); M = []
    for s in L.split(','):
        v = set()
        for h, m in mercados(s):
            if m['ticker'] not in v and m.get('result') in ('yes', 'no'): v.add(m['ticker']); M.append((s, h, m))
        log(s, len(v))
    def velas(x):
        s, h, m = x
        if (time.time() - T0) > 9600 or not (nu(m.get('volume_fp')) or nu(m.get('volume'))): return None
        o = m.get('occurrence_datetime') or m.get('expected_expiration_time') or m['close_time']; t = int(dt.datetime.fromisoformat(o.replace('Z', '+00:00')).timestamp()) // 3600 * 3600 + 3600
        d = get((f'{K}/historical/markets/{m["ticker"]}' if h else f'{K}/series/{s}/markets/{m["ticker"]}') + f'/candlesticks?start_ts={t - 54 * 3600}&end_ts={t}&period_interval=60', 9)
        g = lambda c, k, q='close': (lambda y: nu(y.get(q + '_dollars')) if y.get(q + '_dollars') is not None else nu(y.get(q)))(c.get(k) or {})
        return [[c['end_period_ts'], g(c, 'yes_bid'), g(c, 'yes_ask'), g(c, 'price'), nu(c.get('volume_fp')) or nu(c.get('volume')) or 0] for c in (d or {}).get('candlesticks') or []]
    with ThreadPoolExecutor(6) as ex:
        for i, ((s, h, m), v) in enumerate(zip(M, ex.map(velas, M))):
            w(dict(serie=s, hist=h, **{k: m.get(k) for k in ('ticker', 'event_ticker', 'title', 'yes_sub_title', 'floor_strike', 'strike_type', 'result', 'open_time', 'close_time', 'occurrence_datetime', 'expected_expiration_time', 'volume_fp', 'volume')}, velas=v))
            if i % 3000 == 0: log(i, len(M))
kalshi(ET[7:]) if ET.startswith('kalshi:') else {'primavera': primavera, 'espn': espn, 'series': series, 'nhl': nhl, 'viento': viento}[ET]()
F.close(); log('hecho', N)
