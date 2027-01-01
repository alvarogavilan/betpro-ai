"""Golf · olas: REGISTRO EN PAPEL hacia delante (examen a ciegas). No avisa ni apuesta.

Cada foto (el workflow la repite; en semana de torneo, cada hora en bucle):
  1. ESPN (PGA Tour y DP World Tour): torneos que empiezan en ≤ 4 días o van por las rondas 1-2; horas de salida
     de R1/R2 de cada jugador (playersummary) y campo.
  2. Open-Meteo previsión (gratis) en el campo: viento y rachas por hora → exposición de cada jugador [salida, +4,5 h],
     olas (mañana/tarde), Δviento por ronda y grupo de 36 hoyos.
  3. Precio EJECUTABLE: Kalshi (yes_bid / yes_ask de todos los mercados de golf abiertos) y Polymarket (bestBid / bestAsk
     del libro, gamma). Nunca último precio.
  4. Papel: si la diferencia prevista entre olas supera el umbral de la variante elegida (elegida.json), se anota la
     compra del SÍ del jugador de la ola tranquila al ask, una vez por mercado, antes de su primera salida:
       R1 (líder/top-N de la ronda 1, cara a cara con jugadores en olas distintas) con la ola de R1;
       torneo (top-N, corte, ganador, cara a cara de torneo) con el grupo de 36 hoyos.
  5. Liquidación de los apuntes con el resultado oficial de Kalshi / Polymarket.
Ficheros: datos/registro/fotos/<fecha>/<HHMM>_<gira>_<evento>.json.gz · datos/registro/papel.jsonl · datos/registro/resumen.txt
"""
import os, sys, json, gzip, time, re, unicodedata, urllib.request, urllib.error, urllib.parse
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base_golf import media_ventana, dividir_olas, ts, media, corregir_fecha  # noqa
import viento as VI  # geocodificación con caché

AQUI = os.path.dirname(os.path.abspath(__file__))
K = 'https://api.elections.kalshi.com/trade-api/v2'
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
AHORA = time.time()
PRUEBA = False   # 'prueba': también el torneo de la semana pasada (comprobar olas y previsión), sin guardar papel
SERIES_R1 = {'KXPGAR1LEAD', 'KXPGAR1TOP5', 'KXPGAR1TOP10', 'KXPGAR1TOP20', 'KXDPWORLDTOURR1LEAD'}
SERIES_TORNEO = {'KXPGATOUR', 'KXPGATOP5', 'KXPGATOP10', 'KXPGATOP20', 'KXPGATOP40', 'KXPGAMAKECUT', 'KXPGAR2LEAD',
                 'KXPGAR2TOP5', 'KXPGAR2TOP10', 'KXDPWORLDTOUR', 'KXDPWTTOP5', 'KXDPWTTOP10', 'KXDPWTTOP20',
                 'KXDPWORLDTOURMAKECUT', 'KXDPWORLDTOURR2LEAD'}
SERIES_H2H = {'KXPGAH2H', 'KXGOLFH2H', 'KXDPWTH2H', 'KXPGA3BALL', 'KXDPWT3BALL'}


def http(url, n=4):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=40) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b':
                    b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep(3 * (i + 1)); continue
            return None
        except Exception:
            if i < n - 1:
                time.sleep(3 * (i + 1)); continue
            return None


def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z ]', '', s).strip()


def centavos(m, k):
    v = m.get(k)
    if v is None and m.get(k + '_dollars') is not None:
        v = float(m[k + '_dollars']) * 100
    return None if v is None else float(v)


def kalshi_abiertos():
    out = []
    for st in sorted(SERIES_R1 | SERIES_TORNEO | SERIES_H2H):
        cur = None
        for _ in range(20):
            p = {'series_ticker': st, 'status': 'open', 'with_nested_markets': 'true', 'limit': 200}
            if cur:
                p['cursor'] = cur
            d = http(K + '/events?' + urllib.parse.urlencode(p))
            if not d:
                break
            for e in d.get('events') or []:
                for m in e.get('markets') or []:
                    out.append({'serie': st, 'ev': e.get('event_ticker'), 'titulo_ev': e.get('title'), 'ticker': m['ticker'],
                                'jug': m.get('yes_sub_title'), 'titulo': m.get('title'), 'bid': centavos(m, 'yes_bid'),
                                'ask': centavos(m, 'yes_ask'), 'cierre': m.get('close_time'),
                                'cs': m.get('custom_strike')})
            cur = d.get('cursor')
            if not cur:
                break
    return out


def poly_abiertos():
    out = []
    for off in range(0, 400, 50):
        d = http('https://gamma-api.polymarket.com/events?' + urllib.parse.urlencode({'tag_slug': 'golf', 'closed': 'false', 'limit': 50, 'offset': off}))
        if not d:
            break
        for e in d:
            for m in e.get('markets') or []:
                if m.get('closed'):
                    continue
                out.append({'ev': e.get('id'), 'titulo_ev': e.get('title'), 'id': m.get('id'), 'q': m.get('question'),
                            'jug': m.get('groupItemTitle'), 'bid': m.get('bestBid'), 'ask': m.get('bestAsk'),
                            'fin': m.get('endDate'), 'tokens': m.get('clobTokenIds')})
        if len(d) < 50:
            break
    return out


def salidas(tour, ev, pid):
    d = http(f'https://site.web.api.espn.com/apis/site/v2/sports/golf/{tour}/leaderboard/{ev}/playersummary?player={pid}')
    if not d:
        return {}
    return {r.get('period'): (r.get('teeTime'), str(r.get('courseId')), r.get('startTee')) for r in d.get('rounds') or []
            if r.get('period') in (1, 2)}


def prevision(geo):
    d = http('https://api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode(
        {'latitude': geo['lat'], 'longitude': geo['lon'], 'hourly': 'wind_speed_10m,wind_gusts_10m',
         'wind_speed_unit': 'mph', 'timezone': 'GMT', 'forecast_days': 7, 'past_days': 10}))
    h = (d or {}).get('hourly')
    if not h:
        return None
    tt = [datetime.fromisoformat(x).replace(tzinfo=timezone.utc).timestamp() for x in h['time']]
    return {'v': (tt, h['wind_speed_10m']), 'r': (tt, h['wind_gusts_10m'])}


def torneos(DIR, cache):
    res = []
    for tour in ('pga', 'eur'):
        sb = http(f'https://site.api.espn.com/apis/site/v2/sports/golf/{tour}/scoreboard') or {}
        for e in sb.get('events') or []:
            t0 = ts(e.get('date')) or 0
            st = ((e.get('status') or {}).get('type') or {}).get('state')
            per = (e.get('status') or {}).get('period') or 0
            if (st == 'post' or t0 - AHORA > 4 * 86400 or (st == 'in' and per > 2)) and not (PRUEBA and t0 > AHORA - 9 * 86400):
                continue
            core = http(f'https://sports.core.api.espn.com/v2/sports/golf/leagues/{tour}/events/{e["id"]}') or {}
            cursos = {str(c.get('id')): c for c in core.get('courses') or []}
            comp = (e.get('competitions') or [{}])[0].get('competitors') or []
            with ThreadPoolExecutor(8) as ex:
                sal = list(ex.map(lambda c: salidas(tour, e['id'], c['id']), comp))
            jug = [{'pid': c['id'], 'nombre': (c.get('athlete') or {}).get('displayName'), 'sal': s} for c, s in zip(comp, sal)]
            res.append({'tour': tour, 'id': e['id'], 'nombre': e.get('name'), 'inicio': e.get('date'), 'estado': st,
                        'cursos': {k: {'nombre': v.get('name'), 'dir': v.get('address')} for k, v in cursos.items()},
                        'jug': jug})
    return res


def analizar(t, cache):
    """Olas y viento previsto por ronda; grupo de 36 hoyos."""
    out = {'rondas': {}, 'jug': {}}
    prev = {}
    for r in (1, 2):
        xs = [(j['pid'], ts(j['sal'][r][0]), j['sal'][r][1]) for j in t['jug'] if r in j['sal'] and j['sal'][r][0]]
        xs = [x for x in xs if x[1]]
        if len(xs) < 40:
            continue
        cid = max(set(x[2] for x in xs), key=lambda c: sum(1 for x in xs if x[2] == c))
        xs = [x for x in xs if x[2] == cid]
        if cid not in prev:
            g = VI.geocodificar((t['cursos'].get(cid) or {}).get('dir'), cache)
            prev[cid] = (g, prevision(g) if g else None)
        g, P = prev[cid]
        if t['tour'] != 'pga':
            if not g:
                continue
            # DP World Tour: ESPN trae bien la hora del día pero no siempre la fecha
            xs = [(pid, corregir_fecha(t, r, h, g['lon']), c) for pid, h, c in xs]
        corte = dividir_olas([x[1] for x in xs])
        if corte is None:
            out['rondas'][r] = {'sin_olas': True}; continue
        olas = {'M': [], 'T': []}
        for pid, h, _ in xs:
            w = 'M' if h < corte else 'T'
            ex = {k: media_ventana(P[k], h) for k in ('v', 'r')} if P else {}
            olas[w].append(ex)
            out['jug'].setdefault(pid, {})[r] = {'ola': w, 'salida': h, **ex}
        fila = {'campo': cid, 'geo': g, 'nM': len(olas['M']), 'nT': len(olas['T']), 'corte': corte,
                'primera': min(x[1] for x in xs)}
        for k in ('v', 'r'):
            for w in 'MT':
                vals = [x[k] for x in olas[w] if x.get(k) is not None]
                fila[f'{k}_{w}'] = media(vals) if vals else None
            fila[f'd_{k}'] = (fila[f'{k}_M'] - fila[f'{k}_T']) if fila[f'{k}_M'] is not None and fila[f'{k}_T'] is not None else None
        out['rondas'][r] = fila
    return out


def papel(DIR, t, A, kal, poly, elegida):
    """Anota compras en papel del lado tranquilo (al ask), una vez por mercado, antes de la primera salida."""
    k = elegida.get('var', 'v'); thr = elegida.get('thr', 3)
    f = os.path.join(DIR, 'registro', 'papel.jsonl')
    hechos = set()
    if os.path.exists(f):
        for l in open(f):
            try:
                hechos.add(json.loads(l)['ticker'])
            except Exception:
                pass
    R1, R2 = A['rondas'].get(1) or {}, A['rondas'].get(2) or {}
    d1 = R1.get(f'd_{k}'); d2 = R2.get(f'd_{k}')
    if d1 is None or AHORA >= (R1.get('primera') or 0):
        return 0
    calma1 = ('T' if d1 > 0 else 'M') if abs(d1) >= thr else None
    w36 = (d1 - d2) if d2 is not None else None
    calma36 = ('T' if w36 > 0 else 'M') if w36 is not None and abs(w36) >= thr else None
    nombres = {norm(j['nombre']): j['pid'] for j in t['jug']}
    pal = set(w for w in norm(t['nombre']).split() if len(w) > 3) - {'open', 'championship', 'presented', 'classic', 'invitational', 'tour'}
    nuevos = []

    def ola_de(nombre, ronda):
        pid = nombres.get(norm(nombre))
        return ((A['jug'].get(pid) or {}).get(ronda) or {}).get('ola') if pid else None

    for m in kal:
        tit = norm(m.get('titulo_ev') or '') + ' ' + norm(m.get('titulo') or '')
        if not pal or not (pal & set(tit.split())) or m['ticker'] in hechos or not m.get('ask'):
            continue
        if m['serie'] in SERIES_R1:
            calma, ronda, dd = calma1, 1, d1
        elif m['serie'] in SERIES_TORNEO:
            calma, ronda, dd = calma36, 1, w36
        else:
            continue
        if not calma or ola_de(m.get('jug'), 1) != calma:
            continue
        nuevos.append({'t': AHORA, 'fuente': 'kalshi', 'serie': m['serie'], 'ticker': m['ticker'], 'jug': m['jug'],
                       'ev_espn': t['id'], 'torneo': t['nombre'], 'ola_r1': calma, 'dviento': round(dd, 2), 'var': k,
                       'ask': m['ask'], 'bid': m.get('bid')})
    # cara a cara / 3 bolas: agrupar por evento Kalshi; el tranquilo contra rivales de la otra ola
    h2h = {}
    for m in kal:
        if m['serie'] in SERIES_H2H:
            h2h.setdefault(m['ev'], []).append(m)
    for ev, ms in h2h.items():
        tit = norm(ms[0].get('titulo_ev') or '')
        if not pal or not (pal & set(tit.split())):
            continue
        torneo = 'ROUND 1' in (ms[0].get('titulo_ev') or '').upper() or 'R1' in ev
        calma, dd = (calma1, d1) if torneo else (calma36, w36)
        if not calma:
            continue
        olas = [ola_de(m.get('jug'), 1) for m in ms]
        if None in olas or len(set(olas)) < 2:
            continue
        for m, o in zip(ms, olas):
            if o == calma and m['ticker'] not in hechos and m.get('ask'):
                nuevos.append({'t': AHORA, 'fuente': 'kalshi', 'serie': m['serie'], 'ticker': m['ticker'], 'jug': m['jug'],
                               'ev_espn': t['id'], 'torneo': t['nombre'], 'ola_r1': calma, 'dviento': round(dd, 2),
                               'var': k, 'ask': m['ask'], 'bid': m.get('bid')})
    for m in poly:
        tit = norm(m.get('titulo_ev') or '') + ' ' + norm(m.get('q') or '')
        if not pal or not (pal & set(tit.split())) or ('P' + str(m['id'])) in hechos or not m.get('ask'):
            continue
        es_r1 = 'round 1' in tit or 'first round' in tit
        calma, dd = (calma1, d1) if es_r1 else (calma36, w36)
        if not calma or ola_de(m.get('jug'), 1) != calma:
            continue
        nuevos.append({'t': AHORA, 'fuente': 'poly', 'ticker': 'P' + str(m['id']), 'q': m.get('q'), 'jug': m['jug'],
                       'ev_espn': t['id'], 'torneo': t['nombre'], 'ola_r1': calma, 'dviento': round(dd, 2), 'var': k,
                       'ask': round(float(m['ask']) * 100, 2), 'bid': m.get('bid')})
    with open(f, 'a') as fo:
        for n in nuevos:
            fo.write(json.dumps(n) + '\n')
    return len(nuevos)


def liquidar(DIR):
    f = os.path.join(DIR, 'registro', 'papel.jsonl')
    if not os.path.exists(f):
        return
    filas = [json.loads(l) for l in open(f) if l.strip()]
    cambio = False
    for p in filas:
        if p.get('liquidado') is not None:
            continue
        if p['fuente'] == 'kalshi':
            d = (http(f"{K}/markets/{p['ticker']}") or {}).get('market') or {}
            if d.get('status') in ('settled', 'finalized') or d.get('result') in ('yes', 'no'):
                v = d.get('settlement_value')
                if v is None and d.get('settlement_value_dollars') is not None:
                    v = float(d['settlement_value_dollars']) * 100
                if v is None:
                    v = 100.0 if d.get('result') == 'yes' else 0.0
                p['liquidado'] = float(v); cambio = True
        else:
            d = http(f"https://gamma-api.polymarket.com/markets/{p['ticker'][1:]}") or {}
            if d.get('closed') and d.get('umaResolutionStatus') in ('resolved', None):
                pr = d.get('outcomePrices')
                pr = json.loads(pr) if isinstance(pr, str) else pr
                if pr:
                    p['liquidado'] = float(pr[0]) * 100; cambio = True
        if p.get('liquidado') is not None:
            a = p['ask']; com = 0.07 * a * (100 - a) / 100 if p['fuente'] == 'kalshi' else 0.0
            p['gan'] = round((p['liquidado'] - a - com) / a, 4)   # por unidad apostada
    if cambio:
        with open(f, 'w') as fo:
            for p in filas:
                fo.write(json.dumps(p) + '\n')
    liq = [p for p in filas if p.get('gan') is not None]
    txt = [f'Registro en papel · golf olas · {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC',
           f'apuntes {len(filas)} · liquidados {len(liq)} · pendientes {len(filas) - len(liq)}']
    if liq:
        roi = sum(p['gan'] for p in liq) / len(liq)
        txt.append(f'ROI medio por apunte (unidad fija, comisión Kalshi incluida): {roi:+.1%}')
        por = {}
        for p in liq:
            por.setdefault(p.get('serie') or 'poly', []).append(p['gan'])
        for s, g in sorted(por.items()):
            txt.append(f'  {s:<24} n={len(g):>4}  ROI {sum(g)/len(g):+.1%}')
    open(os.path.join(DIR, 'registro', 'resumen.txt'), 'w').write('\n'.join(txt) + '\n')
    print('\n'.join(txt))


def foto(DIR):
    geo_f = os.path.join(DIR, 'viento', 'geo.json')
    os.makedirs(os.path.dirname(geo_f), exist_ok=True)
    cache = json.load(open(geo_f)) if os.path.exists(geo_f) else {}
    try:
        elegida = json.load(open(os.path.join(AQUI, 'elegida.json')))
    except Exception:
        elegida = {'var': 'v', 'thr': 3}
    ts_ = torneos(DIR, cache)
    print('torneos en ventana', [(t['tour'], t['nombre'], t['estado']) for t in ts_])
    if not ts_:
        json.dump(cache, open(geo_f, 'w'), indent=0)
        return 0
    kal = kalshi_abiertos(); poly = poly_abiertos()
    print('Kalshi mercados de golf abiertos', len(kal), '· Polymarket', len(poly))
    hoy = datetime.now(timezone.utc)
    d = os.path.join(DIR, 'registro', 'fotos', hoy.strftime('%Y-%m-%d')); os.makedirs(d, exist_ok=True)
    n = 0
    for t in ts_:
        A = analizar(t, cache)
        for r, fr in A['rondas'].items():
            print(f"  {t['nombre']} R{r}: " + (('Δviento M−T ' + str(round(fr['d_v'], 2)) + ' mph · Δrachas ' + str(round(fr['d_r'], 2)))
                                               if fr.get('d_v') is not None else 'sin olas/previsión'))
        with gzip.open(os.path.join(d, f"{hoy:%H%M}_{t['tour']}_{t['id']}.json.gz"), 'wt') as fo:
            json.dump({'t': AHORA, 'torneo': t, 'olas': A, 'kalshi': kal, 'poly': poly}, fo)
        n += papel(DIR, t, A, kal, poly, elegida)
    print('apuntes nuevos en papel', n)
    json.dump(cache, open(geo_f, 'w'), indent=0)
    return len(ts_)


def main(DIR, extra):
    global PRUEBA
    if extra == 'prueba':
        PRUEBA = True
        DIR = os.path.join(DIR, 'prueba_registro')
        os.makedirs(os.path.join(DIR, 'registro'), exist_ok=True)
        foto(DIR)
        return
    main2(DIR, extra)


def main2(DIR, extra):
    """Semana de torneo: foto cada hora durante ~5 h y se relanza sola; si no hay torneo cerca, una foto y termina."""
    global AHORA
    t_ini = time.time()
    while True:
        AHORA = time.time()
        try:
            activo = foto(DIR)
        except Exception as e:
            print('foto falló', e); activo = 1
        try:
            liquidar(DIR)
        except Exception as e:
            print('liquidación falló', e)
        if not activo or extra == 'una' or time.time() - t_ini > 5 * 3600:
            break
        time.sleep(3600)
    if activo and extra != 'una' and os.environ.get('GITHUB_REPOSITORY'):
        import subprocess
        subprocess.run(['gh', 'api', '-X', 'POST', f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/workflows/golf-olas.yml/dispatches",
                        '-f', 'ref=main', '-f', 'inputs[orden]=registro'], check=False)
