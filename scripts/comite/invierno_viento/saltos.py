"""Saltos de esquí · descarga histórica (web pública de la FIS: calendario, ficha de prueba y PDF oficial de resultados,
que trae por salto la distancia, la puerta, el viento medido en m/s y su compensación) + Open-Meteo (hora local).
Guarda datos/saltos/<temporada>/<raceid>.json (cabecera) y <raceid>.txt (PDF en texto) y <raceid>_meteo.json.gz.
extra: lista de temporadas (p. ej. '2025,2026') o 'sonda' (una prueba y muestra el texto).
"""
import os, re, json, gzip, time, html, subprocess
from datetime import datetime, timedelta
from comun import crudo, meteo, js
import urllib.parse

T0 = float(os.environ.get('INV_T0') or time.time()); LIMITE = 320 * 60
FIS = 'https://www.fis-ski.com/DB/general/'
SEDES = {'PLANICA': (46.478, 13.720), 'OBERSTDORF': (47.399, 10.282), 'GARMISCH': (47.482, 11.120), 'INNSBRUCK': (47.249, 11.400),
         'BISCHOFSHOFEN': (47.420, 13.220), 'ZAKOPANE': (49.290, 19.960), 'WILLINGEN': (51.290, 8.610), 'LAHTI': (60.980, 25.630),
         'RUKA': (66.170, 29.140), 'KUUSAMO': (66.170, 29.140), 'WISLA': (49.650, 18.900), 'ENGELBERG': (46.820, 8.400),
         'LILLEHAMMER': (61.120, 10.480), 'TRONDHEIM': (63.420, 10.360), 'OSLO': (59.963, 10.667), 'VIKERSUND': (59.980, 9.990),
         'TITISEE': (47.890, 8.150), 'KLINGENTHAL': (50.380, 12.480), 'SAPPORO': (43.070, 141.300), 'LAKE PLACID': (44.270, -73.980),
         'RASNOV': (45.580, 25.480), 'PREDAZZO': (46.310, 11.600), 'VAL DI FIEMME': (46.310, 11.600), 'ZHANGJIAKOU': (40.900, 115.460),
         'HINTERZARTEN': (47.900, 8.110), 'LJUBNO': (46.350, 14.840), 'HINZENBACH': (48.320, 14.000), 'NIZHNY TAGIL': (57.920, 59.970),
         'FALUN': (60.600, 15.610), 'BAD MITTERNDORF': (47.580, 13.930), 'KULM': (47.580, 13.930), 'WISŁA': (49.650, 18.900),
         'CHAIKOVSKY': (56.770, 54.120), 'PYEONGCHANG': (37.663, 128.672), 'HAKUBA': (36.700, 137.830), 'ALMATY': (43.230, 76.950),
         'LAHTI/': (60.980, 25.630), 'KUOPIO': (62.890, 27.680), 'PRAGELATO': (45.010, 6.940), 'SOCHI': (43.680, 40.260),
         'HARRACHOV': (50.770, 15.430), 'COURCHEVEL': (45.410, 6.630), 'NOTODDEN': (59.560, 9.260), 'TAUPLITZ': (47.580, 13.930),
         'OBERHOF': (50.705, 10.733), 'SZCZYRK': (49.720, 19.030), 'SEEFELD': (47.330, 11.190), 'LAKE': (44.270, -73.980)}


def http_txt(u):
    st, b = crudo(u, n=3, timeout=60)
    return b.decode('utf8', 'ignore') if st == 200 else ''


def texto(b):
    p = '/tmp/s.pdf'; open(p, 'wb').write(b)
    return subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True, text=True).stdout


def limpio(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' | ', s))).strip()


def sede(lugar, cache):
    if lugar in cache:
        return cache[lugar]
    u = lugar.upper()
    for k, v in SEDES.items():
        if k in u:
            cache[lugar] = {'lat': v[0], 'lon': v[1], 'src': 'tabla'}; return cache[lugar]
    q = lugar.split('(')[0].strip()
    d = js('https://geocoding-api.open-meteo.com/v1/search?' + urllib.parse.urlencode({'name': q, 'count': 5})) or {}
    c = d.get('results') or []
    cache[lugar] = {'lat': c[0]['latitude'], 'lon': c[0]['longitude'], 'src': 'geo', 'nom': c[0].get('name')} if c else None
    return cache[lugar]


def main(DIR, extra):
    B = os.path.join(DIR, 'saltos'); os.makedirs(B, exist_ok=True)
    geo_f = os.path.join(B, 'geo.json'); cache = json.load(open(geo_f)) if os.path.exists(geo_f) else {}
    sonda = extra == 'sonda'
    temporadas = [int(x) for x in extra.split(',')] if extra and not sonda else list(range(2027, 2013, -1))
    if sonda:
        temporadas = [2025]
    n = 0
    for s in temporadas:
        for gen in ('M', 'W'):
            if time.time() - T0 > LIMITE:
                break
            cal = http_txt(f'{FIS}calendar-results.html?eventselection=results&place=&sectorcode=JP&seasoncode={s}&categorycode=WC'
                           f'&disciplinecode=&gendercode={gen}&racedate=&racecodex=&nationcode=&seasonmonth=X-{s}&saveselection=-1&seasonselection=')
            evs = list(dict.fromkeys(re.findall(r'eventid=(\d+)', cal)))
            print(s, gen, 'eventos', len(evs), flush=True)
            for eid in evs:
                if time.time() - T0 > LIMITE:
                    break
                det = http_txt(f'{FIS}event-details.html?sectorcode=JP&eventid={eid}&seasoncode={s}')
                rids = list(dict.fromkeys(re.findall(r'raceid=(\d+)', det)))
                for rid in rids:
                    dest = os.path.join(B, str(s), rid)
                    if os.path.exists(dest + '.json'):
                        continue
                    h = http_txt(f'{FIS}results.html?sectorcode=JP&raceid={rid}')
                    i = h.find('event-header')
                    cab = limpio(h[i:i + 5000]) if i > 0 else ''
                    cab = cab.split('-->')[0]
                    tit = re.findall(r'<title>(.*?)</title>', h, re.S)
                    meta = {'raceid': rid, 'eventid': eid, 'temp': s, 'gen': gen, 'cab': cab, 'titulo': tit[0].strip() if tit else ''}
                    os.makedirs(os.path.dirname(dest), exist_ok=True)
                    tipo = cab.lower()
                    if any(k in tipo for k in ('team', 'qualification', 'training', 'trial round', 'mixed')):
                        meta['omitida'] = 1; json.dump(meta, open(dest + '.json', 'w')); continue
                    pdfs = []
                    for m in re.finditer(r'href="(https://[^"]+?\.pdf)"', h):
                        etiqueta = limpio(h[m.end():m.end() + 400])[:60]
                        pdfs.append((m.group(1), etiqueta))
                    meta['pdfs'] = pdfs
                    res = [u for u, e in pdfs if e.lower().startswith('| results') or e.lower().startswith('results') or 'official results' in e.lower()]
                    res = [u for u, e in pdfs if re.search(r'^\W*(official )?results\b', e, re.I) and 'training' not in e.lower()] or res
                    t = ''
                    for u in res[:2]:
                        st, b = crudo(u, n=3, timeout=60)
                        if st == 200 and b[:4] == b'%PDF':
                            t = texto(b)
                            if 'm/s' in t or 'Wind' in t:
                                break
                    if t:
                        open(dest + '.txt', 'w').write(t)
                    meta['con_pdf'] = int(bool(t))
                    m = re.search(r'(\w+ \d{1,2}, \d{4})', cab)
                    meta['dia'] = datetime.strptime(m.group(1), '%B %d, %Y').date().isoformat() if m else None
                    m = re.search(r'1st Run:\s*\|?\s*(?:&nbsp;)?\s*\|?\s*(\d{1,2}:\d{2})', cab)
                    meta['hora'] = m.group(1) if m else None
                    lugar = cab.split('|')[1].strip() if '|' in cab else ''
                    meta['lugar'] = lugar
                    g = sede(lugar, cache) if lugar else None
                    if g and meta['dia']:
                        d1 = (datetime.fromisoformat(meta['dia']) + timedelta(days=1)).isoformat()[:10]
                        mm = meteo(g['lat'], g['lon'], meta['dia'], d1, tz='auto'); mm['geo'] = g
                        json.dump(mm, gzip.open(dest + '_meteo.json.gz', 'wt'))
                    json.dump(meta, open(dest + '.json', 'w'))
                    n += 1
                    if sonda:
                        print(json.dumps(meta)[:3000]); print(t[:6000]); return
            json.dump(cache, open(geo_f, 'w'), indent=0)
            print(s, gen, 'pruebas nuevas acumuladas', n, flush=True)
