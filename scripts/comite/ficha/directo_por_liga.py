"""¿Mejora el directo 1ª parte usar la tasa de cada liga en vez de la global? Validación a ciegas.
Estado: primer minuto 17-26 con exactamente 2 goles en la 1ª parte; y = la 1ª parte acaba con 3+.
Entreno: partidos antes del 2025-07-01. Test: desde 2025-07-01. Modelo liga = global(min) + desplazamiento logit de la liga encogido.
Uso: python3 -I directo_por_liga.py <footballcharts parquet>"""
import sys, json, numpy as np, pandas as pd
d = pd.read_parquet(sys.argv[1])
d = d[d.ht_result.astype(str).str.contains(':')].copy()
d['ht'] = d.ht_result.str.split(':').apply(lambda x: int(x[0]) + int(x[1]))
d['mins'] = d.all_goal_times.fillna('').astype(str).apply(lambda s: sorted(float(x) for x in s.split(',') if x.strip().replace('.', '', 1).isdigit()))
d = d[d.mins.apply(len) == d.total_goals]
rows = []
for r in d.itertuples():
    m1 = r.mins[:r.ht]
    for m in range(17, 27):
        if sum(1 for t in m1 if t <= m) == 2:
            rows.append((r.league, r.match_date, m, int(r.ht >= 3))); break
X = pd.DataFrame(rows, columns=['liga', 'fecha', 'min', 'y'])
tr, te = X[X.fecha < '2025-07-01'], X[X.fecha >= '2025-07-01']
lg = lambda p: np.log(p / (1 - p)); sg = lambda x: 1 / (1 + np.exp(-x))
g = tr.groupby('min').y.mean()
def pred(df, k):
    base = df['min'].map(g).values
    if k is None: return base
    t = tr.assign(b=tr['min'].map(g))
    agg = t.groupby('liga').agg(n=('y', 'size'), y=('y', 'mean'), b=('b', 'mean'))
    off = (agg.n / (agg.n + k)) * (lg(agg.y.clip(.02, .98)) - lg(agg.b))
    return sg(lg(base) + df.liga.map(off).fillna(0).values)
ll = lambda p, y: float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))
print(f'estados: entreno {len(tr)}, test {len(te)} · tasa test {te.y.mean():.3f}')
res = {}
for k in [None, 25, 50, 100, 200, 400]:
    p = pred(te, k); res[str(k)] = ll(p, te.y.values)
    print(f'k={k}: logloss test {res[str(k)]:.5f}')
# ¿cuánto cambia el resultado de apostar? Se apuesta si la cuota de mercado ≥ 1,04/p. Sin cuotas reales: se compara
# el acierto de las apuestas que la regla por liga añade / quita frente a la global, con cuota = 1,04/p_global (la mínima actual).
best = min([k for k in res if k != 'None'], key=lambda k: res[k]); kb = int(best)
pg, pl = pred(te, None), pred(te, kb)
q = 1.04 / pg   # cuota mínima actual (aprox.)
an = te.assign(pg=pg, pl=pl)
mas, menos = an[pl > pg * 1.03], an[pl < pg / 1.03]
for nm, s in [('ligas que el modelo sube (>3 %)', mas), ('ligas que baja (>3 %)', menos)]:
    if len(s): print(f'{nm}: n={len(s)} acierto real {s.y.mean():.3f} vs global {s.pg.mean():.3f} vs liga {s.pl.mean():.3f} · ROI a la cuota mínima global {(s.y * (1.04 / s.pg) - 1).mean():+.3f}')
json.dump(dict(logloss=res, k=kb, n_train=len(tr), n_test=len(te)), open('/dev/stdout', 'w')); print()
