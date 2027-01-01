"""Otros factores de tiempo en la NFL, con el PRONÓSTICO archivado a la hora del saque (8/12/2026).
Lluvia, nieve, rachas, frío y viento combinado con hándicap/favorito. Previsiones desde 2022 (Open-Meteo historical-forecast).
ELEGIR 2022-2023 → CIEGO 2024-2026 (2026: temporada en curso). Aprueba: z>1 al elegir y, a ciegas, ROI>0 con z>1,65.
Uso: python3 -I tiempo_previsto.py games.csv"""
import csv, sys, json, time, math, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
sys.path.insert(0, '.')
EST = {'BUF': (42.774, -78.787), 'MIA': (25.958, -80.239), 'NE': (42.091, -71.264), 'NYJ': (40.814, -74.074), 'NYG': (40.814, -74.074),
       'BAL': (39.278, -76.623), 'CIN': (39.095, -84.516), 'CLE': (41.506, -81.700), 'PIT': (40.447, -80.016), 'JAX': (30.324, -81.637),
       'TEN': (36.166, -86.771), 'DEN': (39.744, -105.020), 'KC': (39.049, -94.484), 'PHI': (39.901, -75.168), 'WAS': (38.908, -76.864),
       'CHI': (41.862, -87.617), 'GB': (44.501, -88.062), 'CAR': (35.226, -80.853), 'TB': (27.976, -82.503), 'SF': (37.403, -121.970), 'SEA': (47.595, -122.332)}
def f(x):
    try: return float(x)
    except: return None
def dec(am):
    a = f(am); return 1.909 if a is None else 1 + (a / 100 if a > 0 else 100 / -a)
G = [r for r in csv.DictReader(open(sys.argv[1])) if r['home_team'] in EST and r['roof'] in ('outdoors', 'open') and r['location'] != 'Neutral'
     and int(r['season']) >= 2022 and f(r['total']) is not None and f(r['total_line'])]
NY = ZoneInfo('America/New_York')
for r in G: r['hora'] = datetime.fromisoformat(f"{r['gameday']}T{r['gametime'] or '13:00'}").replace(tzinfo=NY).astimezone(ZoneInfo('UTC')).strftime('%Y-%m-%dT%H:00')
VAR = 'wind_speed_10m,wind_gusts_10m,precipitation,snowfall,temperature_2m'
por = {}
for r in G: por.setdefault((r['home_team'], r['season']), []).append(r)
for (eq, s), rs in sorted(por.items()):
    lat, lon = EST[eq]; d0 = min(r['gameday'] for r in rs); d1 = max(r['gameday'] for r in rs)
    u = f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&start_date={d0}&end_date={d1}&hourly={VAR}&wind_speed_unit=mph&timezone=UTC'
    d = None
    for i in range(4):
        try: d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'user-agent': 'research-client'}), timeout=60)); break
        except Exception as e: err = e; time.sleep(5 * (i + 1))
    if not d: print(f'{eq} {s}: sin datos ({err})'); continue
    H = d['hourly']; ix = {t: i for i, t in enumerate(H['time'])}
    for r in rs:
        i = ix.get(r['hora'])
        if i is None: continue
        r['v'], r['ra'], r['ll'], r['ni'], r['tc'] = (H[k][i] for k in VAR.split(','))
        # lluvia en las 3 horas del partido
        r['ll3'] = sum((H['precipitation'][j] or 0) for j in range(i, min(i + 3, len(H['time']))))
    time.sleep(0.5)
G = [r for r in G if r.get('v') is not None]
print(f'NFL al aire libre con pronóstico: {len(G)} partidos 2022-{max(r["season"] for r in G)}')
def pago(r, m):
    t, l = f(r['total']), f(r['total_line']); sp = f(r['spread_line']); res = f(r['result'])   # result = local − visitante; spread_line>0: local favorito
    if m in 'UO':
        if t == l: return None
        return (dec(r['under_odds']) - 1 if t < l else -1) if m == 'U' else (dec(r['over_odds']) - 1 if t > l else -1)
    if m in 'HA':
        if sp is None or res is None or res == sp: return None
        g = res > sp
        return (dec(r['home_spread_odds']) - 1 if g else -1) if m == 'H' else (dec(r['away_spread_odds']) - 1 if not g else -1)
def zr(x):
    n = len(x)
    if n < 25: return n, float('nan'), 0.0
    mu = sum(x) / n; sd = (sum((v - mu) ** 2 for v in x) / (n - 1)) ** .5
    return n, 100 * mu, mu / sd * math.sqrt(n) if sd else 0
APR = []; NF = 0
def fam(nom, vs):
    global NF; NF += 1; fil = []
    for et, fn in vs:
        el, ci = [], []
        for r in G:
            sel = fn(r)
            if not sel: continue
            p = pago(r, sel)
            if p is None: continue
            (el if r['season'] in ('2022', '2023') else ci).append(p)
        fil.append((et, zr(el), zr(ci)))
    for et, el, ci in fil: print(f'   {nom:32s} {et:24s} elegir {el[1]:+6.1f}% n{el[0]:4d} z{el[2]:+.2f} | CIEGO {ci[1]:+6.1f}% n{ci[0]:4d} z{ci[2]:+.2f}')
    ok = [x for x in fil if x[1][2] > 1]
    if ok:
        et, el, ci = max(ok, key=lambda x: x[1][2]); a = ci[1] > 0 and ci[2] > 1.65
        print(('✅ APRUEBA ' if a else '✗ elegida, falla a ciegas ') + f'{nom} «{et}» CIEGO {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f})')
        if a: APR.append((nom, et, round(ci[1], 1), ci[0]))
    else: print(f'   ✗ {nom}: no pasa elegir')
fam('lluvia prevista → menos', [(f'≥{u} mm en 3 h', (lambda u: lambda r: 'U' if r['ll3'] >= u else None)(u)) for u in (0.5, 1, 2, 4)])
fam('lluvia prevista → más', [(f'≥{u} mm en 3 h', (lambda u: lambda r: 'O' if r['ll3'] >= u else None)(u)) for u in (0.5, 1, 2)])
fam('nieve prevista → menos', [(f'≥{u} cm/h', (lambda u: lambda r: 'U' if (r['ni'] or 0) >= u else None)(u)) for u in (0.1, 0.5)])
fam('nieve prevista → más', [(f'≥{u} cm/h', (lambda u: lambda r: 'O' if (r['ni'] or 0) >= u else None)(u)) for u in (0.1, 0.5)])
fam('rachas previstas → menos', [(f'rachas ≥{u} mph', (lambda u: lambda r: 'U' if r['ra'] >= u else None)(u)) for u in (20, 25, 30)])
fam('frío previsto → menos', [(f'≤{u} °C', (lambda u: lambda r: 'U' if r['tc'] <= u else None)(u)) for u in (0, -5, -10)])
fam('frío previsto → más', [(f'≤{u} °C', (lambda u: lambda r: 'O' if r['tc'] <= u else None)(u)) for u in (0, -5)])
fam('calor previsto → menos', [(f'≥{u} °C', (lambda u: lambda r: 'U' if r['tc'] >= u else None)(u)) for u in (27, 30)])
fam('viento → no favorito (hándicap)', [(f'viento ≥{u} mph', (lambda u: lambda r: ('A' if f(r['spread_line']) > 0 else 'H') if r['v'] >= u and f(r['spread_line']) else None)(u)) for u in (10, 12, 15)])
fam('viento → favorito (hándicap)', [(f'viento ≥{u} mph', (lambda u: lambda r: ('H' if f(r['spread_line']) > 0 else 'A') if r['v'] >= u and f(r['spread_line']) else None)(u)) for u in (10, 12, 15)])
fam('viento o lluvia → menos', [(f'viento ≥{w} o lluvia ≥{l}', (lambda w, l: lambda r: 'U' if r['v'] >= w or r['ll3'] >= l else None)(w, l)) for w in (10, 12) for l in (1, 2)])
fam('calma total → más', [(f'viento ≤{u} mph, seco, ≥10 °C', (lambda u: lambda r: 'O' if r['v'] <= u and r['ll3'] < 0.1 and r['tc'] >= 10 else None)(u)) for u in (3, 5)])
c = [r for r in G if r['season'] >= '2024']
for u in (10, 12):
    x = [p for r in c if r['v'] >= u for p in [pago(r, 'U')] if p is not None]; n, ro, z = zr(x)
    print(f'REGLA ACTUAL (viento previsto ≥{u} → menos) 2024-2026: {ro:+.1f}% (n {n}, z {z:+.2f}) · 2026 en curso: ' + f"{zr([p for r in c if r['season']=='2026' and r['v']>=u for p in [pago(r,'U')] if p is not None])[1]:+.1f}%")
print(f'familias {NF}; APRUEBAN: {APR or "ninguna"}')
