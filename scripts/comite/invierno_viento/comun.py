"""Invierno · viento: utilidades comunes (HTTP con reintentos, Open-Meteo)."""
import json, gzip, time, urllib.request, urllib.error, urllib.parse

CAB = {'User-Agent': 'betpro-invierno/1.0', 'Accept': 'application/json, text/html', 'Accept-Encoding': 'gzip'}


def crudo(url, n=4, cab=None, timeout=60):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=cab or CAB), timeout=timeout) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b':
                    b = gzip.decompress(b)
                return r.status, b
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep((20 if e.code == 429 else 3) * (i + 1)); continue
            return e.code, b''
        except Exception as e:
            if i < n - 1:
                time.sleep(3 * (i + 1)); continue
            return 0, str(e).encode()


def js(url, n=4):
    st, b = crudo(url, n)
    if st != 200:
        return None
    try:
        return json.loads(b)
    except Exception:
        return None


VARS = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,precipitation,snowfall'


def meteo(lat, lon, d0, d1, prev=True, tz='GMT'):
    """ERA5 (lo que hizo), previsión archivada y previsión del día anterior (previous runs). m/s; hora UTC o local (tz=auto)."""
    base = {'latitude': lat, 'longitude': lon, 'start_date': d0, 'end_date': d1, 'wind_speed_unit': 'ms', 'timezone': tz}
    out = {'era5': js('https://archive-api.open-meteo.com/v1/archive?' + urllib.parse.urlencode(dict(base, hourly=VARS)))}
    if d0 >= '2022-01-01':
        out['hf'] = js('https://historical-forecast-api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode(dict(base, hourly=VARS)))
    if prev and d0 >= '2023-06-01':
        pv = ','.join(f'{v}_previous_day{k}' for v in ('wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m') for k in (1, 2))
        out['pr'] = js('https://previous-runs-api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode(dict(base, hourly=pv)))
    return out
