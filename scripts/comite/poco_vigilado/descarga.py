"""Solo descarga (GitHub Actions) para el inventario de mercados poco vigilados. Uso: python3 -I descarga.py <etapa> <salida.jsonl.gz>
poly     : partidos cerrados de Polymarket en ligas poco vigiladas (mercados, resultado, volumen) + compras y ventas reales de las 48 h previas
kalshi   : series deportivas de Kalshi de deportes menores con nº de mercados, volumen y fechas
espn     : partidos de lacrosse, sóftbol, voleibol, hockey y afines de ESPN que tengan alguna cuota
beisbol  : MLB StatsAPI, Triple-A, Liga Mexicana y ligas de invierno 2021-26: resultado, sede, altitud, abridores y tiempo oficial
Sin carteras ni datos personales. Ante 403 no se insiste."""
import sys, json, gzip, re, time, threading, datetime as dt, urllib.request, urllib.parse, urllib.error, collections
from concurrent.futures import ThreadPoolExecutor
ET, OUT = sys.argv[1:3]; T0 = time.time(); FIN = T0 + 38 * 60; lk = threading.Lock(); sig = {}; N = collections.Counter(); F = gzip.open(OUT, 'wt')
def log(*a): print(f'[{(time.time() - T0) / 60:.1f}]', *a, flush=True)
def get(u, rps=8, n=4):
    h = urllib.parse.urlparse(u).netloc
    for i in range(n):
        if time.time() > FIN or N[h + ' 403'] > 20: return None
        with lk: t = max(time.time(), sig.get(h, 0)); sig[h] = t + 1 / rps
        time.sleep(max(0, t - time.time()))
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (investigacion-deportiva)', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}), timeout=60) as r:
                b = r.read(); N[h] += 1; return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            N[f'{h} {e.code}'] += 1
            if e.code == 429: time.sleep(20 * (i + 1)); continue
            if e.code < 500: return None
        except Exception: N[h + ' err'] += 1
        time.sleep(2 * (i + 1))
def w(r): F.write(json.dumps(r, separators=(',', ':'), ensure_ascii=False) + '\n')
def seg(s):
    try: return int(dt.datetime.fromisoformat(re.sub(r'\+00$', '+00:00', s.replace('Z', '+00:00').replace(' ', 'T', 1))).timestamp())
    except Exception: return None
G = 'https://gamma-api.polymarket.com'
PS = dict(ncaalax=12568, ncaawlax=12569, pll=11262, wll=11263, ncaahockey=12959, ncaabaseball=12791, lmb=12790, lmp=12565, lidom=11973, lvbp=11974, cuba=11971, cpbl=11972, wbc=11249, ufl=12553, cfl=11839, afl=12563, aflw=12564, rlnrl=12451, rlsuper=12452, ruprem=10840, rutopft=10841, ruurc=10881, rueuchamp=10882, rusrp=10883, ruchamp=10884, rusixnat=10880, ruprod2=12571, rurgr=12691, nbasl=12174, bknznbl=12552, cwbb=10471, bknbl=10876, ahl=10699)
def poly():
    J = lambda x: json.loads(x) if isinstance(x, str) else x
    E = []
    for s, i in PS.items():
        n = 0; mt = collections.Counter()
        for off in range(0, 6000, 100):
            L = get(f'{G}/events?series_id={i}&closed=true&limit=100&offset={off}', 6) or []
            for e in L:
                ms = []
                for m in e.get('markets') or []:
                    try: ms.append(dict(id=m['id'], cid=m.get('conditionId'), q=m.get('question'), mt=m.get('sportsMarketType'), l=m.get('line'), lados=J(m.get('outcomes')), res=[float(x) for x in J(m.get('outcomePrices') or '[]')], v=round(float(m.get('volumeNum') or m.get('volume') or 0)), gi=seg(m.get('gameStartTime') or ''), fee=(m.get('feeSchedule') or {}).get('rate'), fon=m.get('feesEnabled')))
                    except Exception: N['malo'] += 1
                    else: mt[m.get('sportsMarketType')] += 1
                if ms: E.append(dict(s=s, ev=e['id'], t=e.get('title'), slug=e.get('slug'), ini=seg(e.get('startTime') or e.get('endDate') or ''), res=e.get('score'), m=ms)); n += 1
            if len(L) < 100: break
        log(s, 'eventos', n, dict(mt.most_common(6)))
    def ops(e):
        c = {m['cid'].lower(): k for k, m in enumerate(e['m']) if m['cid']}; r = []; cur = None; t0 = max([m['gi'] or 0 for m in e['m']] + [0]) or e['ini'] or 0
        for _ in range(25):
            q = dict(event_id=e['ev'], limit=1000, taker_only='true')
            if cur: q['cursor'] = cur
            d = get('https://data-api.polymarket.com/v2/trades?' + urllib.parse.urlencode(q), 12) or {}
            for x in d.get('data') or []:
                k = c.get(str(x.get('condition_id')).lower())
                if k is not None and t0 - 172800 <= x['timestamp'] <= t0: r.append([x['timestamp'], k, x.get('outcome_index'), 'B' if x.get('side') == 'BUY' else 'S', x['price'], round(float(x['size']), 1)])
            cur = (d.get('pagination') or {}).get('next_cursor')
            if not cur: break
        e['ops'] = r; return e
    E.sort(key=lambda e: list(PS).index(e['s']))
    with ThreadPoolExecutor(8) as ex:
        for i, e in enumerate(ex.map(ops, E)):
            w(e)
            if i % 500 == 0: log('operaciones', i, len(E))
K = 'https://api.elections.kalshi.com/trade-api/v2'
def kalshi():
    S = (get(f'{K}/series?category=Sports&limit=6000') or {}).get('series') or []; no = {'Soccer', 'Tennis', 'Golf', 'Esports', 'Chess', 'Motorsport', 'Cricket', 'MMA', 'UFC', 'Boxing', 'Table Tennis'}
    log('series', len(S), collections.Counter(t for s in S for t in s.get('tags') or ['-']).most_common(40))
    Q = [s for s in S if re.search('GAME|TOTAL|SPREAD|MATCH|WINNER', s['ticker']) and not (set(s.get('tags') or []) & no) and not re.match('KX(NBA|NFL|MLB|NHL|NCAAMB|NCAAF|WNBA|MVE)', s['ticker'])]; log('a mirar', len(Q))
    def una(s):
        M = []
        for p in ('markets?status=settled&', 'historical/markets?'):
            c = ''
            for _ in range(4):
                d = get(f'{K}/{p}series_ticker={s["ticker"]}&limit=1000' + (f'&cursor={c}' if c else ''), 9) or {}; M += d.get('markets') or []; c = d.get('cursor')
                if not c: break
        f = [m.get('close_time') or '' for m in M]
        return dict(serie=s['ticker'], titulo=s.get('title'), tags=s.get('tags'), n=len(M), ev=len({m['event_ticker'] for m in M}), vol=round(sum(float(m.get('volume_fp') or m.get('volume') or 0) for m in M)), desde=min(f, default='')[:10], hasta=max(f, default='')[:10], ej=M[0].get('title') if M else None)
    with ThreadPoolExecutor(6) as ex:
        for r in ex.map(una, Q):
            w(r)
            if r['n']: log(r['serie'], r['n'], r['ev'], r['vol'], r['desde'], r['hasta'])
def espn():
    SI, CO = 'https://site.api.espn.com/apis/site/v2/sports', 'https://sports.core.api.espn.com/v2/sports'
    L = [('hockey/mens-college-hockey', 1), ('lacrosse/mens-college-lacrosse', 1), ('lacrosse/pll', 1), ('lacrosse/nll', 1), ('football/ufl', 1), ('football/cfl', 1), ('hockey/womens-college-hockey', 5), ('lacrosse/womens-college-lacrosse', 4), ('baseball/college-softball', 6), ('volleyball/womens-college-volleyball', 6), ('volleyball/mens-college-volleyball', 6), ('field-hockey/womens-college-field-hockey', 8), ('hockey/pwhl', 2), ('basketball/nba-development', 6), ('baseball/mexican-winter-league', 3), ('baseball/venezuelan-winter-league', 3), ('baseball/dominican-winter-league', 3), ('baseball/puerto-rican-winter-league', 3), ('baseball/caribbean-series', 1), ('baseball/world-baseball-classic', 1)]
    for l, paso in L:
        s, g = l.split('/'); P = {}
        with ThreadPoolExecutor(6) as ex:
            for d in ex.map(lambda ym: get(f'{SI}/{l}/scoreboard?dates={ym[0]}{ym[1]:02d}&limit=900', 6), [(y, m) for y in (2024, 2025, 2026) for m in range(1, 13)]):
                P.update({e['id']: e for e in (d or {}).get('events') or [] if e.get('id')})
            X = sorted(P.values(), key=lambda e: e['date'])[::paso]; n = 0
            def cu(e): return e, ((get(f"{CO}/{s}/leagues/{g}/events/{e['id']}/competitions/{e['id']}/odds?limit=50", 12) or {}).get('items') or [])
            for e, it in ex.map(cu, X):
                C = e['competitions'][0]; q = {x['homeAway']: x for x in C['competitors']}
                if len(q) < 2: continue
                n += bool(it)
                w(dict(l=g, id=e['id'], t=e['date'], est=e['status']['type']['name'], neu=C.get('neutralSite'), sede=(C.get('venue') or {}).get('fullName'), ciu=((C.get('venue') or {}).get('address') or {}).get('city'), h=q['home']['team'].get('displayName'), a=q['away']['team'].get('displayName'), gh=q['home'].get('score'), ga=q['away'].get('score'), lh=[x.get('value') for x in q['home'].get('linescores') or []], la=[x.get('value') for x in q['away'].get('linescores') or []],
                       od=[{k: x.get(k) for k in ('overUnder', 'overOdds', 'underOdds', 'spread')} | dict(c=(x.get('provider') or {}).get('name'), ho=x.get('homeTeamOdds', {}).get('moneyLine'), ao=x.get('awayTeamOdds', {}).get('moneyLine'), hs=x.get('homeTeamOdds', {}).get('spreadOdds'), as_=x.get('awayTeamOdds', {}).get('spreadOdds'), ap=(x.get('open') or {}).get('total', {}).get('american')) for x in it]))
        log(l, 'partidos', len(P), 'mirados', len(X), 'con cuota', n)
def voley():
    # todos los partidos de voleibol universitario 2025-26 por semanas (sin cuotas: solo calendario, sede y resultado)
    for l in ('volleyball/womens-college-volleyball', 'volleyball/mens-college-volleyball'):
        P = {}; dias = [dt.date(y, 8 if 'womens' in l else 1, 1) + dt.timedelta(k) for y in (2025, 2026) for k in range(150)]
        with ThreadPoolExecutor(6) as ex:
            for d in ex.map(lambda f: get(f'https://site.api.espn.com/apis/site/v2/sports/{l}/scoreboard?dates={f:%Y%m%d}&groups=90&limit=500', 6), dias): P.update({e['id']: e for e in (d or {}).get('events') or [] if e.get('id')})
        for e in P.values():
            C = e['competitions'][0]; q = {x['homeAway']: x for x in C['competitors']}; v = C.get('venue') or {}
            if len(q) == 2: w(dict(l=l.split('/')[1], id=e['id'], t=e['date'], est=e['status']['type']['name'], neu=C.get('neutralSite'), sede=v.get('fullName'), ciu=(v.get('address') or {}).get('city'), edo=(v.get('address') or {}).get('state'), **{k + z: (q[n]['team'].get(c)) for k, n in (('h', 'home'), ('a', 'away')) for z, c in (('', 'displayName'), ('id', 'id'), ('ab', 'abbreviation'), ('loc', 'location'))}, gh=q['home'].get('score'), ga=q['away'].get('score'), lh=[x.get('value') for x in q['home'].get('linescores') or []], la=[x.get('value') for x in q['away'].get('linescores') or []], rk=[(x.get('curatedRank') or {}).get('current') for x in (q['home'], q['away'])]))
        log(l, len(P))
def beisbol():
    for sp in (11, 23, 17):
        for y in range(2021, 2027):
            n = 0
            for m in range(1, 13):
                a = dt.date(y, m, 1); b = (a + dt.timedelta(32)).replace(day=1) - dt.timedelta(1)
                d = get(f'https://statsapi.mlb.com/api/v1/schedule?sportId={sp}&startDate={a}&endDate={b}&hydrate=venue(location,fieldInfo),weather,probablePitcher,officials,linescore', 3) or {}
                for D in d.get('dates') or []:
                    for g in D['games']:
                        if (g.get('status') or {}).get('codedGameState') not in ('F', 'O'): continue
                        v = g.get('venue') or {}; Lc = v.get('location') or {}; c = Lc.get('defaultCoordinates') or {}; t = g['teams']; x = g.get('weather') or {}; ls = g.get('linescore') or {}
                        w(dict(sp=sp, pk=g['gamePk'], lg=(g.get('league') or {}).get('name'), tipo=g.get('gameType'), f=g.get('officialDate'), t=g['gameDate'], dn=g.get('dayNight'), dh=g.get('doubleHeader'), gn=g.get('gameNumber'), sg=g.get('seriesGameNumber'), sn=v.get('name'), sid=v.get('id'), lat=c.get('latitude'), lon=c.get('longitude'), alt=Lc.get('elevation'), az=Lc.get('azimuthAngle'), techo=(v.get('fieldInfo') or {}).get('roofType'), h=t['home']['team'].get('name'), a=t['away']['team'].get('name'), hid=t['home']['team'].get('id'), aid=t['away']['team'].get('id'), rh=t['home'].get('score'), ra=t['away'].get('score'), ph=(t['home'].get('probablePitcher') or {}).get('id'), pa=(t['away'].get('probablePitcher') or {}).get('id'), inn=ls.get('currentInning'), prog=ls.get('scheduledInnings'), ump=[(o.get('official') or {}).get('id') for o in g.get('officials') or [] if (o.get('officialType') or '').startswith('Home')], tmp=x.get('temp'), vi=x.get('wind'), cond=x.get('condition'))); n += 1
            log(sp, y, n)
{'poly': poly, 'kalshi': kalshi, 'espn': espn, 'voley': voley, 'beisbol': beisbol}[ET]()
F.close(); log('hecho', dict(N))
