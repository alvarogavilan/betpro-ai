"""Ráfaga GFS de la víspera (12 UTC) a la hora del saque. Uso: rafagas_vispera.py baja <base.pkl> <año> <salida.json> | mira <base.pkl> <dir calendario> <salida*.json>"""
import sys, os, json, glob, urllib.request, numpy as np, pandas as pd
from concurrent.futures import ThreadPoolExecutor
if sys.argv[1] == 'baja':
    import eccodes as ec; D = pd.read_pickle(sys.argv[2]); y = int(sys.argv[3]); out = sys.argv[4]; O = json.load(open(out)) if os.path.exists(out) else {}
    D = D[(D.temp == y) & D.tot.notna() & (D.cub != True) & D.lat.notna()].copy(); D['run'] = (D.t.dt.normalize() - pd.Timedelta(hours=12)); D['f'] = ((D.t.dt.floor('h') - D.run).dt.total_seconds() // 3600).astype(int)
    def leer(u, r=None): return urllib.request.urlopen(urllib.request.Request(u, headers={'Range': r} if r else {}), timeout=60).read()
    def campo(k):
        run, f = k; q = D[(D.run == run) & (D.f == f)]
        if all(str(i) in O for i in q.gid): return 0
        u = f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{run:%Y%m%d}/12/atmos/gfs.t12z.pgrb2.0p25.f{f:03d}'
        for _ in range(3):
            try:
                L = leer(u + '.idx').decode().splitlines(); i = next(i for i, l in enumerate(L) if ':GUST:surface' in l); a, b = int(L[i].split(':')[1]), int(L[i + 1].split(':')[1]) - 1
                m = ec.codes_new_from_message(leer(u, f'bytes={a}-{b}')); z = ec.codes_get_values(m).reshape(721, 1440); ec.codes_release(m); break
            except Exception: z = None
        if z is None: return 1
        for r in q.itertuples():
            Y, X = (90 - r.lat) * 4, (r.lon % 360) * 4; i, j = int(Y), int(X); p, w = Y - i, X - j; J = (j + 1) % 1440
            O[str(r.gid)] = round(2.23694 * float(z[i, j] * (1 - p) * (1 - w) + z[i + 1, j] * p * (1 - w) + z[i, J] * (1 - p) * w + z[i + 1, J] * p * w), 2)
        return 0
    K = sorted({(r.run, r.f) for r in D.itertuples()})
    with ThreadPoolExecutor(8) as e: fa = sum(e.map(campo, K))
    json.dump(O, open(out, 'w')); print(y, 'partidos', len(D), 'campos', len(K), 'fallos', fa, 'con dato', len(O)); sys.exit()
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); F = sys.argv[4:]; sys.argv = sys.argv[:1] + sys.argv[2:4]
from comun import *
G = {}; [G.update(json.load(open(f))) for f in F]; D = carga(*sys.argv[1:3]); D = D[D.tot.notna() & (D.cub != True) & (D.temp >= 2021)]; D['g'] = D.gid.astype(str).map(G); C = D[D.g.notna() & D.raf.notna()]
print('partidos con las dos', len(C), 'correlación', round(np.corrcoef(C.g, C.raf.astype(float))[0, 1], 3), 'media GFS', round(C.g.mean(), 1), 'Open-Meteo', round(C.raf.astype(float).mean(), 1))
n = int((C.raf >= 30).sum()); u = float(np.sort(C.g.values)[-n]); print('Open-Meteo ≥30:', n, '→ umbral GFS', round(u, 1)); X = D[D.g >= u]
pe = lambda d, k: pd.Series(np.where(d.pts < d.tot - k, .909, np.where(d.pts > d.tot - k, -1., 0.)), d.index)
print('PRINCIPAL', tx(inf(X.uM)), '| ½ peor', tx(inf(pe(X, .5))), '| 1 peor', tx(inf(pe(X, 1)))); print('  por temporada', {int(y): tx(inf(q.uM)) for y, q in X.groupby('temp')}); print('  FBS', tx(inf(X.uM[X.fbs])), '| con FCS', tx(inf(X.uM[~X.fbs])))
ds = X.groupby('dia').uM.sum(); print('  z por día', round(ds.sum() / np.sqrt((ds ** 2).sum()), 2))
print('GFS ≥30 fijo', tx(inf(D.uM[D.g >= 30])), '| Open-Meteo ≥30 en los mismos partidos', tx(inf(C.uM[C.raf >= 30])))
print('coinciden', tx(inf(C.uM[(C.g >= u) & (C.raf >= 30)])), '| solo víspera', tx(inf(C.uM[(C.g >= u) & (C.raf < 30)])), '| solo Open-Meteo', tx(inf(C.uM[(C.g < u) & (C.raf >= 30)])))
for v in (20, 25, 28, 32, 35, 40): print(f'  informativo GFS ≥{v}', tx(inf(D.uM[D.g >= v])))
R = X[X.dqu.notna() & X.dtot.notna()]; print('cuota real', tx(inf(pd.Series(np.where(R.pts < R.dtot, R.dqu - 1, np.where(R.pts > R.dtot, -1., 0.))))))
