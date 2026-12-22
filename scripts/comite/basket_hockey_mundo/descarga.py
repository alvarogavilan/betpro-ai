"""Datos para el estudio de baloncesto fuera de la NBA y hockey fuera de la NHL (22/12/2026). Corre en GitHub Actions
(workflow basket-hockey-mundo). Solo APIs públicas, sin clave, a ritmo lento; ante 403 no se insiste.

  sonda       qué ligas de ESPN traen cuotas, qué calendarios públicos responden y qué conjuntos abiertos hay en Hugging Face
  kseries     series de baloncesto y hockey de Kalshi con número de mercados liquidados y volumen
  kops        mercados liquidados y operaciones reales PREVIAS al partido de las series dadas en SERIES
  poly        operaciones previas (≤72 h antes) de Polymarket: release poly-operaciones + las que falten por data-api v2
  espn        partidos y cuotas core de ESPN de la liga LIGA (p. ej. womens-college-basketball) y temporadas TEMPS
  euroliga    calendario y resultados por cuartos de Euroliga y Eurocup (API pública del organizador)

Uso: python3 descarga.py <etapa> <dir>"""
import sys, os, json, gzip, time, re, subprocess, calendar, collections, concurrent.futures as cf, threading
import urllib.request, urllib.error, urllib.parse
ET, DIR = sys.argv[1], sys.argv[2]
T0 = time.time(); LIM = 60 * float(os.environ.get('MINUTOS', '300'))
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
REPO = os.environ.get('GITHUB_REPOSITORY', 'alvarogavilan/betpro-ai')
os.makedirs(DIR, exist_ok=True)
_l = threading.Lock(); _sig = [0.0]; VETADOS = set(); ERR = collections.Counter()


def get(url, n=6, paso=0.1, callar=False):
    host = urllib.parse.urlparse(url).netloc
    for i in range(n):
        if host in VETADOS: return None
        with _l:
            a = time.time(); t = max(a, _sig[0]); _sig[0] = t + paso
        if t > a: time.sleep(t - a)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            ERR[(host, e.code)] += 1
            if e.code == 403 and not callar: VETADOS.add(host); print('403 → no se insiste:', host, flush=True); return None
            if e.code in (429, 500, 502, 503, 504) and i < n - 1: time.sleep(4 * 2 ** i); continue
            if not callar and ERR[(host, e.code)] < 6: print('HTTP', e.code, url[:170], flush=True)
            return None
        except Exception as ex:
            if i < n - 1: time.sleep(2 * 2 ** i); continue
            print('fallo', type(ex).__name__, url[:140], flush=True); return None


K = 'https://api.elections.kalshi.com/trade-api/v2'


def pag(path, params, clave, tope=10 ** 9, paso=0.12):
    cur, out = None, []
    while len(out) < tope:
        d = get(f'{K}{path}?' + urllib.parse.urlencode(dict(params, **({'cursor': cur} if cur else {}))), paso=paso)
        if not d: break
        out += d.get(clave) or []; cur = d.get('cursor')
        if not cur or time.time() - T0 > LIM: break
    return out


def ts(s):
    if not s: return None
    try: return calendar.timegm(time.strptime(str(s)[:19], '%Y-%m-%dT%H:%M:%S'))
    except Exception:
        try: return calendar.timegm(time.strptime(str(s)[:16], '%Y-%m-%dT%H:%M'))
        except Exception: return None


MESES = dict(JAN=1, FEB=2, MAR=3, APR=4, MAY=5, JUN=6, JUL=7, AUG=8, SEP=9, OCT=10, NOV=11, DEC=12)


def inicio_ticker(ev):
    """Hora de inicio (unix) si el evento la lleva: SERIE-26DEC131505ROCPRO = 13/12/2026 15:05 hora del Este."""
    from datetime import datetime, timezone
    from zoneinfo import ZoneInfo
    m = re.search(r'-(\d\d)([A-Z]{3})(\d\d)([012]\d[0-5]\d)', ev)
    if not m or m[2] not in MESES: return None
    try: return int(datetime(2000 + int(m[1]), MESES[m[2]], int(m[3]), int(m[4][:2]), int(m[4][2:]), tzinfo=ZoneInfo('America/New_York')).timestamp())
    except ValueError: return None


RX = re.compile(r'basket|hockey|euroleague|eurocup|\bacb\b|\bnbl\b|\bcba\b|\bkbl\b|\bbbl\b|\bbsl\b|\blnb\b|\bbcl\b|\bkhl\b|\bshl\b|\bahl\b|\bdel\b|liiga|'
                r'NCAAMB|NCAAWB|NCAAB|KHL|SHL|AHL|KXDEL|LIIGA|EUROLEAGUE|EUROCUP|KXACB|KXNBL|KXCBA|KXKBL|KXBBL|KXBSL|KXLNB|KXBCL|KXJB|BLEAGUE|IIHF|HOCKEY', re.I)
NO = re.compile(r'NHL|WNBA|KXNBA|SUMMER|\bNBA\b')


def kseries():
    s = []
    for c in ('Sports',): s += (get(f'{K}/series?category={c}') or {}).get('series') or []
    print('series deportivas', len(s))
    x = {r['ticker']: r for r in s if RX.search(r['ticker'] + ' ' + str(r.get('title')) + ' ' + ' '.join(r.get('tags') or [])) and not NO.search(r['ticker'] + ' ' + str(r.get('title')))}
    print('elegidas', len(x)); out = []
    for t, r in sorted(x.items()):
        ms = pag('/markets', dict(series_ticker=t, limit=1000, status='settled'), 'markets', 60000)
        hs = pag('/historical/markets', dict(series_ticker=t, limit=1000), 'markets', 60000)
        v = [float(m.get('volume_fp') or m.get('volume') or 0) for m in ms + hs]
        ct = sorted(str(m.get('close_time'))[:10] for m in ms + hs)
        ev = len({m['event_ticker'] for m in ms + hs})
        o = dict(serie=t, titulo=r.get('title'), tags=r.get('tags'), ev=ev, n=len(ms), hist=len(hs), convol=sum(z > 0 for z in v), vol=round(sum(v)), desde=ct[:1], hasta=ct[-1:])
        out.append(o); print(json.dumps(o, ensure_ascii=False), flush=True)
    json.dump(out, open(f'{DIR}/kalshi_series.json', 'w'), ensure_ascii=False, indent=0)


def kops():
    """Una línea por mercado: datos y operaciones de tomador desde 72 h antes de la hora de inicio hasta el inicio.
    La hora de inicio de Kalshi se guarda tal cual (occurrence_datetime / expected_expiration_time) y se decide en el análisis."""
    for t in os.environ.get('SERIES', '').split():
        f = f'{DIR}/kalshi_{t}.jsonl.gz'
        if os.path.exists(f): print('ya está', t); continue
        ms = {}
        for p, ex in (('/historical/markets', {}), ('/markets', {'status': 'settled'})):
            for m in pag(p, dict(series_ticker=t, limit=1000, **ex), 'markets'):
                m['_h'] = p.startswith('/hist'); ms[m['ticker']] = m
        k = [0]

        def uno(m):
            if time.time() - T0 > LIM: return None
            tr = []
            fin = inicio_ticker(m['event_ticker']) or ts(m.get('occurrence_datetime')) or ts(m.get('expected_expiration_time')) or ts(m.get('close_time'))
            if float(m.get('volume_fp') or m.get('volume') or 0) > 0 and fin:
                q = dict(ticker=m['ticker'], limit=1000, min_ts=fin - 80 * 3600, max_ts=fin + 60)
                tr = pag('/historical/trades' if m['_h'] else '/markets/trades', q, 'trades', 20000)
            k[0] += len(tr)
            return dict({a: m.get(a) for a in ('ticker', 'event_ticker', 'title', 'yes_sub_title', 'open_time', 'close_time', 'expected_expiration_time', 'occurrence_datetime', 'result', 'floor_strike', 'volume_fp', 'settlement_value_dollars', 'expiration_value')},
                        tr=[[x.get('created_time'), x.get('yes_price_dollars') or x.get('yes_price'), x.get('count_fp') or x.get('count'), x.get('taker_side')] for x in tr])
        corte = False
        with gzip.open(f + '.tmp', 'wt') as o, cf.ThreadPoolExecutor(4) as ex:
            for r in ex.map(uno, ms.values()):
                if r is None: corte = True; continue
                o.write(json.dumps(r, ensure_ascii=False) + '\n')
        os.replace(f + '.tmp', f.replace('.jsonl', '.parcial.jsonl') if corte else f)
        print(t, len(ms), 'mercados', k[0], 'operaciones', 'PARCIAL' if corte else '', f'{(time.time()-T0)/60:.0f} min', flush=True)
        if corte: break


SER = re.compile(r'^(ncaa-cbb|cwbb|cbb|ncaab|ahl-2026|khl-2026|dehl-2026|snhl-2026|cehl-2026|shl-2026|liiga-games|hockeychl-games|iihf|mens-winter-olympics-hockey|womens-winter-olympics-hockey|'
                 r'euroleague-basketball|cba|kbl|nbl|basketball-series-a|basketball-champions-league|liga-endesa|bkbbl|bkeurocup-games|pro-a|bkbsl|bkplk-games|bklkl-games|bknbb-games|bkisrsl-games|bknznbl-games)$')


def asset(nombre, tag='poly-operaciones'):
    rid = subprocess.check_output(['gh', 'api', f'repos/{REPO}/releases/tags/{tag}', '--jq', '.id'], text=True).strip()
    A = []
    for p in range(1, 6):
        A += [l.split('\t') for l in subprocess.check_output(['gh', 'api', f'repos/{REPO}/releases/{rid}/assets?per_page=100&page={p}', '--jq', '.[]|[.id,.name]|@tsv'], text=True).splitlines()]
    return [a for a in A if re.match(nombre, a[1])]


def abrir(aid):
    return subprocess.Popen(f'gh api -H "Accept: application/octet-stream" repos/{REPO}/releases/assets/{aid} | zcat', shell=True, stdout=subprocess.PIPE, text=True)


def poly():
    M, EV = {}, {}
    p = abrir(asset(r'catalogo\.jsonl\.gz$')[0][0])
    with gzip.open(f'{DIR}/poly_catalogo.jsonl.gz', 'wt') as o:
        for l in p.stdout:
            e = json.loads(l)
            if e['serie'] and SER.match(e['serie']) and e['partido']:
                o.write(l); EV[e['ev']] = e
                for m in e['m']: M[str(m['id'])] = (m['gi'] or e['ini'] or 0, e['ev'])
    p.wait(); print('eventos', len(EV), 'mercados', len(M), flush=True)
    vistos = set(); n = 0
    with gzip.open(f'{DIR}/poly_ops.tsv.gz', 'wt', compresslevel=6) as o:
        for aid, nom in sorted(asset(r'ops_202[56]'), key=lambda a: a[1]):
            p = abrir(aid); k = 0
            for l in p.stdout:
                a = l.rstrip('\n').split('\t')
                if len(a) < 8 or a[1] not in M: continue
                gi, ev = M[a[1]]; vistos.add(ev)
                if a[7] == 'T' and gi - 72 * 3600 <= int(a[0]) < gi + 600: o.write('\t'.join(a[:6]) + '\n'); k += 1
            p.wait(); n += k; print(nom, k, p.returncode, f'{(time.time()-T0)/60:.0f} min', flush=True)
        falta = [e for e in EV.values() if e['ev'] not in vistos and sum(m['v'] for m in e['m']) > 0]
        print('faltan', len(falta), 'eventos por data-api', flush=True)
        cid = {m['cid'].lower(): m['id'] for e in falta for m in e['m']}; pr = [0]

        def baja(e):
            if time.time() - T0 > LIM: return []
            cur, ult, out = None, None, []
            for _ in range(400):
                q = dict(event_id=e['ev'], limit=1000, taker_only='true')
                if cur: q['cursor'] = cur
                js = get('https://data-api.polymarket.com/v2/trades?' + urllib.parse.urlencode(q), paso=0.07)
                if js is None: return []
                for r in js.get('data') or []:
                    mid = cid.get(str(r.get('condition_id')).lower())
                    if mid is None: continue
                    gi = M[str(mid)][0]
                    if gi - 72 * 3600 <= r['timestamp'] < gi + 600: out.append(f"{r['timestamp']}\t{mid}\t{r.get('outcome_index')}\t{'B' if r.get('side') == 'BUY' else 'S'}\t{r['price']}\t{r['size']}\n")
                cur = (js.get('pagination') or {}).get('next_cursor')
                if not cur: break
            pr[0] += 1
            return out
        with cf.ThreadPoolExecutor(8) as ex:
            for L in ex.map(baja, falta):
                o.writelines(L); n += len(L)
        print('bajados', pr[0], 'de', len(falta))
    print('operaciones previas', n)


C = 'https://sports.core.api.espn.com/v2/sports'
S = 'https://site.api.espn.com/apis/site/v2/sports'


def espn_dia(dep, liga, d, grupos=''):
    return (get(f'{S}/{dep}/{liga}/scoreboard?dates={d}&limit=500{grupos}', paso=0.12) or {}).get('events') or []


def odds(dep, liga, i):
    js = get(f'{C}/{dep}/leagues/{liga}/events/{i}/competitions/{i}/odds?limit=50', paso=0.05, callar=True)
    return (js or {}).get('items') or []


def limpia(it):
    def lado(x):
        x = x or {}
        return {k: x.get(k) for k in ('favorite', 'moneyLine', 'spreadOdds')} | {f: {a: (x.get(f) or {}).get(a, {}).get('american') for a in ('pointSpread', 'spread', 'moneyLine')} for f in ('open', 'close') if x.get(f)}
    return dict(prov=(it.get('provider') or {}).get('name'), ou=it.get('overUnder'), sp=it.get('spread'), oo=it.get('overOdds'), uo=it.get('underOdds'), h=lado(it.get('homeTeamOdds')), a=lado(it.get('awayTeamOdds')),
                **{f: {a: ((it.get(f) or {}).get(a) or {}).get('american') for a in ('over', 'under', 'total')} for f in ('open', 'close') if it.get(f)})


def sonda():
    casos = [('basketball', 'womens-college-basketball', '20260117'), ('basketball', 'womens-college-basketball', '20250118'), ('basketball', 'womens-college-basketball', '20240120'), ('basketball', 'womens-college-basketball', '20230121'),
             ('basketball', 'mens-college-basketball', '20260117'), ('basketball', 'nbl', '20260117'), ('basketball', 'nbl', '20241214'), ('basketball', 'nbl', '20221217'), ('basketball', 'fiba', '20230830'), ('basketball', 'euroleague', '20260115'),
             ('basketball', 'nba-development', '20260117'), ('basketball', 'mens-olympics-basketball', '20240806'), ('hockey', 'mens-college-hockey', '20260117'), ('hockey', 'womens-college-hockey', '20260117'), ('hockey', 'hockey-world-cup', '20160920'),
             ('hockey', 'olympics-mens-ice-hockey', '20260215'), ('hockey', 'mens-college-hockey', '20240120')]
    for dep, liga, d in casos:
        ev = espn_dia(dep, liga, d); r = []
        for e in ev[:4]: r.append([x.get('provider', {}).get('name') for x in odds(dep, liga, e['id'])])
        print('ESPN', liga, d, 'partidos', len(ev), 'cuotas', r, flush=True)
    for dep in ('basketball', 'hockey'):
        js = get(f'{C}/{dep}/leagues?limit=100'); print(dep, [x['$ref'].split('/leagues/')[1].split('?')[0] for x in (js or {}).get('items', [])])
    for u in ('https://api-live.euroleague.net/v2/competitions/E/seasons/E2025/games?limit=2', 'https://feeds.incrowdsports.com/provider/euroleague-feeds/v2/competitions/E/seasons/E2025/games?limit=2',
              'https://liiga.fi/api/v2/games?tournament=runkosarja&season=2026', 'https://www.shl.se/api/sports-v2/season-series-game-types-filter', 'https://app.nationalleague.ch/api/games',
              'https://www.championshockeyleague.com/api/s3?q=schedule-21ec9dad81abe2e0240460d0-c1abcc7fbd2ad3de31b38ce3.json', 'https://www.thesportsdb.com/api/v1/json/3/all_leagues.php'):
        js = get(u, n=2, callar=True); print('CAL', u[:90], 'sí' if js is not None else 'no', json.dumps(js)[:700] if js is not None else '', flush=True)
    for q in ('euroleague', 'basketball odds', 'ncaab odds', 'college basketball betting', 'khl', 'ice hockey odds', 'hockey betting', 'basketball betting', 'shl hockey', 'wncaab', 'closing odds', 'sports odds historical', 'liga acb', 'nbl australia', 'ahl hockey', 'cba basketball', 'kbl'):
        js = get('https://huggingface.co/api/datasets?limit=40&search=' + urllib.parse.quote(q), n=2, callar=True) or []
        print('HF', q, [(x['id'], x.get('downloads')) for x in js], flush=True)


def espn():
    dep, liga = os.environ['LIGA'].split('/'); gr = os.environ.get('GRUPOS', '')
    from datetime import date, timedelta
    for y in os.environ['TEMPS'].split():
        f = f"{DIR}/espn_{liga}_{y}.jsonl.gz"
        if os.path.exists(f) and y != '2026': print('ya', f); continue
        d, fin, vis = date(int(y), 11, 1), min(date(int(y) + 1, 4, 12), date.today()), {}
        while d < fin:
            for e in espn_dia(dep, liga, d.strftime('%Y%m%d'), gr): vis[e['id']] = e
            d += timedelta(1)

        def uno(e):
            c = e['competitions'][0]
            if not (c.get('status') or e.get('status') or {}).get('type', {}).get('completed') or time.time() - T0 > LIM: return None
            q = {x['homeAway']: x for x in c['competitors']}
            if len(q) < 2: return None
            return dict(id=e['id'], fecha=e['date'], neutral=c.get('neutralSite'), conf=c.get('conferenceCompetition'), tipo=e['season'].get('type'), nota=((c.get('notes') or [{}])[0] or {}).get('headline'), pub=c.get('attendance'), sede=(c.get('venue') or {}).get('id'),
                        eq={k: dict(id=x['team']['id'], nom=x['team'].get('displayName'), pts=x.get('score'), lin=[z.get('value') for z in x.get('linescores') or []], conf=x['team'].get('conferenceId')) for k, x in q.items()},
                        core=[limpia(i) for i in odds(dep, liga, e['id'])])
        n = c = 0
        with gzip.open(f, 'wt') as o, cf.ThreadPoolExecutor(8) as ex:
            for r in ex.map(uno, list(vis.values())):
                if r: o.write(json.dumps(r, ensure_ascii=False) + '\n'); n += 1; c += bool(r['core'])
        print(liga, y, 'partidos', n, 'con cuotas', c, f'{(time.time()-T0)/60:.0f} min', flush=True)


def euroliga():
    out = []
    for comp in 'EU':
        for y in range(2015, 2027):
            js = get(f'https://api-live.euroleague.net/v2/competitions/{comp}/seasons/{comp}{y}/games?limit=1000', n=3) or get(f'https://feeds.incrowdsports.com/provider/euroleague-feeds/v2/competitions/{comp}/seasons/{comp}{y}/games?limit=1000', n=3)
            L = (js or {}).get('data') or []; print(comp, y, len(L), flush=True)
            if comp == 'E' and y == 2025 and L: print(json.dumps(L[0])[:2500])
            for g in L: g['_c'] = comp; g['_y'] = y; out.append(g)
    with gzip.open(f'{DIR}/euroliga.jsonl.gz', 'wt') as o:
        for g in out: o.write(json.dumps(g, ensure_ascii=False) + '\n')


{k: v for k, v in globals().items() if callable(v)}[ET]()
print('errores', dict(ERR), f'{(time.time()-T0)/60:.1f} min')
