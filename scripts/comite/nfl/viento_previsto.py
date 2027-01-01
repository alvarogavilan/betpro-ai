"""¿Sigue ganando la regla del viento con el viento PREVISTO (lo que de verdad usamos) y no con el medido?
Previsiones archivadas de Open-Meteo (historical-forecast-api, desde 2022) a la hora del saque, en los mismos 21 estadios
al aire libre que vigila nfl-viento.mjs. Temporadas 2022-2025 (examen ciego: la regla se fijó con 2006-2020).
Uso: python3 -I viento_previsto.py games.csv"""
import csv, sys, json, time, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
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
     and 2022 <= int(r['season']) <= 2025 and f(r['total']) is not None and f(r['total_line'])]
NY = ZoneInfo('America/New_York')
for r in G:
    t = datetime.fromisoformat(f"{r['gameday']}T{r['gametime'] or '13:00'}").replace(tzinfo=NY).astimezone(ZoneInfo('UTC'))
    r['hora'] = t.strftime('%Y-%m-%dT%H:00')
prev = {}
por = {}
for r in G: por.setdefault((r['home_team'], r['season']), []).append(r)
for (eq, s), rs in sorted(por.items()):
    lat, lon = EST[eq]; d0 = min(r['gameday'] for r in rs); d1 = max(r['gameday'] for r in rs)
    u = f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&start_date={d0}&end_date={d1}&hourly=wind_speed_10m&wind_speed_unit=mph&timezone=UTC'
    for i in range(4):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'user-agent': 'research-client'}), timeout=60)); break
        except Exception as e:
            err = e; time.sleep(5 * (i + 1)); d = None
    if not d: print(f'{eq} {s}: sin datos ({err})'); continue
    idx = {t: v for t, v in zip(d['hourly']['time'], d['hourly']['wind_speed_10m'])}
    for r in rs: r['prev'] = idx.get(r['hora'])
    time.sleep(0.5)
G = [r for r in G if r.get('prev') is not None]
print(f'partidos al aire libre con previsión archivada: {len(G)} (2022-2025)')
med = [(r['prev'], f(r['wind'])) for r in G if f(r['wind']) is not None]
if med:
    import statistics as st
    print(f"viento medio previsto {st.mean(a for a, _ in med):.1f} mph · medido {st.mean(b for _, b in med):.1f} mph · correlación {st.correlation([a for a, _ in med], [b for _, b in med]):.2f}")
def roi(rs, cuota=None):
    x = []
    for r in rs:
        t, l = f(r['total']), f(r['total_line'])
        if t == l: continue
        q = cuota or dec(r['under_odds']); x.append(q - 1 if t < l else -1)
    if not x: return (0, 0, 0)
    mu = sum(x) / len(x); sd = (sum((v - mu) ** 2 for v in x) / max(1, len(x) - 1)) ** .5
    return (len(x), 100 * mu, mu / sd * len(x) ** .5 if sd else 0)
print('\nRegla «menos» según el viento PREVISTO a la hora del saque:')
for w in (8, 10, 12, 15):
    rs = [r for r in G if r['prev'] >= w]
    a, b = roi(rs), roi(rs, 1.87)
    print(f'  previsto ≥{w:2d} mph: n {a[0]:3d} · {a[1]:+5.1f} % a la cuota real (z {a[2]:+.2f}) · {b[1]:+5.1f} % a 1,87 · por temporada ' +
          ' '.join(f"{s}:{roi([r for r in rs if r['season'] == str(s)])[1]:+.0f}%" for s in range(2022, 2026)))
for w in (10, 15):
    rs = [r for r in G if f(r['wind']) is not None and f(r['wind']) >= w]; a = roi(rs)
    print(f'  (comparación) MEDIDO ≥{w} mph: n {a[0]} · {a[1]:+.1f} %')
v10 = [r for r in G if r['prev'] >= 10]
print(f"\nVOLUMEN: {len(v10)} picks en 4 temporadas → {len(v10) / 4:.0f} por temporada")
