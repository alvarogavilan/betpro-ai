"""Pruebas para tumbar A2 (trío que pita mucho + modelo 20 % alto → Más). Mismos argumentos que cruce.py. No elige nada: A2 ya está fijada."""
import sys, os; F_ = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cruce.py'); exec(compile(open(F_).read().split("print('\\nKalshi, precio real")[0].replace('__file__', 'F_'), 'c', 'exec'))
D['pred'] = D.pm; dia = D.fecha.astype(str)
def K(m, ret=60, mas=0, tope=5):
    m = np.asarray(pd.Series(m).fillna(False), bool); r = [(i, t, d, c[2], c[0], c[1]) for i, t, d in zip(D.id[m], D.temp[m], dia[m]) for c in [compra(i, ret, 1, mas, tope)] if c]; return pd.DataFrame(r, columns=['id', 't', 'd', 'u', 'p', 'g'])
S = lambda m: pg(B.z.values)[np.asarray(m.fillna(False), bool)]
print('\n1. cortes vecinos: SBR todo (cada partido con el modelo de entreno) | Kalshi')
for qm in (.70, .75, .80, .85, .90):
    c = B.pm[B.temp < 2015].quantile(qm); print(f'  modelo {100 - qm * 100:.0f}% alto', ff(S((B.trio >= alto) & (B.pm >= c))), '|', ff(K((D.trio >= alto) & (D.pm >= c)).u.values))
for qt in (.80, .85, .90, .95):
    c = T.trio[T.id.isin(B.id[B.temp < 2018])].quantile(qt); print(f'  trío {100 - qt * 100:.0f}% que más pita ({c:+.2f})', ff(S((B.trio >= c) & (B.pm >= q0[1]))), '|', ff(K((D.trio >= c) & (D.pm >= q0[1])).u.values))
a2 = (D.trio >= alto) & (D.pm >= q0[1]); A = K(a2); print('2. por separado: trío alto solo', ff(S(B.trio >= alto)), '|', ff(K(D.trio >= alto).u.values)); print('   modelo 20% alto sin trío alto', ff(S((B.trio < alto) & (B.pm >= q0[1]))), '|', ff(K((D.trio < alto) & (D.pm >= q0[1])).u.values)); print('   Más a ciegas Kalshi', ff(K(np.ones(len(D), bool)).u.values))
print('3. precio 3 % peor', ff(A.g.values * (1 + A.u.values) / 1.03 / np.where(A.g > 0, 1, 1) - 1), '| espera 2/4/9 min más', [ff(K(a2, r).u.values) for r in (180, 300, 600)], '| línea 3 puntos más segura', ff(K(a2, 60, 3).u.values), '| horquilla ≤2 / ≤10', ff(K(a2, 60, 0, 2).u.values), ff(K(a2, 60, 0, 10).u.values))
g = A.groupby('d').u.agg(['sum', 'size']); m = A.u.mean(); print('4. z por días %.2f' % (m / (np.sqrt(((g['sum'] - m * g['size']) ** 2).sum()) / len(A))), 'días', len(g), 'verdes %.0f%%' % (100 * (g['sum'] > 0).mean()), 'sin los 3 mejores días', ff(A[~A.d.isin(g['sum'].nlargest(3).index)].u.values), 'por mes', {k: f'{100 * x.u.mean():+.0f}%({len(x)})' for k, x in A.groupby(A.d.str[:7])}, 'precio medio', round(A.p.mean(), 3))
s = (B.trio >= alto) & (B.pm >= q0[1]); W = B[s.fillna(False)]; print('   SBR por temporada', {int(t): f'{100 * pg(x.z.values).mean():+.0f}%({len(x)})' for t, x in W.groupby('temp')}, 'línea 1 punto peor', ff(pg(W.z.values - 1)))
V = K(D.trio.notna()); V = V.merge(D[['id', 'trio', 'pm']], on='id'); V['mes'] = V.d.str[:7]; rg = np.random.default_rng(3); r1, r2 = [], []; n = V.groupby('mes').indices; sel = ((V.trio >= alto) & (V.pm >= q0[1])).values
for _ in range(2000):
    t = V.trio.values.copy(); x = sel.copy()
    for i in n.values(): t[i] = rg.permutation(t[i]); x[i] = rg.permutation(sel[i])
    r1.append(V.u.values[(t >= alto) & (V.pm.values >= q0[1])].mean()); r2.append(V.u.values[x].mean())
real = V.u.values[sel].mean(); print('5. azar, 2.000 repartos por mes: barajando los tríos media %+.1f%%, igualan %.1f%% · eligiendo partidos al azar media %+.1f%%, igualan %.2f%%' % (100 * np.mean(r1), 100 * np.mean(np.array(r1) >= real), 100 * np.mean(r2), 100 * np.mean(np.array(r2) >= real)))
