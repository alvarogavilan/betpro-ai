"""Descargas para futbol_derivados (se ejecuta en Actions). Uso: python3 datos.py <etapa> <dir>
  kalshi_artefacto  recorta a fútbol el artefacto del run kalshi-comite 48197331632 (ya descargado por el comité)
  sonda             ¿hay precio gratuito de derivados en ESPN (propBets de DraftKings), Kalshi (series de fútbol) y fútbol sala/playa?
"""
import sys, os, json, gzip, re, time, subprocess, zipfile, urllib.request, urllib.error, collections
ET, DIR = sys.argv[1], sys.argv[2]


def get(u, n=4):
    for i in range(n):
        try:
            r = urllib.request.Request(u, headers={'User-Agent': 'betpro-biblioteca/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(r, timeout=40) as f:
                b = f.read()
                return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504): return {'_http': e.code}
        except Exception as e:
            err = str(e)
        time.sleep(3 * 2 ** i)
    return {'_http': 'fallo'}


FUT = re.compile(r'EPL|LALIGA|UCL|UEL|UECL|BUNDES|SERIEA|SERIEB|LIGUE|MLS|SOCC|FIFA|LIGA|EFL|EREDI|COPA|NWSL|SAUDI|INTLF|WCQ|KXWC|BRASIL|COPPA|FACUP|DFB|SUPERLIG|JLEAGUE|KLEAGUE|ALEAGUE|AFCON|EURO|CONCACAF|LIBERT|SUDAM|SCOT|BELG|DENMARK|SWISS|EKSTRA|HNL|CHNSL|ARG|MEX|URY|CHL|COL|PER|ECU|UEFA|FUTSAL|BEACH')

if ET == 'kalshi_artefacto':
    z = f'{DIR}/../k.zip'
    with open(z, 'wb') as f:
        subprocess.run(['gh', 'api', f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/artifacts/16248849407/zip"], stdout=f, check=True)
    zf = zipfile.ZipFile(z); print([(i.filename, i.file_size) for i in zf.infolist()])
    nom = next(i.filename for i in zf.infolist() if 'kalshi_mercados' in i.filename)
    S = collections.Counter(); n = k = 0; ej = {}
    with zf.open(nom) as raw, gzip.open(raw, 'rt') as f, gzip.open(f'{DIR}/kalshi_futbol.jsonl.gz', 'wt') as o:
        for l in f:
            n += 1; m = json.loads(l)
            s = next((str(m[c]) for c in ('serie', 's', 'series', 'series_ticker') if m.get(c)), str(m.get('ticker') or m.get('t') or '')).split('-')[0]
            if n < 4: print(l[:1500])
            S[s] += 1
            if 'soccer' in l.lower() or 'futbol' in l.lower() or FUT.search(s): o.write(l); k += 1; ej.setdefault(s, l[:300])
    json.dump(S.most_common(), open(f'{DIR}/kalshi_series.json', 'w'))
    print(n, k, len(S))
elif ET == 'sonda':
    B = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues'
    for liga, dias in (('eng.1', '20261212-20261214'), ('esp.1', '20260912-20260914'), ('eng.1', '20260214-20260216'), ('fifa.world', '20260620-20260621')):
        e = get(f'https://site.api.espn.com/apis/site/v2/sports/soccer/{liga}/scoreboard?dates={dias}')
        for ev in (e.get('events') or [])[:2]:
            i = ev['id']
            od = get(f'{B}/{liga}/events/{i}/competitions/{i}/odds?limit=50')
            print('==', liga, i, ev.get('name'), ev.get('date'), 'odds', od.get('_http'), [(x.get('provider', {}).get('id'), x.get('provider', {}).get('name'), sorted(x)) for x in od.get('items', [])][:6])
            for x in od.get('items', []):
                pid = x['provider']['id']
                for p in (1, 2, 3, 4):
                    pb = get(f'{B}/{liga}/events/{i}/competitions/{i}/odds/{pid}/propBets?limit=100&page={p}')
                    if not pb.get('items'): 
                        print('   prov', pid, 'propBets', pb.get('_http'), pb.get('count')); break
                    if p == 1: print('   prov', pid, 'count', pb.get('count'), json.dumps(pb['items'][0])[:900])
                    print('      tipos', collections.Counter((y.get('type', {}).get('name') or str(y.get('type')))[:50] for y in pb['items']).most_common(40))
                    if p >= pb.get('pageCount', 1): break
    K = 'https://api.elections.kalshi.com/trade-api/v2'
    s = get(f'{K}/series?category=Sports')
    ss = [(x['ticker'], x.get('title')) for x in s.get('series', []) if 'Soccer' in (x.get('tags') or []) or FUT.search(x['ticker'])]
    print('series kalshi futbol', len(ss)); print(ss)
    print('futsal/playa kalshi', [x['title'] for x in s.get('series', []) if re.search('futsal|beach', str(x.get('title')), re.I)])
    sp = get('https://gamma-api.polymarket.com/sports')
    print('poly sports', [x.get('sport') for x in sp if isinstance(x, dict)])
    for t in ('futsal', 'beach-soccer', 'beach soccer'):
        r = get(f'https://gamma-api.polymarket.com/public-search?q={t.replace(" ", "%20")}&limit_per_type=20')
        print('poly busca', t, [(e.get('title'), e.get('volume')) for e in (r.get('events') or [])][:20])
    r = get('https://api.smarkets.com/v3/events/?state=upcoming&type_domain=futsal&limit=20'); print('smk futsal', str(r)[:500])
elif ET == 'espn_props':
    B = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues'
    for liga, dia in (('eng.1', '20261213'), ('eng.1', '20261010'), ('esp.1', '20260920'), ('eng.1', '20260221'), ('eng.1', '20251108'), ('fifa.world', '20260620')):
        e = get(f'https://site.api.espn.com/apis/site/v2/sports/soccer/{liga}/scoreboard?dates={dia}')
        print('==', liga, dia, e.get('_http'), len(e.get('events') or []))
        for ev in (e.get('events') or [])[:1]:
            i = ev['id']; od = get(f'{B}/{liga}/events/{i}/competitions/{i}/odds?limit=50')
            for x in od.get('items', []) or []:
                pid = x['provider']['id']; pb = get(f'{B}/{liga}/events/{i}/competitions/{i}/odds/{pid}/propBets?limit=200')
                print('  ', ev.get('name'), pid, x['provider'].get('name'), 'claves', sorted(x)[:25], 'props', pb.get('_http'), pb.get('count'), collections.Counter((y.get('type', {}).get('name') or '?')[:40] for y in pb.get('items', []) or []).most_common(30))
                if pb.get('items'): print('     ej', json.dumps(pb['items'][0])[:700])
elif ET == 'espn_dk':
    # cuotas de derivados de DraftKings publicadas por la API de ESPN (apertura y última) + estadística final del partido
    import concurrent.futures as cf, threading, datetime as dt
    B = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues'; S = 'https://site.api.espn.com/apis/site/v2/sports/soccer'
    LIG = ('eng.1 esp.1 ita.1 ger.1 fra.1 uefa.champions uefa.europa uefa.europa.conf eng.2 usa.1 mex.1 ned.1 por.1 esp.2 ita.2 ger.2 fra.2 bel.1 tur.1 sco.1 bra.1 arg.1 fifa.world uefa.nations '
           'eng.3 eng.4 eng.5 gre.1 den.1 nor.1 swe.1 aut.1 sui.1 aus.1 jpn.1 chn.1 col.1 chi.1 ksa.1 eng.league_cup eng.fa esp.copa_del_rey ita.coppa_italia ger.dfb_pokal fra.coupe_de_france '
           'conmebol.libertadores conmebol.sudamericana concacaf.leagues.cup eng.w.1 usa.nwsl uefa.wchampions fifa.friendly').split()
    T0 = time.time(); FIN = T0 + 60 * float(os.environ.get('MINUTOS', '280')); paso = [0.0]; lk = threading.Lock()
    def g(u):
        with lk: t = max(time.time(), paso[0]); paso[0] = t + 0.11
        time.sleep(max(0, t - time.time())); return get(u)
    hechos = set(); sal = f'{DIR}/espn_dk.jsonl.gz'
    def juegos(l):
        # el rango de fechas devuelve 0 partidos: se pide día a día
        d0 = dt.date(2026, 6, 11) if l == 'fifa.world' else dt.date(2026, 8, 1); dias = [d0 + dt.timedelta(days=x) for x in range((dt.date(2026, 7, 20) - d0).days if l == 'fifa.world' else (dt.date(2026, 12, 21) - d0).days + 1)]
        with cf.ThreadPoolExecutor(8) as ex2: rs = list(ex2.map(lambda d: g(f'{S}/{l}/scoreboard?dates={d:%Y%m%d}&limit=300'), dias))
        out = list({e['id']: (l, e['id'], e['date'], e['name']) for r in rs for e in r.get('events') or [] if e.get('status', {}).get('type', {}).get('completed')}.values())
        return out
    NO = re.compile('Tackles|Assists|First Goalscorer|Last Goalscorer|2\\+ Goals|3\\+ Goals|Passes|Red Card')
    def limpia(y):
        r = {'k': y.get('type', {}).get('name'), 'u': y.get('lastUpdated')}
        for c in ('athlete', 'team'):
            if isinstance(y.get(c), dict): r[c[0]] = (re.search(r'/(?:athletes|teams)/(\d+)', y[c].get('$ref', '')) or [None, None])[1]
        for c in ('current', 'open', 'close'):
            if isinstance(y.get(c), dict): r[c] = {q: (z.get('decimal') or z.get('value') or z.get('displayValue')) if isinstance(z, dict) else z for q, z in y[c].items()}
        for c, z in y.items():
            if c not in ('competition', 'provider', 'type', 'lastUpdated', 'athlete', 'team', 'current', 'open', 'close', '$ref'): r[c] = z
        return r
    def uno(e):
        if time.time() > FIN: return None
        l, i, f, n = e; od = g(f'{B}/{l}/events/{i}/competitions/{i}/odds?limit=20'); pr = [x for x in od.get('items') or [] if x['provider']['id'] == '100' and x.get('propBets')]
        if not pr: return {'ev': i, 'l': l, 'sin': 1}
        ps = []; p = 1
        while p < 12:
            r = g(f'{B}/{l}/events/{i}/competitions/{i}/odds/100/propBets?limit=200&page={p}'); ps += [limpia(y) for y in r.get('items') or [] if not NO.search(str(y.get('type', {}).get('name')))]
            if p >= (r.get('pageCount') or 1): break
            p += 1
        x = pr[0]; m = {c: x.get(c) for c in ('spread', 'overUnder', 'overOdds', 'underOdds', 'open', 'close')}
        for c in ('homeTeamOdds', 'awayTeamOdds', 'drawOdds'): m[c] = {q: z for q, z in (x.get(c) or {}).items() if q in ('moneyLine', 'spreadOdds', 'open', 'close')}
        s = g(f'{S}/{l}/summary?event={i}'); c = ((s.get('header') or {}).get('competitions') or [{}])[0]
        res = [dict(id=q.get('id'), lado=q.get('homeAway'), g=q.get('score'), ls=[z.get('displayValue') for z in q.get('linescores') or []]) for q in c.get('competitors') or []]
        st = {q['team']['id']: {z['name']: z.get('displayValue') for z in q.get('statistics') or []} for q in (s.get('boxscore') or {}).get('teams') or []}
        ke = [(q.get('type', {}).get('type'), q.get('clock', {}).get('displayValue'), q.get('period', {}).get('number'), (q.get('team') or {}).get('id'), [z.get('athlete', {}).get('id') for z in q.get('participants') or []]) for q in s.get('keyEvents') or [] if re.search('goal|card|penalt', str(q.get('type', {}).get('type')))]
        al = [z['athlete']['id'] for q in s.get('rosters') or [] for z in q.get('roster') or [] if z.get('starter') or z.get('subbedIn')]
        ref = [o.get('displayName') for o in (s.get('gameInfo') or {}).get('officials') or []]
        return dict(ev=i, l=l, f=f, n=n, st=c.get('status', {}).get('type', {}).get('name'), m=m, ps=ps, res=res, stats=st, ke=ke, jug=al, ref=ref[:1])
    k = n = 0
    with gzip.open(sal, 'wt') as o, cf.ThreadPoolExecutor(8) as ex:
        for l in LIG:
            js = juegos(l); b = 0
            for r in ex.map(uno, js):
                if r and not r.get('sin'):
                    o.write(json.dumps(r, separators=(',', ':')) + '\n'); k += 1; b += 1
                    if k <= 2: print(json.dumps(r)[:1500])
            print(l, 'partidos', len(js), 'con derivados', b, round((time.time() - T0) / 60), 'min', flush=True)
            if time.time() > FIN: break
    print('total', k, os.path.getsize(sal))
