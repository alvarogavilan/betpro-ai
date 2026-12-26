"""Viento hacia dentro ≥6 mph → Menos en la primavera de la MLB: azar, días, casas y tabla de orientaciones para poder avisar en 2027. Uso: python3 primavera_dentro.py <prim2_v.pkl> <prim_todo.jsonl.gz> <salida orientaciones.json>"""
import sys, os, json, gzip; import numpy as np, pandas as pd
A = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, A); from motor import *; import io, contextlib
D = pd.read_pickle(sys.argv[1]); k = D[D.s.notna() & D.uM.notna()].reset_index(drop=True); m = k.s <= -6; g = k[m]; I = lambda n, x: print(f'{n:44s}', tx(inf(x))); I('regla', g.uM); r = np.random.default_rng(2); c = 0; G = [np.array(x) for x in k.groupby(['sede', 'temp'], dropna=False).indices.values()]
for _ in range(2000):
    s = k.s.values.copy()
    for i in G: s[i] = s[r.permutation(i)]
    c += k.uM.values[s <= -6].mean() >= g.uM.mean()
print('azar dentro de cada parque y temporada:', c, 'de 2000'); d = g.groupby('dia').uM.agg(['sum', 'count']); print('z por día', round(float(d['sum'].sum() / np.sqrt(((d['sum'] - d['count'] * g.uM.mean()) ** 2).sum())), 2), 'días', len(d))
I('solo línea de Bet365', g[g.casa == 'Bet365'].uM); I('solo ESPN BET', g[g.casa == 'ESPN BET'].uM); I('con previsión archivada (2022-25)', g[g.temp >= 2022].uM); I('con ERA5 (2020-21)', g[g.temp <= 2021].uM); I('cuota 1,87 para todos', np.where(g.uM > 0, .87, g.uM)); I('línea una carrera peor', total((g.z + 1).values, g.qo.values, g.qu.values)[0]); I('el Más en esos partidos', g.uO)
print('carreras − línea', round(g.z.mean(), 2), 'frente a', round(k[k.s.abs() < 6].z.mean(), 2), '· cuota media', round(float((g.uM[g.uM > 0] + 1).mean()), 2), '· parques', g.sede.value_counts().to_dict())
