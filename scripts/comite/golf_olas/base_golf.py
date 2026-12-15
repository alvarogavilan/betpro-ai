"""Golf · olas: utilidades comunes (carga de torneos, olas de salida, exposición al viento, nivel del jugador).

Definiciones
  Ola          En las rondas 1-2 el campo sale en dos tandas (mañana / tarde) que se invierten de un día a otro.
               Se separan por el mayor hueco entre horas de salida (≥ 60 min, ≥ 15 jugadores por lado).
  Exposición   Viento medio (mph) que sufre un jugador: media de [salida, salida + 4,5 h] cada 30 min, interpolando
               la serie horaria del campo (ERA5 = lo que hizo; hf = previsión archivada; pr2 = previsión de 2 días antes).
  Nivel        Media encogida (k = 10 rondas) de sus residuos (golpes − media de la ronda en ese campo) en los 730 días
               anteriores al torneo (solo pasado: nada posterior al momento de apostar).
  Residuo ajustado  golpes − media de la ronda − nivel.
"""
import os, json, gzip, glob, math, bisect
from datetime import datetime, timezone, timedelta


def ts(s):
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
    except Exception:
        return None


def cargar_torneos(DIR, giras=('pga', 'eur')):
    evs = []
    for g in giras:
        for f in glob.glob(os.path.join(DIR, 'hist', g, '*.json.gz')):
            try:
                e = json.load(gzip.open(f))
            except Exception:
                continue
            e['t0'] = ts(e.get('inicio')) or 0
            evs.append(e)
    evs.sort(key=lambda e: e['t0'])
    return evs


def cargar_viento(DIR, e, cid):
    f = os.path.join(DIR, 'viento', e['tour'], f"{e['id']}_{cid}.json.gz")
    if not os.path.exists(f):
        return None
    d = json.load(gzip.open(f))
    series = {}
    for fuente, claves in (('era5', {'v': 'wind_speed_10m', 'r': 'wind_gusts_10m', 'p': 'precipitation', 'T': 'temperature_2m', 'dir': 'wind_direction_10m'}),
                           ('hf', {'v': 'wind_speed_10m', 'r': 'wind_gusts_10m', 'p': 'precipitation'}),
                           ('pr', {'v1': 'wind_speed_10m_previous_day1', 'v2': 'wind_speed_10m_previous_day2',
                                   'v3': 'wind_speed_10m_previous_day3', 'r1': 'wind_gusts_10m_previous_day1',
                                   'r2': 'wind_gusts_10m_previous_day2', 'r3': 'wind_gusts_10m_previous_day3'})):
        h = (d.get(fuente) or {}).get('hourly')
        if not h or not h.get('time'):
            continue
        tt = [datetime.fromisoformat(x).replace(tzinfo=timezone.utc).timestamp() for x in h['time']]
        for k, v in claves.items():
            if v in h and any(x is not None for x in h[v]):
                series[f'{fuente}_{k}'] = (tt, h[v])
    series['_geo'] = d.get('geo')
    return series


def media_ventana(serie, t, horas=4.5):
    """Media de la serie horaria entre t y t+horas (cada 30 min, interpolación lineal)."""
    tt, vv = serie
    vals = []
    for k in range(int(horas * 2) + 1):
        x = t + k * 1800
        i = bisect.bisect_right(tt, x) - 1
        if i < 0 or i + 1 >= len(tt):
            continue
        a, b = vv[i], vv[i + 1]
        if a is None or b is None:
            continue
        w = (x - tt[i]) / (tt[i + 1] - tt[i])
        vals.append(a + (b - a) * w)
    return sum(vals) / len(vals) if len(vals) >= 5 else None


def dividir_olas(horas, min_hueco=3600, min_lado=15):
    """horas: lista de timestamps de salida. Devuelve el corte (ts) o None."""
    u = sorted(set(horas))
    if len(u) < 4:
        return None
    mejor, corte = 0, None
    for a, b in zip(u, u[1:]):
        if b - a > mejor:
            mejor, corte = b - a, (a + b) / 2
    if mejor < min_hueco:
        return None
    n1 = sum(h < corte for h in horas)
    if n1 < min_lado or len(horas) - n1 < min_lado:
        return None
    return corte


class Nivel:
    """Nivel de cada jugador con solo rondas anteriores (encogido hacia 0)."""

    def __init__(self, k=10, dias=730):
        self.k, self.vent = k, dias * 86400
        self.h = {}

    def valor(self, pid, t):
        xs = [r for (tt, r) in self.h.get(pid, []) if t - self.vent <= tt < t]
        return sum(xs) / (len(xs) + self.k) if xs else 0.0, len(xs)

    def anadir(self, pid, t, r):
        self.h.setdefault(pid, []).append((t, r))


def corregir_fecha(e, ronda, t, lon):
    """DP World Tour: ESPN trae bien la hora del día (UTC) pero la fecha a veces corrida. Se rehace la marca de tiempo
    con la fecha local de la ronda (día de inicio + ronda − 1) y la hora local aproximada (UTC + lon/15)."""
    off = lon / 15.0 * 3600
    h_local = ((t % 86400) + off) % 86400
    d0 = datetime.fromisoformat(e['inicio'][:10]).replace(tzinfo=timezone.utc).timestamp()
    return d0 + (ronda - 1) * 86400 + h_local - off


def rondas_torneo(e, lon=None):
    """{ronda: [(pid, golpes, salida_ts, campo, tee, hoyos)]} solo rondas completas (18 hoyos; en DP World Tour ESPN no
    trae hoyos: se acepta un resultado entre 55 y 95)."""
    out = {}
    eur = e.get('tour') != 'pga'
    for j in e['jug']:
        pid = j[0]
        for r in j[4] or []:
            per, val, tee, st, cid, grp, hoy = (r + [None] * 7)[:7]
            if per is None or val is None:
                continue
            if not (hoy == 18 or (eur and hoy in (0, None) and 55 <= val <= 95)):
                continue
            t = ts(tee)
            if t is None:
                continue
            if eur:
                if lon is None:
                    continue
                t = corregir_fecha(e, per, t, lon)
            out.setdefault(per, []).append((pid, float(val), t, str(cid), st, grp))
    return out


def media(xs):
    return sum(xs) / len(xs) if xs else None


def var(xs):
    m = media(xs)
    return sum((x - m) ** 2 for x in xs) / (len(xs) - 1) if len(xs) > 1 else None


def norm_sf(z):
    return 0.5 * math.erfc(z / math.sqrt(2))
