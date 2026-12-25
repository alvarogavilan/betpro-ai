"""Descargas de directo_sucesos (solo datos públicos y gratuitos, sin registro).
  python3 descarga.py kalshi <mlb|nhl|nfl|ncaaf|futbol>    velas de 1 min con compra/venta reales de total, hándicap y ganador (sin filtro de volumen)
  python3 descarga.py mlb <desde> <hasta>                   StatsAPI, lanzamiento a lanzamiento con su hora
  python3 descarga.py nhl <desde> <hasta>                   NHL API (coordenadas, portero) + hora real de ESPN
  python3 descarga.py fa  <nfl|college-football> <desde> <hasta>   ESPN jugada a jugada
  python3 descarga.py futbol <espn_totales.jsonl.gz>        ESPN comentario de los partidos ya casados con Polymarket
TROZO/TROZOS reparten el trabajo; SALIDA = carpeta."""
import gzip, json, os, re, sys, threading, time, zlib
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from red import bajar, kal, kal_pag, log, STATS
T, N = int(os.environ.get('TROZO', 0)), len(json.loads(os.environ.get('TROZOS', '[0]')))
SAL = os.environ.get('SALIDA', '.'); LIM = time.time() + 60 * float(os.environ.get('MINUTOS', '320')); L = threading.Lock()
QUE = sys.argv[1]
ts = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
mio = lambda k: zlib.crc32(str(k).encode()) % N == T
SER = dict(mlb=['KXMLBTOTAL', 'KXMLBGAME'], nhl=['KXNHLTOTAL', 'KXNHLGAME'], nfl=['KXNFLTOTAL', 'KXNFLSPREAD', 'KXNFLGAME'], ncaaf=['KXNCAAFTOTAL', 'KXNCAAFSPREAD', 'KXNCAAFGAME'])
HORAS = dict(mlb=5.5, nhl=4, nfl=4.5, ncaaf=5, futbol=3)


def fich(n): return gzip.open(os.path.join(SAL, n), 'wt', compresslevel=6)


def dias(a, b):
    a, b = date.fromisoformat(a), date.fromisoformat(b)
    return [a + timedelta(i) for i in range((b - a).days + 1)]


def velas():
    dep = sys.argv[2]; ser = SER.get(dep)
    if not ser:
        ser = []
        for s in (kal('/series', category='Sports') or {}).get('series') or []:
            if s['ticker'].endswith('TOTAL') and re.search(r'soccer', json.dumps([s.get('tags'), s.get('title')]), re.I) and not re.search(r'(1H|2H|TEAM)TOTAL$', s['ticker']): ser.append(s['ticker'])
        log('series de fútbol', len(ser), ser)
    M = {}; vis = set()
    for s in ser:
        for path, q in (('/markets', dict(status='settled')), ('/historical/markets', {})):
            for m in kal_pag(path, 'markets', series_ticker=s, limit=1000, **q):
                k = m['ticker']; j = k.split('-')[1]
                if k in vis or not mio(j): continue
                vis.add(k); M.setdefault(j, []).append(dict(k=k, e=m['event_ticker'], n=m.get('yes_sub_title'), t=m.get('title'), l=m.get('floor_strike'), o=m.get('occurrence_datetime') or m.get('expected_expiration_time'),
                                                          c=m.get('close_time'), r=m.get('result'), h=int(path != '/markets')))
        log(s, len(vis), dict(STATS))
    f = fich(f'kal_{dep}_{T}.jsonl.gz'); n = [0]

    def cen(d): v = (d or {}).get('close_dollars'); v = (d or {}).get('close') if v is None else v; return None if v is None else round(float(v) * 100, 1)

    def limpia(vs):
        r, u = [], None
        for v in sorted(vs or [], key=lambda v: v['end_period_ts']):
            x = [int(v['end_period_ts']), cen(v.get('yes_bid')), cen(v.get('yes_ask'))]
            if u is None or x[1:] != u: r.append(x)
            u = x[1:]
        return r

    def partido(j):
        if time.time() > LIM: return
        xs = M[j]; fin = int(max(ts(x['c']) for x in xs)); ini = fin - int(HORAS[dep] * 3600); rec = [x for x in xs if not x['h']]; V = {}
        for i in range(0, len(rec), 30):
            d = kal('/markets/candlesticks', market_tickers=','.join(x['k'] for x in rec[i:i + 30]), start_ts=ini, end_ts=fin, period_interval=1) or {}
            for x in d.get('markets') or []: V[x.get('market_ticker') or x.get('ticker')] = x.get('candlesticks')
        for x in xs:
            if x['h']: V[x['k']] = (kal(f"/historical/markets/{x['k']}/candlesticks", start_ts=ini, end_ts=fin, period_interval=1) or {}).get('candlesticks')
        with L:
            for x in xs:
                v = limpia(V.get(x['k']))
                if v: f.write(json.dumps(dict(x, v=v), separators=(',', ':'), ensure_ascii=False) + '\n')
            n[0] += 1
            if n[0] % 100 == 0: log('partidos', n[0], '/', len(M), dict(STATS)); f.flush()
    with ThreadPoolExecutor(8) as ex: list(ex.map(partido, sorted(M, key=lambda j: zlib.crc32((j + 'x').encode()))))
    f.close(); log('FIN', n, 'por tiempo' if time.time() > LIM else 'completo')


def mlb():
    B = 'https://statsapi.mlb.com/api/'; G = {}
    for d in dias(*sys.argv[2:4])[::7]:
        q = bajar(f"{B}v1/schedule?sportId=1&startDate={d}&endDate={d + timedelta(6)}") or {}
        for x in q.get('dates') or []:
            for g in x['games']:
                if g['gameType'] in 'RFDLW' and g['status']['abstractGameState'] == 'Final': G[g['gamePk']] = g['gameDate']
    ks = sorted(k for k in G if mio(k)); log('partidos', len(G), 'de este trozo', len(ks)); f = fich(f'mlb_{T}.jsonl.gz'); n = [0]

    def uno(k):
        if time.time() > LIM: return
        q = bajar(f'{B}v1.1/game/{k}/feed/live', 6)
        if not q: return
        g, v = q['gameData'], q['liveData']; P = []
        for p in v['plays']['allPlays']:
            a, m = p['about'], p['matchup']; E = []
            for e in p['playEvents']:
                d = e.get('details') or {}
                if e.get('isPitch'):
                    y = e.get('pitchData') or {}; c = y.get('coordinates') or {}; h = e.get('hitData') or {}
                    E.append(['P', e.get('startTime'), (d.get('type') or {}).get('code'), y.get('startSpeed'), c.get('pX'), c.get('pZ'), y.get('strikeZoneTop'), y.get('strikeZoneBottom'), (d.get('call') or {}).get('code'),
                              h.get('launchSpeed'), h.get('launchAngle')])
                else: E.append(['A', e.get('startTime'), d.get('eventType') or d.get('event'), (d.get('description') or '')[:90], (e.get('player') or {}).get('id')])
            r = p['result']; P.append([a['inning'], int(a['isTopInning']), m['pitcher']['id'], (m.get('batSide') or {}).get('code'), r.get('eventType'), r.get('awayScore'), r.get('homeScore'), a.get('startTime'), a.get('endTime'), (p.get('count') or {}).get('outs'), E])
        o = [x['official'].get('id') for x in (v.get('boxscore') or {}).get('officials') or [] if x.get('officialType') == 'Home Plate']
        r = dict(id=k, t=g['datetime'].get('dateTime'), a=g['teams']['away']['abbreviation'], h=g['teams']['home']['abbreviation'], na=g['teams']['away']['name'], nh=g['teams']['home']['name'], sede=g['venue']['name'], w=g.get('weather'), info=g.get('gameInfo'),
                 arb=o[0] if o else None, est=g['status'].get('detailedState'), fin=[v['linescore']['teams']['away'].get('runs'), v['linescore']['teams']['home'].get('runs')], ent=v['linescore'].get('currentInning'), p=P)
        with L:
            f.write(json.dumps(r, separators=(',', ':'), ensure_ascii=False) + '\n'); n[0] += 1
            if n[0] % 200 == 0: log(n, dict(STATS))
    with ThreadPoolExecutor(6) as ex: list(ex.map(uno, ks))
    f.close(); log('FIN', n, dict(STATS))


E = 'https://site.api.espn.com/apis/site/v2/sports/'


def tabla_espn(ruta, ds, extra=''):
    G = {}
    def dia(d): return (bajar(f'{E}{ruta}/scoreboard?dates={d:%Y%m%d}&limit=300{extra}', 6) or {}).get('events') or []
    with ThreadPoolExecutor(6) as ex:
        for ev in ex.map(dia, ds):
            for e in ev:
                if ((e.get('status') or {}).get('type') or {}).get('completed'): G[e['id']] = e
    return G


def cab(e):
    c = e['competitions'][0]
    return dict(id=e['id'], t=e['date'], tipo=(e.get('season') or {}).get('type'), eq={x['homeAway']: dict(id=x['team']['id'], ab=x['team'].get('abbreviation'), n=x['team'].get('displayName'), p=x.get('score'), lin=[y.get('value') for y in x.get('linescores') or []]) for x in c['competitors']})


def jugadas(q):
    ps = q.get('plays') or [p for d in ((q.get('drives') or {}).get('previous') or []) for p in d.get('plays') or []]
    return [[p.get('wallclock'), (p.get('period') or {}).get('number'), (p.get('clock') or {}).get('displayValue'), p.get('homeScore'), p.get('awayScore'), (p.get('type') or {}).get('text'), ((p.get('team') or (p.get('start') or {}).get('team') or {})).get('id'),
             p.get('statYardage'), (p.get('text') or '')[:160], int(bool(p.get('scoringPlay'))), (p.get('start') or {}).get('yardsToEndzone'), (p.get('start') or {}).get('down')] for p in ps]


def lote(nombre, G, uno):
    ks = sorted(k for k in G if mio(k)); log('partidos', len(G), 'de este trozo', len(ks)); n = 0
    with fich(nombre) as f, ThreadPoolExecutor(6) as ex:
        for r in ex.map(lambda k: uno(G[k]) if time.time() < LIM else None, ks):
            if r: f.write(json.dumps(r, separators=(',', ':'), ensure_ascii=False) + '\n'); n += 1
            if n % 200 == 0: log(n, dict(STATS))
    log('FIN', n, dict(STATS))


def fa():
    lig = sys.argv[2]; G = tabla_espn('football/' + lig, dias(*sys.argv[3:5]), '&groups=80' if lig != 'nfl' else '')
    def uno(e):
        q = bajar(f"{E}football/{lig}/summary?event={e['id']}", 6)
        return q and dict(cab(e), pick=[{z: o.get(z) for z in ('details', 'overUnder', 'spread')} for o in q.get('pickcenter') or []], p=jugadas(q))
    lote(f'fa_{lig}_{T}.jsonl.gz', G, uno)


def nhl():
    ds = dias(*sys.argv[2:4]); G = tabla_espn('hockey/nhl', ds); X = {}
    for d in ds[::7]:
        for w in (bajar(f'https://api-web.nhle.com/v1/schedule/{d}', 5) or {}).get('gameWeek') or []:
            for g in w['games']: X[(w['date'], g['homeTeam']['abbrev'])] = g['id']
    AB = {'TB': 'TBL', 'NJ': 'NJD', 'SJ': 'SJS', 'LA': 'LAK', 'UTAH': 'UTA'}
    def uno(e):
        q = bajar(f"{E}hockey/nhl/summary?event={e['id']}", 6); r = cab(e)
        if not q: return None
        r['pick'] = [{z: o.get(z) for z in ('overUnder', 'spread')} for o in q.get('pickcenter') or []]; r['p'] = [x[:9] for x in jugadas(q)]
        h = r['eq']['home']['ab']; d = date.fromisoformat(r['t'][:10])
        for dd in (d, d - timedelta(1)):
            k = X.get((str(dd), AB.get(h, h)))
            if k: break
        z = k and bajar(f'https://api-web.nhle.com/v1/gamecenter/{k}/play-by-play', 5)
        if z:
            r['nid'] = k; r['nh'], r['na'] = z['homeTeam']['id'], z['awayTeam']['id']
            r['x'] = [[p['periodDescriptor']['number'], p.get('timeInPeriod'), p.get('typeDescKey'), p.get('situationCode')] + [(p.get('details') or {}).get(c) for c in ('eventOwnerTeamId', 'xCoord', 'yCoord', 'shotType', 'goalieInNetId', 'duration', 'zoneCode')] + [p.get('homeTeamDefendingSide')]
                      for p in z.get('plays') or [] if p.get('typeDescKey') in ('goal', 'shot-on-goal', 'missed-shot', 'penalty', 'period-start', 'period-end')]
        return r
    lote(f'nhl_{T}.jsonl.gz', G, uno)


def futbol():
    G = {}
    for l in gzip.open(sys.argv[2], 'rt'):
        r = json.loads(l)
        if r.get('ok'): G[r['espn']] = r
    def uno(e):
        q = bajar(f"{E}soccer/{e['liga']}/summary?event={e['espn']}", 6)
        if not q: return None
        K = [[k.get('wallclock'), (k.get('period') or {}).get('number'), (k.get('clock') or {}).get('displayValue'), (k.get('type') or {}).get('text'), (k.get('team') or {}).get('id')] for k in q.get('keyEvents') or []]
        C = [[c.get('sequence'), (c.get('time') or {}).get('displayValue'), (c.get('play') or {}).get('wallclock'), ((c.get('play') or {}).get('type') or {}).get('text'), (c.get('text') or '')[:200]] for c in q.get('commentary') or []]
        pt = [a['athlete'].get('displayName') for r in q.get('rosters') or [] for a in r.get('roster') or [] if (a.get('position') or {}).get('abbreviation') == 'G']
        eq = [[(t.get('team') or {}).get('id'), (t.get('team') or {}).get('displayName'), t.get('homeAway')] for t in (q.get('boxscore') or {}).get('teams') or []]
        return dict(id=e['id'], espn=e['espn'], liga=e['liga'], t=e['fecha'], eq=eq, k=K, c=C, por=pt)
    lote(f'fut_{T}.jsonl.gz', G, uno)


dict(kalshi=velas, mlb=mlb, nhl=nhl, fa=fa, futbol=futbol)[QUE]()
