"""3a) Incoherencias entre mercados del MISMO partido en Polymarket, antes del inicio. De los mercados principales se saca el precio justo de los
derivados y se mira (1) si el desvío predice el resultado y (2) lo que gana comprar el derivado al precio real cuando vale más según el principal.
 Fútbol: Poisson doble (con ajuste de empates) a 1X2 + total principal → total, equipo, ambos marcan, exacto, hándicap, descanso, 1.ª parte.
 Esports: ganador de la serie → mapa 1 (Bo3/Bo5). Tenis: ganador → 1.er set. EE. UU.: ganador ↔ hándicap (normal). Uso: entre_mercados.py <dir_datos>"""
import sys, os, glob, math, re, time, numpy as np, polars as pl
from scipy.stats import norm, poisson
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
D = sys.argv[1]; M = mercados(D); CPS = [-1440, -360, -60, -10]
F = pl.concat([pl.scan_parquet(f).filter(pl.col('cp').is_in(CPS)).collect() for f in sorted(glob.glob(f'{D}/foto_*.parquet'))]).filter(pl.col('age') < 21600)
X = F.select('mid', 'cp', 'lp', 'e0', 'e1', 'l0', 'l1', 'run').join(M.select('mid', 'kid', 'dep', 'mt', 'l', 'L0', 'g', 'eq1', 'q', 't', 's0', 's1', 'r0', 'gi', 'serie'), on='mid'); del F
G = 11; gr = np.arange(0.15, 4.61, 0.05); g1, g2 = [x.ravel() for x in np.meshgrid(gr, gr, indexing='ij')]; ij = np.arange(G)
PM = poisson.pmf(ij[None, :], gr[:, None]); ix1 = np.repeat(np.arange(len(gr)), len(gr)); ix2 = np.tile(np.arange(len(gr)), len(gr))


def matriz(l1, l2, rho=-0.06):
    a, b = poisson.pmf(ij, l1), poisson.pmf(ij, l2); m = np.outer(a, b)
    m[0, 0] *= 1 - l1 * l2 * rho; m[0, 1] *= 1 + l1 * rho; m[1, 0] *= 1 + l2 * rho; m[1, 1] *= 1 - rho
    return m / m.sum()


MAT = np.stack([matriz(a, b) for a, b in zip(g1, g2)]); I, J = np.meshgrid(ij, ij, indexing='ij')
GH = MAT[:, I > J].sum(1); GD = MAT[:, I == J].sum(1); GA = 1 - GH - GD; GO = {l: MAT[:, I + J > l].sum(1) for l in (0.5, 1.5, 2.5, 3.5, 4.5, 5.5)}
filas = []


def anade(r, q0, fam):
    """derivado r (fila de X) con precio justo q0 para el lado 0"""
    q0 = min(max(float(q0), 0.002), 0.998)
    filas.append((r['kid'], r['mid'], r['cp'], r['gi'], r['dep'], fam, r['L0'], r['lp'], q0, r['e0'], r['e1'], r['l0'], r['l1'], r['r0'], r['run']))


for (kid, cp), g in X.filter(pl.col('dep') == 'futbol').group_by(['kid', 'cp'], maintain_order=True):
    R = g.rows(named=True); p = {r['L0']: r['lp'] for r in R if r['mt'] == 'moneyline'}
    if len(p) < 3 or not {'eq1_si', 'eq2_si', 'empate_si'} <= set(p): continue
    s = p['eq1_si'] + p['eq2_si'] + p['empate_si']
    if not 0.95 < s < 1.07: continue
    to = [r for r in R if r['mt'] == 'totals' and r['l'] in GO and 0.2 < r['lp'] < 0.8]
    if not to: continue
    pr = min(to, key=lambda r: abs(r['lp'] - .5)); h, d, a = p['eq1_si'] / s, p['empate_si'] / s, p['eq2_si'] / s
    err = (GH - h) ** 2 + (GD - d) ** 2 * .5 + (GA - a) ** 2 + (GO[pr['l']] - pr['lp']) ** 2; k = int(err.argmin())
    if err[k] > 0.002: continue
    m = MAT[k]; l1, l2 = g1[k], g2[k]; hm = matriz(l1 * .45, l2 * .45, -0.04)
    for r in R:
        mt, L, l = r['mt'], r['L0'], r['l']
        if mt == 'totals' and r is not pr and l in GO: anade(r, m[I + J > l].sum(), 'otros totales')
        elif mt == 'both_teams_to_score': anade(r, m[1:, 1:].sum(), 'ambos marcan')
        elif mt == 'first_half_totals' and l is not None: anade(r, hm[I + J > l].sum(), 'total 1.ª parte')
        elif mt == 'soccer_halftime_result': anade(r, {'eq1_si': hm[I > J].sum(), 'empate_si': hm[I == J].sum(), 'eq2_si': hm[I < J].sum()}[L], 'resultado al descanso')
        elif mt == 'spreads' and l is not None and l % 1 == .5:
            if r['s0'] == r['eq1']: anade(r, m[I - J + l > 0].sum(), 'hándicap')
            elif r['s1'] == r['eq1']: anade(r, m[J - I + l > 0].sum(), 'hándicap')
        elif mt == 'soccer_team_totals' and l is not None and r['g'] and r['eq1']:
            anade(r, m[I > l].sum() if r['g'].startswith(r['eq1']) else m[J > l].sum(), 'total de equipo')
        elif mt == 'soccer_exact_score':
            z = re.search(r' (\d+) ?- ?(\d+) ', r['q'] or '')
            if z and int(z[1]) < G and int(z[2]) < G: anade(r, m[int(z[1]), int(z[2])], 'marcador exacto')


def serie_a_mapa(P, n):
    f = (lambda x: x * x * (3 - 2 * x)) if n == 3 else (lambda x: x ** 3 * (10 - 15 * x + 6 * x * x)); lo, hi = 0.0, 1.0
    for _ in range(40):
        c = (lo + hi) / 2; lo, hi = (c, hi) if f(c) < P else (lo, c)
    return lo


SD = {'nba': 12.5, 'wnba': 12, 'ncaab': 11, 'ncaaw': 12, 'nfl': 13, 'ncaaf': 16, 'basket': 11.5}
for (kid, cp), g in X.filter(pl.col('dep').is_in(list(SD) + ['esports', 'tenis'])).filter(pl.col('mt').is_in(['moneyline', 'spreads', 'child_moneyline', 'tennis_first_set_winner'])).group_by(['kid', 'cp'], maintain_order=True):
    R = g.rows(named=True); ml = [r for r in R if r['mt'] == 'moneyline' and r['L0'] == 'eqA']
    if len(ml) != 1: continue
    ml = ml[0]; P = ml['lp']; dep = ml['dep']
    if not .03 < P < .97: continue
    for r in R:
        if r is ml or {r['s0'], r['s1']} != {ml['s0'], ml['s1']}: continue
        pp = P if r['s0'] == ml['s0'] else 1 - P
        if r['mt'] == 'child_moneyline' and re.search(r'(Map|Game) 1 ', r['g'] or ''):
            z = re.search(r'BO(\d)', ml['t'] or '')
            if z and z[1] in '35': anade(r, serie_a_mapa(pp, int(z[1])), 'mapa 1')
        elif r['mt'] == 'tennis_first_set_winner': anade(r, serie_a_mapa(pp, 3), '1.er set')
        elif r['mt'] == 'spreads' and dep in SD and r['l'] is not None: anade(r, norm.cdf(norm.ppf(pp) + r['l'] / SD[dep]), 'hándicap desde ganador')
Z = pl.DataFrame(filas, schema=['kid', 'mid', 'cp', 'gi', 'dep', 'fam', 'L0', 'lp', 'q', 'e0', 'e1', 'l0', 'l1', 'r0', 'run'], orient='row', infer_schema_length=None)
ks = Z.group_by('kid').agg(pl.col('dep').first(), pl.col('gi').min()).sort('dep', 'gi').with_columns(u=(pl.int_range(pl.len()) / pl.len()).over('dep')).with_columns(fase=pl.when(pl.col('u') < .5).then(0).when(pl.col('u') < .75).then(1).otherwise(2))
Z = Z.join(ks.select('kid', 'fase'), on='kid'); print('derivados con precio justo', Z.height, 'partidos', ks.height)
print('\n¿El desvío (justo − precio) predice el resultado? y − precio = a + b·desvío (b=1: manda el modelo; b=0: manda el precio)')
for (dep, fam), g in Z.sort('dep', 'fam').group_by(['dep', 'fam'], maintain_order=True):
    x = (g['q'] - g['lp']).to_numpy(); y = (g['r0'] - g['lp']).to_numpy().astype(float); ok = np.abs(x) < .25; x, y, k = x[ok], y[ok], g['kid'].to_numpy()[ok]
    if len(x) < 100: continue
    xc = x - x.mean(); b = (xc * y).sum() / (xc * xc).sum(); e = y - y.mean() - b * xc; _, inv = np.unique(k, return_inverse=True); se = math.sqrt((np.bincount(inv, xc * e) ** 2).sum()) / (xc * xc).sum()
    print(f'  {dep:8s} {fam:24s} n {len(x):7d} partidos {len(set(k)):6d} |desvío| medio {100*np.abs(x).mean():4.1f} pts  b {b:+.2f} (z {b/se:+.1f})  sesgo del modelo {100*(g["q"]-g["r0"]).mean():+.1f} pts')
print('\nComprar el derivado al precio real cuando justo/coste ≥ 1+x (una por mercado y foto; z por partido)')
A = pl.concat([Z.select('kid', 'mid', 'cp', 'dep', 'fam', 'fase', lado=pl.lit(s), e=pl.col(f'e{s}'), t=pl.col(f'l{s}'), q=(pl.col('q') if s == 0 else 1 - pl.col('q')), pago=(pl.col('r0') if s == 0 else 1 - pl.col('r0'))) for s in (0, 1)]).filter(pl.col('e').is_not_null() & pl.col('e').is_between(.03, .97))
A = A.with_columns(c=pl.col('e') + .01 + .05 * pl.col('e') * (1 - pl.col('e'))).with_columns(v=pl.col('q') / pl.col('c') - 1, ret=pl.col('pago') / pl.col('c') - 1)
nv = 0; pas = []; NOM = ['ENTRENO', 'ELEGIR', 'CIEGO']
for (dep, fam), g in A.sort('dep', 'fam').group_by(['dep', 'fam'], maintain_order=True):
    for cp in CPS:
        for x in (.03, .08, .15):
            for lo, hi in ((.03, .97), (.25, .75)):
                y = g.filter((pl.col('cp') == cp) & (pl.col('v') >= x) & pl.col('e').is_between(lo, hi)); s = [est(z['ret'].to_numpy(), z['kid'].to_numpy()) for z in (y.filter(pl.col('fase') == f) for f in range(3))]
                if min(q[1] for q in s) < 30: continue
                nv += 1; ok = s[0][2] > 0 and s[0][3] > 1 and s[1][2] > 0 and s[1][3] > 1
                if ok or (cp == -60 and x == .08 and lo < .1): print(f'  {"PASA" if ok else "    "} {dep:8s} {fam:24s} {cp:6d} min x≥{x:.2f} precio {lo}-{hi} | ' + ' | '.join(f'{NOM[f]} n {s[f][0]} ({s[f][1]} part.) ROI {100*s[f][2]:+.1f} z {s[f][3]:+.1f}' for f in range(3)))
                if ok: pas.append(s[2][3] > 1.65 and s[2][2] > 0)
print(f'variantes {nv} · pasan ENTRENO+ELEGIR {len(pas)} (azar ≤ {nv*.159**2:.1f}) · aprueban CIEGO {sum(pas)}')
