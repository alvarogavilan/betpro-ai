"""Descarga CFL (ESPN football/cfl), rugby union (Premiership, Top 14, URC, Seis Naciones, Champions Cup) y rugby league
(la liga que indique el sondeo) desde la API pública de ESPN: resultado, sede y cualquier cuota que ESPN publique
(scoreboard y summary/pickcenter: total «overUnder», hándicap, proveedor). Tiempo de Open-Meteo (archivo ERA5 y
previsiones archivadas desde 2022) en la sede, hora de inicio y dos siguientes.

Uso: python3 -I descarga.py <dir_datos> [ligas separadas por coma]
Salida: <dir_datos>/partidos.csv.gz, sedes.csv
"""
import sys, os, json, gzip, time, urllib.request, urllib.parse, math, csv, collections, datetime as dt

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'research-client'}
LIGAS = {  # liga: (deporte ESPN, código, año inicio, país por defecto para geocodificar)
    'cfl': ('football', 'cfl', 2008, 'CA'),
    'premiership': ('rugby', '267979', 2010, 'GB'),
    'top14': ('rugby', '270559', 2010, 'FR'),
    'urc': ('rugby', '270557', 2010, ''),
    'seis_naciones': ('rugby', '180659', 2010, ''),
    'champions_cup': ('rugby', '271937', 2010, ''),
    'super_league': ('rugby-league', '2', 2010, 'GB'),
}
SOLO = [x for x in (sys.argv[2] if len(sys.argv) > 2 else '').split(',') if x]
if SOLO: LIGAS = {k: v for k, v in LIGAS.items() if k in SOLO}


def get(u, t=60, intentos=5):
    for k in range(intentos):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t)
            return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(60 * (k + 1)); continue
            if e.code in (400, 404): return None
            time.sleep(5)
        except Exception as e:
            time.sleep(5)
    print('ERR', u[:150], flush=True)
    return None


# ---------------------------------------------------------------- sedes conocidas (lat, lon, techo)
S = {}
def sede(nombres, lat, lon, techo=0):
    for n in nombres.split('|'): S[n.strip().lower()] = (lat, lon, techo)
# CFL
sede('Mosaic Stadium|Mosaic Stadium at Taylor Field|Taylor Field|New Mosaic Stadium', 50.4508, -104.6339)
sede('IG Field|Investors Group Field|Princess Auto Stadium|Canad Inns Stadium|Winnipeg Stadium', 49.8078, -97.1433)
sede('Tim Hortons Field|Ivor Wynne Stadium', 43.2524, -79.8300)
sede('BMO Field', 43.6332, -79.4186)
sede('Rogers Centre|SkyDome', 43.6414, -79.3894, 1)
sede('BC Place|BC Place Stadium', 49.2768, -123.1120, 1)
sede('Empire Field', 49.2826, -123.0430)
sede('Commonwealth Stadium|Brick Field at Commonwealth Stadium', 53.5596, -113.4760)
sede('McMahon Stadium', 51.0703, -114.1213)
sede('TD Place Stadium|TD Place|Frank Clair Stadium|Lansdowne Park', 45.3983, -75.6838)
sede('Percival Molson Memorial Stadium|Percival Molson Stadium|Molson Stadium', 45.5100, -73.5810)
sede('Olympic Stadium|Stade Olympique', 45.5580, -73.5515, 1)
sede('Raymond Chabot Grant Thornton Park', 45.4440, -75.6380)
sede('Saint Mary\'s Huskies Stadium|Huskies Stadium', 44.6310, -63.5850)
sede('Raymond Field', 45.0900, -64.3650)
sede('Croix-Bleue Medavie Stadium|Moncton Stadium|Stade Croix-Bleue Medavie', 46.1060, -64.7870)
# rugby: estadios con techo (control)
sede('Principality Stadium|Millennium Stadium', 51.4782, -3.1826, 1)
sede('Paris La Defense Arena|Paris La Défense Arena|U Arena', 48.8957, 2.2296, 1)
sede('Forsyth Barr Stadium', -45.8693, 170.5240, 1)
# rugby: estadios grandes (el resto se geocodifica por ciudad)
sede('Twickenham|Twickenham Stadium|Allianz Stadium, Twickenham|Allianz Stadium Twickenham', 51.4560, -0.3415)
sede('Stade de France', 48.9245, 2.3602)
sede('Aviva Stadium|Lansdowne Road', 53.3352, -6.2285)
sede('Murrayfield|Scottish Gas Murrayfield|BT Murrayfield|Murrayfield Stadium', 55.9422, -3.2409)
sede('Stadio Olimpico', 41.9341, 12.4547)
sede('Thomond Park', 52.6743, -8.6430)
sede('RDS Arena|RDS', 53.3260, -6.2290)
sede('Kingspan Stadium|Ravenhill', 54.5770, -5.9150)
sede('Sportsground|Dexcom Stadium|The Sportsground', 53.2770, -9.0480)
sede('Scotstoun|Scotstoun Stadium', 55.8810, -4.3400)
sede('Stade Ernest-Wallon|Stade Ernest Wallon', 43.6216, 1.4152)
sede('Welford Road|Mattioli Woods Welford Road', 52.6243, -1.1330)
sede('Recreation Ground|The Recreation Ground', 51.3826, -2.3557)
sede('Kingsholm|Kingsholm Stadium', 51.8714, -2.2427)
sede('Sandy Park', 50.7094, -3.4669)
sede('cinch Stadium at Franklin\'s Gardens|Franklin\'s Gardens|Cinch Stadium at Franklin\'s Gardens', 52.2400, -0.9180)
sede('AJ Bell Stadium|Salford Community Stadium', 53.4747, -2.3770)
sede('StoneX Stadium|Allianz Park', 51.6040, -0.2290)
sede('Twickenham Stoop|The Stoop', 51.4530, -0.3430)
sede('Gtech Community Stadium|Brentford Community Stadium', 51.4908, -0.2886)
sede('Ashton Gate|Ashton Gate Stadium', 51.4400, -2.6202)
sede('Mattioli Woods Welford Road Stadium', 52.6243, -1.1330)
sede('Headingley|Headingley Stadium|AMT Headingley', 53.8178, -1.5820)
sede('DW Stadium|Brick Community Stadium|Robin Park', 53.5478, -2.6544)
sede('Totally Wicked Stadium|Langtree Park|Totally Wicked Stadium St Helens', 53.4389, -2.7240)
sede('Halliwell Jones Stadium', 53.3940, -2.5940)
sede('MKM Stadium|KCOM Stadium|MKM Stadium Hull', 53.7462, -0.3678)
sede('Sewell Group Craven Park|Craven Park', 53.7440, -0.2830)
sede('Mend-A-Hose Jungle|The Jungle|Wheldon Road', 53.7230, -1.3530)
sede('John Smith\'s Stadium|Kirklees Stadium|Accu Stadium', 53.6542, -1.7682)
sede('Stade Gilbert Brutus', 42.7100, 2.8970)
sede('Lezignan|Stade du Moulin', 43.2000, 2.7600)


def coords(n):
    k = (n or '').strip().lower()
    if k in S: return S[k]
    for kk, v in S.items():
        if len(kk) > 5 and (kk in k or (len(k) > 5 and k in kk)): return v
    return None


def cuotas_de(odds):
    """Devuelve (total, hándicap_local, proveedor, total_apertura, cuota_over, cuota_under) de la lista de odds de ESPN."""
    if not odds: return None
    o = odds[0] if isinstance(odds, list) else odds
    tot = o.get('overUnder'); sp = o.get('spread'); prov = (o.get('provider') or {}).get('name', '')
    ap = None; co = cu = None
    try:
        ap = ((o.get('open') or {}).get('total') or {}).get('alternateDisplayValue') or ((o.get('open') or {}).get('total') or {}).get('value')
    except Exception: pass
    try:
        co = (o.get('overOdds')); cu = (o.get('underOdds'))
        tt = o.get('total') or {}
        co = co or ((tt.get('over') or {}).get('close') or {}).get('odds')
        cu = cu or ((tt.get('under') or {}).get('close') or {}).get('odds')
    except Exception: pass
    return tot, sp, prov, ap, co, cu


filas = []
for lg, (dep, cod, y0, pais) in LIGAS.items():
    vistos = set(); con_odds = 0
    for y in range(y0, dt.date.today().year + 1):
        for m in range(1, 13):
            d0 = dt.date(y, m, 1)
            if d0 > dt.date.today(): break
            d1 = (d0 + dt.timedelta(days=32)).replace(day=1) - dt.timedelta(days=1)
            j = get(f'https://site.api.espn.com/apis/site/v2/sports/{dep}/{cod}/scoreboard?dates={d0:%Y%m%d}-{d1:%Y%m%d}&limit=1000')
            for e in (j or {}).get('events', []):
                if e['id'] in vistos: continue
                vistos.add(e['id'])
                c = e['competitions'][0]
                st = ((c.get('status') or e.get('status') or {}).get('type') or {})
                if not st.get('completed'): continue
                cs = c.get('competitors', [])
                h = next((x for x in cs if x.get('homeAway') == 'home'), None); a = next((x for x in cs if x.get('homeAway') == 'away'), None)
                if not h or not a: continue
                try: gl, gv = float(h.get('score')), float(a.get('score'))
                except Exception: continue
                v = c.get('venue') or {}; ad = v.get('address') or {}
                od = cuotas_de(c.get('odds'))
                f = dict(liga=lg, id=e['id'], ko=e['date'][:16].replace('T', 'T') + ('Z' if not e['date'][:16].endswith('Z') else ''),
                         anio=y, local=(h.get('team') or {}).get('displayName', ''), visit=(a.get('team') or {}).get('displayName', ''),
                         gl=gl, gv=gv, sede=v.get('fullName', ''), ciudad=ad.get('city', ''), pais_sede=ad.get('country', ''),
                         indoor=v.get('indoor', ''), neutral=c.get('neutralSite', ''), temporada=(e.get('season') or {}).get('type', ''),
                         total_linea='', hcp_local='', proveedor='', total_apertura='', cuota_over='', cuota_under='', odds_origen='')
                if od and od[0] not in (None, ''):
                    f.update(total_linea=od[0], hcp_local=od[1] if od[1] is not None else '', proveedor=od[2], total_apertura=od[3] or '',
                             cuota_over=od[4] or '', cuota_under=od[5] or '', odds_origen='scoreboard')
                filas.append(f)
            time.sleep(0.15)
        print(lg, y, 'partidos', len(vistos), flush=True)
    # summary/pickcenter: solo si el scoreboard no trae cuotas (prueba en una muestra; si la muestra trae, recorre todos)
    mias = [f for f in filas if f['liga'] == lg]
    muestra = [f for f in mias if not f['total_linea']][-40:]
    hay = 0
    for f in muestra:
        sm = get(f'https://site.api.espn.com/apis/site/v2/sports/{dep}/{cod}/summary?event={f["id"]}') or {}
        if sm.get('pickcenter') or sm.get('odds'): hay += 1
        time.sleep(0.15)
    print(lg, 'summary con cuotas en la muestra reciente:', hay, 'de', len(muestra), flush=True)
    if hay:
        for i, f in enumerate(mias):
            if f['total_linea']: continue
            sm = get(f'https://site.api.espn.com/apis/site/v2/sports/{dep}/{cod}/summary?event={f["id"]}') or {}
            od = cuotas_de(sm.get('pickcenter') or sm.get('odds'))
            if od and od[0] not in (None, ''):
                f.update(total_linea=od[0], hcp_local=od[1] if od[1] is not None else '', proveedor=od[2], total_apertura=od[3] or '',
                         cuota_over=od[4] or '', cuota_under=od[5] or '', odds_origen='pickcenter')
            if i % 200 == 0: print(lg, 'summary', i, len(mias), flush=True)
            time.sleep(0.12)
    print(lg, 'TOTAL partidos', len(mias), 'con línea de total', sum(1 for f in mias if f['total_linea'] != ''), flush=True)

print('partidos', collections.Counter(f['liga'] for f in filas), flush=True)

# ---------------------------------------------------------------- coordenadas: tabla, si no geocodificación por ciudad
geo = {}
faltan = collections.Counter((f['ciudad'], f['pais_sede'], LIGAS[f['liga']][3]) for f in filas if coords(f['sede']) is None)
CC = {'England': 'GB', 'Scotland': 'GB', 'Wales': 'GB', 'Northern Ireland': 'GB', 'United Kingdom': 'GB', 'Ireland': 'IE', 'France': 'FR',
      'Italy': 'IT', 'South Africa': 'ZA', 'Canada': 'CA', 'USA': 'US', 'United States': 'US', 'Georgia': 'GE', 'Spain': 'ES'}
for (ciudad, pais, pdef), n in faltan.most_common():
    if not ciudad: continue
    cc = CC.get(pais, pdef)
    j = get('https://geocoding-api.open-meteo.com/v1/search?count=5&name=' + urllib.parse.quote(ciudad)) or {}
    r = [x for x in (j.get('results') or []) if not cc or x.get('country_code') == cc]
    if r: geo[(ciudad, pais)] = (r[0]['latitude'], r[0]['longitude'], 0)
    print('geo', ciudad, pais, n, '->', geo.get((ciudad, pais)), flush=True)
    time.sleep(0.25)
for f in filas:
    c = coords(f['sede'])
    if c: f['coord_origen'] = 'tabla'
    else:
        c = geo.get((f['ciudad'], f['pais_sede'])); f['coord_origen'] = 'ciudad' if c else ''
    if c and f['indoor'] is True: c = (c[0], c[1], 1)
    f['lat'], f['lon'], f['techo'] = c if c else ('', '', '')

# ---------------------------------------------------------------- tiempo (Open-Meteo)
VARS = 'wind_speed_10m,wind_gusts_10m,precipitation,temperature_2m'
peso_min = collections.deque()
def pausa(peso):
    while True:
        ahora = time.time()
        while peso_min and ahora - peso_min[0][0] > 3600: peso_min.popleft()
        h = sum(p for t, p in peso_min); m = sum(p for t, p in peso_min if ahora - t < 60)
        if h + peso < 4000 and m + peso < 400: break
        time.sleep(15)
    peso_min.append((time.time(), peso))

tiempo = {}
grupos = collections.defaultdict(list)
for f in filas:
    if f['lat'] == '': continue
    grupos[(round(f['lat'], 2), round(f['lon'], 2), f['ko'][:4])].append(f['ko'][:10])
for fuente, base, desde in (('real', 'https://archive-api.open-meteo.com/v1/archive', '2000'),
                            ('prev', 'https://historical-forecast-api.open-meteo.com/v1/forecast', '2022')):
    for (lat, lon, y), dias in sorted(grupos.items()):
        if y < desde: continue
        d0, d1 = min(dias), max(dias)
        d1 = (dt.date.fromisoformat(d1) + dt.timedelta(days=1)).isoformat()
        lim = (dt.date.today() - dt.timedelta(days=6 if fuente == 'real' else 1)).isoformat()
        d1 = min(d1, lim)
        if d0 > d1: continue
        ndias = (dt.date.fromisoformat(d1) - dt.date.fromisoformat(d0)).days + 1
        pausa(max(1, math.ceil(ndias / 14)))
        j = get(f'{base}?latitude={lat}&longitude={lon}&start_date={d0}&end_date={d1}&hourly={VARS}&wind_speed_unit=mph&timezone=GMT')
        if not j or 'hourly' not in j: continue
        hh = j['hourly']; dd = tiempo.setdefault((lat, lon, fuente), {})
        for i, t in enumerate(hh['time']):
            dd[t[:13]] = (hh['wind_speed_10m'][i], hh['wind_gusts_10m'][i], hh['precipitation'][i], hh['temperature_2m'][i])
    print('tiempo', fuente, 'sedes-años', len(grupos), flush=True)


def resumen(f, fuente):
    dd = tiempo.get((round(f['lat'], 2), round(f['lon'], 2), fuente))
    if not dd: return None
    ko = dt.datetime.strptime(f['ko'][:16], '%Y-%m-%dT%H:%M')
    hs = [dd.get((ko + dt.timedelta(hours=k)).strftime('%Y-%m-%dT%H')) for k in range(0, 3)]
    hs = [x for x in hs if x and x[0] is not None]
    if not hs: return None
    v = sum(x[0] for x in hs) / len(hs); r = max((x[1] or 0) for x in hs)
    ll = sum((x[2] or 0) for x in hs); te = sum(x[3] for x in hs) / len(hs)
    pre = [dd.get((ko - dt.timedelta(hours=k)).strftime('%Y-%m-%dT%H')) for k in range(1, 4)]
    llp = sum((x[2] or 0) for x in pre if x)
    return round(v, 2), round(r, 2), round(ll, 2), round(te, 2), round(llp, 2)

for f in filas:
    for fuente in ('real', 'prev'):
        r = resumen(f, fuente) if f['lat'] != '' else None
        for k, val in zip(('viento', 'racha', 'lluvia', 'temp', 'lluvia_previa'), r or ('',) * 5):
            f[f'{k}_{fuente}'] = val

cols = list(filas[0].keys())
nombre = 'partidos.csv.gz' if not SOLO else f'partidos_{"_".join(SOLO)}.csv.gz'
with gzip.open(f'{OUT}/{nombre}', 'wt', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=cols, extrasaction='ignore'); w.writeheader(); w.writerows(filas)
with open(f'{OUT}/sedes.csv', 'w') as fh:
    cs = collections.Counter((f['liga'], f['sede'], f['ciudad'], f['coord_origen'], f['techo']) for f in filas)
    fh.write('liga,sede,ciudad,origen,techo,n\n' + ''.join(f'{a},"{b}","{c}",{d},{e},{n}\n' for (a, b, c, d, e), n in sorted(cs.items())))
print('hecho', len(filas), 'con tiempo real', sum(1 for f in filas if f['viento_real'] != ''),
      'con previsto', sum(1 for f in filas if f['viento_prev'] != ''), 'con línea', sum(1 for f in filas if f['total_linea'] != ''), flush=True)
