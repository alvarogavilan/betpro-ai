"""Temperatura GFS de la víspera (12 UTC) a la hora del partido. Uso: mlb_gfs.py <mlb_ap.pkl.todos> <año> <salida.json>"""
import sys, os, json, urllib.request, pandas as pd, eccodes as ec
from concurrent.futures import ThreadPoolExecutor
D = pd.read_pickle(sys.argv[1]); y = int(sys.argv[2]); out = sys.argv[3]; O = json.load(open(out)) if os.path.exists(out) else {}
D = D[(D.temp == y) & (D.tipo == 'R') & D.v_lat.notna() & ~D.cubierto].copy(); D['run'] = D.t.dt.normalize() - pd.Timedelta(hours=12); D['f'] = ((D.t.dt.round('h') - D.run).dt.total_seconds() // 3600).astype(int)
def leer(u, r=None): return urllib.request.urlopen(urllib.request.Request(u, headers={'Range': r} if r else {}), timeout=60).read()
def campo(k):
    run, f = k; q = D[(D.run == run) & (D.f == f)]
    if all(str(i) in O for i in q.pk): return 0
    pre = f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{run:%Y%m%d}/12/'; z = None
    for d in ('atmos/', '') * 2:
        try:
            u = f'{pre}{d}gfs.t12z.pgrb2.0p25.f{f:03d}'; L = leer(u + '.idx').decode().splitlines(); i = next(i for i, l in enumerate(L) if ':TMP:2 m above ground' in l); a, b = int(L[i].split(':')[1]), int(L[i + 1].split(':')[1]) - 1
            m = ec.codes_new_from_message(leer(u, f'bytes={a}-{b}')); z = ec.codes_get_values(m).reshape(721, 1440); ec.codes_release(m); break
        except Exception: pass
    if z is None: return 1
    for r in q.itertuples():
        Y, X = (90 - r.v_lat) * 4, (r.v_lon % 360) * 4; i, j = int(Y), int(X); p, w = Y - i, X - j; J = (j + 1) % 1440
        O[str(r.pk)] = round((z[i, j] * (1 - p) * (1 - w) + z[i + 1, j] * p * (1 - w) + z[i, J] * (1 - p) * w + z[i + 1, J] * p * w - 273.15) * 9 / 5 + 32, 2)
    return 0
K = sorted({(r.run, r.f) for r in D.itertuples()})
with ThreadPoolExecutor(12) as e: fa = sum(e.map(campo, K))
json.dump(O, open(out, 'w')); print(y, 'partidos', len(D), 'campos', len(K), 'fallos', fa, 'con dato', len(O))
