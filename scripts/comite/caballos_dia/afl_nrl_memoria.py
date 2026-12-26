"""AFL/NRL: memoria encogida de (total − línea) y (margen + hándicap) por categoría, solo partidos de días anteriores. Precio real Betfair, 5 %.
Uso: python afl_nrl_memoria.py <ctx.pkl> [--ciego]"""
import sys, numpy as np, pandas as pd
CT = pd.read_pickle(sys.argv[1]); CIEGO = '--ciego' in sys.argv; V = []
def est(o, w):
    r = np.where(w == 1, (o - 1) * .95, -1.); n = len(r); return (n, r.mean() * 100, r.mean() / (r.std(ddof=1) / n ** .5)) if n > 5 else (n, np.nan, np.nan)
for lg, esc in (('AFL', 2.5), ('NRL', 1.)):
    d = CT[lg].copy().reset_index(drop=True); d['T'] = d.gh + d.ga - d.t1_LIN; d['M'] = d.gh - d.ga + d.h1_LIN; tope = 60 if lg == 'AFL' else 24
    d['T'] = d['T'].clip(-tope, tope); d['M'] = d['M'].clip(-tope, tope); d['f'] = np.where(d.anio <= 2022, 'ENT', np.where(d.anio <= 2024, 'ELE', 'CIE')); noc = np.where(d.hloc >= 17, 'n', 'd'); s = d.sede.astype(str)
    vi = pd.cut(d.viento, [-1, 8, 13, 99], labels=False).astype(str); ll = np.where(d.lluvia >= 1, 'm', 's'); ha = d.h.astype(str); aa = d.a.astype(str)
    def mem(cl, y, k):
        q = pd.DataFrame({'c': cl, 'd': d.fecha, 'y': y}); q = q[q.y.notna()]; t = q.groupby(['c', 'd']).y.agg(['sum', 'size']).reset_index().sort_values(['c', 'd']); g = t.groupby('c'); t['S'] = g['sum'].cumsum() - t['sum']; t['N'] = g['size'].cumsum() - t['size']
        r = pd.DataFrame({'c': cl, 'd': d.fecha}).merge(t, on=['c', 'd'], how='left'); return (r.S / (r.N + k)).values
    def mem2(y, k):  # suma de las memorias de los dos equipos (partidos de los dos lados)
        q = pd.concat([pd.DataFrame({'i': d.index, 'c': x, 'd': d.fecha, 'y': y}) for x in (ha, aa)]).sort_values(['c', 'd', 'i']); g = q.groupby('c'); q['yy'] = q.y.fillna(0); q['nn'] = q.y.notna(); q['m'] = (g.yy.cumsum() - q.yy) / (g.nn.cumsum() - q.nn + k); return q.groupby('i').m.sum().reindex(d.index).values
    cat = {'estadio': s, 'estadio×noche': s + noc, 'estadio×viento': s + vi, 'estadio×lluvia': s + ll, 'local': ha, 'pareja': np.where(ha < aa, ha + aa, aa + ha), 'día de semana×noche': pd.to_datetime(d.fecha).dt.dayofweek.astype(str) + noc, 'mes': d.fecha.str[5:7]}
    for k in (5, 10, 20):
        L = [('T', n, mem(c, d['T'], k)) for n, c in cat.items()] + [('T', 'equipos', mem2(d['T'], k))] + [('M', n, mem(c, d['M'], k)) for n, c in cat.items() if n not in ('pareja', 'mes')]
        for y, n, m in L:
            for u in (1, 2, 4):
                a = np.where(m >= u * esc, 1, np.where(m <= -u * esc, 0, np.nan)); pre = 't1' if y == 'T' else 'h1'
                for lado, q in (('ambos', np.isfinite(a)), ('Más/local', a == 1), ('Menos/visita', a == 0)):
                    q = q & d[pre + '_wA'].notna().values & d[pre + '_oA'].notna().values; o = np.where(a == 1, d[pre + '_oA'], d[pre + '_oB']); w = np.where(a == 1, d[pre + '_wA'], 1 - d[pre + '_wA']); r = {f: est(o[q & (d.f == f).values], w[q & (d.f == f).values]) for f in ('ENT', 'ELE')}
                    ok = all(r[f][0] >= 40 and r[f][1] > 0 and r[f][2] > 1 for f in r)
                    if ok and CIEGO: r['CIE'] = est(o[q & (d.f == 'CIE').values], w[q & (d.f == 'CIE').values])
                    V.append((lg, y, n, k, u, lado, ok, r))
P = [v for v in V if v[6]]; print('variantes', len(V), 'pasan', len(P), 'por azar ≈', round(len(V) * .025))
for v in P: print(*v[:6], '|', ' | '.join(f'{f} n {x[0]} ROI {x[1]:+.1f}% z {x[2]:+.2f}' for f, x in v[7].items()))
for v in V:
    if v[3] == 10 and v[4] == 2 and v[5] == 'ambos': print('  ', *v[:3], '|', ' | '.join(f'{f} n {x[0]} ROI {x[1]:+.1f}% z {x[2]:+.2f}' for f, x in v[7].items() if f != 'CIE'))
