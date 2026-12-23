"""Laboratorio EN PAPEL hacia delante (no avisa, no apuesta, no manda Telegram).

Cada vuelta (≈ cada hora, en GitHub Actions):
  1. Smarkets (API pública, sin clave; 1 petición/s y los 429 se esperan de verdad): eventos de las próximas 48 h de fútbol,
     fútbol americano (NFL/NCAAF), rugby union y league, tenis, baloncesto, hockey y béisbol.
  2. Fotos de precio (mejor back = oferta más barata, mejor lay y dinero al mejor back) de los mercados principales:
     ganador/1X2, totales en todas las líneas (y 1.ª parte), hándicap y hándicap asiático. Se guarda una foto al verlo
     por primera vez, al entrar en cada tramo (≈ −24 h: 18-30 h; ≈ −6 h: 3-9 h) y en cada vuelta de la última 2 h (≈ −1 h).
  3. Sede: la da el propio Smarkets (nombre, ciudad, coordenadas); se comprueba con Wikipedia (coordenadas del artículo
     del estadio) y, si falta, Open-Meteo geocoding de la ciudad. Cubierta/techo: listas del repo + palabras clave.
  4. Previsión de Open-Meteo en la MISMA foto que el precio (hora de inicio y 2 siguientes): viento, rachas, lluvia,
     nieve, temperatura y humedad.
  5. Resultados: liquidación de cada selección según Smarkets (ganadora/perdedora/nula) y marcador final y de la 1.ª
     parte de ESPN cuando el partido está en ESPN (o el marcador exacto liquidado de Smarkets).
  6. Evaluación de las hipótesis de hipotesis.json (solo partidos POSTERIORES a su registro) e informe.md/informe.json.

Datos (rama laboratorio-futuro-datos): fotos/AAAA-MM-DD.jsonl.gz (una fila por evento y foto, día UTC de la foto),
resultados/AAAA-MM-DD.jsonl.gz (día del inicio), estado.json.gz (eventos vivos y caché de mercados), sedes.json (caché).
Uso: python3 -I lab.py vuelta <dir_datos> | informe <dir_datos> | prueba <dir_datos>
"""
import sys, os, json, gzip, time, math, re, urllib.request, urllib.parse, urllib.error, datetime as dt, unicodedata, collections

AQUI = os.path.dirname(os.path.abspath(__file__))
SM = 'https://api.smarkets.com/v3'
ESPN = 'https://site.api.espn.com/apis/site/v2/sports'
TIPOS = ['football_match', 'american_football_match', 'rugby_union_match', 'rugby_league_match', 'tennis_match',
         'basketball_match', 'ice_hockey_match', 'baseball_match']
HORAS = 80            # deportes: fotos desde −72 h
CARRERAS = ['horse_racing_race', 'greyhound_racing_race']
HORAS_CARRERAS = 30   # carreras: los precios tempranos salen la víspera
# Mercados principales (se guarda su precio) y de marcador (solo su liquidación, para saber el resultado)
PRINC = {'WINNER_3_WAY': 'g3', 'WINNER_2_WAY': 'g2', 'WINNER_DNB': 'g2', 'OVER_UNDER': 'tot', 'GAMES_OVER_UNDER': 'tot',
         'REGULAR_TIME_OVER_UNDER': 'tot', 'FIRST_HALF_OVER_UNDER': 'tot1p', 'HANDICAP': 'hc', 'ASIAN_HANDICAP': 'hc',
         'REGULAR_TIME_HANDICAP': 'hc', 'FIRST_HALF_ASIAN_HANDICAP': 'hc1p'}
MARCADOR = {'CORRECT_SCORE': 'cs', 'HALF_TIME_CORRECT_SCORE': 'cs1p'}
COMISION = 0.02

def ahora(): return dt.datetime.now(dt.timezone.utc)
def iso(t): return t.strftime('%Y-%m-%dT%H:%M:%SZ')
def pt(s): return dt.datetime.fromisoformat(s.replace('Z', '+00:00'))
def norm(s):
    s = unicodedata.normalize('NFKD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

# ------------------------------------------------------------------ HTTP con ritmo
class Cliente:
    def __init__(self, hueco, ua):
        self.hueco, self.ua, self.ultima, self.n, self.http = hueco, ua, 0.0, 0, collections.Counter()
    def get(self, u, intentos=3):
        for i in range(intentos):
            w = self.ultima + self.hueco - time.time()
            if w > 0: time.sleep(w)
            self.ultima = time.time(); self.n += 1
            try:
                with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': self.ua, 'Accept': 'application/json'}), timeout=30) as r:
                    return json.loads(r.read())
            except urllib.error.HTTPError as e:
                self.http[e.code] += 1
                if e.code in (400, 401, 403, 404): return None          # no se insiste y un 403 no se esquiva
                if e.code == 429: time.sleep(30 * (i + 1)); continue     # se espera de verdad
            except Exception:
                self.http['red'] += 1
            time.sleep(2 * (i + 1))
        return None
SMK = Cliente(1.0, 'Mozilla/5.0 (betpro-laboratorio)')
GEN = Cliente(0.25, 'betpro-laboratorio/1.0 (investigacion; sin fines comerciales)')
WIKI = Cliente(2.0, 'betpro-laboratorio/1.0 (investigacion de sedes deportivas)')

def trozos(a, k): return [a[i:i + k] for i in range(0, len(a), k)]

# ------------------------------------------------------------------ ficheros
def leer_json(f, defecto):
    try:
        if f.endswith('.gz'):
            with gzip.open(f, 'rt') as h: return json.load(h)
        with open(f) as h: return json.load(h)
    except Exception: return defecto
def escribir_json(f, x):
    os.makedirs(os.path.dirname(f) or '.', exist_ok=True)
    if f.endswith('.gz'):
        with gzip.open(f, 'wt') as h: json.dump(x, h, separators=(',', ':'))
    else:
        with open(f, 'w') as h: json.dump(x, h, ensure_ascii=False, indent=1)
def anexar(f, filas):
    if not filas: return
    os.makedirs(os.path.dirname(f), exist_ok=True)
    with gzip.open(f, 'at') as h:
        for x in filas: h.write(json.dumps(x, ensure_ascii=False, separators=(',', ':')) + '\n')
def leer_jsonl(f):
    out = []
    try:
        with gzip.open(f, 'rt') as h:
            for l in h:
                l = l.strip()
                if l:
                    try: out.append(json.loads(l))
                    except Exception: pass
    except Exception: pass
    return out

# ------------------------------------------------------------------ sedes
# Estadios con techo (fijo o retráctil: no se sabe si estará abierto) → cubierta. Ampliable.
TECHO = ['superdome', 'ford field', 'lucas oil', 'mercedes benz stadium', 'state farm stadium', 'at t stadium', 'nrg stadium', 'u s bank stadium',
         'allegiant stadium', 'sofi stadium', 'alamodome', 'dome', 'jma wireless', 'fargodome', 'kibbie', 'holt arena', 'skydome', 'bc place',
         'stade olympique', 'rogers centre', 'principality', 'millennium stadium', 'forsyth barr', 'la defense arena', 'u arena', 'marvel stadium',
         'docklands', 'johan cruijff', 'amsterdam arena', 'veltins', 'arena aufschalke', 'merkur spiel', 'esprit arena', 'gelredome', 'tele2 arena',
         'strawberry arena', 'friends arena', 'santiago bernabeu', 'national stadium singapore', 'singapore national', 'chase field', 't mobile park',
         'minute maid', 'daikin park', 'globe life field', 'american family field', 'loandepot', 'tropicana', 'gocheok', 'kyocera', 'vantelin', 'belluna',
         'es con field', 'paypay', 'indoor', 'ford center']
# En deportes de pabellón cualquier «arena/hall/centre…» es cubierta; en los de estadio solo los techos conocidos de arriba
GENERICO = ['arena', 'hall', 'pavilion', 'gymnasium', 'palace', 'center', 'centre', 'forum', 'garden', 'coliseum', 'halle', 'hala', 'sporthalle']
EXTERIOR = {'football_match', 'american_football_match', 'rugby_union_match', 'rugby_league_match', 'baseball_match', 'horse_racing_race', 'greyhound_racing_race'}

def cubierta(ev, sede):
    """True/False/None (desconocido). Tenis: lista del repo por torneo; resto: palabras clave."""
    dep = ev['type']; nombre = norm((sede or {}).get('name'))
    if dep == 'basketball_match': return True
    if dep == 'ice_hockey_match':   # solo al aire libre los partidos en estadio grande (Winter Classic y similares)
        cap = (sede or {}).get('capacity') or 0
        return not (cap >= 30000 and re.search(r'field|stadium|park|bowl', nombre) and not re.search(r'ice|arena|hall|cent|zimn|dome|palace|forum|garden', nombre))
    if dep == 'tennis_match':
        t = tenis_sede(ev)
        if t is not None: return t[2]
        if re.search(r'indoor|\bhall\b|halle|\(i\)', nombre + ' ' + norm(ev.get('full_slug'))): return True
        return None
    if not nombre: return None if dep not in EXTERIOR else False
    lista = TECHO if dep in EXTERIOR else TECHO + GENERICO
    return any(re.search(r'\b' + re.escape(x) + r'\b', nombre) for x in lista)

_TENIS = None
def tenis_sede(ev):
    """(lat, lon, cubierta) del torneo de tenis según scripts/comite/tenis_nhl_fisico/sedes_tenis.py, o None."""
    global _TENIS
    if _TENIS is None:
        _TENIS = {}
        for base in (os.path.join(AQUI, '..', 'tenis_nhl_fisico'), AQUI):
            f = os.path.join(base, 'sedes_tenis.py')
            if os.path.exists(f):
                g = {}; exec(open(f).read(), g); _TENIS = g.get('SEDES', {}); break
    partes = str(ev.get('full_slug') or '').strip('/').split('/')
    corte = next((i for i, p in enumerate(partes) if re.fullmatch(r'20\d\d', p)), len(partes))
    slug = '-' + '-'.join(partes[2:corte]).lower() + '-'   # solo la parte del torneo (sin los nombres de los jugadores)
    circ = 'wta' if 'wta' in slug else 'atp'
    mejor = None
    for k, v in _TENIS.items():
        kk = norm(k).replace(' ', '-')
        if len(kk) >= 4 and ('-' + kk + '-') in slug and (mejor is None or len(kk) > len(mejor[0])):
            c = v[2]; c = (c == circ) if c in ('atp', 'wta') else c
            mejor = (kk, (v[0], v[1], c))
    return mejor[1] if mejor else None

def km(a, b):
    r = 6371; la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * r * math.asin(math.sqrt(min(1, h)))

GENERICAS = {'stadium', 'stadion', 'stadio', 'estadio', 'estadi', 'stade', 'arena', 'park', 'field', 'ground', 'the', 'de', 'del', 'do', 'da', 'di', 'du',
             'la', 'le', 'el', 'municipal', 'football', 'sports', 'sport', 'complex', 'club', 'fc', 'of', 'and', 'u21', 'u23', 'b', 'ii'}
ESTADIO = re.compile(r'racecourse|racetrack|race course|raceway|downs|hippodrome|hipodromo|hippodrom|greyhound|stadium|stadion|stadio|estadio|estadi|stade|arena|park|ground|field|road|lane|bowl|oval|velodrome|dome|coliseum|colosseum', re.I)
ISO3 = {'TUR': 'TR', 'CHN': 'CN', 'SVK': 'SK', 'PRT': 'PT', 'AUT': 'AT', 'NLD': 'NL', 'POL': 'PL', 'SWE': 'SE', 'DNK': 'DK', 'IRL': 'IE', 'MEX': 'MX',
        'CHL': 'CL', 'ZAF': 'ZA', 'KOR': 'KR', 'PRY': 'PY', 'URY': 'UY', 'GTM': 'GT', 'HND': 'HN', 'SLV': 'SV', 'JAM': 'JM', 'HRV': 'HR', 'SRB': 'RS',
        'SVN': 'SI', 'BIH': 'BA', 'MNE': 'ME', 'MKD': 'MK', 'UKR': 'UA', 'BLR': 'BY', 'EST': 'EE', 'ARM': 'AM', 'KAZ': 'KZ', 'ISR': 'IL', 'TUN': 'TN',
        'CMR': 'CM', 'SEN': 'SN', 'ARE': 'AE', 'IRQ': 'IQ', 'VNM': 'VN', 'WSM': 'WS', 'SAM': 'WS', 'PNG': 'PG', 'MDA': 'MD', 'RUS': 'RU', 'CRI': 'CR',
        'ENG': 'GB', 'SCO': 'GB', 'WAL': 'GB', 'NIR': 'GB', 'GBR': 'GB', 'EN': 'GB', 'UK': 'GB', 'PRI': 'PR', 'MAC': 'MO', 'BGD': 'BD', 'LKA': 'LK',
        'NPL': 'NP', 'MNG': 'MN', 'KGZ': 'KG', 'TJK': 'TJ', 'TKM': 'TM', 'AGO': 'AO', 'COD': 'CD', 'COG': 'CG', 'ZMB': 'ZM', 'ZWE': 'ZW', 'MOZ': 'MZ',
        'MLI': 'ML', 'BFA': 'BF', 'GIN': 'GN', 'BEN': 'BJ', 'NER': 'NE', 'TCD': 'TD', 'SDN': 'SD', 'LBY': 'LY', 'SYR': 'SY', 'YEM': 'YE', 'SWZ': 'SZ',
        'GRD': 'GD', 'HTI': 'HT', 'DOM': 'DO', 'CUB': 'CU', 'TTO': 'TT', 'BRB': 'BB', 'SUR': 'SR', 'GUY': 'GY', 'NIC': 'NI', 'ABW': 'AW', 'CUW': 'CW',
        'FRO': 'FO', 'GIB': 'GI', 'AND': 'AD', 'LIE': 'LI', 'MCO': 'MC', 'SMR': 'SM', 'KOS': 'XK', 'XKX': 'XK', 'GRC': 'GR', 'SAU': 'SA', 'DZA': 'DZ',
        'LTU': 'LT', 'LVA': 'LV', 'MLT': 'MT', 'MYS': 'MY', 'SGP': 'SG', 'PHL': 'PH', 'TWN': 'TW', 'HKG': 'HK', 'NZL': 'NZ', 'AUS': 'AU', 'USA': 'US'}
PAIS_SLUG = {'cymru': 'GB', 'scotland': 'GB', 'scottish': 'GB', 'england': 'GB', 'english': 'GB', 'wales': 'GB', 'welsh': 'GB', 'northern-ireland': 'GB', 'premier-league': 'GB',
             'efl': 'GB', 'fa-cup': 'GB', 'championship': 'GB', 'spain': 'ES', 'la-liga': 'ES', 'italy': 'IT', 'serie-a': 'IT', 'germany': 'DE', 'bundesliga': 'DE',
             'france': 'FR', 'ligue-1': 'FR', 'portugal': 'PT', 'netherlands': 'NL', 'eredivisie': 'NL', 'belgium': 'BE', 'turkey': 'TR', 'greece': 'GR',
             'egypt': 'EG', 'indonesia': 'ID', 'japan': 'JP', 'india': 'IN', 'saudi': 'SA', 'australia': 'AU', 'a-league': 'AU', 'brazil': 'BR', 'argentina': 'AR',
             'mexico': 'MX', 'usa': 'US', 'mls': 'US', 'thailand': 'TH', 'vietnam': 'VN', 'azerbaijan': 'AZ', 'algeria': 'DZ', 'morocco': 'MA', 'ireland': 'IE'}
def pais2(cc, slug=''):
    cc = (cc or '').upper()
    if cc.startswith('GB'): return 'GB'
    if cc in ISO3: return ISO3[cc]
    if len(cc) == 3: return cc[:2]
    if len(cc) == 2: return cc
    for k, v in PAIS_SLUG.items():
        if k in (slug or ''): return v
    return None

def wiki_coords(nombre, ciudad='', equipo=False, pais=None):
    """Coordenadas del artículo de Wikipedia (inglés) que mejor encaja con el nombre del estadio (o, con equipo=True, el
    estadio del equipo local), o None. Exige que casi todas las palabras distintivas del nombre estén en el título."""
    if not nombre: return None
    q = (nombre if re.search(r'racecourse|greyhound', nombre) else nombre + ' stadium') if equipo else nombre + (' ' + ciudad if ciudad else '')
    j = WIKI.get('https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=5&prop=coordinates&coprop=country&gsrsearch='
                 + urllib.parse.quote(q))
    if j is None: return 'error'
    pages = sorted(((j or {}).get('query') or {}).get('pages', {}).values(), key=lambda p: p.get('index', 99))
    tn = set(norm(nombre).split()) - GENERICAS
    for p in pages:
        c = (p.get('coordinates') or [None])[0]
        if not c: continue
        if pais and c.get('country') and c['country'].upper() != pais: continue
        if equipo and not (pais and c.get('country')): continue     # el estadio del equipo solo vale si se puede comprobar el país
        tt = set(norm(p.get('title')).split())
        if equipo:
            if not ESTADIO.search(p.get('title', '')): continue
        elif tn and len(tn & tt) / len(tn) < 0.6: continue
        return [round(c['lat'], 4), round(c['lon'], 4), ('wiki-equipo:' if equipo else 'wikipedia:') + p.get('title', '')]
    return None

def geocodificar(ciudad, cc):
    if not ciudad: return None
    j = GEN.get('https://geocoding-api.open-meteo.com/v1/search?count=10&name=' + urllib.parse.quote(ciudad.split(',')[0]))
    rs = (j or {}).get('results') or []
    c2 = pais2(cc)
    r2 = [r for r in rs if r.get('country_code') == c2] or []
    if not r2: return None
    return [round(r2[0]['latitude'], 4), round(r2[0]['longitude'], 4), 'geocoding:' + r2[0].get('name', '')]

GENERICO_EQ = set('fc sc afc cf club united utd city town athletic atletico sporting real deportivo u19 u21 u23 ii fk sk bk if ac as us cd ud rc rcd sv vfb vfl '
                  'tsg borussia olympique racing sport spor kulubu wanderers rovers county albion hotspur rangers celtic national bank university al el de la '
                  'the and fe se ec sd cs csd sad bc ks nk hnk fsv tsv sc1 rugby football ladies women'.split())
def ciudad_equipo(equipo, cc):
    """Coordenadas de la ciudad del equipo local («Hull City» → Hull, «Bandirmaspor» → Bandırma) con Open-Meteo geocoding,
    solo si el nombre coincide exactamente y está en el país del evento."""
    if not equipo or not cc: return None
    toks = [t for t in norm(equipo).split() if len(t) >= 4 and t not in GENERICO_EQ]
    cand = []
    for t in toks:
        cand.append(t)
        if t.endswith('spor') and len(t) > 7: cand.append(t[:-4])
    if len(toks) >= 2: cand.insert(0, ' '.join(toks[:2]))
    for t in cand[:4]:
        j = GEN.get('https://geocoding-api.open-meteo.com/v1/search?count=10&name=' + urllib.parse.quote(t))
        rs = [r for r in (j or {}).get('results') or [] if r.get('country_code') == cc and norm(r.get('name')) == t
              and str(r.get('feature_code', '')).startswith('PPL') and (r.get('population') or 0) >= 15000]
        if rs:
            r = max(rs, key=lambda r: r.get('population') or 0)   # la ciudad más poblada con ese nombre (no el pueblo homónimo)
            return [round(r['latitude'], 4), round(r['longitude'], 4), 'ciudad-equipo:' + r.get('name', '')]
    return None

VS = 4   # versión de la lógica de sedes: al subirla se recalculan las sedes guardadas
def resolver_sede(ev, SEDES):
    v = ev.get('venue') or {}
    dep = ev['type']
    if dep == 'tennis_match':
        t = tenis_sede(ev)
        if t: return {'nombre': v.get('name'), 'lat': t[0], 'lon': t[1], 'cubierta': t[2], 'fuente': 'repo:sedes_tenis', 'v': VS, 'intentos': 1}
    clave = f"{v.get('name') or ''}|{v.get('city') or ''}|{v.get('country_code') or ''}"
    loc = equipos({'nombre': ev.get('name')})[0] or ''
    P2 = pais2(v.get('country_code'), ev.get('full_slug'))
    if dep in CARRERAS:   # hipódromo/canódromo: de la ruta («/sport/horse-racing/sonoda-jpn/…»); sin sufijo de país = Reino Unido
        partes = str(ev.get('full_slug') or '').strip('/').split('/')
        curso = partes[2] if len(partes) > 2 else ''
        m = re.match(r'^(.*?)-([a-z]{2,3})$', curso)
        SUF = {'ire': 'IE', 'saf': 'ZA', 'rsa': 'ZA', 'za': 'ZA', 'fr': 'FR', 'fra': 'FR', 'aus': 'AU', 'usa': 'US', 'us': 'US', 'jpn': 'JP', 'nz': 'NZ', 'nzl': 'NZ', 'chi': 'CL',
               'arg': 'AR', 'bra': 'BR', 'uae': 'AE', 'swe': 'SE', 'ger': 'DE', 'ita': 'IT', 'hk': 'HK', 'sin': 'SG', 'can': 'CA', 'ind': 'IN', 'kor': 'KR'}
        if m and m.group(2) in SUF: curso, P2 = m.group(1), SUF[m.group(2)]
        elif not P2: P2 = 'GB'
        loc = curso.replace('-', ' ')
        if not v.get('name') and not v.get('city'): clave = f"curso|{curso}|{P2}"
    elif not v.get('name') and not v.get('city'): clave = f"equipo|{loc}|{v.get('country_code') or ''}"
    previo = SEDES.get(clave)
    if previo and previo.get('v') == VS and (previo.get('lat') is not None or previo['intentos'] >= 3): s = dict(previo)
    else:
        sm = None
        if isinstance(v.get('latitude'), (int, float)) and isinstance(v.get('longitude'), (int, float)) and (v['latitude'] or v['longitude']):
            sm = [round(v['latitude'], 4), round(v['longitude'], 4)]
        busca = dep in EXTERIOR or (dep == 'ice_hockey_match' and (v.get('capacity') or 0) >= 30000)
        ciudad = v.get('city') if v.get('city') and v.get('city') != v.get('country_name') else ''
        wk = wiki_coords(v.get('name'), ciudad, pais=P2) if busca and v.get('name') else None
        fallo = wk == 'error'; wk = None if fallo else wk
        s = {'nombre': v.get('name'), 'ciudad': v.get('city'), 'pais': v.get('country_code'), 'capacidad': v.get('capacity'),
             'intentos': ((previo or {}).get('intentos', 0) if (previo or {}).get('v') == VS else 0) + 1, 'v': VS}
        if wk and sm and km(wk, sm) > 30:
            # Smarkets a veces trae lat/lon cambiados o muy mal: si está a más de 1.000 km o invertido manda Wikipedia; si no, Smarkets
            inv = km(wk, [sm[1], sm[0]]) < 30
            if inv or km(wk, sm) > 1000: s.update(lat=wk[0], lon=wk[1], fuente=wk[2], smarkets_mal=True)
            else: s.update(lat=sm[0], lon=sm[1], fuente='smarkets')
            s['discrepancia_km'] = round(km(wk, sm))
        elif sm: s.update(lat=sm[0], lon=sm[1], fuente='smarkets' + ('+wikipedia' if wk else ''))
        elif wk: s.update(lat=wk[0], lon=wk[1], fuente=wk[2])
        else:
            g = geocodificar(ciudad, v.get('country_code')) if ciudad else None
            if not g and busca and loc:
                g = ciudad_equipo(re.sub(r'\b(u21|u23|u19|ii|b)\b', '', loc, flags=re.I), P2)
            if not g and busca and loc:
                q = (loc + (' racecourse' if dep == 'horse_racing_race' else ' greyhound stadium')) if dep in CARRERAS else re.sub(r'\b(u21|u23|u19|ii|b)\b', '', loc, flags=re.I).strip()
                g = wiki_coords(q, equipo=True, pais=P2)
                fallo = fallo or g == 'error'; g = None if g == 'error' else g
            if g: s.update(lat=g[0], lon=g[1], fuente=g[2])
        if s.get('lat') is None and not fallo: s['intentos'] = max(s['intentos'], 2)   # sin error de red: un reintento más y se deja
        SEDES[clave] = s
    s['cubierta'] = cubierta(ev, v)
    return s

# ------------------------------------------------------------------ tiempo (Open-Meteo)
VARS = 'wind_speed_10m,wind_gusts_10m,precipitation,rain,snowfall,temperature_2m,relative_humidity_2m'
def previsiones(puntos, T=None):
    """puntos: {(lat,lon): [inicio_iso,...]} → {(lat,lon,inicio): {...}}; una petición por cada 40 sedes."""
    out = {}
    ks = list(puntos)
    for g in trozos(ks, 40):
        u = ('https://api.open-meteo.com/v1/forecast?latitude=' + ','.join(str(k[0]) for k in g) + '&longitude=' + ','.join(str(k[1]) for k in g)
             + f'&hourly={VARS}&wind_speed_unit=kmh&timezone=GMT&forecast_days=5&past_days=3')
        j = GEN.get(u)
        if j is None: continue
        if isinstance(j, dict): j = [j]
        for k, r in zip(g, j):
            h = (r or {}).get('hourly') or {}
            idx = {t[:13]: i for i, t in enumerate(h.get('time') or [])}
            for ini in puntos[k]:
                t0 = pt(ini)
                ii = [idx.get((t0 + dt.timedelta(hours=x)).strftime('%Y-%m-%dT%H')) for x in range(3)]
                ii = [i for i in ii if i is not None]
                if not ii: continue
                m = lambda v: [h[v][i] for i in ii if h[v][i] is not None]
                ws, gu, pr, sn, te, hu = m('wind_speed_10m'), m('wind_gusts_10m'), m('precipitation'), m('snowfall'), m('temperature_2m'), m('relative_humidity_2m')
                if not ws: continue
                out[(k[0], k[1], ini)] = {
                    'viento_kmh': round(sum(ws) / len(ws), 1), 'viento_mph': round(sum(ws) / len(ws) / 1.609344, 1),
                    'racha_kmh': max(gu) if gu else None, 'lluvia_mm': round(sum(pr), 1), 'nieve_cm': round(sum(sn), 2),
                    'temp_c': round(sum(te) / len(te), 1) if te else None, 'humedad': round(sum(hu) / len(hu)) if hu else None}
                # lluvia ANTES del inicio (estado del terreno) y la que falta por caer desde la foto hasta el inicio
                def suma(a, b):
                    jj = [idx.get((t0 + dt.timedelta(hours=x)).strftime('%Y-%m-%dT%H')) for x in range(a, b)]
                    vv = [h['precipitation'][i] for i in jj if i is not None and h['precipitation'][i] is not None]
                    return round(sum(vv), 1) if len(vv) >= 0.8 * (b - a) else None
                out[(k[0], k[1], ini)].update(lluvia_previa_24h=suma(-24, 0), lluvia_previa_72h=suma(-72, 0))
                if T is not None:
                    hf = int((t0 - T).total_seconds() // 3600)
                    out[(k[0], k[1], ini)]['lluvia_pendiente_mm'] = suma(-hf, 0) if hf > 0 else 0.0
    return out

# ------------------------------------------------------------------ Smarkets
def eventos(t0, t1, tipos=TIPOS, estado='upcoming'):
    evs = []
    for tipo in tipos:
        ruta = f'/events/?state={estado}&type={tipo}&start_datetime_min={iso(t0)}&start_datetime_max={iso(t1)}&sort=start_datetime,id&limit=50'
        url = ruta
        for _ in range(60):
            j = SMK.get(SM + url)
            if not j: break
            evs += [e for e in j.get('events', []) if e.get('type') == tipo and not re.search(r'special|outright|enhanced', e.get('name', ''), re.I)]
            nx = (j.get('pagination') or {}).get('next_page')
            url = ruta.split('?')[0] + nx if nx else None
            if not url: break
    vistos, out = set(), []
    for e in evs:
        if e['id'] in vistos: continue
        vistos.add(e['id']); out.append(e)
    return out

def mercados_de(ids):
    """{event_id: {'p': [{id, tipo, param, n}], 'm': [{id, tipo}]}} (principales y de marcador)."""
    out = {}
    for g in trozos(ids, 10):
        ms = (SMK.get(f'{SM}/events/{",".join(g)}/markets/') or {}).get('markets')
        if ms is None:
            ms = []
            for i in g: ms += (SMK.get(f'{SM}/events/{i}/markets/') or {}).get('markets') or []
        for m in ms:
            mt = m.get('market_type') or {}; t = mt.get('name')
            d = out.setdefault(str(m['event_id']), {'p': [], 'm': []})
            nm = str(m.get('name') or '').strip().lower()
            if t in PRINC: d['p'].append({'id': m['id'], 'tipo': PRINC[t], 'mt': t, 'param': mt.get('param'), 'n': m.get('name')})
            elif nm == 'to win': d['p'].append({'id': m['id'], 'tipo': 'win', 'mt': t, 'param': None, 'n': m.get('name')})
            elif nm.startswith('to place'):
                d['p'].append({'id': m['id'], 'tipo': 'place', 'mt': t, 'param': (re.findall(r'\d+', nm) or [None])[0], 'n': m.get('name')})
            elif t in MARCADOR: d['m'].append({'id': m['id'], 'tipo': MARCADOR[t]})
    return out

def contratos_de(mids):
    out = {}
    for g in trozos(mids, 40):
        cs = (SMK.get(f'{SM}/markets/{",".join(g)}/contracts/') or {}).get('contracts')
        if cs is None:
            cs = []
            for i in g: cs += (SMK.get(f'{SM}/markets/{i}/contracts/') or {}).get('contracts') or []
        for c in cs: out.setdefault(str(c['market_id']), []).append(c)
    return out

def cotizaciones(mids):
    out = {}
    for g in trozos(mids, 40):
        q = SMK.get(f'{SM}/markets/{",".join(g)}/quotes/')
        if q: out.update(q)
    return out

def tipo_contrato(m, c):
    t = ((c.get('contract_type') or {}).get('name') or c.get('slug') or '').upper()
    if m['tipo'] in ('tot', 'tot1p') and t not in ('OVER', 'UNDER'):
        x = f"{c.get('name')} {c.get('slug')} {t}".lower()
        t = 'OVER' if 'over' in x else 'UNDER' if 'under' in x else t
    if m['tipo'] in ('g2', 'g3') and t not in ('HOME', 'AWAY', 'DRAW') and str(c.get('name', '')).lower() == 'draw': t = 'DRAW'
    return t

def cuota(p): return round(10000 / p, 3) if p else None
def libro(q):
    of = sorted([x for x in (q or {}).get('offers', []) if 0 < x['price'] < 10000], key=lambda x: x['price'])
    bi = sorted([x for x in (q or {}).get('bids', []) if 0 < x['price'] < 10000], key=lambda x: -x['price'])
    return {'back': cuota(of[0]['price']) if of else None, 'vb': round(of[0]['quantity'] / 10000) if of else 0,
            'lay': cuota(bi[0]['price']) if bi else None}

# ------------------------------------------------------------------ tramos de foto
def tramo(faltan_h, carrera=False):
    if not carrera and 60 <= faltan_h <= 84: return 'T72'
    if not carrera and 40 <= faltan_h <= 56: return 'T48'
    if 18 <= faltan_h <= 30: return 'T24'
    if 3 <= faltan_h <= 9: return 'T6'
    if 0 < faltan_h <= 2: return 'T1'
    return None

# ------------------------------------------------------------------ ESPN (marcador)
ESPN_LIGAS = {
    'american_football_match': ['football/nfl', 'football/college-football?groups=80'],
    'rugby_union_match': ['rugby/267979', 'rugby/270559', 'rugby/270557', 'rugby/180659', 'rugby/271937', 'rugby/272073', 'rugby/242041', 'rugby/164205'],
    'rugby_league_match': ['rugby-league/3'],
    'football_match': ['soccer/' + x for x in ('eng.1 eng.2 eng.3 eng.4 eng.fa eng.league_cup sco.1 esp.1 esp.2 ger.1 ger.2 ita.1 ita.2 fra.1 fra.2 ned.1 por.1 '
                                               'bel.1 tur.1 gre.1 aut.1 sui.1 den.1 usa.1 mex.1 bra.1 arg.1 aus.1 uefa.champions uefa.europa uefa.europa.conf').split()],
    'basketball_match': ['basketball/nba'], 'ice_hockey_match': ['hockey/nhl'], 'baseball_match': ['baseball/mlb'],
}
_ESPN_CACHE = {}
def espn_dia(ruta, dia):
    k = (ruta, dia)
    if k not in _ESPN_CACHE:
        sep = '&' if '?' in ruta else '?'
        _ESPN_CACHE[k] = (GEN.get(f'{ESPN}/{ruta}/scoreboard{sep}dates={dia}') or {}).get('events', [])
    return _ESPN_CACHE[k]

def parecido(a, b):
    A = [t for t in norm(a).split() if len(t) >= 2 and t not in ('fc', 'cf', 'sc', 'ac', 'afc', 'cd', 'ud', 'the')]
    B = [t for t in norm(b).split() if len(t) >= 2 and t not in ('fc', 'cf', 'sc', 'ac', 'afc', 'cd', 'ud', 'the')]
    if not A or not B: return 0
    ok = lambda x, y: x == y or (len(x) >= 3 and len(y) >= 3 and (x.startswith(y) or y.startswith(x)))
    return sum(1 for x in A if any(ok(x, y) for y in B)) / min(len(A), len(B))

def equipos(e):
    n = e.get('nombre') or ''
    m = re.split(r'\s+vs\.?\s+', n, flags=re.I)
    if len(m) == 2: return m[0], m[1]
    m = re.split(r'\s+(?:at|@)\s+', n, flags=re.I)
    if len(m) == 2: return m[1], m[0]
    return None, None

def marcador_espn(e):
    loc, vis = equipos(e)
    if not loc: return None
    t0 = pt(e['inicio'])
    for ruta in ESPN_LIGAS.get(e['dep'], []):
        for d in {t0.strftime('%Y%m%d'), (t0 - dt.timedelta(hours=8)).strftime('%Y%m%d')}:
            for x in espn_dia(ruta, d):
                c = (x.get('competitions') or [{}])[0]; cs = c.get('competitors') or []
                h = next((y for y in cs if y.get('homeAway') == 'home'), None); a = next((y for y in cs if y.get('homeAway') == 'away'), None)
                if not h or not a: continue
                try:
                    if abs((pt(x['date']) - t0).total_seconds()) > 3 * 3600: continue
                except Exception: continue
                nh = (h.get('team') or {}); na = (a.get('team') or {})
                s = min(max(parecido(loc, nh.get('displayName')), parecido(loc, nh.get('shortDisplayName'))),
                        max(parecido(vis, na.get('displayName')), parecido(vis, na.get('shortDisplayName'))))
                if s < 0.5: continue
                st = ((x.get('status') or {}).get('type') or {})
                if not st.get('completed'): return {'espn': x['id'], 'terminado': False}
                def p1(y):
                    ls = [float(z.get('value') or 0) for z in (y.get('linescores') or [])]
                    if not ls: return None
                    return sum(ls[:2]) if len(ls) >= 4 else ls[0]
                return {'espn': x['id'], 'terminado': True, 'gl': float(h.get('score') or 0), 'gv': float(a.get('score') or 0),
                        'gl1p': p1(h), 'gv1p': p1(a), 'sede_espn': (c.get('venue') or {}).get('fullName'), 'cubierta_espn': (c.get('venue') or {}).get('indoor')}
    return None

# ------------------------------------------------------------------ una vuelta
def asegurar_mercados(claves, E):
    falta = [k for k in claves if 'mk' not in E[k]]
    if not falta: return
    md = mercados_de(falta)
    mids = [m['id'] for k in falta for m in md.get(k, {}).get('p', [])]
    cs = contratos_de(mids)
    for k in falta:
        d = md.get(k, {'p': [], 'm': []})
        for m in d['p']:
            m['c'] = [{'id': c['id'], 'n': c.get('name'), 't': tipo_contrato(m, c)} for c in cs.get(str(m['id']), [])]
        E[k]['mk'] = d

def merc_foto(x, Q, tipos=None):
    merc = []
    for m in x.get('mk', {}).get('p', []):
        if tipos and m['tipo'] not in tipos: continue
        cc = []
        for c in m.get('c', []):
            b = libro(Q.get(str(c['id'])))
            if b['back'] or b['lay']:
                cc.append({'id': c['id'], 't': c['t'], **b, **({'n': c['n']} if m['tipo'] in ('hc', 'hc1p', 'g2', 'g3', 'win', 'place') else {})})
        if cc: merc.append({'id': m['id'], 'tipo': m['tipo'], 'param': m['param'], 'c': cc})
    return merc

def hacer_fotos(toca, E, T):
    """toca: [(evento, tramo)] → filas de foto (precio + sede + previsión de esa misma foto)."""
    asegurar_mercados([str(e['id']) for e, _ in toca], E)
    Q = cotizaciones([m['id'] for e, _ in toca for m in E[str(e['id'])].get('mk', {}).get('p', [])])
    puntos = collections.defaultdict(list)
    for e, _ in toca:
        s = E[str(e['id'])].get('sede')
        if s and s.get('lat') is not None and s.get('cubierta') is not True: puntos[(s['lat'], s['lon'])].append(e['start_datetime'])
    W = previsiones(puntos, T)
    filas = []
    for e, tr in toca:
        k = str(e['id']); x = E[k]; s = x.get('sede') or {}
        filas.append({'t': iso(T), 'ev': k, 'dep': e['type'], 'nombre': e['name'], 'inicio': e['start_datetime'], 'comp': e.get('full_slug'),
                      'faltan_h': round((pt(e['start_datetime']) - T).total_seconds() / 3600, 2), 'tramo': tr,
                      'sede': {kk: s.get(kk) for kk in ('nombre', 'lat', 'lon', 'cubierta', 'fuente')} if s else None,
                      'tiempo': W.get((s.get('lat'), s.get('lon'), e['start_datetime'])) if s else None, 'merc': merc_foto(x, Q)})
    return filas

def vuelta(D, prueba=False):
    T = ahora(); t0 = time.time()
    EST = leer_json(os.path.join(D, 'estado.json.gz'), {'ev': {}})
    SEDES = leer_json(os.path.join(D, 'sedes.json'), {})
    E = EST['ev']
    evs = eventos(T, T + dt.timedelta(hours=HORAS)) + eventos(T, T + dt.timedelta(hours=HORAS_CARRERAS), CARRERAS)
    por_dep = collections.Counter(e['type'] for e in evs)
    print(f'[{iso(T)}] eventos (deportes {HORAS} h, carreras {HORAS_CARRERAS} h): {len(evs)} {dict(por_dep)} · peticiones {SMK.n}', flush=True)
    nuevos = 0
    for e in evs:
        k = str(e['id'])
        if k not in E:
            E[k] = {'nombre': e['name'], 'dep': e['type'], 'inicio': e['start_datetime'], 'comp': e.get('full_slug'), 'tramos': [], 'venue': e.get('venue')}
            nuevos += 1
        else:
            E[k]['inicio'] = e['start_datetime']; E[k]['venue'] = e.get('venue') or E[k].get('venue')
    # qué eventos se fotografían en esta vuelta
    toca = []
    for e in evs:
        x = E[str(e['id'])]
        fh = (pt(e['start_datetime']) - T).total_seconds() / 3600
        tr = tramo(fh, e['type'] in CARRERAS)
        if not x['tramos']: toca.append((e, 'ap' if tr is None else tr))
        elif tr == 'T1' or (tr and tr not in x['tramos']): toca.append((e, tr))
    if prueba: toca = toca[:60]
    print(f'nuevos {nuevos} · fotos esta vuelta {len(toca)}', flush=True)
    # sedes (de todos los eventos al aire libre, no solo de los que se fotografían ahora)
    for e in evs:
        k = str(e['id'])
        s = E[k].get('sede')
        if (s is None or s.get('lat') is None or s.get('v') != VS) and (e['type'] in EXTERIOR or e['type'] == 'tennis_match' or any(e is z for z, _ in toca)):
            E[k]['sede'] = resolver_sede(e, SEDES)
    cob = collections.Counter((e['type'], (E[str(e['id'])].get('sede') or {}).get('lat') is not None) for e in evs if e['type'] in EXTERIOR or e['type'] == 'tennis_match')
    print('sedes con coordenadas (al aire libre): ' + ', '.join(f"{t.replace('_match', '').replace('_race', '')} {cob[(t, True)]}/{cob[(t, True)] + cob[(t, False)]}"
                                                               for t in sorted({t for t, _ in cob})) + f' · wiki {WIKI.n} {dict(WIKI.http)}', flush=True)
    filas = hacer_fotos(toca, E, T)
    for e, tr in toca:
        x = E[str(e['id'])]
        if tr not in x['tramos']: x['tramos'].append(tr)
    anexar(os.path.join(D, 'fotos', T.strftime('%Y-%m-%d') + '.jsonl.gz'), filas)
    con_t = sum(1 for f in filas if f['tiempo']); con_p = sum(1 for f in filas if f['merc'])
    print(f'fotos guardadas {len(filas)} · con precio {con_p} · con previsión {con_t} · sedes en caché {len(SEDES)} · '
          f'Smarkets {SMK.n} pet. {dict(SMK.http)} · otros {GEN.n} {dict(GEN.http)} · wiki {WIKI.n} {dict(WIKI.http)} · {round(time.time() - t0)} s', flush=True)
    # resultados
    liquidar(D, E, T)
    # limpieza del estado: fuera lo liquidado y lo de hace más de 6 días
    for k in list(E):
        if E[k].get('liquidado') or pt(E[k]['inicio']) < T - dt.timedelta(days=6): del E[k]
    EST['ultima'] = iso(T)
    escribir_json(os.path.join(D, 'estado.json.gz'), EST)
    escribir_json(os.path.join(D, 'sedes.json'), SEDES)
    resumen_vuelta = {'t': iso(T), 'eventos': len(evs), 'por_deporte': dict(por_dep), 'fotos': len(filas), 'con_precio': con_p, 'con_prevision': con_t,
                      'peticiones_smarkets': SMK.n, 'http_smarkets': dict(SMK.http), 'segundos': round(time.time() - t0)}
    anexar(os.path.join(D, 'vueltas.jsonl.gz'), [resumen_vuelta])
    informe(D)

# ------------------------------------------------------------------ directo (cada 10-15 min entre vueltas)
DIRECTO = ['football_match', 'american_football_match', 'rugby_union_match', 'rugby_league_match', 'tennis_match', 'baseball_match']
def directo(D):
    """Fotos EN DIRECTO (total y ganador) de los partidos al aire libre con sede conocida + tiempo OBSERVADO ahora (Open-Meteo
    «current»), y foto de cierre (≤ 25 min) de las carreras. Solo lee el estado; no lo escribe."""
    T = ahora(); t0 = time.time()
    E = leer_json(os.path.join(D, 'estado.json.gz'), {'ev': {}})['ev']
    vivos = [e for e in eventos(T - dt.timedelta(hours=5), T, DIRECTO, estado='live')
             if str(e['id']) in E and 'mk' in E[str(e['id'])] and (E[str(e['id'])].get('sede') or {}).get('lat') is not None
             and (E[str(e['id'])].get('sede') or {}).get('cubierta') is False and (E[str(e['id'])].get('sede') or {}).get('v') == VS]
    filas = []
    if vivos:
        Q = cotizaciones([m['id'] for e in vivos for m in E[str(e['id'])]['mk']['p'] if m['tipo'] in ('tot', 'g2', 'g3')])
        pts = sorted({(E[str(e['id'])]['sede']['lat'], E[str(e['id'])]['sede']['lon']) for e in vivos})
        ahora_w = {}
        for g in trozos(pts, 40):
            j = GEN.get('https://api.open-meteo.com/v1/forecast?latitude=' + ','.join(str(p[0]) for p in g) + '&longitude=' + ','.join(str(p[1]) for p in g)
                        + '&current=wind_speed_10m,wind_gusts_10m,precipitation,rain,snowfall,temperature_2m&wind_speed_unit=kmh&timezone=GMT')
            if j is None: continue
            for p, r in zip(g, j if isinstance(j, list) else [j]):
                c = (r or {}).get('current') or {}
                if c: ahora_w[p] = {'viento_actual_kmh': c.get('wind_speed_10m'), 'racha_actual_kmh': c.get('wind_gusts_10m'), 'lluvia_actual_mm': c.get('precipitation'),
                                    'nieve_actual_cm': c.get('snowfall'), 'temp_actual_c': c.get('temperature_2m'), 'hora_obs': c.get('time')}
        for e in vivos:
            x = E[str(e['id'])]; s = x['sede']
            filas.append({'t': iso(T), 'ev': str(e['id']), 'dep': e['type'], 'nombre': e['name'], 'inicio': e['start_datetime'], 'comp': e.get('full_slug'),
                          'min': round((T - pt(e['start_datetime'])).total_seconds() / 60), 'tiempo_actual': ahora_w.get((s['lat'], s['lon'])),
                          'merc': merc_foto(x, Q, ('tot', 'g2', 'g3'))})
        anexar(os.path.join(D, 'directo', T.strftime('%Y-%m-%d') + '.jsonl.gz'), filas)
    # carreras: foto de cierre (salen en ≤ 25 min)
    cerca = [e for e in eventos(T, T + dt.timedelta(minutes=25), CARRERAS)]
    for e in cerca:
        E.setdefault(str(e['id']), {'nombre': e['name'], 'dep': e['type'], 'inicio': e['start_datetime'], 'comp': e.get('full_slug'), 'tramos': []})
    fc = hacer_fotos([(e, 'T0') for e in cerca], E, T) if cerca else []
    anexar(os.path.join(D, 'fotos', T.strftime('%Y-%m-%d') + '.jsonl.gz'), fc)
    print(f'[{iso(T)}] directo: {len(filas)} partidos en juego al aire libre ({sum(1 for f in filas if f["tiempo_actual"])} con tiempo actual) · '
          f'cierre de carreras {len(fc)} · Smarkets {SMK.n} pet. {dict(SMK.http)} · {round(time.time() - t0)} s', flush=True)

OUT = {'WINNER': 'g', 'WON': 'g', 'LOSER': 'p', 'LOST': 'p', 'VOID': 'n', 'VOIDED': 'n', 'HALF_WIN': 'mg', 'HALF_WON': 'mg', 'HALF_WINNER': 'mg', 'HALF_LOSE': 'mp', 'HALF_LOST': 'mp', 'HALF_LOSER': 'mp'}
def liquidar(D, E, T):
    pend = [k for k, x in E.items() if 'mk' in x and not x.get('liquidado') and pt(x['inicio']) < T - dt.timedelta(hours=3)]
    if not pend: return
    filas = []; estados = collections.Counter()
    for g in trozos(pend, 8):
        mids = [m['id'] for k in g for m in E[k]['mk']['p'] + E[k]['mk']['m']]
        cs = contratos_de(mids)
        for k in g:
            x = E[k]; res, si, no, cs_txt = {}, 0, 0, {}
            for m in x['mk']['p'] + x['mk']['m']:
                for c in cs.get(str(m['id']), []):
                    o = str(c.get('state_or_outcome') or '').upper(); estados[o] += 1
                    if m['tipo'] in ('cs', 'cs1p'):
                        if OUT.get(o) == 'g': cs_txt[m['tipo']] = c.get('name')
                        continue
                    if o in OUT: res[str(c['id'])] = OUT[o]; si += 1
                    else: no += 1
            viejo = pt(x['inicio']) < T - dt.timedelta(days=3)
            if si and (si >= 0.9 * (si + no) or viejo) or (viejo and not si and not no):
                fila = {'ev': k, 'dep': x['dep'], 'nombre': x['nombre'], 'inicio': x['inicio'], 't': iso(T), 'res': res,
                        'marcador_smarkets': cs_txt or None}
                try: fila['espn'] = marcador_espn({'nombre': x['nombre'], 'inicio': x['inicio'], 'dep': x['dep']})
                except Exception as ex: fila['espn'] = None
                filas.append(fila); x['liquidado'] = True
    por_dia = collections.defaultdict(list)
    for f in filas: por_dia[f['inicio'][:10]].append(f)
    for d, fs in por_dia.items(): anexar(os.path.join(D, 'resultados', d + '.jsonl.gz'), fs)
    print(f'estados de los contratos: {dict(estados)}')
    print(f'liquidados {len(filas)} de {len(pend)} pendientes · peticiones Smarkets {SMK.n} · ESPN/otros {GEN.n}', flush=True)

# ------------------------------------------------------------------ evaluación
OPS = {'>=': lambda a, b: a >= b, '<=': lambda a, b: a <= b, '>': lambda a, b: a > b, '<': lambda a, b: a < b}
def cumple(si, w):
    if not w: return False
    def t(c):
        v = w.get(c[0])
        return v is not None and OPS[c[1]](v, c[2])
    if 'todas' in si and not all(t(c) for c in si['todas']): return False
    if 'alguna' in si and not any(t(c) for c in si['alguna']): return False
    return True

def _mid_over(m):
    """Probabilidad media del «Más» (para elegir la línea más equilibrada)."""
    o = next((c for c in m['c'] if c['t'] == 'OVER'), None)
    u = next((c for c in m['c'] if c['t'] == 'UNDER'), None)
    ps = []
    if o:
        if o.get('back'): ps.append(1 / o['back'])
        if o.get('lay'): ps.append(1 / o['lay'])
    if u:
        if u.get('back'): ps.append(1 - 1 / u['back'])
        if u.get('lay'): ps.append(1 - 1 / u['lay'])
    return sum(ps) / len(ps) if ps else None

def es_lado_total(c, lado):
    return c['t'] == ('UNDER' if lado == 'menos' else 'OVER')

def elegir(foto, h):
    """Devuelve (contrato, mercado) de la apuesta de la hipótesis en esa foto, o (None, motivo)."""
    merc = foto.get('merc') or []
    mk = h['mercado']
    if mk.startswith('total'):
        tipo = 'tot1p' if mk.startswith('total1p') else 'tot'
        ms = [m for m in merc if m['tipo'] == tipo]
        if ':' in mk:
            L = float(mk.split(':')[1]); ms = [m for m in ms if m.get('param') is not None and abs(float(m['param']) - L) < 1e-6]
            m = ms[0] if ms else None
        else:
            cand = [(abs(p - 0.5), m) for m in ms for p in [_mid_over(m)] if p is not None]
            m = min(cand, key=lambda x: x[0])[1] if cand else None
        if not m: return None, 'sin mercado'
        c = next((c for c in m['c'] if es_lado_total(c, h['lado'])), None)
        return (c, m) if c and c.get('back') else (None, 'sin precio')
    if mk.startswith('ganador'):
        m = next((m for m in merc if m['tipo'] == 'g3'), None) if 'empate' in mk else next((m for t in ('g2', 'g3', 'win') for m in merc if m['tipo'] == t), None)
        if not m: return None, 'sin mercado'
        if 'empate' in mk:
            c = next((c for c in m['c'] if c['t'] == 'DRAW'), None)
            return (c, m) if c and c.get('back') else (None, 'sin precio')
        dos = [c for c in m['c'] if c['t'] != 'DRAW' and (c.get('back') or c.get('lay'))]
        if len(dos) < 2: return None, 'sin precio'
        ref = lambda c: c.get('back') or c.get('lay')
        dos.sort(key=ref)
        c = dos[0] if h['lado'] == 'favorito' else dos[1] if h['lado'] == 'segundo' else dos[-1]
        return (c, m) if c.get('back') else (None, 'sin precio')
    if mk.startswith('handicap'):
        ms = [m for m in merc if m['tipo'] == 'hc' and m.get('param') not in (None, 0, 0.0, '0', '0.0')]
        cand = []
        for m in ms:
            if len(m['c']) < 2: continue
            ps = [1 / c['back'] for c in m['c'] if c.get('back')]
            if ps: cand.append((min(abs(p - 0.5) for p in ps), m))
        if not cand: return None, 'sin mercado'
        m = min(cand, key=lambda x: x[0])[1]
        mas = [c for c in m['c'] if re.search(r'\+\s*\d', c.get('n', ''))]
        menos = [c for c in m['c'] if re.search(r'-\s*\d', c.get('n', ''))]
        c = (mas or [None])[0] if h['lado'] == 'no_favorito' else (menos or [None])[0]
        return (c, m) if c and c.get('back') else (None, 'sin precio')
    return None, 'mercado desconocido'

def ganancia(o, cuota_):
    if o == 'g': return (cuota_ - 1) * (1 - COMISION)
    if o == 'p': return -1.0
    if o == 'n': return 0.0
    if o == 'mg': return (cuota_ - 1) * (1 - COMISION) / 2
    if o == 'mp': return -0.5
    return None

def liga_ok(h, foto):
    if h.get('desde') and foto['inicio'] < h['desde'] or h.get('hasta') and foto['inicio'] >= h['hasta']: return False   # ventana de fechas opcional
    lg = h.get('liga')
    if not lg: return True
    c = (foto.get('comp') or '').lower()
    return ('ncaa' in c or 'college' in c) if lg == 'ncaa' else (lg in c)

def stats(r):
    n = len(r)
    if not n: return {'n': 0}
    m = sum(r) / n
    sd = math.sqrt(sum((x - m) ** 2 for x in r) / (n - 1)) if n > 1 else 0
    return {'n': n, 'roi': round(100 * m, 1), 'z': round(m / (sd / math.sqrt(n)), 2) if sd > 1e-9 else None,
            'acierto': round(100 * sum(1 for x in r if x > 0) / n, 1), 'ganancia_u': round(sum(r), 2)}

def informe(D):
    H = leer_json(os.path.join(AQUI, 'hipotesis.json'), {})
    regla = H.get('paso_a_dinero', {'n_min': 60, 'roi_min': 0, 'z_min': 1.65})
    fotos = collections.defaultdict(list)
    dias_fotos = sorted(os.listdir(os.path.join(D, 'fotos'))) if os.path.isdir(os.path.join(D, 'fotos')) else []
    for f in dias_fotos:
        for x in leer_jsonl(os.path.join(D, 'fotos', f)): fotos[x['ev']].append(x)
    res = {}
    if os.path.isdir(os.path.join(D, 'resultados')):
        for f in sorted(os.listdir(os.path.join(D, 'resultados'))):
            for x in leer_jsonl(os.path.join(D, 'resultados', f)): res[x['ev']] = x
    # cobertura: eventos distintos por día de inicio y deporte
    cob = collections.defaultdict(collections.Counter); cob_t = collections.Counter(); cob_p = collections.Counter()
    for ev, fs in fotos.items():
        d = fs[0]['inicio'][:10]; cob[d][fs[0]['dep']] += 1
        if any(f.get('tiempo') for f in fs): cob_t[d] += 1
        if any(f.get('merc') for f in fs): cob_p[d] += 1
    filas_h = []
    vivo = collections.defaultdict(list)
    if os.path.isdir(os.path.join(D, 'directo')):
        for f in sorted(os.listdir(os.path.join(D, 'directo'))):
            for x in leer_jsonl(os.path.join(D, 'directo', f)): vivo[x['ev']].append(x)
    VENT = {'T72': (60, 84), 'T48': (40, 56), 'temprana': (1, 1000)}
    for h in H.get('hipotesis', []):
        reg = pt(h['registrada'])
        out = {'ant': [], 'cie': []}; senales = 0; sin = collections.Counter(); clv = []; pend = 0; detalle = []
        lo, hi = VENT.get(h.get('foto'), (3, 30))
        if h.get('foto') == 'directo':
            for ev, vs in vivo.items():
                f0 = vs[0]
                if f0['dep'] not in h['deportes'] or pt(f0['inicio']) <= reg or not liga_ok(h, f0): continue
                pre = next((f.get('tiempo') for f in sorted(fotos.get(ev, []), key=lambda x: x['t'], reverse=True) if f.get('tiempo')), None)
                if not pre: continue
                for v in sorted(vs, key=lambda x: x['t']):
                    a = v.get('tiempo_actual') or {}
                    if a.get('viento_actual_kmh') is None: continue
                    w = {**a, 'min': v['min'], 'viento_pre_kmh': pre.get('viento_kmh'), 'lluvia_pre_mm': pre.get('lluvia_mm'),
                         'd_viento_kmh': round(a['viento_actual_kmh'] - pre['viento_kmh'], 1) if pre.get('viento_kmh') is not None else None}
                    if not cumple(h['si'], w): continue
                    senales += 1
                    c, m = elegir(v, h)
                    if c is None: sin[m] += 1; break
                    r = res.get(ev)
                    if not r: pend += 1; break
                    o = r['res'].get(str(c['id'])); g = ganancia(o, c['back'])
                    if g is None: sin['sin liquidar'] += 1; break
                    out['ant'].append(g)
                    detalle.append({'ev': ev, 'nombre': f0['nombre'], 'min': v['min'], 'sel': c.get('n') or c['t'], 'mercado': f"{m['tipo']} {m.get('param')}",
                                    'cuota': c['back'], 'res': o, 'g': round(g, 3), 'tiempo': w})
                    break   # una apuesta por partido: la primera foto en la que se cumple
        for ev, fs in (fotos.items() if h.get('foto') != 'directo' else []):
            f0 = fs[0]
            if f0['dep'] not in h['deportes'] or pt(f0['inicio']) <= reg or not liga_ok(h, f0): continue
            fs = sorted(fs, key=lambda x: x['t'])
            dec = next((f for f in fs if lo <= f['faltan_h'] <= hi and f.get('tiempo')), None)
            cie = next((f for f in reversed(fs) if 0 <= f['faltan_h'] <= 2.5), None)
            for var, foto in (('ant', dec), ('cie', cie)):
                if not foto: continue
                s = foto.get('sede') or {}
                if h.get('aire_libre') and s.get('cubierta') is not False: continue
                w = foto.get('tiempo') if var == 'ant' else (foto.get('tiempo') or (dec or {}).get('tiempo'))
                if not cumple(h['si'], w): continue
                if var == 'ant': senales += 1
                c, m = elegir(foto, h)
                if c is None:
                    if var == 'ant': sin[m] += 1
                    continue
                r = res.get(ev)
                if not r:
                    if var == 'ant': pend += 1
                    continue
                o = r['res'].get(str(c['id']))
                g = ganancia(o, c['back'])
                if g is None:
                    if var == 'ant': sin['sin liquidar'] += 1
                    continue
                out[var].append(g)
                if var == 'ant':
                    cc = None
                    if cie:
                        for mm in cie.get('merc') or []:
                            for x in mm['c']:
                                if x['id'] == c['id'] and x.get('back'): cc = x['back']
                    if cc: clv.append(c['back'] / cc - 1)
                    detalle.append({'ev': ev, 'nombre': f0['nombre'], 'inicio': f0['inicio'], 'sel': c.get('n') or c['t'], 'mercado': f"{m['tipo']} {m.get('param')}", 'cuota': c['back'],
                                    'res': o, 'g': round(g, 3), 'tiempo': w})
        st = stats(out['ant']); sc = stats(out['cie'])
        st['clv'] = round(100 * sum(clv) / len(clv), 2) if clv else None
        st['n_clv'] = len(clv)
        pasa = st['n'] >= regla['n_min'] and st.get('roi', -1) > regla['roi_min'] and (st.get('z') or 0) > regla['z_min'] and not h.get('control')
        filas_h.append({'id': h['id'], 'foto': h.get('foto', 'T24/T6'), 'control': bool(h.get('control')), 'deportes': h['deportes'], 'mercado': h['mercado'], 'lado': h['lado'],
                        'senales': senales, 'pendientes': pend, 'sin_apuesta': dict(sin), 'anticipada': st, 'cierre': sc, 'pasa': pasa,
                        'clv_apoya': (st.get('clv') or 0) > 0, 'ultimas': detalle[-15:]})
    J = {'t': iso(ahora()), 'regla': regla, 'eventos_por_dia': {d: dict(c) for d, c in sorted(cob.items())},
         'con_prevision_por_dia': dict(sorted(cob_t.items())), 'con_precio_por_dia': dict(sorted(cob_p.items())),
         'eventos_con_resultado': len(res), 'hipotesis': filas_h}
    escribir_json(os.path.join(D, 'informe.json'), J)
    md = informe_md(J, H)
    with open(os.path.join(D, 'informe.md'), 'w') as f: f.write(md)
    # copia semanal (la primera vuelta de cada semana ISO)
    y, w, _ = ahora().isocalendar()
    fs = os.path.join(D, 'informes', f'{y}-S{w:02d}.md')
    if not os.path.exists(fs):
        os.makedirs(os.path.dirname(fs), exist_ok=True)
        with open(fs, 'w') as f: f.write(md)
        with open(os.path.join(D, 'informes', 'NUEVA_SEMANA'), 'w') as f: f.write(f'{y}-S{w:02d}\n')
    with open(os.path.join(D, 'seccion_resultados.md'), 'w') as f: f.write(seccion_resultados(J))
    print('informe:', ', '.join(f"{x['id']} n={x['anticipada'].get('n', 0)}" for x in filas_h), flush=True)

def fmt(v, suf=''):
    return '—' if v is None else (f'{v:+.1f}{suf}' if isinstance(v, float) else f'{v}{suf}')

def informe_md(J, H):
    L = ['# Laboratorio en papel hacia delante', '',
         f"Actualizado: {J['t']} · Solo papel: no avisa ni apuesta. Precio real de Smarkets (mejor back) con su comisión del 2 %.",
         f"Regla de paso a dinero: n ≥ {J['regla']['n_min']}, ROI > {J['regla']['roi_min']} % y z > {J['regla']['z_min']} (CLV positivo como apoyo). "
         'Cada hipótesis se evalúa solo con partidos posteriores a su registro. «Anticipada» = la foto de la columna «foto» (T24/T6: 3-30 h antes; T72: 60-84 h; T48: 40-56 h; temprana: la primera de la carrera; directo: la primera foto en juego en que se cumple la regla), con el precio y la previsión de esa misma foto; '
         '«cierre» = última foto (≤ 2,5 h). CLV = cuota anticipada / cuota de cierre − 1.', '']
    pasan = [x for x in J['hipotesis'] if x['pasa']]
    if pasan:
        L += ['## 🟢🟢🟢 HIPÓTESIS QUE PASAN A DINERO 🟢🟢🟢', '']
        for x in pasan:
            a = x['anticipada']
            L.append(f"- **{x['id']}** ({x['mercado']}, {x['lado']}): n {a['n']}, ROI {fmt(a['roi'], ' %')}, z {a['z']}, acierto {a['acierto']} %, "
                     f"CLV {fmt(a.get('clv'), ' %')} {'(apoya)' if x['clv_apoya'] else '(NO apoya: revisar)'}")
        L.append('')
    else:
        L += ['**Ninguna hipótesis pasa todavía la regla de paso a dinero.**', '']
    L += ['## Hipótesis', '', '| id | foto | control | señales | n | acierto | ROI | z | CLV | n cierre | ROI cierre | pendientes | sin apuesta | estado |',
          '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|']
    for x in J['hipotesis']:
        a, c = x['anticipada'], x['cierre']
        est = '🟢 PASA' if x['pasa'] else ('control' if x['control'] else ('en curso' if a.get('n', 0) < J['regla']['n_min'] else 'no pasa'))
        L.append(f"| {x['id']} | {x.get('foto', '')} | {'sí' if x['control'] else ''} | {x['senales']} | {a.get('n', 0)} | {'—' if a.get('acierto') is None else str(a['acierto']) + ' %'} | {fmt(a.get('roi'), ' %')} | "
                 f"{fmt(a.get('z'))} | {fmt(a.get('clv'), ' %')} | {c.get('n', 0)} | {fmt(c.get('roi'), ' %')} | {x['pendientes']} | "
                 f"{', '.join(f'{k} {v}' for k, v in x['sin_apuesta'].items()) or ''} | {est} |")
    L += ['', '## Eventos registrados por día de inicio', '', '| día | total | con precio | con previsión | por deporte |', '|---|---|---|---|---|']
    for d, c in list(J['eventos_por_dia'].items())[-21:]:
        L.append(f"| {d} | {sum(c.values())} | {J['con_precio_por_dia'].get(d, 0)} | {J['con_prevision_por_dia'].get(d, 0)} | "
                 + ', '.join(f'{k.replace("_match", "")} {v}' for k, v in sorted(c.items(), key=lambda z: -z[1])) + ' |')
    L += ['', f"Eventos con resultado liquidado: {J['eventos_con_resultado']}.", '', '## Reglas registradas', '']
    for h in H.get('hipotesis', []):
        L.append(f"- **{h['id']}** ({h['registrada'][:10]}; {', '.join(h['deportes'])}{'; ' + h['liga'] if h.get('liga') else ''}"
                 f"{'; aire libre' if h.get('aire_libre') else ''}): si {json.dumps(h['si'], ensure_ascii=False)} → {h['mercado']} / {h['lado']}. {h.get('razon', '')}")
    return '\n'.join(L) + '\n'

def seccion_resultados(J):
    n_max = max([x['anticipada'].get('n', 0) for x in J['hipotesis']] or [0])
    L = [f"Actualizado automáticamente: {J['t'][:10]} (workflow laboratorio-futuro.yml; informe completo en la rama laboratorio-futuro-datos, informe.md).", '']
    pasan = [x for x in J['hipotesis'] if x['pasa']]
    if pasan:
        L.append('**🟢 PASAN A DINERO: ' + ', '.join(f"{x['id']} (n {x['anticipada']['n']}, ROI {fmt(x['anticipada']['roi'], ' %')}, z {x['anticipada']['z']}, "
                                                   f"CLV {fmt(x['anticipada'].get('clv'), ' %')})" for x in pasan) + '**')
    else:
        L.append(f'Ninguna hipótesis pasa todavía (n ≥ 60, ROI > 0, z > 1,65). Mayor n hasta ahora: {n_max}.')
    L += ['', '| hipótesis | n | ROI | z | CLV |', '|---|---|---|---|---|']
    for x in J['hipotesis']:
        a = x['anticipada']
        if a.get('n', 0) >= 10 or x['pasa']:
            L.append(f"| {x['id']}{' (control)' if x['control'] else ''} | {a['n']} | {fmt(a.get('roi'), ' %')} | {fmt(a.get('z'))} | {fmt(a.get('clv'), ' %')} |")
    return '\n'.join(L) + '\n'

if __name__ == '__main__':
    orden, D = sys.argv[1], sys.argv[2]
    os.makedirs(D, exist_ok=True)
    if orden in ('vuelta', 'una', 'bucle'): vuelta(D)
    elif orden == 'directo': directo(D)
    elif orden == 'prueba': vuelta(D, prueba=True)
    elif orden == 'informe': informe(D)
    elif orden == 'prueba_liquidar':   # comprueba la liquidación y el marcador con partidos ya jugados (no toca los datos)
        import tempfile
        T = ahora(); E = {}
        for tipo in ('football_match', 'american_football_match', 'ice_hockey_match', 'tennis_match'):
            j = {}
            for st in ('settled', 'ended', 'resulted', 'closed'):
                j = SMK.get(f'{SM}/events/?state={st}&type={tipo}&start_datetime_min={iso(T - dt.timedelta(hours=40))}&start_datetime_max={iso(T - dt.timedelta(hours=4))}&limit=50') or {}
                print('estado', st, tipo, len(j.get('events', [])))
                if j.get('events'): break
            for e in [x for x in j.get('events', []) if ' vs ' in x['name'] or ' at ' in x['name']][:6]:
                E[str(e['id'])] = {'nombre': e['name'], 'dep': e['type'], 'inicio': e['start_datetime'], 'tramos': ['T1']}
        md = mercados_de(list(E))
        for k in E: E[k]['mk'] = md.get(k, {'p': [], 'm': []})
        tmp = tempfile.mkdtemp(); print('eventos de prueba', len(E)); liquidar(tmp, E, T)
        for f in (os.listdir(os.path.join(tmp, 'resultados')) if os.path.isdir(os.path.join(tmp, 'resultados')) else []):
            for x in leer_jsonl(os.path.join(tmp, 'resultados', f)):
                print(x['dep'], x['nombre'], '| marcador', x.get('marcador_smarkets'), '| ESPN', x.get('espn'), '| liquidadas', len(x['res']), collections.Counter(x['res'].values()))
    else: sys.exit('orden desconocida')
