"""Barrido «tiempo en el fútbol» (22/12/2026): tiempo a la HORA del partido en la sede, con cuotas de cierre de football-data.
Amplía el comité físico del 9/12 (que usó tiempo DIARIO por ciudad y cuota previa de Bet365): aquí
- ligas: 22 divisiones europeas (1X2 + más/menos 2,5 + hándicap asiático; cierre Pinnacle/Bet365 desde 2019-20) y las 16
  «new leagues» (ARG AUT BRA CHN DNK FIN IRL JPN MEX NOR POL ROU RUS SWE SWZ USA; solo 1X2 de cierre Pinnacle/Bet365/media);
- sede: estadio del local (Wikipedia en inglés: club → «ground» → coordenadas; respaldo geocodificación Open-Meteo);
- tiempo: observación HORARIA de la estación más cercana (Meteostat bulk, datos abiertos) o, si no hay estación a ≤60 km,
  reanálisis horario NASA POWER; ventana hora de inicio → +2 h: viento medio y máximo, racha, lluvia, nieve, temperatura.
Uso: python3 -I datos.py <dir de trabajo>   (deja futbol_tiempo.csv.gz, sedes.json y estaciones.json en el directorio)"""
import sys, os, io, json, re, gzip, time, math, glob, unicodedata, urllib.request, urllib.parse, importlib.util
import pandas as pd, numpy as np

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
AQUI = os.path.dirname(os.path.abspath(__file__))
UA = 'betpro-comite/1.0 (investigacion estadistica; github actions)'


def get(u, binario=False, intentos=4, espera=3):
    err = None
    for i in range(intentos):
        try:
            req = urllib.request.Request(u, headers={'user-agent': UA})
            b = urllib.request.urlopen(req, timeout=180).read()
            return b if binario else json.loads(b)
        except urllib.error.HTTPError as e:
            err = e
            if e.code in (403, 404): break
            time.sleep(espera * (i + 1) * (5 if e.code == 429 else 1))
        except Exception as e:
            err = e; time.sleep(espera * (i + 1))
    print('fallo', u[:140], err, flush=True); return None


# ------------------------------------------------------------------ 1) football-data
DIVS = 'E0 E1 E2 E3 EC SC0 SC1 SC2 SC3 D1 D2 I1 I2 SP1 SP2 F1 F2 N1 B1 P1 T1 G1'.split()
NUEVAS = 'ARG AUT BRA CHN DNK FIN IRL JPN MEX NOR POL ROU RUS SWE SWZ USA'.split()
TEMPS = ['1213', '1314', '1415', '1516', '1617', '1718', '1819', '1920', '2021', '2122', '2223', '2324', '2425', '2526', '2627']
PAIS_DIV = {'E': 'England', 'SC': 'Scotland', 'D': 'Germany', 'I': 'Italy', 'SP': 'Spain', 'F': 'France', 'N': 'Netherlands', 'B': 'Belgium',
            'P': 'Portugal', 'T': 'Turkey', 'G': 'Greece', 'EC': 'England'}
PAIS_NUEVA = {'ARG': 'Argentina', 'AUT': 'Austria', 'BRA': 'Brazil', 'CHN': 'China', 'DNK': 'Denmark', 'FIN': 'Finland', 'IRL': 'Ireland',
              'JPN': 'Japan', 'MEX': 'Mexico', 'NOR': 'Norway', 'POL': 'Poland', 'ROU': 'Romania', 'RUS': 'Russia', 'SWE': 'Sweden',
              'SWZ': 'Switzerland', 'USA': 'United States'}
CC = {'England': 'GB', 'Scotland': 'GB', 'Germany': 'DE', 'Italy': 'IT', 'Spain': 'ES', 'France': 'FR', 'Netherlands': 'NL', 'Belgium': 'BE',
      'Portugal': 'PT', 'Turkey': 'TR', 'Greece': 'GR', 'Argentina': 'AR', 'Austria': 'AT', 'Brazil': 'BR', 'China': 'CN', 'Denmark': 'DK',
      'Finland': 'FI', 'Ireland': 'IE', 'Japan': 'JP', 'Mexico': 'MX', 'Norway': 'NO', 'Poland': 'PL', 'Romania': 'RO', 'Russia': 'RU',
      'Sweden': 'SE', 'Switzerland': 'CH', 'United States': 'US'}
BBOX = {'GB': (49.8, 61, -8.7, 2), 'DE': (47.2, 55.1, 5.8, 15.1), 'IT': (36.5, 47.1, 6.6, 18.6), 'ES': (27.6, 43.9, -18.2, 4.4),
        'FR': (41.3, 51.2, -5.2, 9.6), 'NL': (50.7, 53.6, 3.3, 7.3), 'BE': (49.5, 51.6, 2.5, 6.5), 'PT': (32.6, 42.2, -31.3, -6.1),
        'TR': (35.8, 42.2, 25.6, 44.9), 'GR': (34.8, 41.8, 19.3, 29.7), 'AR': (-55.1, -21.7, -73.6, -53.6), 'AT': (46.3, 49.1, 9.5, 17.2),
        'BR': (-33.8, 5.3, -74, -34.7), 'CN': (18, 53.6, 73.5, 135.1), 'DK': (54.5, 57.8, 8, 15.2), 'FI': (59.7, 70.1, 20.5, 31.6),
        'IE': (51.4, 55.4, -10.5, -5.4), 'JP': (24, 45.6, 122.9, 145.9), 'MX': (14.5, 32.8, -118.4, -86.7), 'NO': (57.9, 71.2, 4.6, 31.1),
        'PL': (49, 54.9, 14.1, 24.2), 'RO': (43.6, 48.3, 20.2, 29.7), 'RU': (41.2, 70, 19.6, 180), 'SE': (55.3, 69.1, 11, 24.2),
        'CH': (45.8, 47.9, 5.9, 10.5), 'US': (24.5, 49.5, -125, -66.9)}
COLS = ['PSH', 'PSD', 'PSA', 'PSCH', 'PSCD', 'PSCA', 'B365H', 'B365D', 'B365A', 'B365CH', 'B365CD', 'B365CA', 'AvgH', 'AvgD', 'AvgA',
        'AvgCH', 'AvgCD', 'AvgCA', 'BbAvH', 'BbAvD', 'BbAvA', 'MaxCH', 'MaxCD', 'MaxCA',
        'B365>2.5', 'B365<2.5', 'P>2.5', 'P<2.5', 'Avg>2.5', 'Avg<2.5', 'BbAv>2.5', 'BbAv<2.5', 'B365C>2.5', 'B365C<2.5', 'PC>2.5', 'PC<2.5',
        'AvgC>2.5', 'AvgC<2.5', 'MaxC>2.5', 'MaxC<2.5', 'AHCh', 'PCAHH', 'PCAHA', 'B365CAHH', 'B365CAHA', 'AvgCAHH', 'AvgCAHA',
        'HTHG', 'HTAG', 'HS', 'AS', 'HST', 'AST', 'HC', 'AC']


def baja_fd():
    os.makedirs(f'{OUT}/fd', exist_ok=True)
    trozos = []
    for s in TEMPS:
        for d in DIVS:
            f = f'{OUT}/fd/{d}_{s}.csv'
            if not os.path.exists(f):
                b = get(f'https://www.football-data.co.uk/mmz4281/{s}/{d}.csv', binario=True, intentos=2)
                if not b: continue
                open(f, 'wb').write(b)
            try: x = pd.read_csv(f, encoding='latin-1', on_bad_lines='skip')
            except Exception: continue
            x = x.dropna(subset=['HomeTeam', 'AwayTeam', 'FTHG', 'FTAG'])
            x = x.rename(columns={'HomeTeam': 'local', 'AwayTeam': 'visit', 'FTHG': 'gl', 'FTAG': 'gv'})
            x['div'] = d; x['pais'] = PAIS_DIV.get(d[:2] if d[:2] in ('SC', 'EC', 'SP') else d[:1]); x['tipo'] = 'europa'
            trozos.append(x[[c for c in ['div', 'pais', 'tipo', 'Date', 'Time', 'local', 'visit', 'gl', 'gv'] + COLS if c in x.columns]])
    for l in NUEVAS:
        f = f'{OUT}/fd/{l}.csv'
        if not os.path.exists(f):
            b = get(f'https://www.football-data.co.uk/new/{l}.csv', binario=True, intentos=2)
            if not b: continue
            open(f, 'wb').write(b)
        x = pd.read_csv(f, encoding='latin-1', on_bad_lines='skip').dropna(subset=['Home', 'Away', 'HG', 'AG'])
        x = x.rename(columns={'Home': 'local', 'Away': 'visit', 'HG': 'gl', 'AG': 'gv'})
        x['div'] = l; x['pais'] = PAIS_NUEVA[l]; x['tipo'] = 'nueva'
        trozos.append(x[[c for c in ['div', 'pais', 'tipo', 'Date', 'Time', 'local', 'visit', 'gl', 'gv'] + COLS if c in x.columns]])
    F = pd.concat(trozos, ignore_index=True)
    F['fecha'] = pd.to_datetime(F.Date, dayfirst=True, errors='coerce')
    F = F.dropna(subset=['fecha']); F = F[F.fecha >= '2012-07-01'].copy()
    # hora de inicio: football-data da la hora del Reino Unido; sin hora (Europa antes de 2019-20) se supone 15:00 fin de semana, 19:45 entre semana
    hora = F.Time.where(F.Time.astype(str).str.match(r'^\d{1,2}:\d{2}$'), None) if 'Time' in F.columns else pd.Series(None, index=F.index)
    F['hora_ok'] = hora.notna()
    hora = hora.fillna(pd.Series(np.where(F.fecha.dt.dayofweek >= 5, '15:00', '19:45'), index=F.index))
    loc = pd.to_datetime(F.fecha.dt.strftime('%Y-%m-%d') + ' ' + hora.astype(str), errors='coerce')
    F['inicio_utc'] = loc.dt.tz_localize('Europe/London', ambiguous='NaT', nonexistent='shift_forward').dt.tz_convert('UTC').dt.tz_localize(None)
    print('football-data:', len(F), 'partidos;', F.groupby('tipo').size().to_dict(), flush=True)
    return F.dropna(subset=['inicio_utc']).reset_index(drop=True)


# ------------------------------------------------------------------ 2) sedes
def carga_py(nombre, ruta):
    sp = importlib.util.spec_from_file_location(nombre, ruta); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m


def sedes_conocidas():
    out = {}
    g = os.path.join(AQUI, '..', 'futbol_estructural', 'geo.py'); s = os.path.join(AQUI, '..', 'fisico_otros', 'sedes.py')
    if os.path.exists(g):
        m = carga_py('geo', g)
        for k, pais in (('X_Russia', 'Russia'), ('X_Brazil', 'Brazil'), ('X_USA', 'United States'), ('T1', 'Turkey')):
            for eq, v in m.EQUIPOS[k].items(): out[(pais, eq)] = (v[0], v[1], 'lista')
    if os.path.exists(s):
        m = carga_py('sedes', s)
        for k, pais in (('BRA', 'Brazil'), ('MEX', 'Mexico'), ('USA', 'United States'), ('ARG', 'Argentina')):
            for eq, v in m.SEDES[k].items(): out[(pais, eq)] = (v[0], v[1], 'lista')
    return out


EXP = {'man': 'manchester', "nott'm": 'nottingham', 'nottm': 'nottingham', 'ath': 'athletic', 'weds': 'wednesday', 'wolves': 'wolverhampton',
       'brom': 'bromwich', 'qpr': 'queens park rangers', 'mk': 'milton keynes', "m'gladbach": 'monchengladbach', 'mgladbach': 'monchengladbach',
       'ein': 'eintracht', 'sp': 'sporting', 'utd': 'united', 'sociedad': 'real sociedad', 'betis': 'real betis', 'vallecano': 'rayo vallecano',
       'inter': 'inter', 'psv': 'psv eindhoven', 'az': 'az alkmaar', 'nac': 'nac breda', 'st': 'st', 'fc': 'fc'}


def expande(eq):
    return ' '.join(EXP.get(w.lower(), w) for w in str(eq).replace('-', ' ').split())


def en_pais(lat, lon, cc):
    b = BBOX.get(cc)
    return b is None or (b[0] <= lat <= b[1] and b[2] <= lon <= b[3])


WK = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&maxlag=5&'


def wk(params):
    time.sleep(1.0)
    return get(WK + urllib.parse.urlencode(params), intentos=5, espera=5) or {}


def coords_titulos(titulos):
    out = {}
    for i in range(0, len(titulos), 40):
        lote = titulos[i:i + 40]
        d = wk({'action': 'query', 'prop': 'coordinates', 'redirects': 1, 'titles': '|'.join(lote)})
        q = d.get('query', {}); red = {r['from']: r['to'] for r in q.get('redirects', []) + q.get('normalized', [])}
        pc = {p['title']: p['coordinates'][0] for p in q.get('pages', []) if p.get('coordinates')}
        for t in lote:
            t2 = red.get(t, t); t2 = red.get(t2, t2)
            if t2 in pc: out[t] = (pc[t2]['lat'], pc[t2]['lon'])
    return out


def sedes(F):
    ruta = f'{OUT}/sedes.json'
    S = {tuple(k.split('||')): v for k, v in json.load(open(ruta)).items()} if os.path.exists(ruta) else {}
    S.update({k: v for k, v in sedes_conocidas().items() if k not in S})
    equipos = sorted(set(zip(F.pais, F.local)))
    falta = [e for e in equipos if e not in S]
    print('sedes: equipos', len(equipos), 'conocidos', len(equipos) - len(falta), 'a buscar', len(falta), flush=True)
    # a) búsqueda del artículo del club
    art = {}
    for pais, eq in falta:
        d = wk({'action': 'query', 'list': 'search', 'srlimit': 3, 'srsearch': f'{expande(eq)} football club {pais}'})
        art[(pais, eq)] = [r['title'] for r in d.get('query', {}).get('search', [])]
    # b) texto de la ficha (infobox) de los candidatos → «ground»
    titulos = sorted({t for v in art.values() for t in v})
    ficha = {}
    for i in range(0, len(titulos), 20):
        lote = titulos[i:i + 20]
        d = wk({'action': 'query', 'prop': 'revisions', 'rvprop': 'content', 'rvslots': 'main', 'redirects': 1, 'titles': '|'.join(lote)})
        q = d.get('query', {}); red = {r['from']: r['to'] for r in q.get('redirects', []) + q.get('normalized', [])}
        txt = {p['title']: p['revisions'][0]['slots']['main']['content'] for p in q.get('pages', []) if p.get('revisions')}
        for t in lote:
            c = txt.get(red.get(t, t), '')
            if 'nfobox football club' not in c and 'nfobox Football club' not in c: continue
            m = re.search(r'\|\s*(?:ground|stadium)\s*=\s*\[\[([^\]|#]+)', c)
            ficha[t] = m.group(1).strip() if m else None
    elegido = {}
    for k, v in art.items():
        for t in v:
            if t in ficha: elegido[k] = (t, ficha[t]); break
    coords = coords_titulos(sorted({g for t, g in elegido.values() if g} | {t for t, g in elegido.values()}))
    for (pais, eq) in falta:
        cc = CC[pais]; got = None
        if (pais, eq) in elegido:
            t, g = elegido[(pais, eq)]
            for cand, fuente in ((g, 'wiki-estadio'), (t, 'wiki-club')):
                if cand and cand in coords and en_pais(*coords[cand], cc): got = (*coords[cand], fuente); break
        if not got:
            for nombre in (expande(eq), str(eq).split()[0]):
                g = get('https://geocoding-api.open-meteo.com/v1/search?count=1&countryCode=' + cc + '&name=' + urllib.parse.quote(nombre))
                r = (g or {}).get('results')
                if r: got = (r[0]['latitude'], r[0]['longitude'], 'geocod'); break
        if got: S[(pais, eq)] = got
        else: print('  sin sede:', pais, eq)
    json.dump({'||'.join(k): v for k, v in S.items()}, open(ruta, 'w'), ensure_ascii=False, indent=0)
    print('sedes por fuente:', pd.Series([v[2] for v in S.values()]).value_counts().to_dict(), flush=True)
    return S


# ------------------------------------------------------------------ 3) tiempo horario
def dist(a, b, c, d):
    p = math.pi / 180
    return 12742 * math.asin(math.sqrt(0.5 - math.cos((c - a) * p) / 2 + math.cos(a * p) * math.cos(c * p) * (1 - math.cos((d - b) * p)) / 2))


def meteostat_estaciones():
    b = get('https://bulk.meteostat.net/v2/stations/lite.json.gz', binario=True)
    if not b: return []
    E = json.loads(gzip.decompress(b))
    out = []
    for e in E:
        h = (e.get('inventory') or {}).get('hourly') or {}
        if not h.get('start') or not h.get('end') or h['start'] > '2014-01-01' or h['end'] < '2025-01-01': continue
        loc = e.get('location') or {}
        if loc.get('latitude') is None: continue
        out.append((e['id'], loc['latitude'], loc['longitude']))
    print('meteostat: estaciones horarias útiles', len(out), flush=True)
    return out


def serie_meteostat(st):
    f = f'{OUT}/tiempo/ms_{st}.csv.gz'
    if not os.path.exists(f):
        b = get(f'https://bulk.meteostat.net/v2/hourly/{st}.csv.gz', binario=True, intentos=3)
        if not b: return None
        open(f, 'wb').write(b)
    x = pd.read_csv(f, header=None, names=['date', 'hour', 'temp', 'dwpt', 'rhum', 'prcp', 'snow', 'wdir', 'wspd', 'wpgt', 'pres', 'tsun', 'coco'])
    x = x[x.date >= '2012-06-01']
    x.index = pd.to_datetime(x.date) + pd.to_timedelta(x.hour, unit='h')
    return x[['temp', 'prcp', 'snow', 'wspd', 'wpgt', 'coco']]


def serie_power(lat, lon):
    k = (round(lat * 2) / 2, round(lon * 2) / 2)
    f = f'{OUT}/tiempo/pw_{k[0]}_{k[1]}.csv.gz'
    if not os.path.exists(f):
        trozos = []
        for y in range(2012, 2027):
            fin = f'{y}1231' if y < 2026 else (pd.Timestamp.today() - pd.Timedelta(days=10)).strftime('%Y%m%d')
            d = get('https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=T2M,WS10M,PRECTOTCORR&community=RE&time-standard=UTC'
                    f'&latitude={k[0]}&longitude={k[1]}&start={y}0101&end={fin}&format=JSON', intentos=3)
            try:
                P = d['properties']['parameter']
                trozos.append(pd.DataFrame({'temp': P['T2M'], 'wspd': P['WS10M'], 'prcp': P['PRECTOTCORR']}))
            except Exception: pass
        if not trozos: return None
        x = pd.concat(trozos); x.index.name = 't'; x.to_csv(f, compression='gzip')
    x = pd.read_csv(f, index_col=0)
    x.index = pd.to_datetime(x.index.astype(str), format='%Y%m%d%H')
    x = x.where(x > -998)
    x['wspd'] = x.wspd * 3.6
    for c in ('snow', 'wpgt', 'coco'): x[c] = np.nan
    return x[['temp', 'prcp', 'snow', 'wspd', 'wpgt', 'coco']]


def tiempo(F, S):
    os.makedirs(f'{OUT}/tiempo', exist_ok=True)
    est = meteostat_estaciones()
    EA = np.array([(e[1], e[2]) for e in est]) if est else np.zeros((0, 2))
    asign = {}
    for k, v in S.items():
        if est:
            dd = np.array([dist(v[0], v[1], a, b) for a, b in EA])
            orden = np.argsort(dd)[:3]
            asign[k] = [(est[i][0], float(dd[i])) for i in orden if dd[i] <= 60]
        else: asign[k] = []
    json.dump({'||'.join(k): v for k, v in asign.items()}, open(f'{OUT}/estaciones.json', 'w'), indent=0)
    F = F.copy(); F['clave'] = list(zip(F.pais, F.local))
    res = []
    cols = ['viento', 'viento_max', 'racha', 'lluvia', 'nieve', 'temp', 'nieve_coco', 'dist_est', 'fuente_t']
    grupos = F.groupby('clave')
    for i, (k, g) in enumerate(grupos):
        if k not in S: continue
        serie, fuente, dkm = None, None, None
        for st, d in asign.get(k, []):
            x = serie_meteostat(st)
            if x is not None and x.wspd.notna().mean() > 0.5: serie, fuente, dkm = x, 'meteostat', d; break
        if serie is None:
            serie = serie_power(S[k][0], S[k][1]); fuente, dkm = 'power', 0
        if serie is None: continue
        serie = serie[~serie.index.duplicated()].sort_index()
        for idx, t0 in zip(g.index, g.inicio_utc):
            t = pd.Timestamp(t0).floor('h')
            w = serie.loc[t:t + pd.Timedelta(hours=2)]
            if len(w) == 0 or w.wspd.isna().all(): continue
            pre = serie.loc[t - pd.Timedelta(hours=2):t + pd.Timedelta(hours=2)]
            coco = pre.coco.dropna()
            res.append((idx, w.wspd.mean(), w.wspd.max(), w.wpgt.max(), pre.prcp.sum(min_count=1), pre.snow.max(), w.temp.mean(),
                        bool(coco.isin([12, 13, 14, 15, 16, 21, 22]).any()) if len(coco) else None, dkm, fuente))
        if i % 50 == 0: print(f'tiempo: {i}/{len(grupos)} sedes, {len(res)} partidos', flush=True)
    T = pd.DataFrame(res, columns=['idx'] + cols).set_index('idx')
    return F.drop(columns=['clave']).join(T, how='inner')


if __name__ == '__main__':
    F = baja_fd()
    S = sedes(F)
    FT = tiempo(F, S)
    FT['lat'] = [S.get((p, l), (None, None))[0] for p, l in zip(FT.pais, FT.local)]
    FT['lon'] = [S.get((p, l), (None, None))[1] for p, l in zip(FT.pais, FT.local)]
    FT.drop(columns=['Date'], errors='ignore').to_csv(f'{OUT}/futbol_tiempo.csv.gz', index=False, compression='gzip')
    print('partidos con tiempo:', len(FT), FT.groupby('tipo').size().to_dict(), '· fuente', FT.fuente_t.value_counts().to_dict(), flush=True)
