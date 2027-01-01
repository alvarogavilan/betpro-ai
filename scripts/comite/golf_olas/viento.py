"""Golf · viento por hora en cada campo (Open-Meteo, gratis): ERA5 (lo que hizo), previsión archivada (historical
forecast, 2022+) y ejecuciones anteriores (previous runs: previsión de 1, 2 y 3 días antes, 2024+).
Para cada torneo de datos/hist/<gira>/ y cada campo usado en las rondas 1-2. Guarda datos/viento/<gira>/<evento>_<campo>.json.gz.
"""
import os, json, gzip, time, glob, urllib.request, urllib.error, urllib.parse

CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json'}
T0 = float(os.environ.get("GOLF_T0") or time.time()); LIMITE = 320 * 60
EST = {'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California', 'CO': 'Colorado',
       'CT': 'Connecticut', 'DE': 'Delaware', 'FL': 'Florida', 'GA': 'Georgia', 'HI': 'Hawaii', 'ID': 'Idaho',
       'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas', 'KY': 'Kentucky', 'LA': 'Louisiana', 'ME': 'Maine',
       'MD': 'Maryland', 'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota', 'MS': 'Mississippi', 'MO': 'Missouri',
       'MT': 'Montana', 'NE': 'Nebraska', 'NV': 'Nevada', 'NH': 'New Hampshire', 'NJ': 'New Jersey', 'NM': 'New Mexico',
       'NY': 'New York', 'NC': 'North Carolina', 'ND': 'North Dakota', 'OH': 'Ohio', 'OK': 'Oklahoma', 'OR': 'Oregon',
       'PA': 'Pennsylvania', 'RI': 'Rhode Island', 'SC': 'South Carolina', 'SD': 'South Dakota', 'TN': 'Tennessee',
       'TX': 'Texas', 'UT': 'Utah', 'VT': 'Vermont', 'VA': 'Virginia', 'WA': 'Washington', 'WV': 'West Virginia',
       'WI': 'Wisconsin', 'WY': 'Wyoming', 'DC': 'District of Columbia'}
VARS = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,temperature_2m'


def http(url, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep((30 if e.code == 429 else 3) * (i + 1)); continue
            return {'error': e.code}
        except Exception:
            if i < n - 1:
                time.sleep(3 * (i + 1)); continue
            return None


def geocodificar(dirc, cache):
    if not dirc:
        return None
    ciudad, est, pais = dirc.get('city') or '', dirc.get('state') or '', dirc.get('country') or ''
    clave = f'{ciudad}|{est}|{pais}'
    if clave in cache:
        return cache[clave]
    res = None
    for q in [ciudad, ciudad.split(',')[0], ciudad.split(' ')[0]]:
        if not q:
            continue
        d = http('https://geocoding-api.open-meteo.com/v1/search?' + urllib.parse.urlencode({'name': q, 'count': 20})) or {}
        cands = d.get('results') or []
        if not cands:
            continue
        def punt(c):
            s = 0
            if pais in ('USA', 'United States') and c.get('country_code') == 'US':
                s += 2
            if est and (EST.get(est, est).lower() == (c.get('admin1') or '').lower()):
                s += 3
            if pais and pais.lower() in ((c.get('country') or '') + ' ' + (c.get('admin1') or '')).lower():
                s += 2
            return s + min(c.get('population') or 0, 1e6) / 1e7
        mejor = max(cands, key=punt)
        res = {'lat': mejor['latitude'], 'lon': mejor['longitude'], 'nom': mejor.get('name'),
               'admin1': mejor.get('admin1'), 'pais': mejor.get('country'), 'punt': round(punt(mejor), 2)}
        break
    cache[clave] = res
    return res


def main(DIR, extra):
    geo_f = os.path.join(DIR, 'viento', 'geo.json')
    os.makedirs(os.path.dirname(geo_f), exist_ok=True)
    cache = json.load(open(geo_f)) if os.path.exists(geo_f) else {}
    n = 0
    for f in sorted(glob.glob(os.path.join(DIR, 'hist', '*', '*.json.gz')), reverse=True):
        if time.time() - T0 > LIMITE:
            break
        e = json.load(gzip.open(f))
        tour = e['tour']
        dias, campos = set(), set()
        for j in e['jug']:
            for r in j[4] or []:
                if r[0] in (1, 2) and r[2]:
                    dias.add(r[2][:10]); campos.add(str(r[4]))
        if not dias:
            continue
        d0, d1 = min(dias), max(dias)
        if tour != 'pga' and e.get('inicio'):
            # DP World Tour: ESPN da bien la hora del día pero no siempre la fecha → ventana amplia alrededor del inicio
            import datetime as dt
            i0 = dt.date.fromisoformat(e['inicio'][:10])
            d0, d1 = (i0 - dt.timedelta(days=1)).isoformat(), (i0 + dt.timedelta(days=2)).isoformat()
        cursos = {str(c['id']): c for c in e['cursos']}
        for cid in campos:
            dest = os.path.join(DIR, 'viento', tour, f"{e['id']}_{cid}.json.gz")
            if os.path.exists(dest):
                continue
            g = geocodificar((cursos.get(cid) or {}).get('dir'), cache)
            if not g:
                print('sin geo', e['nombre'], cid, (cursos.get(cid) or {}).get('dir')); continue
            # día siguiente incluido: la ola de tarde termina después de medianoche UTC en América
            import datetime as dt
            d1b = (dt.date.fromisoformat(d1) + dt.timedelta(days=1)).isoformat()
            base = {'latitude': g['lat'], 'longitude': g['lon'], 'start_date': d0, 'end_date': d1b,
                    'wind_speed_unit': 'mph', 'timezone': 'GMT'}
            out = {'geo': g, 'evento': e['id'], 'campo': cid}
            out['era5'] = http('https://archive-api.open-meteo.com/v1/archive?' + urllib.parse.urlencode(dict(base, hourly=VARS)))
            if d0 >= '2022-01-01':
                out['hf'] = http('https://historical-forecast-api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode(dict(base, hourly=VARS)))
            if d0 >= '2023-06-01':
                pv = ','.join(f'{v}_previous_day{k}' for v in ('wind_speed_10m', 'wind_gusts_10m') for k in (1, 2, 3))
                out['pr'] = http('https://previous-runs-api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode(dict(base, hourly=pv)))
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with gzip.open(dest, 'wt') as fo:
                json.dump(out, fo)
            n += 1
            time.sleep(0.5)
        json.dump(cache, open(geo_f, 'w'), indent=0)
    json.dump(cache, open(geo_f, 'w'), indent=0)
    print('campos-torneo nuevos', n)
