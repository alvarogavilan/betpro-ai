"""Anexo 4: misma regla de viento (≥6 mph de componente) en los partidos que no tenían viento, y robustez. Uso: python3 primavera_confirma.py <prim_v antiguo> <prim_v nuevo> <primavera.jsonl.gz>"""
import sys, os; import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from motor import *
V, D = pd.read_pickle(sys.argv[1]), pd.read_pickle(sys.argv[2]); assert (V.id == D.id).all(); D['nuevo'] = V.s.isna() & D.s.notna()
g = lambda d, u, s=None: (lambda s: np.where(s >= u, d.uO, np.where(s <= -u, d.uM, np.nan)))(d.s.values if s is None else s)
D['g'] = g(D, 6); I = lambda n, x: print(f'{n:44s}', tx(inf(x)))
N = D[D.nuevo]; I('CONFIRMACIÓN, solo partidos nuevos', N.g); I('  nuevos hasta 2023', N[N.f < 3].g); I('  nuevos 2024-25', N[N.f == 3].g); I('CIEGO completo 2024-25', D[D.f == 3].g); I('TODO', D.g)
I('  hacia fuera → Más', D[D.s > 0].g); I('  hacia dentro → Menos', D[D.s < 0].g); B = D[D.s < 0]; I('  dentro → Menos: ENTRENO', B[B.f == 1].g); I('  dentro → Menos: ELEGIR', B[B.f == 2].g); I('  dentro → Menos: CIEGO 2024-25', B[B.f == 3].g); I('  dentro → Menos: solo partidos nuevos', B[B.nuevo].g)
for u in (4, 5, 7, 8, 10): I(f'  dentro → Menos, umbral {u}', np.where(D.s <= -u, D.uM, np.nan))
b_ = B.groupby('sede').g.sum().sort_values().index[-3:]; I('  dentro → Menos, sin los 3 mejores parques', B[~B.sede.isin(b_)].g); I('  dentro → Menos, media carrera peor', np.where(D.s <= -6, total((D.z + .5).values, D.qo.values, D.qu.values)[0], np.nan)); print('  dentro por temporada', {int(y): (int(x.g.notna().sum()), round(float(100 * x.g.mean()), 1)) for y, x in B.groupby('temp')})
print('por temporada', {int(y): (int(x.g.notna().sum()), round(float(100 * x.g.mean()), 1)) for y, x in D.groupby('temp')}, '\npor casa', {c: (int(x.g.notna().sum()), round(float(100 * x.g.mean()), 1)) for c, x in D.groupby('casa')}, '\npor zona', {c: (int(x.g.notna().sum()), round(float(100 * x.g.mean()), 1)) for c, x in D.groupby('lig')})
for u in (4, 5, 7, 8, 10): I(f'  umbral {u}', g(D, u))
I('control: viento < 3, Menos', D[D.s.abs() < 3].uM); I('control: al revés', np.where(D.s >= 6, D.uM, np.where(D.s <= -6, D.uO, np.nan)))
b = D.groupby('sede').g.sum().sort_values().index[-3:]; I('sin los 3 mejores parques', D[~D.sede.isin(b)].g)
z = D.z - np.sign(D.s) * .5; qo, qu = D.qo.values, D.qu.values; uM, uO = total(z.values, qo, qu); I('media carrera peor', np.where(D.s >= 6, uO, np.where(D.s <= -6, uM, np.nan)))
r = np.random.default_rng(1); k = D[D.s.notna() & D.z.notna()].reset_index(drop=True); real = np.nanmean(g(k, 6)); c = 0; G = [np.array(x) for x in k.groupby('sede', dropna=False).indices.values()]
for _ in range(1000):
    s = k.s.values.copy()
    for i in G: s[i] = s[r.permutation(i)]
    c += np.nanmean(g(k, 6, s)) >= real
print(f'azar dentro de cada parque: {c} de 1000 igualan {100*real:+.1f}%'); d = D[D.g.notna()].groupby('dia').g.agg(['sum', 'count']); print('z por día', round(float(d['sum'].sum() / np.sqrt(((d['sum'] - d['count'] * D.g.mean()) ** 2).sum())), 2), '· días', len(d))
