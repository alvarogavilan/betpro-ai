"""Utilidades comunes de poly_ganadores: HTTP con gzip y reintentos, hash de carteras, fechas, comisión.

Privacidad: las carteras NUNCA se guardan en claro. hc(dirección) = 'w' + 12 hex de sha256('betpro|' + dirección en
minúsculas). Es un seudónimo estable (el mismo en todos los ficheros y en el registro diario), no permite leer la
dirección y no se usa para identificar personas. Nombres, alias e imágenes de perfil que devuelve la API se descartan.
"""
import json, gzip, hashlib, time, random, urllib.request, urllib.error, urllib.parse, threading
from datetime import datetime, timezone

G = 'https://gamma-api.polymarket.com'
D = 'https://data-api.polymarket.com'
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
_hc = {}


def hc(addr):
    a = str(addr or '').lower()
    h = _hc.get(a)
    if h is None:
        h = _hc[a] = 'w' + hashlib.sha256(('betpro|' + a).encode()).hexdigest()[:12]
        if len(_hc) > 3_000_000: _hc.clear()
    return h


class Ritmo:
    """Limita las peticiones por segundo entre hilos (la data-api documenta 300 cada 10 s; vamos por debajo)."""
    def __init__(self, por_s):
        self.paso, self.sig, self.l = 1.0 / por_s, time.time(), threading.Lock()

    def esperar(self):
        with self.l:
            ahora = time.time()
            t = max(ahora, self.sig)
            self.sig = t + self.paso
        if t > ahora: time.sleep(t - ahora)


import os
RITMO = Ritmo(float(os.environ.get('RPS', '18')))


def http(url, n=6, ritmo=True):
    """JSON o None. Reintenta 429/5xx con espera creciente y respeta Retry-After."""
    for i in range(n):
        if ritmo: RITMO.esperar()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                ra = e.headers.get('Retry-After') if e.headers else None
                time.sleep(float(ra) if ra and ra.replace('.', '').isdigit() else 2 * 2 ** i + random.random())
                continue
            return None
        except Exception:
            if i < n - 1: time.sleep(2 * 2 ** i + random.random()); continue
            return None
    return None


def arr(x):
    if isinstance(x, list): return x
    try: return json.loads(x) if isinstance(x, str) and x.startswith('[') else []
    except Exception: return []


def ts(s):
    if s in (None, ''): return None
    try: return int(datetime.fromisoformat(str(s).replace('Z', '+00:00').replace(' ', 'T')).timestamp())
    except Exception: return None


def mes(t):
    return datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m')


def comision(p, fee):
    """Comisión del tomador en USDC por acción comprada/vendida al precio p.
    Polymarket (deportes desde 2026, feeType sports_fees_v2): fee = acciones · p · rate · (p·(1−p))^exponent; los
    creadores no pagan (y reciben un reembolso que aquí no se cuenta). fee = [rate, exponent] o None (sin comisión)."""
    if not fee: return 0.0
    r, e = fee
    return p * r * (p * (1 - p)) ** e
