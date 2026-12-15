"""Descarga AFL (Squiggle: resultados + línea implícita del mercado «Punters»), NRL y Super Rugby (ESPN, biblioteca-viva)
y el tiempo de Open-Meteo (archivo ERA5 y previsiones archivadas desde 2022) en la sede a la hora del partido.

Uso: python3 -I descarga.py <dir_espn_historico> <salida>
Salida: partidos.csv.gz (uno por partido, con tiempo real y previsto), sedes.csv, log.
"""
import sys, os, json, gzip, glob, time, urllib.request, urllib.parse, math, csv, collections, datetime as dt

HIST, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'betpro-research (investigacion sin animo de lucro)'}


def get(u, t=120, intentos=6):
    for k in range(intentos):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t)
            return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 429:
                print('429, espero', 60 * (k + 1), flush=True); time.sleep(60 * (k + 1)); continue
            print('ERR', e.code, u[:160], flush=True)
            if e.code in (400, 404): return None
            time.sleep(10)
        except Exception as e:
            print('ERR', e, u[:160], flush=True); time.sleep(10)
    return None


# ---------------------------------------------------------------- sedes (lat, lon, techo)
S = {}
def sede(nombres, lat, lon, techo=0):
    for n in nombres.split('|'): S[n.strip().lower()] = (lat, lon, techo)
sede('M.C.G.|MCG|Melbourne Cricket Ground', -37.8200, 144.9834)
sede('Docklands|Marvel Stadium|Etihad Stadium|Telstra Dome', -37.8165, 144.9475, 1)
sede('Adelaide Oval', -34.9156, 138.5961)
sede('Football Park|AAMI Stadium', -34.8800, 138.4950)
sede('Perth Stadium|Optus Stadium', -31.9512, 115.8890)
sede('Subiaco|Domain Stadium|Patersons Stadium', -31.9443, 115.8301)
sede('Gabba|The Gabba|Brisbane Cricket Ground', -27.4858, 153.0381)
sede('S.C.G.|SCG|Sydney Cricket Ground', -33.8917, 151.2247)
sede('Sydney Showground|ENGIE Stadium|Giants Stadium|Spotless Stadium|GIANTS Stadium', -33.8474, 151.0675)
sede('Stadium Australia|Accor Stadium|ANZ Stadium', -33.8471, 151.0634)
sede('Kardinia Park|GMHBA Stadium|Simonds Stadium', -38.1580, 144.3546)
sede('Carrara|Metricon Stadium|Heritage Bank Stadium|People First Stadium', -28.0063, 153.3667)
sede('Bellerive Oval|Blundstone Arena|Ninja Stadium', -42.8775, 147.3735)
sede('York Park|UTAS Stadium|University of Tasmania Stadium|Aurora Stadium', -41.4258, 147.1389)
sede('Manuka Oval|UNSW Canberra Oval|Corroboree Group Oval Manuka', -35.3181, 149.1347)
sede('Marrara Oval|TIO Stadium', -12.3990, 130.8870)
sede('Traeger Park|TIO Traeger Park', -23.7080, 133.8720)
sede("Cazaly's Stadium|Cazalys Stadium", -16.9356, 145.7494)
sede('Eureka Stadium|Mars Stadium', -37.5389, 143.8481)
sede('Norwood Oval', -34.9214, 138.6311)
sede('Riverway Stadium', -19.3184, 146.7314)
sede('Jiangwan Stadium|Adelaide Arena at Jiangwan Stadium', 31.3048, 121.5140)
sede('Wellington|Westpac Stadium|Sky Stadium|Hnry Stadium', -41.2730, 174.7859)
sede('Barossa Park|Adelaide Hills', -34.5333, 138.9500)
sede('Hands Oval', -33.3290, 115.6380)
sede('Blacktown|Blacktown International Sportspark', -33.7670, 150.8600)
sede('Summit Sports Park', -34.9840, 138.8000)
# NRL / Super Rugby
sede('4 Pines Park|Brookvale Oval|Lottoland', -33.7680, 151.2680)
sede('AAMI Park|Melbourne Rectangular Stadium', -37.8250, 144.9837)
sede('Allianz Stadium|Sydney Football Stadium', -33.8892, 151.2247)
sede('BlueBet Stadium|Penrith Stadium|Panthers Stadium|Pepper Stadium|Sportingbet Stadium', -33.7563, 150.6837)
sede('Cbus Super Stadium|Robina Stadium', -28.0767, 153.3810)
sede('CommBank Stadium|Bankwest Stadium|Western Sydney Stadium|Parramatta Stadium', -33.8080, 151.0036)
sede('GIO Stadium|Canberra Stadium', -35.2500, 149.1020)
sede('Go Media Stadium|Mt Smart Stadium|Mount Smart Stadium', -36.9184, 174.8131)
sede('Jubilee Stadium|Netstrata Jubilee Stadium|Jubilee Oval', -33.9640, 151.1346)
sede('McDonald Jones Stadium|Hunter Stadium|Newcastle International Sports Centre', -32.9187, 151.7265)
sede('Ocean Protect Stadium|PointsBet Stadium|Shark Park|Southern Cross Group Stadium|Remondis Stadium', -34.0469, 151.1324)
sede('Queensland Country Bank Stadium|North Queensland Stadium', -19.2617, 146.8163)
sede('1300SMILES Stadium|Willows Sports Complex', -19.2690, 146.7816)
sede('Scully Park', -31.0950, 150.9300)
sede('Suncorp Stadium|Lang Park', -27.4648, 153.0095)
sede('Leichhardt Oval', -33.8730, 151.1530)
sede('Campbelltown Stadium|Campbelltown Sports Stadium', -34.0620, 150.8180)
sede('WIN Stadium', -34.4290, 150.9010)
sede('Kayo Stadium|Moreton Daily Stadium|Dolphin Stadium|Moreton Daily Stadium', -27.2390, 153.1030)
sede('Belmore Sports Ground', -33.9180, 151.0920)
sede('Industree Group Stadium|Central Coast Stadium|polytec Stadium|Polytec Stadium', -33.4280, 151.3400)
sede('Sunshine Coast Stadium', -26.7370, 153.1180)
sede('C.ex Coffs International Stadium', -30.3070, 153.1120)
sede('HBF Park|nib Stadium|Perth Oval', -31.9456, 115.8706)
sede('Eden Park', -36.8750, 174.7447)
sede('FMG Stadium Waikato|Waikato Stadium', -37.7820, 175.2690)
sede('McLean Park', -39.5020, 176.9120)
sede('Apollo Projects Stadium|Orangetheory Stadium|AMI Stadium|Rugby League Park', -43.5410, 172.5850)
sede('Forsyth Barr Stadium', -45.8693, 170.5240, 1)
sede('HFC Bank Stadium|ANZ Stadium Suva|National Stadium Suva', -18.1490, 178.4410)
sede('Churchill Park', -17.6200, 177.4500)
sede('Teufaiva Stadium', -21.1430, -175.2050)
sede('Emirates Airline Park|Ellis Park|Ellis Park Stadium', -26.1975, 28.0606)
sede('Loftus Versfeld', -25.7533, 28.2228)
sede('DHL Newlands|Newlands', -33.9706, 18.4686)
sede('Kings Park|Jonsson Kings Park|Growthpoint Kings Park', -29.8290, 31.0300)
sede('Free State Stadium|Toyota Stadium', -29.1170, 26.2085)
sede('Nelson Mandela Bay Stadium', -33.9378, 25.5990)
sede('Jose Amalfitani|Estadio Jose Amalfitani|Estadio José Amalfitani', -34.6355, -58.5206)
sede('Prince Chichibu Memorial Stadium|Chichibunomiya Rugby Stadium', 35.6700, 139.7170)
sede('National Stadium|Singapore National Stadium', 1.3040, 103.8750)
sede('Yarrow Stadium', -39.0680, 174.0870)
sede('Trafalgar Park', -41.2840, 173.2670)
sede('Rugby Park', -46.4130, 168.3650)
sede('Semenoff Stadium|Northland Events Centre', -35.7330, 174.3200)
sede('Apia Park', -13.8370, -171.7600)
sede('Bay Oval|Blake Park', -37.6400, 176.1800)
sede('Mackay Stadium|BB Print Stadium', -21.1450, 149.1610)
sede('Carrington Park', -33.4100, 149.5800)
sede('McDonalds Park', -32.2440, 148.6060)
sede('Glen Willow', -32.5900, 149.5900)
sede('Kogarah Oval', -33.9640, 151.1346)
sede('Allianz Stadium Sydney', -33.8892, 151.2247)


def coords(nombre):
    k = (nombre or '').strip().lower()
    if k in S: return S[k]
    for kk, v in S.items():
        if kk and (kk in k or k in kk) and len(kk) > 4: return v
    return None


# ---------------------------------------------------------------- partidos
filas = []
# AFL (Squiggle)
tips = {}
for y in range(2012, 2027):
    j = get(f'https://api.squiggle.com.au/?q=games;year={y}') or {}
    for g in j.get('games', []):
        if not g.get('complete') == 100 or g.get('hscore') is None: continue
        ko = dt.datetime.fromtimestamp(int(g['unixtime']), dt.timezone.utc) if g.get('unixtime') else None
        if ko is None: continue
        filas.append(dict(liga='afl', id=f"afl:{g['id']}", ko=ko.strftime('%Y-%m-%dT%H:%MZ'), anio=y, ronda=g.get('round'),
                          final=g.get('is_final', 0), local=g['hteam'], visit=g['ateam'], gl=g['hscore'], gv=g['ascore'], sede=g['venue']))
    for src in (5, 8):  # 5 = Punters (mercado de apuestas), 8 = Aggregate (modelos)
        t = get(f'https://api.squiggle.com.au/?q=tips;year={y};source={src}') or {}
        for x in t.get('tips', []):
            tips[(src, x['gameid'])] = (x.get('hmargin'), x.get('hconfidence'), x.get('updated'))
    print('squiggle', y, len(filas), len(tips), flush=True); time.sleep(1)
for f in filas:
    gid = int(f['id'].split(':')[1])
    for src, nom in ((5, 'mkt'), (8, 'agg')):
        v = tips.get((src, gid))
        f[f'{nom}_hmargen'] = v[0] if v else ''
        f[f'{nom}_hprob'] = v[1] if v else ''
        f[f'{nom}_act'] = v[2] if v else ''
# NRL y Super Rugby (ESPN)
for lg in ('nrl', 'super_rugby'):
    for p in sorted(glob.glob(f'{HIST}/hist_espn_{lg}/*.jsonl.gz')):
        for l in gzip.open(p, 'rt'):
            g = json.loads(l)
            if not g.get('terminado') or g.get('gl') is None: continue
            filas.append(dict(liga=lg, id=g['id'], ko=g['fecha'], anio=int(g['fecha'][:4]), ronda='', final='', local=g['local'],
                              visit=g['visitante'], gl=g['gl'], gv=g['gv'], sede=g.get('sede') or ''))
print('partidos', collections.Counter(f['liga'] for f in filas), flush=True)

# sedes sin coordenadas: geocodificación de Open-Meteo como último recurso (se registra para revisión)
faltan = collections.Counter(f['sede'] for f in filas if coords(f['sede']) is None)
geo = {}
for n, c in faltan.most_common():
    j = get('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + urllib.parse.quote(n))
    r = (j or {}).get('results') or []
    if r and r[0].get('country_code') in ('AU', 'NZ', 'FJ', 'ZA', 'TO', 'WS', 'AR', 'JP', 'SG', 'CN'):
        geo[n] = (r[0]['latitude'], r[0]['longitude'], 0)
    print('sede sin tabla:', n, c, '->', geo.get(n), (r[0].get('name'), r[0].get('country_code')) if r else None, flush=True)
    time.sleep(0.3)
for f in filas:
    c = coords(f['sede']) or geo.get(f['sede'])
    f['lat'], f['lon'], f['techo'] = (c if c else ('', '', ''))
    f['coord_origen'] = 'tabla' if coords(f['sede']) else ('geo' if c else '')

# ---------------------------------------------------------------- tiempo (Open-Meteo), por sede y año
VARS = 'wind_speed_10m,wind_gusts_10m,precipitation,temperature_2m'
peso_min = collections.deque()  # (t, peso)
def pausa(peso):
    # límites gratuitos: 600/min, 5.000/h -> me quedo en ~400/min y ~4.000/h
    while True:
        ahora = time.time()
        while peso_min and ahora - peso_min[0][0] > 3600: peso_min.popleft()
        h = sum(p for t, p in peso_min); m = sum(p for t, p in peso_min if ahora - t < 60)
        if h + peso < 4000 and m + peso < 400: break
        time.sleep(15)
    peso_min.append((time.time(), peso))

tiempo = {}  # (lat,lon,fuente) -> {hora_utc: (v, racha, lluvia, temp)}
grupos = collections.defaultdict(list)
for f in filas:
    if f['lat'] == '': continue
    grupos[(f['lat'], f['lon'], f['anio'])].append(f['ko'][:10])
for fuente, base, desde in (('real', 'https://archive-api.open-meteo.com/v1/archive', 2000),
                            ('prev', 'https://historical-forecast-api.open-meteo.com/v1/forecast', 2022)):
    for (lat, lon, y), dias in sorted(grupos.items()):
        if y < desde: continue
        d0, d1 = min(dias), max(dias)
        d1 = (dt.date.fromisoformat(d1) + dt.timedelta(days=1)).isoformat()
        if fuente == 'real' and d1 > (dt.date.today() - dt.timedelta(days=6)).isoformat():
            d1 = (dt.date.today() - dt.timedelta(days=6)).isoformat()
        if d0 > d1: continue
        ndias = (dt.date.fromisoformat(d1) - dt.date.fromisoformat(d0)).days + 1
        pausa(max(1, math.ceil(ndias / 14)))
        u = (f'{base}?latitude={lat}&longitude={lon}&start_date={d0}&end_date={d1}&hourly={VARS}'
             f'&wind_speed_unit=mph&timezone=GMT')
        j = get(u)
        if not j or 'hourly' not in j: continue
        h = j['hourly']
        dd = tiempo.setdefault((lat, lon, fuente), {})
        for i, t in enumerate(h['time']):
            dd[t[:13]] = (h['wind_speed_10m'][i], h['wind_gusts_10m'][i], h['precipitation'][i], h['temperature_2m'][i])
    print('tiempo', fuente, 'sedes-años', len(grupos), flush=True)


def resumen(f, fuente):
    dd = tiempo.get((f['lat'], f['lon'], fuente))
    if not dd: return None
    ko = dt.datetime.strptime(f['ko'], '%Y-%m-%dT%H:%MZ')
    hs = [dd.get((ko + dt.timedelta(hours=k)).strftime('%Y-%m-%dT%H')) for k in range(0, 3)]
    hs = [x for x in hs if x and x[0] is not None]
    if not hs: return None
    v = sum(x[0] for x in hs) / len(hs); r = max((x[1] or 0) for x in hs)
    ll = sum((x[2] or 0) for x in hs); te = sum(x[3] for x in hs) / len(hs)
    # lluvia de las 3 h previas (campo mojado)
    pre = [dd.get((ko - dt.timedelta(hours=k)).strftime('%Y-%m-%dT%H')) for k in range(1, 4)]
    llp = sum((x[2] or 0) for x in pre if x)
    return round(v, 2), round(r, 2), round(ll, 2), round(te, 2), round(llp, 2)

for f in filas:
    for fuente in ('real', 'prev'):
        r = resumen(f, fuente) if f['lat'] != '' else None
        for k, val in zip(('viento', 'racha', 'lluvia', 'temp', 'lluvia_previa'), r or ('',) * 5):
            f[f'{k}_{fuente}'] = val

cols = list(filas[0].keys())
with gzip.open(f'{OUT}/partidos.csv.gz', 'wt', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=cols, extrasaction='ignore'); w.writeheader(); w.writerows(filas)
with open(f'{OUT}/sedes.csv', 'w') as fh:
    cs = collections.Counter((f['liga'], f['sede'], f['coord_origen']) for f in filas)
    fh.write('liga,sede,origen,n\n' + ''.join(f'{a},"{b}",{c},{n}\n' for (a, b, c), n in sorted(cs.items())))
print('hecho', len(filas), 'con tiempo real', sum(1 for f in filas if f['viento_real'] != ''),
      'con previsto', sum(1 for f in filas if f['viento_prev'] != ''), flush=True)
