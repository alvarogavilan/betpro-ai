"""Utilidades HTTP comunes (aire libre). Solo APIs públicas sin clave; respeta 429 con espera (nunca se salta)."""
import json, gzip, time, urllib.request, urllib.error, urllib.parse
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}


def js(url, n=6, espera=2):
    err = None
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=90) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b':
                    b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            err = e
            if e.code in (404, 400, 410, 403):
                return None
            time.sleep((30 if e.code == 429 else espera) * (i + 1))
        except Exception as e:
            err = e; time.sleep(espera * (i + 1))
    print('fallo', url[:160], err, flush=True)
    return None


def q(base, **p):
    return base + '?' + urllib.parse.urlencode(p)
