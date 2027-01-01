"""Datos para el comité de factores físicos (8/12/2026): tiempo del día de cada partido de fútbol y de tenis.
- Fútbol (football-data, 22 ligas 2012-2026): estadio del LOCAL por Wikidata (club → estadio → coordenadas), emparejado
  por nombre dentro del país; si no aparece, geocodificación de la ciudad con Open-Meteo.
- Tenis (tennis-data, ATP/WTA): ciudad del torneo (columna Location) geocodificada con Open-Meteo.
- Tiempo: archivo de Open-Meteo (diario): lluvia, viento máximo, rachas, temperatura máxima y mínima.
Uso: python3 -I fisico_datos.py <dir fd> <dir tenis> <salida dir>"""
import sys, os, glob, json, re, time, unicodedata, urllib.request, urllib.parse
import pandas as pd
FD, TEN, OUT = sys.argv[1:4]; os.makedirs(OUT, exist_ok=True)
def get(u, intentos=5, data=None, cab=None):
    for i in range(intentos):
        try:
            req = urllib.request.Request(u, data=data, headers={'user-agent': 'research-client/1.0', 'accept': 'application/json', **(cab or {})})
            return json.load(urllib.request.urlopen(req, timeout=120))
        except Exception as e:
            err = e; time.sleep(4 * (i + 1))
    print('fallo', u[:120], err); return None
def norm(s):
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9 ]+', ' ', s)
EXP = {'man': 'manchester', "nott'm": 'nottingham', 'nottm': 'nottingham', 'ath': 'athletic', 'weds': 'wednesday', 'wolves': 'wolverhampton wanderers',
       'brom': 'bromwich', 'qpr': 'queens park rangers', 'mk': 'milton keynes', "m'gladbach": 'monchengladbach', 'mgladbach': 'monchengladbach',
       'ein': 'eintracht', 'koln': 'koln cologne', 'sg': 'saint germain', 'st': 'saint', 'sp': 'sporting', 'utd': 'united', 'fortuna': 'fortuna',
       'sociedad': 'real sociedad', 'betis': 'real betis', 'leganes': 'leganes', 'spal': 'spal', 'pacos': 'pacos ferreira', 'vallecano': 'rayo vallecano',
       'inter': 'internazionale inter', 'milan': 'milan', 'verona': 'verona', 'chievo': 'chievo', 'psv': 'psv eindhoven', 'az': 'az alkmaar', 'nac': 'nac breda'}
STOP = set('fc cf ac sc afc club de del la le calcio sv vfl vfb tsg fsv 1 ssc as us cd ud sd rcd rc ca sad fk sk bk if aif ik kv krc rsc cs and the of'.split())
def tok(s, expandir=False):
    out = []
    for w in norm(s).split():
        if expandir and w in EXP: out += EXP[w].split()
        elif w not in STOP: out.append(w)
    return [w for w in out if w not in STOP]
def puntua(fd, wk):
    a, b = tok(fd, True), tok(wk)
    if not a or not b: return 0
    hit = sum(1 for w in a if any(x.startswith(w) or w.startswith(x) for x in b if len(x) >= 3 and len(w) >= 3))
    return hit / len(a) - 0.05 * max(0, len(b) - len(a))
PAIS = {'E': ('Q145', 'GB'), 'SC': ('Q145', 'GB'), 'SP': ('Q29', 'ES'), 'D': ('Q183', 'DE'), 'I': ('Q38', 'IT'), 'F': ('Q142', 'FR'), 'N': ('Q55', 'NL'),
        'P': ('Q45', 'PT'), 'B': ('Q31', 'BE'), 'T': ('Q43', 'TR'), 'G': ('Q41', 'GR')}
def pais(div):
    div = str(div) if isinstance(div, str) else ''
    return PAIS.get(div[:2] if div[:2] in PAIS else div[:1])
# ---------------------------------------------------------------- fútbol
F = []
for f in sorted(glob.glob(os.path.join(FD, '*.csv'))):
    try: d = pd.read_csv(f, encoding='latin-1', on_bad_lines='skip')
    except Exception: continue
    d['Div'] = os.path.basename(f).split('_')[0]   # la división sale del nombre del fichero (algunas filas vienen sin Div)
    F.append(d)
F = pd.concat(F, ignore_index=True).dropna(subset=['HomeTeam', 'AwayTeam', 'FTHG', 'FTAG'])
F['fecha'] = pd.to_datetime(F.Date, dayfirst=True, errors='coerce'); F = F.dropna(subset=['fecha'])
print('fútbol: partidos', len(F))
# días de descanso de cada equipo desde su partido de liga anterior (copas y Europa no están: es una cota superior)
F = F.sort_values('fecha').reset_index(drop=True); ult = {}; dl, dv = [], []
for r in F.itertuples():
    dl.append((r.fecha - ult[r.HomeTeam]).days if r.HomeTeam in ult else None); dv.append((r.fecha - ult[r.AwayTeam]).days if r.AwayTeam in ult else None)
    ult[r.HomeTeam] = ult[r.AwayTeam] = r.fecha
F['desc_l'], F['desc_v'] = dl, dv
clubes = {}
for cod, (q, cc) in ({v[0]: v for v in PAIS.values()}.items() if os.environ.get('WIKIDATA') else []):   # Wikidata limita a 1/min y devolvía 429 (3 h perdidas): por defecto, ciudad
    sp = f'''SELECT ?club ?nombre ?alias ?coord WHERE {{ ?club wdt:P31 wd:Q476028; wdt:P17 wd:{cod}; wdt:P115 ?est. ?est wdt:P625 ?coord.
      ?club rdfs:label ?nombre FILTER(lang(?nombre) IN ("en","es","de","it","fr","nl","pt")) OPTIONAL {{ ?club skos:altLabel ?alias FILTER(lang(?alias)="en") }} }}'''
    d = None
    for _ in range(4):   # Wikidata limita a 1 consulta por minuto
        time.sleep(65)
        d = get('https://query.wikidata.org/sparql?format=json&query=' + urllib.parse.quote(sp), intentos=1, cab={'accept': 'application/sparql-results+json'})
        if d: break
    n = 0
    for b in (d or {}).get('results', {}).get('bindings', []):
        m = re.match(r'Point\(([-\d.]+) ([-\d.]+)\)', b['coord']['value'])
        if not m: continue
        c = clubes.setdefault((cc, b['club']['value']), {'nombres': set(), 'lat': float(m.group(2)), 'lon': float(m.group(1))})
        c['nombres'].add(b['nombre']['value']); n += 1
        if 'alias' in b: c['nombres'].add(b['alias']['value'])
    print(f'wikidata {cc}: {n} filas')
    time.sleep(2)
equipos = F[['Div', 'HomeTeam']].drop_duplicates()
coord, sin = {}, []
for div, eq in equipos.itertuples(index=False):
    p = pais(div)
    if not p: continue
    cand = [(max(puntua(eq, n) for n in c['nombres']), c) for (cc, _), c in clubes.items() if cc == p[1]]
    if cand:
        s, c = max(cand, key=lambda x: x[0])
        if s >= 0.99: coord[eq] = (c['lat'], c['lon'], 'wikidata'); continue
    g = get('https://geocoding-api.open-meteo.com/v1/search?count=1&countryCode=' + p[1] + '&name=' + urllib.parse.quote(' '.join(tok(eq, True)) or eq))
    r = (g or {}).get('results')
    if r: coord[eq] = (r[0]['latitude'], r[0]['longitude'], 'ciudad')
    else: sin.append(eq)
print(f'fútbol: equipos con estadio {sum(1 for v in coord.values() if v[2] == "wikidata")}, por ciudad {sum(1 for v in coord.values() if v[2] == "ciudad")}, sin sitio {len(sin)}: {sin[:30]}')
# ---------------------------------------------------------------- tenis
T = []
for f in sorted(glob.glob(os.path.join(TEN, '**', '*.xls*'), recursive=True)):
    try: d = pd.read_excel(f)
    except Exception as e: print('tenis no leído', f, e); continue
    if 'Location' not in d.columns or 'Date' not in d.columns: continue
    d['circuito'] = 'WTA' if ('wta' in f.lower() or re.search(r'\d{4}w', f)) else 'ATP'; T.append(d)
if not T: print('tenis: SIN DATOS (ningún xls de tennis-data)'); T = [pd.DataFrame(columns=['Date', 'Location'])]
T = pd.concat(T, ignore_index=True); T['fecha'] = pd.to_datetime(T.Date, errors='coerce'); T = T.dropna(subset=['fecha'])
print('tenis: partidos', len(T))
lugares = {}
for loc in T.Location.dropna().unique():
    g = get('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + urllib.parse.quote(str(loc)))
    r = (g or {}).get('results')
    if r: lugares[loc] = (r[0]['latitude'], r[0]['longitude'], r[0].get('elevation'))
print(f'tenis: lugares {len(lugares)} de {T.Location.nunique()}')
# ---------------------------------------------------------------- tiempo (archivo diario por coordenada)
VAR = 'precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,temperature_2m_max,temperature_2m_min'
cache = {}
def tiempo(lat, lon, d0, d1):
    # NASA POWER (diario, toda la serie en una sola consulta, sin cupo práctico); Open-Meteo solo de reserva.
    # POWER no da rachas: «rachas» queda vacío salvo con Open-Meteo.
    k = (round(lat * 2) / 2, round(lon * 2) / 2)
    if k not in cache:
        u = ('https://power.larc.nasa.gov/api/temporal/daily/point?parameters=PRECTOTCORR,WS10M_MAX,T2M_MAX,T2M_MIN&community=RE'
             f'&latitude={k[0]}&longitude={k[1]}&start=20120101&end={d1.replace("-", "")}&format=JSON')
        d = get(u); out = {}
        try:
            P = d['properties']['parameter']
            for t, v in P['PRECTOTCORR'].items():
                f = f'{t[:4]}-{t[4:6]}-{t[6:]}'; vals = [v, P['WS10M_MAX'][t], None, P['T2M_MAX'][t], P['T2M_MIN'][t]]
                if any(x is None or x <= -998 for x in (vals[0], vals[1], vals[3], vals[4])): continue
                vals[1] *= 3.6; out[f] = vals
        except Exception:
            u = f'https://archive-api.open-meteo.com/v1/archive?latitude={k[0]}&longitude={k[1]}&start_date={d0}&end_date={d1}&daily={VAR}&timezone=auto'
            d = get(u); time.sleep(1.2)
            out = {} if not d else {t: vals for t, *vals in zip(d['daily']['time'], *[d['daily'][v] for v in VAR.split(',')])}
        cache[k] = out
        if len(cache) % 25 == 0: print('coordenadas con tiempo:', len(cache), flush=True)
    return cache[k]
d0, d1 = '2012-07-01', (pd.Timestamp.today() - pd.Timedelta(days=6)).strftime('%Y-%m-%d')
filas = []
for r in F.itertuples():
    c = coord.get(r.HomeTeam)
    if not c: continue
    w = tiempo(c[0], c[1], d0, d1).get(r.fecha.strftime('%Y-%m-%d'))
    if not w: continue
    filas.append(dict(div=r.Div, fecha=r.fecha.strftime('%Y-%m-%d'), local=r.HomeTeam, visit=r.AwayTeam, gl=r.FTHG, gv=r.FTAG,
                      b365h=getattr(r, 'B365H', None), b365d=getattr(r, 'B365D', None), b365a=getattr(r, 'B365A', None),
                      o25=None, desc_l=r.desc_l, desc_v=r.desc_v, lluvia=w[0], viento=w[1], rachas=w[2], tmax=w[3], tmin=w[4], fuente=c[2]))
FF = pd.DataFrame(filas)
# cuotas de más/menos 2,5 (columnas con símbolos: se copian por nombre)
F2 = F.set_index(['fecha', 'HomeTeam', 'AwayTeam'])
for col, dst in (('B365>2.5', 'b365o'), ('B365<2.5', 'b365u'), ('Avg>2.5', 'avgo'), ('Avg<2.5', 'avgu'), ('BbAv>2.5', 'bbo'), ('BbAv<2.5', 'bbu')):
    if col in F.columns:
        m = F.set_index([F.fecha.dt.strftime('%Y-%m-%d'), 'HomeTeam', 'AwayTeam'])[col]
        m = m[~m.index.duplicated()]
        FF[dst] = [m.get((a, b, c)) for a, b, c in zip(FF.fecha, FF.local, FF.visit)]
FF.drop(columns=['o25']).to_csv(os.path.join(OUT, 'futbol_tiempo.csv'), index=False)
print('fútbol con tiempo:', len(FF))
filas = []
for r in T.itertuples():
    c = lugares.get(r.Location)
    if not c: continue
    w = tiempo(c[0], c[1], '2000-12-25', d1).get(r.fecha.strftime('%Y-%m-%d'))
    if not w: continue
    filas.append(dict(circuito=r.circuito, fecha=r.fecha.strftime('%Y-%m-%d'), lugar=r.Location, pista=getattr(r, 'Court', None), superficie=r.Surface,
                      ronda=getattr(r, 'Round', None), ganador=r.Winner, perdedor=r.Loser, wrank=getattr(r, 'WRank', None), lrank=getattr(r, 'LRank', None),
                      b365w=getattr(r, 'B365W', None), b365l=getattr(r, 'B365L', None), psw=getattr(r, 'PSW', None), psl=getattr(r, 'PSL', None),
                      avgw=getattr(r, 'AvgW', None), avgl=getattr(r, 'AvgL', None), comentario=getattr(r, 'Comment', None), altitud=c[2],
                      lluvia=w[0], viento=w[1], rachas=w[2], tmax=w[3], tmin=w[4]))
pd.DataFrame(filas).to_csv(os.path.join(OUT, 'tenis_tiempo.csv'), index=False)
print('tenis con tiempo:', len(filas), '· coordenadas consultadas:', len(cache))
