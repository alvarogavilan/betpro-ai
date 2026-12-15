"""Registro HACIA DELANTE de líneas de totales de MLB (temporada 2027) con las variables físicas previstas.
Modo foto: para cada partido que empieza en las próximas 0,5-8 h guarda
  - StatsAPI: estadio, hora, lanzadores probables, árbitro (si ya está), techo;
  - Open-Meteo (previsión actual) a la hora del partido: temperatura, humedad, presión, viento y dirección → viento hacia el CF;
  - ESPN scoreboard: total y cuotas de más/menos del proveedor (cuando las publique);
  - Kalshi: bid/ask de todas las líneas de carreras del partido (series KXMLB*TOTAL*, F5 si existe);
  - Polymarket: mejor bid/ask del CLOB (/book) de los mercados O/U del partido.
Modo liquidar: añade el marcador final y las carreras de las 5 primeras entradas a las fotos de días pasados.
Salida: <dir>/registro/AAAA-MM-DD.jsonl (una foto por línea) — el workflow la sube a la rama mlb-fisico-datos.
Uso: python3 -I registro_mlb.py foto|liquidar <dir>"""
import sys, os, json, gzip, re, time, math, glob, urllib.request, urllib.parse
from datetime import datetime, timezone, timedelta

MODO, OUT = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(OUT, 'registro'), exist_ok=True)
CAB = {'User-Agent': 'betpro-comite/1.0', 'Accept': 'application/json'}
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
        loc_n = (tm.get('home') or {}).get('team', {}).get('name', '')
        filas.append(dict(foto=ahora.isoformat(), h_antes=round(h, 2), pk=g['gamePk'], hora=g['gameDate'], estadio=v.get('name'), venue=v.get('id'),
                          techo=(v.get('fieldInfo') or {}).get('roofType'), loc=loc_n, vis=(tm.get('away') or {}).get('team', {}).get('name'),
                          pl=((tm.get('home') or {}).get('probablePitcher') or {}).get('fullName'),
                          pv=((tm.get('away') or {}).get('probablePitcher') or {}).get('fullName'),
                          ump=[(o.get('official') or {}).get('fullName') for o in g.get('officials') or [] if (o.get('officialType') or '').startswith('Home')],
                          tiempo_oficial=g.get('weather'), previsto=met, espn=espn.get((loc_n.lower(), g['gameDate'][:13])),
                          polymarket=[p for p in poly if loc_n.split()[-1].lower() in (p['evento'] or '').lower()]))
    f = os.path.join(OUT, 'registro', ahora.strftime('%Y-%m-%d') + '.jsonl')
    with open(f, 'a') as fh:
        for r in filas:
            fh.write(json.dumps(r, separators=(',', ':')) + '\n')
        # Kalshi: una línea por foto con todos los mercados abiertos de carreras (se cruzan con el partido al evaluar, por fecha y equipos)
        fh.write(json.dumps(dict(foto=ahora.isoformat(), tipo='kalshi', mercados=kal), separators=(',', ':')) + '\n')
    print('fotos', len(filas), '· con previsión', sum(1 for r in filas if r['previsto']), '· con ESPN', sum(1 for r in filas if r['espn']),
          '· mercados Kalshi abiertos', len(kal), '· con Polymarket', sum(1 for r in filas if r['polymarket']))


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
        with open(f, 'w') as fh:
            for r in filas:
                fh.write(json.dumps(r, separators=(',', ':')) + '\n')
        print('liquidado', f, sum(1 for r in filas if 'final' in r), '/', len(filas))


{'foto': foto, 'liquidar': liquidar}[MODO]()
