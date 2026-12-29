"""Repite el ciego 2026 del frío con el estadio correcto y la previsión GFS del día antes.  python3 -I ciego_sitio_correcto.py <dir beisuni> <estadios.json> <cache.json>"""
import sys, os, gzip, json, urllib.request, collections, numpy as np, pandas as pd, eccodes as ec
from concurrent.futures import ThreadPoolExecutor
G = [json.loads(l) for l in gzip.open(f'{sys.argv[1]}/beisuni__2026.jsonl.gz', 'rt')]; CASA = json.load(open(sys.argv[2])); CF = sys.argv[3]; CA = json.load(open(CF)) if os.path.exists(CF) else {}
B = 'https://noaa-gfs-bdp-pds.s3.amazonaws.com/'
def km(a, b): x = np.radians([a[0], a[1], b[0], b[1]]); return 12742 * np.arcsin(np.sqrt(np.sin((x[2] - x[0]) / 2) ** 2 + np.cos(x[0]) * np.cos(x[2]) * np.sin((x[3] - x[1]) / 2) ** 2))
R = []; sin = 0
for g in G:
    od = [o for o in g['od'] if 'live' not in o['c'].lower() and 5 <= (o['to'] or 0) <= 30]
    if not od: continue
    h, a = g['eq']['home'], g['eq']['away']
    try: pts = float(h['pts']) + float(a['pts'])
    except (TypeError, ValueError): continue
    ad = (g['sede'] or {}).get('address') or {}; ok = bool(ad.get('state')) and bool(g.get('geo')); s = g['geo'][:2] if ok else None if g.get('neu') else CASA.get(h['id'])
    if not s: sin += 1; continue
    T = float(np.median([o['to'] for o in od])); o = min(od, key=lambda x: abs(x['to'] - T)); u = o.get('qu'); c = 1 + u / 100 if u and u > 0 else 1 + 100 / abs(u) if u else 1.87; c = c if 1.6 <= c <= 2.3 else 1.87
    t = pd.Timestamp(g['t']).tz_convert('UTC') if pd.Timestamp(g['t']).tzinfo else pd.Timestamp(g['t'], tz='UTC'); v = (t + pd.Timedelta(hours=1.5)).round('3h'); run = t.normalize() - pd.Timedelta(hours=12)
    x = [z for z in ((g.get('prev') or {}).get('temperature_2m') or []) if z is not None]
    R.append(dict(id=g['id'], d=str(t.date()), hn=h['nom'], lat=s[0], lon=s[1], run=run.strftime('%Y%m%d'), f=int((v - run).total_seconds() // 3600), to=o['to'], pts=pts, c=c, r=c - 1 if pts < o['to'] else -1. if pts > o['to'] else 0.,
                  om=np.mean(x) if x and g.get('geo') and km(s, g['geo']) < 30 else np.nan))
D = pd.DataFrame(R).drop_duplicates('id'); print('partidos con sitio', len(D), 'sin sitio', sin)
def leer(u, rg=None): return urllib.request.urlopen(urllib.request.Request(u, headers={'Range': rg} if rg else {}), timeout=60).read()
def campo(k):
    run, f = k; u = f'{B}gfs.{run}/12/atmos/gfs.t12z.pgrb2.0p25.f{f:03d}'; q = D[(D.run == run) & (D.f == f)]
    if all(i in CA for i in q.id): return
    for _ in range(3):
        try:
            L = leer(u + '.idx').decode().splitlines(); i = next(i for i, l in enumerate(L) if ':TMP:2 m above' in l); a, b = int(L[i].split(':')[1]), int(L[i + 1].split(':')[1]) - 1
            m = ec.codes_new_from_message(leer(u, f'bytes={a}-{b}')); z = ec.codes_get_values(m).reshape(721, 1440); ec.codes_release(m); break
        except Exception as e: z = None; er = e
    if z is None: print('fallo', k, er); return
    for r in q.itertuples():
        y, x = (90 - r.lat) * 4, (r.lon % 360) * 4; i, j = int(y), int(x); p, w = y - i, x - j
        CA[r.id] = float((z[i, j] * (1 - p) * (1 - w) + z[i + 1, j] * p * (1 - w) + z[i, (j + 1) % 1440] * (1 - p) * w + z[i + 1, (j + 1) % 1440] * p * w) - 273.15)
KS = sorted({(r.run, r.f) for r in D.itertuples()}); print('campos', len(KS))
with ThreadPoolExecutor(12) as e: list(e.map(campo, KS))
json.dump(CA, open(CF, 'w')); D['T'] = D.id.map(CA); D = D[D['T'].notna()]; z = D[D.om.notna()]
print('control con Open-Meteo: n', len(z), 'error medio', round((z['T'] - z.om).abs().mean(), 2), 'sesgo', round((z['T'] - z.om).mean(), 2), 'corr', round(np.corrcoef(z['T'], z.om)[0, 1], 3))
def est(u): return f'n {len(u)}, acierta {100 * (u > 0).sum() / max(1, (u != 0).sum()):.1f} %, ROI {100 * u.mean():+.1f} %, z {u.mean() / (u.std() / len(u) ** .5):+.2f}' if len(u) > 2 else f'n {len(u)}'
print('REGLA ≤ 10 °C → Menos:', est(D.r[D['T'] <= 10])); print('por mes', {m: est(q.r) for m, q in D[D['T'] <= 10].groupby(D.d.str[:7])})
for u in (8, 12): print(f'(información) ≤ {u} °C:', est(D.r[D['T'] <= u]))
print('(información) resto:', est(D.r[D['T'] > 10]), '| todos', est(D.r)); print('ajuste', ' '.join(f'{a}-{b} °C: {est(D.r[(D["T"] > a) & (D["T"] <= b)])};' for a, b in ((10, 15), (15, 20), (20, 25), (25, 45))))
