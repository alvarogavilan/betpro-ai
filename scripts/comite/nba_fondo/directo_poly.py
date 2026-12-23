"""Bloque D1: ganador del partido en directo, Polymarket oct-2024 → dic-2026, operaciones reales. Uso: python3 directo_poly.py <dir>
Señal con la hora real de la jugada + 60 s; compra = primera compra de tomador de ese lado en los 180 s siguientes, + 0,01 + 0,05·p(1−p)."""
import sys
import duckdb, numpy as np, pandas as pd
from comun import Bloque, fase, ganancia
from estado import carga, senales
S = sys.argv[1]; LAT, VEN = 60, 180
K = pd.read_parquet(S + '/pmk.parquet'); K = K[(K.mt == 'moneyline') & (K.ah >= 0)]
c = duckdb.connect(); c.register('k', K[['id', 'gid', 'ah']].astype('int64'))
T = c.execute(f"select k.gid gid, t.t t, case when k.ah=1 then 1-t.l else t.l end hom, t.p p from '{S}/pmb.parquet' t join k on k.id=t.mid order by 1,2").df()
T = {g: (d.t.values, d.hom.values, d.p.values) for g, d in T.groupby('gid')}
G, P, E = carga(S, set(T)); print('partidos', len(P), 'operaciones', sum(len(v[0]) for v in T.values()))
def compra(g, t0, foco):
    t, h, p = T[g]; i = np.searchsorted(t, t0 + LAT); j = np.searchsorted(t, t0 + LAT + VEN); k = np.flatnonzero(h[i:j] == foco)
    return p[i + k[0]] if len(k) else np.nan
R = []
for g, d in P.items():
    r = G.loc[g]; gana = 1 if r.ph > r.pa else 0
    for v, (t, f, i) in senales(r, d, E.get(g, {})).items():
        for n, x in (('comprar', f), ('en contra', 1 - f)):
            p = compra(g, t, x); R.append((v, n, g, r.fecha, p, ganancia(p, float(gana == x), 'p') if .03 <= p <= .97 else np.nan))
R = pd.DataFrame(R, columns='v lado g fecha p y'.split()); R.to_parquet(S + '/r_d1.parquet'); R['et'] = fase(R.fecha, 'dinero')
print('señales sin compra en 3 min', R.p.isna().mean().round(3)); B = Bloque('D1 · ganador en directo (Polymarket)')
for (v, n), d in R.groupby(['v', 'lado']): B.var(v[:2], f'{v} → {n}', d.y, d.g, d.et)
B.resumen()
