"""Registro EN PAPEL (sin dinero, sin Telegram) de la pista NCAAB del comité estructural (15/12/2026):
«trío arbitral en el 10 % de menos tiros libres o faltas (tendencia reciente) → Menos del total».
Como ESPN no publica el trío antes del salto (sondeo del 15/12: 0 de 98 partidos), el pick se apunta EN DIRECTO en
cuanto el partido empieza y ESPN muestra los oficiales, solo si van ≤ 4 min de juego.

Mismo cálculo que estudio_ncaab.py / arbitros.py:
  - por partido: r_fta = TL del partido − media de TL de la liga en la temporada (días anteriores); r_fou igual con faltas;
  - cada árbitro: SR = SR·0,98 + x, NR = NR·0,98 + 1 (reciente); tendencia SR/(NR+20); trío = suma; solo con días anteriores;
  - percentil del trío frente a los 6.000 partidos previos con árbitros de ≥15 partidos (aquí ≥15 partidos con TL);
  - regla: percentil TL ≤ 10 % o percentil faltas ≤ 10 % → Menos.

Modos (python3 -I papel_ncaab_arbitros.py <dir_datos> <modo> [dir_release]):
  inicial  <dir_release>: construye estado.json.gz con los ficheros nbaest__espn_ncaab_*.jsonl.gz de la release;
  vuelta : (1) pone al día el estado con los partidos terminados de días anteriores (ESPN summary), (2) mira los
           partidos en juego, apunta los que cumplen y (3) liquida los terminados. Código 4 = sin partidos hoy ni mañana;
           código 3 = ninguno en juego ni a punto de empezar (el bucle espera más).
  evaluar: resumen de picks liquidados.
Ficheros en <dir_datos>: estado.json.gz, vistos.jsonl (todos los partidos evaluados con su percentil),
picks.jsonl (picks en papel), liquidados.jsonl."""
import glob, gzip, json, os, re, subprocess, sys, time, urllib.parse, urllib.request, urllib.error
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

DIR, MODO = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ncaab_arbitros'))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ncaab_memoria'))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ncaab_descanso'))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ncaab_vivo'))
import pistas as PI   # pista neutral que resta puntos, aprobada el 26/12/2026 (antes del partido, picks_pista.jsonl)
import afinada as AF   # regla afinada, aprobada el 25/12/2026 (se apunta en picks_af.jsonl)
EST_AF = os.path.join(DIR, 'estado_af.json.gz')
os.makedirs(DIR, exist_ok=True)
ET = ZoneInfo('America/New_York')
B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball'
CORE = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball'
K = 'https://api.elections.kalshi.com/trade-api/v2'
PG, PC = 'https://gamma-api.polymarket.com', 'https://clob.polymarket.com'
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json'}
KS, LAM, NMIN, VENT, Q, MAXMIN = 20.0, 0.98, 15, 6000, 0.10, 4.0
METR = ('fta', 'fou')


def get(url, data=None, n=3):
    for i in range(n):
        try:
            req = urllib.request.Request(url, headers=dict(CAB, **({'Content-Type': 'application/json'} if data else {})),
                                         data=json.dumps(data).encode() if data is not None else None)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep(2 ** i + 1); continue
            return None
        except Exception:
            if i < n - 1:
                time.sleep(2 ** i); continue
            return None


def num(x):
    try:
        return float(x)
    except Exception:
        return None


def par(s):
    try:
        a, b = str(s).split('-'); return float(a), float(b)
    except Exception:
        return None, None


def anexar(nombre, filas):
    if filas:
        with open(os.path.join(DIR, nombre), 'a') as f:
            for r in filas:
                f.write(json.dumps(r, separators=(',', ':'), ensure_ascii=False) + '\n')


def leer(nombre):
    p = os.path.join(DIR, nombre)
    return [json.loads(l) for l in open(p)] if os.path.exists(p) else []


def fecha_et(iso):
    return datetime.fromisoformat(iso.replace('Z', '+00:00')).astimezone(ET).date()


def temp_de(d):
    return d.year if d.month >= 8 else d.year - 1


# ------------------------------------------------------------------ estado de los árbitros
def estado_nuevo():
    return dict(SR={m: {} for m in METR}, NR={m: {} for m in METR}, N={}, liga={}, hist={m: [] for m in METR},
                ultimo=None, hechos=[])


def cargar_estado():
    p = os.path.join(DIR, 'estado.json.gz')
    return json.load(gzip.open(p, 'rt')) if os.path.exists(p) else None


def guardar_estado(E):
    E['hist'] = {m: E['hist'][m][-VENT:] for m in METR}
    E['hechos'] = E['hechos'][-3000:]
    with gzip.open(os.path.join(DIR, 'estado.json.gz'), 'wt') as f:
        json.dump(E, f, separators=(',', ':'))


def puntuar(E, refs):
    """tendencia reciente del trío para TL y faltas, y nº mínimo de partidos previos de sus árbitros."""
    if len(refs) < 2:
        return None
    sc = {m: sum(E['SR'][m].get(r, 0.0) / (E['NR'][m].get(r, 0.0) + KS) for r in refs) for m in METR}
    return sc, min(E['N'].get(r, 0) for r in refs)


def percentil(E, m, x):
    h = E['hist'][m]
    if len(h) < 300:
        return None
    return sum(1 for v in h if v < x) / len(h)


def procesar_dia(E, partidos):
    """partidos de UN día (terminados): primero puntúan (para la ventana del percentil), luego actualizan."""
    if not partidos:
        return
    t = temp_de(partidos[0]['fecha'])
    lg = E['liga'].get(str(t), {'fta': [0.0, 0], 'fou': [0.0, 0]})
    for p in partidos:
        s = puntuar(E, p['refs'])
        if s and s[1] >= NMIN:
            for m in METR:
                E['hist'][m].append(s[0][m])
    for p in partidos:
        for m, v in (('fta', p['fta']), ('fou', p['fou'])):
            if v is None or v <= 0 or lg[m][1] == 0:
                continue
            x = v - lg[m][0] / lg[m][1]
            for r in p['refs']:
                E['SR'][m][r] = E['SR'][m].get(r, 0.0) * LAM + x
                E['NR'][m][r] = E['NR'][m].get(r, 0.0) * LAM + 1
                if m == 'fta':
                    E['N'][r] = E['N'].get(r, 0) + 1
    for p in partidos:
        for m, v in (('fta', p['fta']), ('fou', p['fou'])):
            if v is not None and v > 0:
                lg[m][0] += v; lg[m][1] += 1
    E['liga'][str(t)] = lg


def de_espn(r):
    """fila (formato de descarga_espn.py o summary en vivo) → partido mínimo."""
    bh, ba = (r.get('box') or {}).get('home') or {}, (r.get('box') or {}).get('away') or {}
    fh, fa = par(bh.get('freeThrowsMade-freeThrowsAttempted'))[1], par(ba.get('freeThrowsMade-freeThrowsAttempted'))[1]
    ph, pa = num(bh.get('fouls')), num(ba.get('fouls'))
    eqs = r.get('eq') or {}
    return dict(id=str(r['id']), fecha=fecha_et(r['fecha']), eq=[str((eqs.get(k) or {}).get('id')) for k in ('home', 'away')], refs=[o['n'] for o in r.get('ofic') or [] if o.get('n')],
                fta=(fh + fa) if fh is not None and fa is not None else None, fou=(ph + pa) if ph is not None and pa is not None else None)


def inicial(dir_rel):
    E = estado_nuevo(); P = []
    for f in sorted(glob.glob(os.path.join(dir_rel, 'nbaest__espn_ncaab_*.jsonl.gz'))):
        for ln in gzip.open(f, 'rt'):
            r = json.loads(ln)
            if r.get('fecha'):
                P.append(de_espn(r))
    vistos = set(); P2 = []
    for p in sorted(P, key=lambda p: p['fecha']):
        if p['id'] not in vistos:
            vistos.add(p['id']); P2.append(p)
    hoy = datetime.now(ET).date()
    P2 = [p for p in P2 if p['fecha'] < hoy]
    i = 0
    while i < len(P2):
        j = i
        while j < len(P2) and P2[j]['fecha'] == P2[i]['fecha']:
            j += 1
        procesar_dia(E, P2[i:j]); i = j
    E['ultimo'] = str(P2[-1]['fecha']); E['hechos'] = [p['id'] for p in P2[-3000:]]
    guardar_estado(E)
    print(f'estado inicial: {len(P2)} partidos hasta {E["ultimo"]}, {len(E["N"])} árbitros, ventana {len(E["hist"]["fta"])}')


# ------------------------------------------------------------------ ESPN en vivo
def resumen(eid):
    j = get(f'{B}/summary?event={eid}')
    if not j:
        return None
    h = j.get('header', {}); c = (h.get('competitions') or [{}])[0]
    eq = {t.get('homeAway'): t for t in c.get('competitors', [])}
    box = {}
    for t in (j.get('boxscore', {}) or {}).get('teams', []):
        box[t.get('homeAway')] = {s.get('name') or s.get('label'): s.get('displayValue') for s in t.get('statistics', [])}
    st = c.get('status') or {}
    return dict(id=eid, fecha=c.get('date'), neutral=c.get('neutralSite'), box=box,
                ofic=[dict(n=o.get('displayName') or o.get('fullName')) for o in (j.get('gameInfo') or {}).get('officials') or []],
                eq={k: dict(id=(v.get('team') or {}).get('id'), nom=(v.get('team') or {}).get('displayName'), loc=(v.get('team') or {}).get('location'),
                            abr=(v.get('team') or {}).get('abbreviation'), pts=num(v.get('score'))) for k, v in eq.items()},
                estado=(st.get('type') or {}).get('state'), fin=(st.get('type') or {}).get('completed'),
                periodo=st.get('period'), reloj=st.get('displayClock'), pc=j.get('pickcenter') or [])


def lineas(eid, pc):
    """línea previa (cierre de la casa) y la línea EN DIRECTO de ESPN BET si existe."""
    out = {'pre': None, 'vivo': None}
    o = get(f'{CORE}/events/{eid}/competitions/{eid}/odds', n=2) or {}
    for it in o.get('items') or []:
        nom = str((it.get('provider') or {}).get('name'))
        cl = it.get('close') or {}
        d = dict(casa=nom, total=num(it.get('overUnder')), sp=num(it.get('spread')), q_under=num((cl.get('under') or {}).get('american')) or num(it.get('underOdds')),
                 q_over=num((cl.get('over') or {}).get('american')) or num(it.get('overOdds')))
        if d['total'] is None:
            continue
        if 'live' in nom.lower():
            out['vivo'] = out['vivo'] or d
        elif nom.lower() not in ('accuscore', 'numberfire', 'teamrankings'):
            out['pre'] = out['pre'] or d
    if not out['pre']:
        for p in pc:
            if num(p.get('overUnder')) is not None:
                out['pre'] = dict(casa=(p.get('provider') or {}).get('name'), total=num(p.get('overUnder')), sp=num(p.get('spread')),
                                  q_under=num(p.get('underOdds')), q_over=num(p.get('overOdds')))
                break
    return out


def minutos(periodo, reloj):
    try:
        mm, ss = (reloj or '20:00').split(':'); resto = int(mm) + float(ss) / 60
    except Exception:
        return None
    if not periodo:
        return 0.0
    return (int(periodo) - 1) * 20 + (20 - resto) if int(periodo) <= 2 else 40 + (int(periodo) - 3) * 5 + (5 - resto)


def tokens(s):
    return {w for w in re.sub(r'[^a-z0-9 ]', ' ', str(s or '').lower()).split() if len(w) > 2 and w not in ('state', 'university', 'the')}


def mercados(p):
    """precio ejecutable en ese momento: Kalshi (ask de «No» sobre el «Más» = comprar Menos) y Polymarket (ask del lado Menos)."""
    sel = tokens(p['eq']['home']['loc']) | tokens(p['eq']['away']['loc'])
    out = []
    for serie in ('KXNCAAMBTOTAL', 'KXNCAABTOTAL'):
        d = get(K + '/events?' + urllib.parse.urlencode({'series_ticker': serie, 'status': 'open', 'limit': 200, 'with_nested_markets': 'true'}))
        for e in (d or {}).get('events') or []:
            if len(tokens(e.get('title')) & sel) < 2:
                continue
            for m in e.get('markets') or []:
                ya = num(m.get('yes_ask_dollars')) if m.get('yes_ask_dollars') is not None else (num(m.get('yes_ask')) or 0) / 100
                na = num(m.get('no_ask_dollars')) if m.get('no_ask_dollars') is not None else (num(m.get('no_ask')) or 0) / 100
                out.append(dict(f='kalshi', ticker=m.get('ticker'), titulo=e.get('title'), sub=m.get('yes_sub_title'),
                                linea=num(m.get('floor_strike')), yes_ask=ya, no_ask=na))
    for tag in ('ncaab', 'cbb'):
        evs = get(f'{PG}/events?' + urllib.parse.urlencode({'tag_slug': tag, 'closed': 'false', 'active': 'true', 'limit': 300})) or []
        for e in evs if isinstance(evs, list) else []:
            if len(tokens(e.get('title')) & sel) < 2:
                continue
            for mk in e.get('markets') or []:
                if mk.get('sportsMarketType') not in ('totals',) or mk.get('closed'):
                    continue
                tok = mk.get('clobTokenIds'); tok = json.loads(tok) if isinstance(tok, str) else tok
                oc = mk.get('outcomes'); oc = json.loads(oc) if isinstance(oc, str) else oc
                if not tok or not oc:
                    continue
                for t, o in zip(tok, oc):
                    if str(o).lower().startswith('under'):
                        b = get(f'{PC}/book?token_id={t}') or {}
                        asks = sorted(num(x['price']) for x in b.get('asks') or [])
                        out.append(dict(f='poly', slug=mk.get('slug'), linea=num(mk.get('line')), under_ask=asks[0] if asks else None))
        if out and any(x['f'] == 'poly' for x in out):
            break
    return out


def scoreboard(d):
    j = get(f'{B}/scoreboard?dates={d:%Y%m%d}&groups=50&limit=500') or {}
    return j.get('events') or []


def seguro(f, *a):
    try:
        return f(*a)
    except Exception as ex:
        return {'pre': None, 'vivo': None, 'error': str(ex)[:200]}


def poner_dia_af(A, d):
    P = []
    for e in scoreboard(d):
        if ((e.get('status') or {}).get('type') or {}).get('completed'):
            r = resumen(e['id'])
            if r and r['fecha']:
                P.append(de_espn(r))
    AF.dia(A, P, temp_de(d), d); AF.guardar(A, EST_AF)
    print(f'afinada al día: {d} con {len(P)} partidos')


def vuelta_pistas(hoy):
    n = PI.vuelta(DIR, hoy, datetime.now(timezone.utc), scoreboard, lineas, anexar, leer, os.path.join(os.path.dirname(os.path.abspath(PI.__file__)), 'estado_pista.json'))
    if n:
        print('pista neutral:', len(n), 'picks', [(p['pista'], p['memoria']) for p in n])
        if os.environ.get('AVISO'):
            subprocess.run(['node', os.path.join(os.path.dirname(os.environ['AVISO']), 'pista-aviso.mjs'), DIR, os.environ.get('LIBRO', 'registro')], timeout=120)


def vuelta():
    E = cargar_estado()
    if E is None:
        print('falta estado.json.gz: ejecuta el modo inicial'); return 2
    hoy = datetime.now(ET).date()
    cerrado = (datetime.now(ET) - timedelta(hours=4)).date()   # el día se cierra a las 4:00 de Nueva York: a medianoche aún se juega en el oeste (faltaban 18 de 26 partidos)
    # 1) poner al día el estado con los días terminados
    d = datetime.fromisoformat(E['ultimo']).date() + timedelta(days=1) if E['ultimo'] else hoy - timedelta(days=1)
    hechos = set(E['hechos'])
    A = AF.leer(EST_AF); da = datetime.fromisoformat(A['ultimo']).date() + timedelta(days=1) if A else hoy
    while da < min(d, cerrado):      # la afinada se pone al día por su cuenta hasta alcanzar a la primera regla
        poner_dia_af(A, da); da += timedelta(days=1)
    while d < cerrado:
        P = []
        for e in scoreboard(d):
            if not ((e.get('status') or {}).get('type') or {}).get('completed') or e['id'] in hechos:
                continue
            r = resumen(e['id'])
            if r and r['fecha']:
                P.append(de_espn(r)); hechos.add(e['id']); E['hechos'].append(e['id'])
        procesar_dia(E, P); E['ultimo'] = str(d)
        if A and A['ultimo'] < str(d):
            AF.dia(A, P, temp_de(d), d); AF.guardar(A, EST_AF)
        print(f'estado al día: {d} con {len(P)} partidos'); d += timedelta(days=1)
    guardar_estado(E)
    try:
        vuelta_pistas(hoy)
    except Exception as ex:      # nunca debe parar los avisos de árbitros
        print('pistas:', str(ex)[:300])
    # 2) partidos en juego
    vistos = {r['id'] for r in leer('vistos.jsonl')}
    picks = leer('picks.jsonl'); liq = {r['id'] for r in leer('liquidados.jsonl')}
    picks_af = leer('picks_af.jsonl'); liq_af = {r['id'] for r in leer('liquidados_af.jsonl')}; nuevos_af = []
    eventos = scoreboard(hoy) + scoreboard(hoy - timedelta(days=1))
    if not eventos and not scoreboard(hoy + timedelta(days=1)):
        print('sin partidos NCAAB hoy ni mañana'); return 4
    nuevos_v, nuevos_p, ahora = [], [], datetime.now(timezone.utc)
    en_juego = pronto = 0
    # se piden a la vez los partidos recién empezados: con 20 saltos a la misma hora, de uno en uno se pasaban los 4 minutos
    nuevos = [e for e in {x['id']: x for x in eventos}.values() if e['id'] not in vistos and ((e.get('status') or {}).get('type') or {}).get('state') == 'in'
              and (minutos((e.get('status') or {}).get('period'), (e.get('status') or {}).get('displayClock')) or 0) <= MAXMIN + 1]
    with ThreadPoolExecutor(8) as ex:
        RES = dict(zip([e['id'] for e in nuevos], ex.map(lambda e: resumen(e['id']), nuevos)))
        con = [i for i, r in RES.items() if r and r['ofic']]
        LIN = dict(zip(con, ex.map(lambda i: seguro(lineas, i, RES[i]['pc']), con)))
    for e in eventos:
        st = (e.get('status') or {}); tipo = st.get('type') or {}
        ko = datetime.fromisoformat(e['date'].replace('Z', '+00:00'))
        if tipo.get('state') == 'pre' and ko - ahora < timedelta(minutes=40):
            pronto += 1
        if tipo.get('state') != 'in' or e['id'] in vistos:
            continue
        en_juego += 1
        mins = minutos(st.get('period'), st.get('displayClock'))
        if mins is not None and mins > 12:          # ya no se puede apuntar: se registra como tarde
            nuevos_v.append(dict(id=e['id'], t=round(time.time()), nombre=e.get('name'), estado='tarde', min=round(mins, 1))); continue
        r = RES.get(e['id']) or resumen(e['id'])
        if not r:
            continue
        refs = [o['n'] for o in r['ofic'] if o.get('n')]
        mins = minutos(r['periodo'], r['reloj'])
        if not refs:
            continue                                 # se vuelve a mirar en la siguiente vuelta
        s = puntuar(E, refs)
        pcs = {m: (percentil(E, m, s[0][m]) if s and s[1] >= NMIN else None) for m in METR}
        cumple = any(v is not None and v <= Q for v in pcs.values())
        fila = dict(id=e['id'], t=round(time.time()), nombre=e.get('name'), refs=refs, nmin=s[1] if s else 0,
                    pc_fta=pcs['fta'], pc_fou=pcs['fou'], min=round(mins, 1) if mins is not None else None,
                    marcador=[r['eq'].get('home', {}).get('pts'), r['eq'].get('away', {}).get('pts')], cumple=cumple,
                    estado='a tiempo' if mins is not None and mins <= MAXMIN else 'tarde')
        nuevos_v.append(fila)
        aviso = False
        if mins is not None and mins <= MAXMIN:
            L = LIN.get(e['id']) or seguro(lineas, e['id'], r['pc'])
            pre = L['pre'] or {}
            fila['pred'] = pr = AF.prediccion(A, refs, [r['eq'].get(k, {}).get('id') for k in ('home', 'away')], pre.get('total'), pre.get('sp'), temp_de(hoy)) if A else None
            fila['linea'] = pre.get('total'); aviso = pr is not None and pr <= AF.COEF['umbral']
        if (cumple or aviso) and mins is not None and mins <= MAXMIN:
            try:
                mk = mercados(r)
            except Exception as ex:
                mk = [{'error': str(ex)[:200]}]
            comun = dict(local=r['eq'].get('home'), visitante=r['eq'].get('away'), neutral=r['neutral'], linea_pre=L['pre'], linea_vivo=L['vivo'], mercados=mk)
            if aviso:
                nuevos_af.append(dict(fila, regla='afinada', **comun)); anexar('picks_af.jsonl', nuevos_af[-1:])
                if os.environ.get('AVISO'):      # aviso inmediato a Telegram, sin esperar al resto de partidos
                    try:
                        subprocess.run(['node', os.environ['AVISO'], DIR, os.environ.get('LIBRO', 'registro')], timeout=90)
                    except Exception as ex:
                        print('aviso:', str(ex)[:200])
            if cumple: nuevos_p.append(dict(fila, regla='trío ≤10 % TL o faltas → Menos', local=r['eq'].get('home'), visitante=r['eq'].get('away'),
                                 neutral=r['neutral'], linea_pre=L['pre'], linea_vivo=L['vivo'], mercados=mk))
    anexar('vistos.jsonl', nuevos_v); anexar('picks.jsonl', nuevos_p)
    print(f'en juego sin ver {en_juego} · a punto {pronto} · evaluados {len(nuevos_v)} · picks nuevos {len(nuevos_p)} · afinada {len(nuevos_af)}')
    descansos = 0
    try:                          # papel: línea al descanso frente al ritmo (scripts/comite/ncaab_descanso)
        import descanso as DE
        def trio_de(r, pre):
            return AF.prediccion(A, [o['n'] for o in r['ofic'] if o.get('n')], [r['eq'].get(k, {}).get('id') for k in ('home', 'away')], pre.get('total'), pre.get('sp'), temp_de(hoy)) if A else None

        def avisa_descanso():
            if os.environ.get('AVISO'):
                subprocess.run(['node', os.path.join(os.path.dirname(os.environ['AVISO']), 'descanso-aviso.mjs'), DIR, os.environ.get('LIBRO', 'registro')], timeout=90)
        descansos = DE.vuelta(eventos, resumen, lineas, mercados, anexar, leer, trio_de, avisa_descanso)
    except Exception as ex:
        print('descanso:', str(ex)[:300])
    try:                          # regla en directo de los minutos 10, 20 y 30 (scripts/comite/ncaab_vivo), aprobada el 2/01/2027
        import vivo as VI

        def avisa_vivo():
            if os.environ.get('AVISO'):
                subprocess.run(['node', os.path.join(os.path.dirname(os.environ['AVISO']), 'vivo-aviso.mjs'), DIR, os.environ.get('LIBRO', 'registro')], timeout=90)
        VI.al_dia(DIR, cerrado, scoreboard, get, B)
        descansos += VI.vuelta(DIR, hoy, eventos, resumen, lineas, mercados, anexar, leer, get, B, avisa_vivo)
    except Exception as ex:
        print('directo:', str(ex)[:300])
    # 3) liquidar
    nl = liquidar(picks + nuevos_p, liq); anexar('liquidados.jsonl', nl)
    na = liquidar(picks_af + nuevos_af, liq_af); anexar('liquidados_af.jsonl', na)
    if nl or na:
        print('liquidados', len(nl), 'afinada', len(na))
    return 0 if (en_juego or pronto or descansos) else 3


def historico():
    """qué habría elegido la regla afinada en los días posteriores al estado guardado (sin apuntar nada): una línea por partido"""
    A = AF.leer(EST_AF); d = datetime.fromisoformat(A['ultimo']).date() + timedelta(days=1); hoy = datetime.now(ET).date()
    while d < hoy:
        ids = [e['id'] for e in scoreboard(d) if ((e.get('status') or {}).get('type') or {}).get('completed')]
        with ThreadPoolExecutor(8) as ex:
            R = [r for r in ex.map(resumen, ids) if r and r['fecha']]; LS = list(ex.map(lambda r: seguro(lineas, r['id'], r['pc']), R))
        for r, L in zip(R, LS):
            pre = L['pre'] or {}; refs = [o['n'] for o in r['ofic'] if o.get('n')]
            pr = AF.prediccion(A, refs, [r['eq'].get(k, {}).get('id') for k in ('home', 'away')], pre.get('total'), pre.get('sp'), temp_de(d))
            if pr is not None and pr <= AF.COEF['umbral']:
                print('HIST', json.dumps(dict(id=r['id'], fecha=str(d), inicio=r['fecha'], pred=round(pr, 2), to=pre['total'], qu=pre.get('q_under'), pts=sum(r['eq'][k]['pts'] or 0 for k in ('home', 'away')))))
        AF.dia(A, [de_espn(r) for r in R], temp_de(d), d); print(f'{d}: {len(R)} partidos'); d += timedelta(days=1)


def liquidar(lista, liq):
    nl = []
    for p in lista:
        if p['id'] in liq:
            continue
        r = resumen(p['id'])
        if not r or not r['fin']:
            continue
        tot = (r['eq'].get('home', {}).get('pts') or 0) + (r['eq'].get('away', {}).get('pts') or 0)
        res = dict(id=p['id'], t=round(time.time()), total=tot)
        for k in ('linea_pre', 'linea_vivo'):
            L = p.get(k)
            if L and L.get('total') is not None:
                q = L.get('q_under') or -110
                ben = (100 / abs(q) if q < 0 else q / 100)
                res[k] = 0.0 if tot == L['total'] else (ben if tot < L['total'] else -1.0)
        nl.append(res)
    return nl


def evaluar():
    P = {p['id']: p for p in leer('picks.jsonl')}; L = leer('liquidados.jsonl')
    for nom, LL in (('primera', L), ('AFINADA', leer('liquidados_af.jsonl'))):
      for k in ('linea_pre', 'linea_vivo'):
        v = [r[k] for r in LL if r.get(k) is not None]
        if v:
            print(f'{nom} {k}: n {len(v)} · ROI {100 * sum(v) / len(v):+.1f}% · ganadas {sum(1 for x in v if x > 0)}')
    print(f'picks {len(P)} · liquidados {len(L)} · vistos {len(leer("vistos.jsonl"))}')


if __name__ == '__main__':
    if MODO == 'inicial':
        inicial(sys.argv[3])
    elif MODO == 'vuelta':
        sys.exit(vuelta())
    elif MODO == 'historico':
        historico()
    elif MODO == 'evaluar':
        evaluar()
