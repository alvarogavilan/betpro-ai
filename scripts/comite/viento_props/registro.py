"""Registro HACIA DELANTE de props NFL/NCAAF con viento previsto (Kalshi y Polymarket, precio ejecutable real).
Cada vuelta (≈10 min): calendario ESPN de las próximas 30 h → viento previsto de Open-Meteo a la hora del saque en estadios al
aire libre → para los partidos con viento ≥ 8 mph (y una muestra de control de partidos sin viento o cubiertos) guarda
fotos del libro en los hitos −24 h, −6 h, −2 h, −45 min y −15 min:
  Kalshi: todos los mercados abiertos de las series de props/parciales del partido (yes_bid/yes_ask y, cerca del 50 %,
          el libro con profundidad);
  Polymarket: mejores bid/ask de los dos lados (CLOB /book), no el último precio.
Después del partido liquida cada mercado con el resultado oficial. `evaluar` calcula el ROI del «menos» al ask real.
Uso: python3 -I registro.py <dir_registro> fotos|evaluar|prueba
Código de salida 3 = ningún saque en las próximas 3 h: el bucle de 10 min termina y sigue el cron de cada 30 min\n(así no ocupa un runner toda la semana; los hitos −24 h y −6 h los recoge el cron)."""
import sys, os, json, gzip, re, time, math, hashlib, urllib.request, urllib.parse, urllib.error
from collections import defaultdict, Counter
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo

DIR, MODO = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else 'fotos')
os.makedirs(DIR, exist_ok=True)
NY, UTC = ZoneInfo('America/New_York'), timezone.utc
AHORA = time.time()
K = 'https://api.elections.kalshi.com/trade-api/v2'
PG, PC = 'https://gamma-api.polymarket.com', 'https://clob.polymarket.com'
CAB = {'User-Agent': 'betpro-registro/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
VIENTO_MIN = 8
HITOS = [('h24', 24 * 3600, 20 * 3600), ('h6', 6 * 3600, 4 * 3600), ('h2', 2.5 * 3600, 1.5 * 3600), ('m45', 60 * 60, 35 * 60),
         ('m15', 25 * 60, 4 * 60)]
SER_NFL = ['KXNFLPASSYDS', 'KXNFLPASSCOMP', 'KXNFLPASSATT', 'KXNFLRECYDS', 'KXNFLREC', 'KXNFLRSHYDS', 'KXNFLLONGREC', 'KXNFLFG',
           'KXNFLTEAMTOTAL', 'KXNFL1HTOTAL', 'KXNFL1HTEAMTOTAL', 'KXNFL2HTOTAL', 'KXNFLTOTAL', 'KXNFLTEAMYDS', 'KXNFLLONGESTFG',
           'KXNFLLONGFG', 'KXNFLGAMEFG', 'KXNFLTEAMFG']
SER_CFB = ['KXNCAAFTOTAL', 'KXNCAAF1HTOTAL', 'KXNCAAF2HTOTAL', 'KXNCAAFTEAMTOTAL', 'KXNCAAF1HTEAMTOTAL', 'KXNCAAFTEAMRECYDS',
           'KXNCAAFTEAMRSHYDS', 'KXNCAAFTEAMFG', 'KXNCAAFTOTALFG']
TIPOS_POLY = {'passing_yards', 'passing_completions', 'passing_attempts', 'receiving_yards', 'receptions', 'rushing_yards',
              'longest_reception', 'totals', 'first_half_totals', 'second_half_totals', 'team_totals', 'first_half_team_totals',
              'football_team_total_pass_yards', 'football_team_total_rush_yards', 'football_team_total_field_goals_made',
              'football_team_total_40_plus_yard_field_goals_made', 'football_team_total_receptions', 'passing_touchdowns'}
EST = {'BUF': (42.774, -78.787), 'MIA': (25.958, -80.239), 'NE': (42.091, -71.264), 'NYJ': (40.814, -74.074), 'NYG': (40.814, -74.074),
       'BAL': (39.278, -76.623), 'CIN': (39.095, -84.516), 'CLE': (41.506, -81.700), 'PIT': (40.447, -80.016), 'JAX': (30.324, -81.637),
       'TEN': (36.166, -86.771), 'DEN': (39.744, -105.020), 'KC': (39.049, -94.484), 'PHI': (39.901, -75.168), 'WSH': (38.908, -76.864),
       'CHI': (41.862, -87.617), 'GB': (44.501, -88.062), 'CAR': (35.226, -80.853), 'TB': (27.976, -82.503), 'SF': (37.403, -121.970),
       'SEA': (47.595, -122.332)}
ALIAS = {'LAR': ['LA', 'LAR'], 'JAX': ['JAX', 'JAC'], 'WSH': ['WAS', 'WSH'], 'LV': ['LV', 'LVR'], 'ARI': ['ARI', 'ARZ']}


def get(url, data=None, n=4):
    for i in range(n):
        try:
            req = urllib.request.Request(url, headers=dict(CAB, **({'Content-Type': 'application/json'} if data else {})),
                                         data=json.dumps(data).encode() if data is not None else None)
            with urllib.request.urlopen(req, timeout=40) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b':
                    b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep(2 ** i + 1); continue
            return None
        except Exception:
            if i < n - 1:
                time.sleep(2 ** i); continue
            return None
    return None


def num(x):
    try:
        return None if x in (None, '') else float(x)
    except Exception:
        return None


def ts(s):
    try:
        return datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp()
    except Exception:
        return None


def norm(s):
    return re.sub(r'[^a-z0-9]', '', str(s or '').lower())


def cargar(nombre, defecto):
    p = os.path.join(DIR, nombre)
    try:
        return json.load(open(p))
    except Exception:
        return defecto


def guardar(nombre, obj):
    json.dump(obj, open(os.path.join(DIR, nombre), 'w'), indent=0, separators=(',', ':'))


def anexar(nombre, filas):
    if filas:
        with open(os.path.join(DIR, nombre), 'a') as f:
            for r in filas:
                f.write(json.dumps(r, separators=(',', ':')) + '\n')


def leer_jsonl(nombre):
    p = os.path.join(DIR, nombre)
    return [json.loads(l) for l in open(p)] if os.path.exists(p) else []


# ------------------------------------------------------------------ calendario y viento
def espn(liga, d):
    if liga == 'NFL':
        u = f'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates={d}'
    else:
        u = f'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?dates={d}&groups=80&limit=300'
    out = []
    for ev in (get(u) or {}).get('events') or []:
        c = (ev.get('competitions') or [{}])[0]
        h = next((x for x in c.get('competitors') or [] if x.get('homeAway') == 'home'), None)
        a = next((x for x in c.get('competitors') or [] if x.get('homeAway') == 'away'), None)
        if not h or not a:
            continue
        v = c.get('venue') or {}
        out.append(dict(id=f"{liga}:{ev['id']}", liga=liga, ko=ts(ev.get('date')), home=h['team'].get('abbreviation'),
                        away=a['team'].get('abbreviation'), hn=[h['team'].get(k) for k in ('location', 'displayName', 'shortDisplayName', 'name')],
                        an=[a['team'].get(k) for k in ('location', 'displayName', 'shortDisplayName', 'name')],
                        indoor=bool(v.get('indoor')), neutral=bool(c.get('neutralSite')), ciudad=(v.get('address') or {}).get('city'),
                        estado=(v.get('address') or {}).get('state'), hs=num(h.get('score')), as_=num(a.get('score')),
                        fin=bool(((c.get('status') or {}).get('type') or {}).get('completed'))))
    return out


ESTADOS = {'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California', 'CO': 'Colorado', 'CT': 'Connecticut', 'DE': 'Delaware', 'FL': 'Florida', 'GA': 'Georgia', 'HI': 'Hawaii', 'ID': 'Idaho', 'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas', 'KY': 'Kentucky', 'LA': 'Louisiana', 'ME': 'Maine', 'MD': 'Maryland', 'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota', 'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana', 'NE': 'Nebraska', 'NV': 'Nevada', 'NH': 'New Hampshire', 'NJ': 'New Jersey', 'NM': 'New Mexico', 'NY': 'New York', 'NC': 'North Carolina', 'ND': 'North Dakota', 'OH': 'Ohio', 'OK': 'Oklahoma', 'OR': 'Oregon', 'PA': 'Pennsylvania', 'RI': 'Rhode Island', 'SC': 'South Carolina', 'SD': 'South Dakota', 'TN': 'Tennessee', 'TX': 'Texas', 'UT': 'Utah', 'VT': 'Vermont', 'VA': 'Virginia', 'WA': 'Washington', 'WV': 'West Virginia', 'WI': 'Wisconsin', 'WY': 'Wyoming', 'DC': 'District of Columbia'}
GEO = cargar('geo.json', {})


def coords(p):
    if p['liga'] == 'NFL':
        return EST.get(p['home']) if not p['indoor'] and not p['neutral'] else None
    if p['indoor'] or not p['ciudad']:
        return None
    k = f"{p['ciudad']}|{p['estado']}"
    if k not in GEO:
        d = get('https://geocoding-api.open-meteo.com/v1/search?' + urllib.parse.urlencode({'name': p['ciudad'], 'count': 10, 'country': 'US'}))
        GEO[k] = next(((x['latitude'], x['longitude']) for x in (d or {}).get('results') or []
                       if not p['estado'] or norm(x.get('admin1')) == norm(ESTADOS.get(str(p['estado']).upper().strip(), p['estado']))), None)
    return GEO[k]


def viento(lat, lon, ko):
    d = get(f'https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&hourly=wind_speed_10m,wind_gusts_10m,precipitation'
            f'&wind_speed_unit=mph&timezone=UTC&forecast_days=3')
    h = (d or {}).get('hourly') or {}
    k = datetime.fromtimestamp(ko, UTC).strftime('%Y-%m-%dT%H:00')
    try:
        i = h['time'].index(k)
        return h['wind_speed_10m'][i], h['wind_gusts_10m'][i], h['precipitation'][i]
    except Exception:
        return None


def control(pid, liga):
    return int(hashlib.md5(pid.encode()).hexdigest(), 16) % (4 if liga == 'NFL' else 10) == 0


# ------------------------------------------------------------------ fotos de mercados
EV_CACHE = {}


def kalshi_eventos(series, p):
    """Eventos abiertos de cada serie que corresponden al partido (fecha ±1 día y equipos)."""
    fechas = {(datetime.fromtimestamp(p['ko'], NY) + timedelta(days=dd)).strftime('%y%b%d').upper() for dd in (0, -1)}
    combos = {a + h for a in ALIAS.get(p['away'], [p['away']]) for h in ALIAS.get(p['home'], [p['home']])}
    evs = []
    for s in series:
        if s not in EV_CACHE:
            EV_CACHE[s], cur = [], None
            for _ in range(10):
                q = {'series_ticker': s, 'status': 'open', 'limit': 200}
                if cur:
                    q['cursor'] = cur
                d = get(K + '/events?' + urllib.parse.urlencode(q)) or {}
                EV_CACHE[s] += d.get('events') or []
                cur = d.get('cursor')
                if not cur or not d.get('events'):
                    break
        for e in EV_CACHE[s]:
            m = re.search(r'-(\d{2}[A-Z]{3}\d{2})(\d{4})?([A-Z0-9]+)$', e.get('event_ticker') or '')
            if m and m.group(1) in fechas and m.group(3) in combos:
                evs.append((s, e['event_ticker']))
    return evs


def kalshi_foto(p, hito, series):
    filas = []
    for s, et in kalshi_eventos(series, p):
        d = get(K + '/markets?' + urllib.parse.urlencode({'event_ticker': et, 'limit': 1000}))
        for m in (d or {}).get('markets') or []:
            yb = num(m.get('yes_bid_dollars')) if m.get('yes_bid_dollars') is not None else (num(m.get('yes_bid')) or 0) / 100
            ya = num(m.get('yes_ask_dollars')) if m.get('yes_ask_dollars') is not None else (num(m.get('yes_ask')) or 0) / 100
            r = dict(t=round(AHORA), hito=hito, pid=p['id'], fuente='kalshi', serie=s, ticker=m.get('ticker'), title=m.get('title'),
                     sub=m.get('yes_sub_title'), strike=num(m.get('floor_strike')), stype=m.get('strike_type'), yes_bid=yb, yes_ask=ya,
                     last=num(m.get('last_price_dollars')), vol=num(m.get('volume_fp')) or num(m.get('volume')),
                     vol24=num(m.get('volume_24h_fp')) or num(m.get('volume_24h')), status=m.get('status'), close=m.get('close_time'))
            if hito in ('m45', 'm15') and yb and ya and 0.2 <= (yb + ya) / 2 <= 0.8:
                ob = (get(f"{K}/markets/{m['ticker']}/orderbook?depth=3") or {}).get('orderbook_fp') or {}
                r['libro'] = {k: v[:3] if isinstance(v, list) else v for k, v in ob.items()}
            filas.append(r)
    return filas


POLY_CACHE = {}


def poly_eventos(liga):
    if liga not in POLY_CACHE:
        serie = '12185' if liga == 'NFL' else '12756'
        evs, cur = [], None
        for _ in range(30):
            js = get(f'{PG}/events/keyset?series_id={serie}&closed=false&limit=100' + (f'&after_cursor={cur}' if cur else ''))
            if not js:
                break
            evs += js.get('events') or []
            cur = js.get('next_cursor')
            if not cur or not js.get('events'):
                break
        POLY_CACHE[liga] = evs
    return POLY_CACHE[liga]


def poly_foto(p, hito):
    nombres = {norm(x) for x in p['hn'] + p['an'] if x}
    filas, toks = [], []
    for e in poly_eventos(p['liga']):
        m = re.match(r'^(.*?) vs\.? (.*?)(?: - .*)?$', e.get('title') or '')
        if not m or abs((ts(e.get('startTime')) or ts(e.get('startDate')) or 0) - p['ko']) > 1.5 * 86400:
            continue
        if not ({norm(m.group(1)), norm(m.group(2))} <= nombres or
                {norm(m.group(1).split()[-1]), norm(m.group(2).split()[-1])} <= nombres):
            continue
        for mk in e.get('markets') or []:
            if mk.get('sportsMarketType') not in TIPOS_POLY or mk.get('closed'):
                continue
            tok = mk.get('clobTokenIds')
            tok = json.loads(tok) if isinstance(tok, str) else tok
            out = mk.get('outcomes')
            out = json.loads(out) if isinstance(out, str) else out
            if not tok or len(tok) != 2:
                continue
            filas.append(dict(t=round(AHORA), hito=hito, pid=p['id'], fuente='poly', tipo=mk.get('sportsMarketType'), slug=mk.get('slug'),
                              q=mk.get('question'), line=num(mk.get('line')), outcomes=out, tok=tok, vol=num(mk.get('volume')),
                              fees=mk.get('feesEnabled')))
            toks += tok
    libros = {}
    for i in range(0, len(toks), 200):
        d = get(f'{PC}/books', data=[{'token_id': t} for t in toks[i:i + 200]])
        for b in d or []:
            libros[b.get('asset_id')] = b
    for f in filas:
        for j, t in enumerate(f['tok']):
            b = libros.get(t) or {}
            asks = sorted(((num(x['price']), num(x['size'])) for x in b.get('asks') or []), key=lambda x: x[0])
            bids = sorted(((num(x['price']), num(x['size'])) for x in b.get('bids') or []), key=lambda x: -x[0])
            f[f'ask{j}'], f[f'ask{j}_tam'] = (asks[0] if asks else (None, None))
            f[f'bid{j}'] = bids[0][0] if bids else None
        del f['tok']
    return filas


# ------------------------------------------------------------------ liquidación
def liquidar(partidos):
    fotos = leer_jsonl('fotos.jsonl')
    hechos = {(r['fuente'], r['id']) for r in leer_jsonl('resultados.jsonl')}
    pend = {}
    for r in fotos:
        p = partidos.get(r['pid'])
        if not p or AHORA < p['ko'] + 5 * 3600 or AHORA > p['ko'] + 7 * 86400:
            continue
        k = ('kalshi', r['ticker']) if r['fuente'] == 'kalshi' else ('poly', r['slug'])
        if k not in hechos:
            pend[k] = r
    nuevos = []
    for (fu, i), r in list(pend.items())[:3000]:
        if fu == 'kalshi':
            m = (get(f'{K}/markets/{i}') or {}).get('market') or {}
            if m.get('result') in ('yes', 'no'):
                nuevos.append(dict(fuente=fu, id=i, res=m['result'], t=round(AHORA)))
        else:
            d = get(f'{PG}/markets?slug={urllib.parse.quote(i)}')
            m = (d or [{}])[0] if isinstance(d, list) and d else {}
            pr = m.get('outcomePrices')
            pr = json.loads(pr) if isinstance(pr, str) else pr
            if m.get('closed') and pr and len(pr) == 2 and (num(pr[0]) > 0.98 or num(pr[0]) < 0.02):
                nuevos.append(dict(fuente=fu, id=i, gana0=num(pr[0]) > 0.5, t=round(AHORA)))
    anexar('resultados.jsonl', nuevos)
    print(f'liquidados ahora: {len(nuevos)} · pendientes: {len(pend) - len(nuevos)}')
    return len(pend) - len(nuevos)


# ------------------------------------------------------------------ evaluación al ask real
def com_k(c):
    return math.ceil(round(0.07 * 100 * c * (1 - c) * 100, 6)) / 100 / 100


def evaluar():
    partidos = cargar('partidos.json', {})
    res = {(r['fuente'], r['id']): r for r in leer_jsonl('resultados.jsonl')}
    mejor = {}
    for r in leer_jsonl('fotos.jsonl'):
        if r['hito'] not in ('m45', 'm15', 'h2'):
            continue
        k = (r['fuente'], r.get('ticker') or r.get('slug'))
        pref = {'m45': 0, 'h2': 1, 'm15': 2}[r['hito']]   # se apuesta a −45 min; si falta, −2 h; si falta, −15 min
        if k not in mejor or pref < mejor[k][0]:
            mejor[k] = (pref, r)
    grupos = defaultdict(list)
    for k, (_, r) in mejor.items():
        if k not in res:
            continue
        p = partidos[r['pid']]
        if r['fuente'] == 'kalshi':
            if r.get('stype') != 'greater' or not r.get('yes_bid') or not r.get('yes_ask') or r['yes_ask'] - r['yes_bid'] > 0.10:
                continue
            mid = (r['yes_bid'] + r['yes_ask']) / 2
            quien = re.sub(r'-?\d+$', '', r['ticker'].split('-', 2)[-1]) if r['ticker'].count('-') >= 2 else ''
            c = 1 - r['yes_bid']; c += com_k(c)
            ganan = res[k]['res'] == 'no'
            clave = (r['serie'], r['pid'], quien)
        else:
            if not r.get('ask1') or str((r.get('outcomes') or [''])[0]).lower() not in ('over', 'yes'):
                continue
            mid = 1 - r['ask1'] if r.get('ask1') else None
            c = r['ask1'] + (0.05 * r['ask1'] * (1 - r['ask1']) if r.get('fees') else 0)
            ganan = not res[k]['gana0']
            clave = ('poly:' + r['tipo'], r['pid'], re.split(r':| Team Total| Total ', r.get('q') or '')[0])
        if mid is None or not 0.3 <= mid <= 0.7:
            continue
        grupos[clave].append((abs(mid - 0.5), (ganan - c) / c, p))
    filas = defaultdict(list)
    for (s, pid, q), v in grupos.items():
        _, roi, p = min(v, key=lambda x: x[0])
        w = p.get('wind')
        cond = 'control' if p.get('control') and (w is None or w < VIENTO_MIN) else (f'≥{VIENTO_MIN}' if w is not None and w < 10 else '≥10')
        filas[(s, cond)].append((roi, pid))
        filas[('TODO', cond)].append((roi, pid))
    print('ROI del «menos» al ask real (una línea por jugador/equipo y partido, la más cercana al 50 %):')
    for (s, cond), v in sorted(filas.items()):
        xs = [x for x, _ in v]
        m = sum(xs) / len(xs)
        sd = (sum((x - m) ** 2 for x in xs) / max(1, len(xs) - 1)) ** .5
        print(f'  {s:32s} {cond:8s} n {len(xs):4d} · partidos {len({g for _, g in v}):3d} · ROI {100 * m:+6.1f} % · z {m / sd * len(xs) ** .5 if sd else 0:+.2f}')
    print('Para aprobar: el mismo método ENTRENO/ELEGIR/CIEGO de evaluar_props.py cuando haya n ≥ 80 en el ciego.')


# ------------------------------------------------------------------ bucle
def fotos(prueba=False):
    partidos = cargar('partidos.json', {})
    nuevos = []
    hoy = datetime.now(NY)
    cal = []
    for liga in ('NFL', 'NCAAF'):
        for dd in (0, 1, 2):
            cal += espn(liga, (hoy + timedelta(days=dd)).strftime('%Y%m%d'))
    vistos = set()
    proximos = cerca = 0
    for p in cal:
        if p['id'] in vistos or not p['ko']:
            continue
        vistos.add(p['id'])
        falta = p['ko'] - AHORA
        if not (0 < falta <= 26 * 3600):
            if p['id'] in partidos and p['fin']:
                partidos[p['id']].update(hs=p['hs'], as_=p['as_'], fin=True)
            continue
        proximos += 1
        cerca += falta <= 3 * 3600
        hito = next((h for h, a, b in HITOS if b <= falta <= a), None)
        if prueba:
            hito = 'prueba' if proximos <= 4 else None
        st = partidos.setdefault(p['id'], dict(p, hitos=[], control=control(p['id'], p['liga'])))
        if hito is None or hito in st['hitos']:
            continue
        ll = coords(p)
        w = viento(*ll, p['ko']) if ll else None
        st.setdefault('vientos', {})[hito] = w
        if w:
            st['wind'], st['gust'], st['lluvia'] = w
        ventoso = w is not None and w[0] >= VIENTO_MIN
        if not (ventoso or st['control'] or prueba):
            st['hitos'].append(hito)
            continue
        f = kalshi_foto(p, hito, SER_NFL if p['liga'] == 'NFL' else SER_CFB)
        f += poly_foto(p, hito)
        print(f"{p['liga']} {p['away']}@{p['home']} {datetime.fromtimestamp(p['ko'], UTC):%m-%d %H:%M} viento {w} hito {hito} "
              f"{'VENTOSO' if ventoso else 'control'}: {sum(x['fuente'] == 'kalshi' for x in f)} Kalshi · {sum(x['fuente'] == 'poly' for x in f)} Poly")
        if prueba:
            for x in f[:5]:
                print('   ', json.dumps(x)[:300])
            continue
        nuevos += f
        st['hitos'].append(hito)
    if prueba:
        return 0
    anexar('fotos.jsonl', nuevos)
    guardar('partidos.json', partidos)
    guardar('geo.json', GEO)
    pend = liquidar(partidos)
    print(f'fotos nuevas {len(nuevos)} · partidos en 26 h {proximos} (en 3 h: {cerca}) · pendientes de liquidar {pend}')
    hay_algo = any(p['ko'] and p['ko'] > AHORA for p in cal)
    return 0 if cerca else (3 if (hay_algo or pend) else 4)


if __name__ == '__main__':
    if MODO == 'evaluar':
        evaluar()
    else:
        sys.exit(fotos(prueba=MODO == 'prueba'))
