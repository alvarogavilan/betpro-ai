"""HTTP común de nba_fondo: JSON/bytes con gzip, límite de ritmo por host y reintentos (429/5xx con espera; 403 no se fuerza)."""
import gzip, json, random, threading, time, urllib.error, urllib.parse, urllib.request
from collections import Counter

CAB = {'User-Agent': 'comite-investigacion/1.0', 'Accept': '*/*', 'Accept-Encoding': 'gzip'}
_l = threading.Lock(); _sig = {}; _paso = {}; STATS = Counter(); T0 = time.time()


def log(*a): print(f'[{(time.time() - T0) / 60:6.1f}]', *a, flush=True)


def bajar(url, rps=8, n=6, crudo=False):
    """→ datos, o None. 403/404 → None sin insistir."""
    h = urllib.parse.urlparse(url).netloc
    for i in range(n):
        with _l:
            p = _paso.setdefault(h, 1 / rps); t = max(time.time(), _sig.get(h, 0)); _sig[h] = t + p
        time.sleep(max(0, t - time.time()))
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                STATS['ok ' + h] += 1
                with _l: _paso[h] = max(1 / rps, _paso[h] * .995)
                return b if crudo else json.loads(b)
        except urllib.error.HTTPError as e:
            STATS[f'{e.code} {h}'] += 1
            if e.code == 429 or e.code >= 500:
                with _l:
                    if e.code == 429: _paso[h] = min(2, _paso[h] * 1.5)
                time.sleep(min(60, 2 ** i + random.random())); continue
            if STATS[f'{e.code} {h}'] <= 5: log('HTTP', e.code, url[:200])
            return None
        except Exception as e:
            STATS['exc ' + h] += 1; time.sleep(min(30, 2 ** i))
    return None


K = 'https://api.elections.kalshi.com/trade-api/v2'


def kal(path, rps=9, **q): return bajar(K + path + ('?' + urllib.parse.urlencode(q) if q else ''), rps)


def kal_pag(path, clave, **q):
    c = None
    while True:
        d = kal(path, **(dict(q, cursor=c) if c else q))
        if not d: return
        yield from d.get(clave) or []
        c = d.get('cursor')
        if not c: return
