"""3c) ¿Quién anticipa, Polymarket o Smarkets? y comprar en Smarkets (5 % de comisión, como Betfair) cuando Polymarket da más probabilidad.
Uso: smarkets_analisis.py <smk.parquet> [siguiente]. ENTRENO 11-15/12, ELEGIR 16-18/12, CIEGO 19-21/12."""
import sys, os, math, numpy as np, polars as pl
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import est
A = pl.read_parquet(sys.argv[1]).sort('cid', 't')
if 'siguiente' in sys.argv:   # sensibilidad optimista: Polymarket leído al empezar el barrido siguiente (justo DESPUÉS de la cuota)
    A = A.with_columns(*[pl.col(c).shift(-1).over('cid') for c in ('pa', 'pb')]).drop_nulls(['pa', 'pb'])
A = A.filter((pl.col('back') > 1.01) & (pl.col('pa') - pl.col('pb') <= .04) & pl.col('res').is_in([0.0, 1.0])).with_columns(pm=(pl.col('pa') + pl.col('pb')) / 2)
A = A.with_columns(sm=pl.when(pl.col('lay') > 1).then((1 / pl.col('back') + 1 / pl.col('lay')) / 2), an=pl.when(pl.col('lay') > 1).then(1 / pl.col('back') - 1 / pl.col('lay')))
n0 = A['cid'].n_unique(); mal = A.filter((pl.col('pm') - 1 / pl.col('back')).abs() > .15)['cid'].unique(); A = A.join(pl.DataFrame(dict(cid=mal)), on='cid', how='anti').sort('cid', 't')
print(f'contratos {n0} · descartados por diferencia > 15 pts (mal casados o sin libro) {len(mal)} · filas {A.height} · partidos {A["kid"].n_unique()}')


def reg(x, y, k):
    _, inv = np.unique(k, return_inverse=True); b = (x * y).sum() / (x * x).sum(); e = y - b * x; return b, b / (math.sqrt((np.bincount(inv, x * e) ** 2).sum()) / (x * x).sum())


Q = A.filter(pl.col('an') < .04)
U = Q.group_by('cid').agg(sf=pl.col('sm').last(), pf=pl.col('pm').last(), tf=pl.col('t').last())
P = Q.unique('cid', keep='first', maintain_order=True).join(U, on='cid').filter(pl.col('tf') > pl.col('t') + 3600)
print('\nPrimera foto → última (≥1 h después), horquillas < 4 pts: cuánto se mueve cada uno hacia el otro (0 = nada, 1 = del todo)')
for d, g in [('TODOS', P)] + [(k[0], v) for k, v in P.group_by(['dep'], maintain_order=True)]:
    if g.height < 80: continue
    dif = (g['pm'] - g['sm']).to_numpy(); k = g['kid'].to_numpy(); a = reg(dif, (g['sf'] - g['sm']).to_numpy(), k); b = reg(-dif, (g['pf'] - g['pm']).to_numpy(), k); y = reg(dif, (g['res'] - g['sm']).to_numpy(), k)
    print(f'  {d:24s} contratos {g.height:5d} partidos {g["kid"].n_unique():4d} |dif| {100*np.abs(dif).mean():.2f} pts · Smarkets→Poly {a[0]:+.2f} (z {a[1]:+.1f}) · Poly→Smarkets {b[0]:+.2f} (z {b[1]:+.1f}) · resultado ~ dif {y[0]:+.2f} (z {y[1]:+.1f})')
print('\nComprar en Smarkets la primera vez que Poly × cuota neta (5 %) ≥ 1+x; valor frente a la última cotización de Smarkets')
A = A.with_columns(o=1 + (pl.col('back') - 1) * .95).with_columns(v=pl.col('pm') * pl.col('o') - 1, f=pl.when(pl.col('t') < 1797465600 - 86400).then(0).when(pl.col('t') < 1797638400).then(1).otherwise(2)).filter(pl.col('o') <= 8)
nv = ps = ap = 0
for mer in ('todos', 'Total', 'Full-time result', 'Correct score', 'ganador'):
    for vb in (0, 100):
        for x in (0, .02, .04, .07):
            g = A.filter((pl.col('v') >= x) & (pl.col('vb') >= vb) & (pl.lit(True) if mer == 'todos' else (pl.col('mer').str.contains('^Winner|^Match winner') if mer == 'ganador' else pl.col('mer') == mer))).unique('cid', keep='first', maintain_order=True).join(U.select('cid', 'sf'), on='cid', how='left').with_columns(ret=pl.col('res') * pl.col('o') - 1)
            s = [est(z['ret'].to_numpy(), z['kid'].to_numpy()) for z in (g.filter(pl.col('f') == i) for i in range(3))]; nv += 1; ok = all(q[0] > 20 and q[2] > 0 and q[3] > 1 for q in s[:2]); ps += ok; ap += ok and s[2][3] > 1.65
            cl = [(z['sf'] * z['o'] - 1).mean() for z in (g.filter(pl.col('f') == i) for i in range(3))]
            print(f'  {"PASA" if ok else "    "} {mer:16s} saldo≥{vb:3d} x≥{x:.2f} | ' + ' | '.join(f'n {s[i][0]:4d}/{s[i][1]:3d} ROI {100*s[i][2]:+6.1f} z {s[i][3]:+.1f} valor {100*(cl[i] if cl[i] is not None else float("nan")):+.1f}%' for i in range(3)))
print(f'variantes {nv} · pasan ENTRENO+ELEGIR {ps} · aprueban CIEGO {ap}')
