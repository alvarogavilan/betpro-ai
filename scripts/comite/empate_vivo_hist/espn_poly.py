"""Une cada partido de Polymarket (salida de extraer.py) con su partido de ESPN y su cronología de goles (minuto, equipo, periodo).
1) sondeo: estructura de scoreboard (incluida la liga «all») y de details/keyEvents.
2) mapa serie de Polymarket -> ligas de ESPN: se prueban las ligas candidatas en unas fechas de muestra y se quedan las que casan.
3) para cada partido: scoreboard de sus ligas en su fecha (±1 día), emparejado por nombres y hora; goles de details o, si faltan, del summary.
Uso: python3 espn_poly.py <empate_poly.jsonl.gz> <salida.jsonl.gz>   (env MINUTOS = tope de tiempo)"""
import sys, os, json, gzip, re, time, unicodedata, difflib, urllib.request, urllib.error, concurrent.futures as cf, threading
from datetime import datetime, timezone, timedelta
from collections import Counter, defaultdict
IN, OUT = sys.argv[1:3]
ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer'
T0 = time.time(); LIMITE = T0 + 60 * float(os.environ.get('MINUTOS', '200'))
CAND = ('eng.1 eng.2 eng.3 eng.4 eng.5 eng.fa eng.league_cup eng.w.1 esp.1 esp.2 esp.copa_del_rey ger.1 ger.2 ger.3 ger.dfb_pokal ita.1 ita.2 '
        'ita.coppa_italia fra.1 fra.2 fra.coupe_de_france ned.1 ned.2 por.1 por.2 bel.1 tur.1 sco.1 sco.2 gre.1 aut.1 sui.1 den.1 nor.1 swe.1 '
        'pol.1 cze.1 rus.1 ukr.1 rou.1 cro.1 srb.1 isr.1 cyp.1 irl.1 usa.1 usa.usl.1 usa.nwsl mex.1 mex.2 bra.1 bra.2 arg.1 arg.2 col.1 chi.1 '
        'uru.1 par.1 per.1 ecu.1 bol.1 ven.1 jpn.1 jpn.2 kor.1 chn.1 aus.1 ksa.1 uae.1 qat.1 egy.1 mar.1 rsa.1 ind.1 tha.1 idn.1 '
        'uefa.champions uefa.europa uefa.europa.conf uefa.nations uefa.euro uefa.worldq fifa.world fifa.worldq.conmebol fifa.worldq.concacaf '
        'fifa.worldq.afc fifa.worldq.caf fifa.cwc fifa.friendly club.friendly conmebol.libertadores conmebol.sudamericana conmebol.america '
        'concacaf.champions concacaf.gold concacaf.nations.league afc.champions caf.nations caf.champions uefa.champions_qual '
        'uefa.europa_qual uefa.europa.conf_qual fifa.wwc fifa.olympics fra.w.1 esp.w.1 usa.open uefa.wchampions campeones.cup').split()
lock = threading.Lock()


def get(url, n=4):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json'}), timeout=30) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (400, 404): return None
            time.sleep(1.5 * 2 ** i)
        except Exception:
            time.sleep(1.5 * 2 ** i)
    return None


def norm(x):
    x = unicodedata.normalize('NFKD', str(x)).encode('ascii', 'ignore').decode().lower()
    x = re.sub(r'\b(fc|cf|afc|sc|ac|cd|ud|sd|club|de|the|cfc|ssc|as|rc|rcd|fk|sk|nk|bk|if|ik|vfl|vfb|tsg|sv|1\.|ca|cr|se|ec|us|ss|calcio|futbol|football|soccer)\b', ' ', x)
    return re.sub(r'[^a-z0-9]+', ' ', x).strip()


def sim(a, b):
    a, b = norm(a), norm(b)
    if not a or not b: return 0.0
    if a == b or a in b or b in a: return 1.0
    ta, tb = set(a.split()), set(b.split())
    j = len(ta & tb) / max(1, min(len(ta), len(tb)))
    return max(j, difflib.SequenceMatcher(None, a, b).ratio())


def equipos(titulo):
    t = re.sub(r'\s*[-–(].*$', '', str(titulo)) if ' vs' in str(titulo) else str(titulo)
    p = re.split(r'\s+vs\.?\s+', t, flags=re.I)
    return (p[0].strip(), p[1].strip()) if len(p) == 2 else (None, None)


CACHE = {}


def marcador(liga, fecha):
    k = (liga, fecha)
    if k in CACHE: return CACHE[k]
    js = get(f'{ESPN}/{liga}/scoreboard?dates={fecha}&limit=300')
    evs = []
    for e in (js or {}).get('events') or []:
        try:
            c = e['competitions'][0]
            h = next(x for x in c['competitors'] if x['homeAway'] == 'home'); a = next(x for x in c['competitors'] if x['homeAway'] == 'away')
            evs.append(dict(id=e['id'], liga=liga, fecha=e.get('date'), local=h['team'].get('displayName'), visitante=a['team'].get('displayName'),
                            hid=str(h['team'].get('id')), aid=str(a['team'].get('id')), gl=h.get('score'), gv=a.get('score'),
                            estado=(e.get('status') or {}).get('type', {}).get('name'), periodo=(e.get('status') or {}).get('period'),
                            details=c.get('details')))
        except Exception: continue
    with lock: CACHE[k] = evs
    return evs


def minuto(s):
    m = re.match(r"\s*(\d+)'?\s*(?:\+\s*(\d+))?", str(s or ''))
    return None if not m else int(m.group(1)) + (min(int(m.group(2)), 30) / 100 if m.group(2) else 0)


def goles_de_details(ev):
    out = []
    for d in ev.get('details') or []:
        if not d.get('scoringPlay'): continue
        if d.get('shootout'): continue
        tm = str((d.get('team') or {}).get('id'))
        lado = 'l' if tm == ev['hid'] else 'v' if tm == ev['aid'] else ''
        out.append([minuto((d.get('clock') or {}).get('displayValue')), lado, bool(d.get('ownGoal')), bool(d.get('penaltyKick'))])
    return out


def goles_de_summary(ev):
    js = get(f"{ESPN}/{ev['liga']}/summary?event={ev['id']}")
    out = []
    for k in (js or {}).get('keyEvents') or []:
        if not k.get('scoringPlay'): continue
        if k.get('shootout'): continue
        tm = str((k.get('team') or {}).get('id'))
        lado = 'l' if tm == ev['hid'] else 'v' if tm == ev['aid'] else ''
        out.append([minuto((k.get('clock') or {}).get('displayValue')), lado, 'own' in str((k.get('type') or {}).get('text', '')).lower(),
                    'penalty' in str((k.get('type') or {}).get('text', '')).lower(), (k.get('period') or {}).get('number'), k.get('wallclock')])
    return out


def fechas(ini):
    d = datetime.fromtimestamp(ini, timezone.utc)
    return [(d + timedelta(days=k)).strftime('%Y%m%d') for k in (0, -1, 1)]


def casar(p, ligas, solo_dia=False):
    h, a = equipos(p['titulo'])
    if not h: return None
    mejor = None
    for lg in ligas:
        for f in (fechas(p['inicio'])[:1] if solo_dia else fechas(p['inicio'])):
            for ev in marcador(lg, f):
                try: dt = abs(datetime.fromisoformat(ev['fecha'].replace('Z', '+00:00')).timestamp() - p['inicio'])
                except Exception: continue
                if dt > 6 * 3600: continue
                s1, s2 = sim(h, ev['local']), sim(a, ev['visitante'])
                s1x, s2x = sim(h, ev['visitante']), sim(a, ev['local'])
                s, inv = (s1 + s2, False) if s1 + s2 >= s1x + s2x else (s1x + s2x, True)
                if min((s1, s2) if not inv else (s1x, s2x)) < 0.5 or s < 1.35: continue
                pun = s - dt / 86400
                if not mejor or pun > mejor[0]: mejor = (pun, ev, inv, dt)
        if mejor and mejor[0] > 1.9: break
    return mejor


# ---------------------------------------------------------------- 1) sondeo
print('=== SONDEO ===', flush=True)
for lg, f in (('all', '20251025'), ('eng.1', '20251025'), ('esp.1', '20240512')):
    evs = marcador(lg, f)
    print(lg, f, 'eventos', len(evs), flush=True)
    if evs:
        e = evs[0]; print('  ejemplo', {k: v for k, v in e.items() if k != 'details'}, flush=True)
        print('  details', json.dumps((e.get('details') or [])[:2])[:900], flush=True)
        print('  goles de details', goles_de_details(e), flush=True)
        print('  goles de summary', goles_de_summary(e), flush=True)
if os.environ.get('SOLO_SONDEO') == '1': sys.exit(0)

# ---------------------------------------------------------------- 2) partidos y mapa de ligas
P = [json.loads(l) for l in gzip.open(IN, 'rt')]
por_dep = defaultdict(list)
for p in P: por_dep[p['deporte']].append(p)
print('partidos', len(P), '· series', len(por_dep), flush=True)
USA_ALL = len(marcador('all', '20251025')) > 20
MAPA = {}


MANUAL = dict(epl='eng.1', elc='eng.2', el1='eng.3', el2='eng.4', enl='eng.5', efa='eng.fa', efl='eng.league_cup', lal='esp.1', es2='esp.2',
              cdr='esp.copa_del_rey', bun='ger.1', bl2='ger.2', bl3='ger.3', dfb='ger.dfb_pokal', sea='ita.1', itsb='ita.2', itc='ita.coppa_italia',
              fl1='fra.1', fr2='fra.2', cde='fra.coupe_de_france', ere='ned.1', ned2='ned.2', por='por.1', pt2='por.2', bel1='bel.1', tur='tur.1',
              ucl='uefa.champions', uel='uefa.europa', mls='usa.1', mex='mex.1', bra='bra.1', bra2='bra.2', arg='arg.1', j1100='jpn.1',
              kor='kor.1', aus='aus.1', nor='nor.1', swe='swe.1', den='den.1', sui='sui.1', aut='aut.1', gre1='gre.1', rus='rus.1',
              jap='jpn.1', chi='chn.1', spl='ksa.1', col='uefa.europa.conf', fif='fifa.friendly', scop='sco.1', unl='uefa.nations',
              lib='conmebol.libertadores', sud='conmebol.sudamericana', col1='col.1', chi1='chi.1', sc1='sco.1', uslc='usa.usl.1', nwsl='usa.nwsl')


def mapa_de(dep):
    ps = sorted(por_dep[dep], key=lambda p: p['inicio'])
    muestra = [ps[int(i * (len(ps) - 1) / 3)] for i in range(4)] if len(ps) >= 4 else ps
    if dep in MANUAL:
        ok = sum(1 for p in muestra if (lambda m: m and m[0] > 1.6)(casar(p, [MANUAL[dep]])))
        if ok >= max(1, len(muestra) // 2): return dep, [MANUAL[dep]], [('manual', ok)], len(muestra)
    if len(ps) < 8: return dep, [], [], 0
    cuenta = Counter()
    for p in muestra:
        for lg in CAND:
            m = casar(p, [lg], solo_dia=True)
            if m and m[0] > 1.6: cuenta[lg] += 1
    ligas = [lg for lg, c in cuenta.most_common() if c >= max(1, len(muestra) // 4)][:4]
    return dep, ligas, cuenta.most_common(5), len(muestra)


with cf.ThreadPoolExecutor(16) as ex:
    for dep, ligas, top, nm in ex.map(mapa_de, sorted(por_dep, key=lambda d: -len(por_dep[d]))):
        MAPA[dep] = ligas
        print(f'  mapa {dep:10s} n {len(por_dep[dep]):5d} -> {ligas} (muestra {nm}: {top})', flush=True)
json.dump(MAPA, open(OUT + '.mapa.json', 'w'), indent=1)


# ---------------------------------------------------------------- 3) emparejar todos
def uno(p):
    if time.time() > LIMITE: return None
    ligas = MAPA.get(p['deporte']) or []
    m = casar(p, ligas) if ligas else None
    if not m and USA_ALL: m = casar(p, ['all'])
    if not m: return dict(id=p['id'], ok=False)
    pun, ev, inv, dt = m
    g = goles_de_details(ev)
    total = (int(ev['gl']) if str(ev['gl']).isdigit() else -1) + (int(ev['gv']) if str(ev['gv']).isdigit() else -1)
    fuente = 'details'
    if ev['details'] is None or len(g) != total or any(x[0] is None or not x[1] for x in g):
        g2 = goles_de_summary(ev)
        if g2 or total == 0: g, fuente = g2, 'summary'
    return dict(id=p['id'], ok=True, espn=ev['id'], liga=ev['liga'], fecha=ev['fecha'], local=ev['local'], visitante=ev['visitante'],
                gl=ev['gl'], gv=ev['gv'], estado=ev['estado'], periodo=ev['periodo'], invertido=inv, dt=round(dt), punt=round(pun, 2), goles=g, fuente=fuente)


n_ok = 0; fu = Counter()
with gzip.open(OUT, 'wt') as o, cf.ThreadPoolExecutor(24) as ex:
    for i, r in enumerate(ex.map(uno, P)):
        if r is None: continue
        o.write(json.dumps(r, ensure_ascii=False) + '\n')
        if r['ok']: n_ok += 1; fu[r['fuente']] += 1
        if i % 1000 == 0: print('  ', i, '/', len(P), 'casados', n_ok, '· min', round((time.time() - T0) / 60), flush=True)
print('casados', n_ok, 'de', len(P), dict(fu), flush=True)
