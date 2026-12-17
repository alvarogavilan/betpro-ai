"""Descargas del estudio de árbitros (se ejecuta en GitHub Actions; el contenedor no llega a estas fuentes).
  fd      : football-data.co.uk (gratis): E0-E3, EC, SC0-SC3, 2000-01 … 2026-27 → <out>/fd/<liga>_<temp>.csv  (columna Referee)
  nhl     : NHL API pública (api-web.nhle.com): calendario semana a semana 2007-10 → hoy y, por partido, /gamecenter/<id>/right-rail
            (gameInfo: referees y linesmen; teamGameStats: PIM, power play «g/opp») y /landing (penaltis, para contar menores)
            → <out>/nhl_arbitros.jsonl.gz
  nhl_espn: ESPN API pública: partidos NHL 2022-10 → 2025-08 (hueco entre SBR y minmaxxxer) con las cuotas del API «core»
            (total de apertura/cierre y precio real del más/menos) → <out>/nhl_espn_cuotas.jsonl.gz
  prueba  : muestra pequeña de cada fuente
Uso: python3 -I descarga.py <modo> <out>"""
import gzip, json, os, sys, time, datetime as dt, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

MODO, OUT = sys.argv[1], sys.argv[2]
PRUEBA = MODO == 'prueba'
os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) research-script', 'Accept': '*/*'}


def get(url, tries=5, raw=False):
    err = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                b = r.read()
                return b if raw else json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            err = e
        except Exception as e:
            err = e
        time.sleep(1.5 * (i + 1))
    print('FALLO', url[:150], err, flush=True)
    return None


def fd(temps=None):
    os.makedirs(os.path.join(OUT, 'fd'), exist_ok=True)
    temps = temps or [f'{y % 100:02d}{(y + 1) % 100:02d}' for y in range(2000, 2027)]
    n = 0
    for s in temps:
        for l in ('E0', 'E1', 'E2', 'E3', 'EC', 'SC0', 'SC1', 'SC2', 'SC3'):
            b = get(f'https://www.football-data.co.uk/mmz4281/{s}/{l}.csv', raw=True)
            if b and len(b) > 500:
                open(os.path.join(OUT, 'fd', f'{l}_{s}.csv'), 'wb').write(b); n += 1
            time.sleep(0.3)
    print('football-data ficheros', n, flush=True)


def nhl_ids(a, b):
    ids, d = {}, a
    while d <= b:
        js = get(f'https://api-web.nhle.com/v1/schedule/{d.isoformat()}')
        for wk in (js or {}).get('gameWeek') or []:
            for g in wk.get('games') or []:
                if g.get('gameType') in (2, 3) and g.get('id') not in ids:
                    ids[g['id']] = dict(gameId=g['id'], fecha=wk.get('date'), tipo=g.get('gameType'), inicio=g.get('startTimeUTC'),
                                        h=(g.get('homeTeam') or {}).get('abbrev'), a=(g.get('awayTeam') or {}).get('abbrev'),
                                        gh=(g.get('homeTeam') or {}).get('score'), ga=(g.get('awayTeam') or {}).get('score'),
                                        estado=g.get('gameState'), fin=(g.get('gameOutcome') or {}).get('lastPeriodType'))
        d += dt.timedelta(days=7)
    return list(ids.values())


def nhl_partido(g):
    rr = get(f'https://api-web.nhle.com/v1/gamecenter/{g["gameId"]}/right-rail')
    if not rr: return dict(g, err='sin right-rail')
    gi = rr.get('gameInfo') or {}
    def nom(x):
        if isinstance(x, dict):
            if 'default' in x: return x['default']
            if 'fullName' in x: return nom(x['fullName'])
            if 'name' in x: return nom(x['name'])
            fn, ln = nom(x.get('firstName')), nom(x.get('lastName'))
            return f'{fn} {ln}'.strip() if fn or ln else json.dumps(x)[:80]
        return x
    g['refs'] = [nom(r) for r in gi.get('referees') or []]
    g['lins'] = [nom(r) for r in gi.get('linesmen') or []]
    if PRUEBA: print('RAW gameInfo', json.dumps(gi)[:600], flush=True)
    g['tgs'] = {s.get('category'): [s.get('awayValue'), s.get('homeValue')] for s in rr.get('teamGameStats') or []}
    lp = get(f'https://api-web.nhle.com/v1/gamecenter/{g["gameId"]}/landing', tries=3)
    pen = []
    for p in ((lp or {}).get('summary') or {}).get('penalties') or []:
        for x in p.get('penalties') or []:
            pen.append([p.get('periodDescriptor', {}).get('number'), x.get('timeInPeriod'), x.get('teamAbbrev', {}).get('default') if isinstance(x.get('teamAbbrev'), dict) else x.get('teamAbbrev'),
                        x.get('type'), x.get('duration'), x.get('descKey')])
    g['pen'] = pen
    goles = []
    for p in ((lp or {}).get('summary') or {}).get('scoring') or []:
        for x in p.get('goals') or []:
            goles.append([p.get('periodDescriptor', {}).get('number'), x.get('timeInPeriod'), x.get('strength'), x.get('isHome')])
    g['goles'] = goles
    return g


def nhl(a=dt.date(2007, 9, 20), b=None, lim=None):
    b = b or dt.date.today()
    G = nhl_ids(a, b)
    G = [g for g in G if g.get('estado') in ('OFF', 'FINAL')]
    if lim: G = G[::max(1, len(G) // lim)][:lim]
    print('NHL partidos terminados', len(G), flush=True)
    t0 = time.time(); n = 0
    with gzip.open(os.path.join(OUT, 'nhl_arbitros.jsonl.gz'), 'wt') as f, ThreadPoolExecutor(8) as ex:
        for r in ex.map(nhl_partido, G):
            f.write(json.dumps(r, separators=(',', ':')) + '\n'); n += 1
            if n % 1000 == 0: print(n, f'{time.time() - t0:.0f}s', 'con refs' if r.get('refs') else 'SIN refs', r.get('fecha'), flush=True)
    print('NHL escritos', n, flush=True)


def espn_core_total(core):
    """(proveedor, total apertura, total cierre, cuota más cierre, cuota menos cierre) de la primera casa con total (sin «live»)."""
    for it in core or []:
        pn = str((it.get('provider') or {}).get('name'))
        if 'live' in pn.lower() or pn.lower() in ('accuscore', 'numberfire', 'teamrankings'): continue
        ou = it.get('overUnder')
        if ou is None: continue
        cl = it.get('close') or {}; op = it.get('open') or {}
        f = lambda d, k: ((d.get(k) or {}).get('american') if k != 'total' else (d.get(k) or {}).get('value')) if d.get(k) else None
        return dict(casa=pn, to_o=f(op, 'total'), to_c=f(cl, 'total') or ou, q_o=f(cl, 'over') or it.get('overOdds'), q_u=f(cl, 'under') or it.get('underOdds'))
    return None


def nhl_espn(a=dt.date(2022, 10, 1), b=dt.date(2025, 8, 1), lim_dias=None):
    BASE = 'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl'
    CORE = 'https://sports.core.api.espn.com/v2/sports/hockey/leagues/nhl'
    dias, d = [], a
    while d <= b and (lim_dias is None or len(dias) < lim_dias):
        dias.append(d); d += dt.timedelta(days=1)

    def dia(d):
        j = get(f'{BASE}/scoreboard?dates={d:%Y%m%d}&limit=100')
        out = []
        for e in (j or {}).get('events', []):
            c = (e.get('competitions') or [{}])[0]
            if not ((e.get('status') or {}).get('type') or {}).get('completed'): continue
            eq = {t.get('homeAway'): dict(abr=(t.get('team') or {}).get('abbreviation'), g=t.get('score')) for t in c.get('competitors', [])}
            out.append(dict(id=e['id'], fecha=c.get('date'), eq=eq))
        return out

    def odds(r):
        o = get(f'{CORE}/events/{r["id"]}/competitions/{r["id"]}/odds', tries=3)
        r['tot'] = espn_core_total([{k: v for k, v in it.items()} for it in (o or {}).get('items', [])])
        return r
    with ThreadPoolExecutor(8) as ex:
        ev = [x for l in ex.map(dia, dias) for x in l]
    print('ESPN NHL partidos', len(ev), flush=True)
    n = 0
    with gzip.open(os.path.join(OUT, 'nhl_espn_cuotas.jsonl.gz'), 'wt') as f, ThreadPoolExecutor(8) as ex:
        for r in ex.map(odds, ev):
            f.write(json.dumps(r, separators=(',', ':')) + '\n'); n += 1 if r.get('tot') else 0
    print('ESPN NHL con total', n, flush=True)


if MODO == 'fd': fd()
elif MODO == 'nhl': nhl()
elif MODO == 'nhl_espn': nhl_espn()
elif MODO == 'nhl_espn_reciente':
    nhl_espn(dt.date(2025, 8, 2), dt.date.today())
    os.rename(os.path.join(OUT, 'nhl_espn_cuotas.jsonl.gz'), os.path.join(OUT, 'nhl_espn_cuotas2.jsonl.gz'))
elif MODO == 'prueba':
    fd(['2324'])
    nhl(dt.date(2008, 1, 5), dt.date(2008, 1, 20), lim=5)
    os.rename(os.path.join(OUT, 'nhl_arbitros.jsonl.gz'), os.path.join(OUT, 'nhl_2008.jsonl.gz'))
    nhl(dt.date(2024, 1, 5), dt.date(2024, 1, 20), lim=5)
    nhl_espn(dt.date(2023, 11, 1), dt.date(2023, 11, 3))
    for f in ('nhl_2008.jsonl.gz', 'nhl_arbitros.jsonl.gz', 'nhl_espn_cuotas.jsonl.gz'):
        L = [json.loads(x) for x in gzip.open(os.path.join(OUT, f), 'rt')]
        print('==', f, len(L)); print(json.dumps(L[0])[:1500] if L else '-')
    import glob
    j = get('https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=401559375') or {}
    print('ESPN NHL officials', json.dumps((j.get('gameInfo') or {}).get('officials'))[:500])
    print('ESPN NHL box', json.dumps([[s.get('name'), s.get('displayValue')] for t in (j.get('boxscore') or {}).get('teams', []) for s in t.get('statistics', [])])[:800])
# sondeo previo al partido: ¿publica la NHL los árbitros antes del inicio? (partidos de hoy/mañana)
if MODO in ('prueba', 'sondeo'):
    hoy = dt.date.today()
    js = get(f'https://api-web.nhle.com/v1/schedule/{hoy.isoformat()}')
    for wk in ((js or {}).get('gameWeek') or [])[:2]:
        for g in (wk.get('games') or [])[:4]:
            rr = get(f'https://api-web.nhle.com/v1/gamecenter/{g["id"]}/right-rail') or {}
            print('SONDEO', wk.get('date'), g.get('id'), g.get('gameState'), g.get('startTimeUTC'), json.dumps((rr.get('gameInfo') or {}))[:300])
