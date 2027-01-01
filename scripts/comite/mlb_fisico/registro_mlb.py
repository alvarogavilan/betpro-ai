"""Registro HACIA DELANTE de líneas de totales de MLB (temporada 2027) con las variables físicas previstas.
Modo foto: para cada partido que empieza en las próximas 0,5-8 h guarda
  - StatsAPI: estadio, hora, lanzadores probables, árbitro (si ya está), techo;
  - Open-Meteo (previsión actual) a la hora del partido: temperatura, humedad, presión, viento y dirección → viento hacia el CF;
  - ESPN scoreboard: total y cuotas de más/menos del proveedor (cuando las publique);
  - Kalshi: bid/ask de todas las líneas de carreras del partido (series KXMLB*TOTAL*, F5 si existe);
  - Polymarket: mejor bid/ask del CLOB (/book) de los mercados O/U del partido.
  - Vigilancia JET LAG (papel desde marzo 2027; comité top 10 mundial, scripts/comite/mlb_nfl_mundial): para cada partido marca
    «local que vuelve al este con desfase → visitante» con la misma definición del comité (reloj interno de cada equipo que se
    ajusta 1 h/día hacia el huso donde juega; desfase hacia el este ≥1 en el local y <1 en el visitante; fuera internacionales)
    y guarda la cuota del VISITANTE: ESPN (moneyLine), Kalshi (KXMLBGAME, ask real) y Polymarket (mejor ask del CLOB).
Modo liquidar: añade el marcador final y las carreras de las 5 primeras entradas a las fotos de días pasados.
Salida: <dir>/registro/AAAA-MM-DD.jsonl (una foto por línea) — el workflow la sube a la rama mlb-fisico-datos.
Uso: python3 -I registro_mlb.py foto|liquidar <dir>"""
import sys, os, json, gzip, re, time, math, glob, urllib.request, urllib.parse
from datetime import datetime, timezone, timedelta

MODO, OUT = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(OUT, 'registro'), exist_ok=True)
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json'}
UTC = timezone.utc
ORI = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'orientacion_estadios.json')))


def get(u, n=3):
    for i in range(n):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=CAB), timeout=60))
        except Exception as e:
            err = e; time.sleep(3 * (i + 1))
    print('fallo', u[:120], err, flush=True)
    return None


def huso(lon, venue=None):
    """misma regla que mlb_nfl_mundial/mlb_mundial.py"""
    man = {16: -5, 20: -5, 2701: -6, 5340: -6, 4589: 10, 5010: -5}
    if venue in man:
        return man[venue]
    if lon is None:
        return None
    if lon > -50 or lon < -130:
        return round(lon / 15)
    if lon > -86.0: return -5
    if lon > -102.0: return -6
    if lon > -110.0: return -7
    return -8


def desfase_este(team_id, g_pk, fecha):
    """desfase hacia el este (h) del equipo en el partido g_pk: reloj que se ajusta 1 h/día (modelo A del comité)."""
    a = (datetime.fromisoformat(fecha) - timedelta(days=20)).strftime('%Y-%m-%d')
    d = get(f'https://statsapi.mlb.com/api/v1/schedule?sportId=1&teamId={team_id}&startDate={a}&endDate={fecha}&hydrate=venue(location)')
    js = []
    for dia in (d or {}).get('dates') or []:
        for g in dia.get('games') or []:
            st = (g.get('status') or {}).get('detailedState') or ''
            if g.get('gameType') not in ('R', 'F', 'D', 'L', 'W') or 'Postponed' in st or 'Cancel' in st:
                continue
            v = g.get('venue') or {}
            lon = ((v.get('location') or {}).get('defaultCoordinates') or {}).get('longitude')
            js.append((g.get('officialDate') or dia.get('date'), g['gameDate'], g['gamePk'], huso(lon, v.get('id'))))
    js.sort(key=lambda x: x[1])
    reloj = ult = None; lag = None
    for f, _, pk, tz in js:
        if tz is None:
            continue
        fd = datetime.fromisoformat(f)
        if reloj is None:
            reloj, ult = float(tz), (fd, tz); lag = 0.0
        else:
            dd = (fd - ult[0]).days
            c = ult[1] if dd > 6 else reloj
            paso = min(abs(tz - c), max(dd, 0))
            c = c + (1 if tz > c else -1 if tz < c else 0) * paso
            lag = tz - c; reloj, ult = c, (fd, tz)
        if pk == g_pk:
            return dict(lag=lag, tz=tz)
    return None


def foto():
    ahora = datetime.now(UTC)
    fechas = {(ahora - timedelta(hours=6)).strftime('%Y-%m-%d'), ahora.strftime('%Y-%m-%d'), (ahora + timedelta(hours=8)).strftime('%Y-%m-%d')}
    juegos = []
    for f in sorted(fechas):
        d = get(f'https://statsapi.mlb.com/api/v1/schedule?sportId=1&date={f}&hydrate=officials,venue(location,fieldInfo),probablePitcher,team,weather')
        for dia in (d or {}).get('dates') or []:
            for g in dia.get('games') or []:
                t = datetime.fromisoformat(g['gameDate'].replace('Z', '+00:00'))
                h = (t - ahora).total_seconds() / 3600
                if 0.5 <= h <= 8 and g.get('gameType') in ('R', 'F', 'D', 'L', 'W'):
                    juegos.append((g, t, h))
    if not juegos:
        print('sin partidos en 0,5-8 h'); return
    # ESPN y Kalshi y Polymarket una vez por foto
    espn = {}
    for f in sorted(fechas):
        e = get(f'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard?dates={f.replace("-", "")}&limit=100')
        for ev in (e or {}).get('events') or []:
            c = (ev.get('competitions') or [{}])[0]
            h = next((x for x in c.get('competitors') or [] if x.get('homeAway') == 'home'), {})
            espn[(h.get('team') or {}).get('displayName', '').lower(), ev.get('date', '')[:13]] = c.get('odds')
    kal = []
    K = 'https://api.elections.kalshi.com/trade-api/v2'
    for s in ('KXMLBTOTAL', 'KXMLBF5TOTAL', 'KXMLBTEAMTOTAL', 'KXMLBRFI'):
        d = get(f'{K}/markets?series_ticker={s}&status=open&limit=1000')
        for m in (d or {}).get('markets') or []:
            kal.append({k: m.get(k) for k in ('ticker', 'event_ticker', 'floor_strike', 'yes_bid_dollars', 'yes_ask_dollars', 'yes_bid', 'yes_ask',
                                              'volume_fp', 'open_interest_fp', 'title', 'yes_sub_title')})
    poly = []
    d = get('https://gamma-api.polymarket.com/events?tag_slug=mlb&closed=false&limit=300')
    for ev in d or []:
        for m in ev.get('markets') or []:
            q = m.get('question') or ''
            if 'O/U' in q or 'Total' in q or 'Runs' in q:
                try:
                    toks = json.loads(m.get('clobTokenIds') or '[]'); outs = json.loads(m.get('outcomes') or '[]')
                except Exception:
                    toks, outs = [], []
                libro = {}
                for tk, o in zip(toks, outs):
                    b = get(f'https://clob.polymarket.com/book?token_id={tk}') or {}
                    bids = sorted([float(x['price']) for x in b.get('bids') or []], reverse=True)
                    asks = sorted([float(x['price']) for x in b.get('asks') or []])
                    libro[o] = dict(bid=bids[0] if bids else None, ask=asks[0] if asks else None)
                poly.append(dict(evento=ev.get('title'), slug=ev.get('slug'), pregunta=q, inicio=ev.get('startDate') or m.get('gameStartTime'), libro=libro))
    filas = []
    marcados = []
    for g, t, h in juegos:
        v = g.get('venue') or {}; co = ((v.get('location') or {}).get('defaultCoordinates') or {})
        lat, lon = co.get('latitude'), co.get('longitude')
        met = {}
        if lat is not None:
            m = get(f'https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&hourly=temperature_2m,relative_humidity_2m,'
                    'surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,precipitation_probability'
                    '&wind_speed_unit=mph&temperature_unit=fahrenheit&timezone=UTC&forecast_days=3')
            hh = (m or {}).get('hourly') or {}
            k = t.strftime('%Y-%m-%dT%H:00')
            if k in (hh.get('time') or []):
                i = hh['time'].index(k)
                met = {c: hh[c][i] for c in hh if c != 'time'}
        ori = ORI.get(str(v.get('id')))
        if met and ori is not None and met.get('wind_speed_10m') is not None:
            met['viento_cf'] = round(met['wind_speed_10m'] * math.cos(math.radians(met['wind_direction_10m'] + 180 - ori)), 1)
        tm = g.get('teams') or {}
        fecha_of = g.get('officialDate') or g['gameDate'][:10]
        jl = {}
        for lado in ('home', 'away'):
            tid = ((tm.get(lado) or {}).get('team') or {}).get('id')
            jl[lado] = desfase_este(tid, g['gamePk'], fecha_of) if tid else None
        jetlag = None
        if jl['home'] and jl['away']:
            ll, lv = jl['home']['lag'], jl['away']['lag']
            intl = abs(ll) > 4 or abs(lv) > 4 or jl['home']['tz'] > -4 or jl['home']['tz'] < -9
            jetlag = dict(lag_local=ll, lag_visit=lv, senal=bool(ll >= 1 and lv < 1 and not intl),
                          regla='local que vuelve al este con desfase -> visitante (papel)')
        loc_n = (tm.get('home') or {}).get('team', {}).get('name', '')
        filas.append(dict(foto=ahora.isoformat(), h_antes=round(h, 2), pk=g['gamePk'], hora=g['gameDate'], estadio=v.get('name'), venue=v.get('id'),
                          techo=(v.get('fieldInfo') or {}).get('roofType'), loc=loc_n, vis=(tm.get('away') or {}).get('team', {}).get('name'),
                          pl=((tm.get('home') or {}).get('probablePitcher') or {}).get('fullName'),
                          pv=((tm.get('away') or {}).get('probablePitcher') or {}).get('fullName'),
                          ump=[(o.get('official') or {}).get('fullName') for o in g.get('officials') or [] if (o.get('officialType') or '').startswith('Home')],
                          tiempo_oficial=g.get('weather'), previsto=met, espn=espn.get((loc_n.lower(), g['gameDate'][:13])),
                          polymarket=[p for p in poly if loc_n.split()[-1].lower() in (p['evento'] or '').lower()], jetlag=jetlag))
        if jetlag and jetlag['senal']:
            marcados.append(filas[-1])
    if marcados:   # precio del VISITANTE para liquidar en papel
        kg = []
        d = get(f'{K}/markets?series_ticker=KXMLBGAME&status=open&limit=1000')
        for m in (d or {}).get('markets') or []:
            kg.append({k: m.get(k) for k in ('ticker', 'event_ticker', 'yes_bid_dollars', 'yes_ask_dollars', 'yes_bid', 'yes_ask', 'title', 'yes_sub_title')})
        pg = get('https://gamma-api.polymarket.com/events?tag_slug=mlb&closed=false&limit=300') or []
        for r in marcados:
            vis = (r['vis'] or '').split()[-1].lower(); loc = (r['loc'] or '').split()[-1].lower()
            precio = dict(espn_ml_visitante=None, kalshi=[], polymarket=[])
            for o in r.get('espn') or []:
                ml = (o.get('awayTeamOdds') or {}).get('moneyLine')
                if ml is not None:
                    precio['espn_ml_visitante'] = dict(proveedor=(o.get('provider') or {}).get('name'), ml=ml); break
            precio['kalshi'] = [m for m in kg if vis in ((m.get('yes_sub_title') or '') + ' ' + (m.get('title') or '')).lower()
                                and loc in (m.get('title') or '').lower()]
            for ev in pg:
                if vis in (ev.get('title') or '').lower() and loc in (ev.get('title') or '').lower():
                    for m in ev.get('markets') or []:
                        q = m.get('question') or ''
                        if 'O/U' in q or 'Total' in q or 'Spread' in q or 'Runs' in q:
                            continue
                        try:
                            toks = json.loads(m.get('clobTokenIds') or '[]'); outs = json.loads(m.get('outcomes') or '[]')
                        except Exception:
                            toks, outs = [], []
                        for tk, o in zip(toks, outs):
                            if vis in str(o).lower():
                                b = get(f'https://clob.polymarket.com/book?token_id={tk}') or {}
                                asks = sorted([float(x['price']) for x in b.get('asks') or []])
                                precio['polymarket'].append(dict(pregunta=q, resultado=o, ask=asks[0] if asks else None))
            r['jetlag']['precio_visitante'] = precio
    f = os.path.join(OUT, 'registro', ahora.strftime('%Y-%m-%d') + '.jsonl')
    with open(f, 'a') as fh:
        for r in filas:
            fh.write(json.dumps(r, separators=(',', ':')) + '\n')
        # Kalshi: una línea por foto con todos los mercados abiertos de carreras (se cruzan con el partido al evaluar, por fecha y equipos)
        fh.write(json.dumps(dict(foto=ahora.isoformat(), tipo='kalshi', mercados=kal), separators=(',', ':')) + '\n')
    print('fotos', len(filas), '· con previsión', sum(1 for r in filas if r['previsto']), '· con ESPN', sum(1 for r in filas if r['espn']),
          '· mercados Kalshi abiertos', len(kal), '· con Polymarket', sum(1 for r in filas if r['polymarket']),
          '· señal jet lag (papel)', len(marcados))


def liquidar():
    hoy = datetime.now(UTC).strftime('%Y-%m-%d')
    for f in sorted(glob.glob(os.path.join(OUT, 'registro', '*.jsonl'))):
        if os.path.basename(f)[:10] >= hoy:
            continue
        filas = [json.loads(l) for l in open(f)]
        if all('final' in r for r in filas):
            continue
        res = {}
        for pk in {r['pk'] for r in filas}:
            d = get(f'https://statsapi.mlb.com/api/v1/game/{pk}/linescore')
            if d and d.get('innings') and (d.get('currentInning') or 0) >= 9:
                inn = d['innings']
                res[pk] = dict(rl=d['teams']['home'].get('runs'), rv=d['teams']['away'].get('runs'),
                               f5=sum((x.get('home') or {}).get('runs') or 0 for x in inn[:5]) + sum((x.get('away') or {}).get('runs') or 0 for x in inn[:5]))
        for r in filas:
            if r['pk'] in res:
                r['final'] = res[r['pk']]
                if (r.get('jetlag') or {}).get('senal'):   # papel: gana la apuesta al visitante si el visitante gana
                    r['jetlag']['gana_visitante'] = int(res[r['pk']]['rv'] > res[r['pk']]['rl'])
        with open(f, 'w') as fh:
            for r in filas:
                fh.write(json.dumps(r, separators=(',', ':')) + '\n')
        print('liquidado', f, sum(1 for r in filas if 'final' in r), '/', len(filas))


{'foto': foto, 'liquidar': liquidar}[MODO]()
