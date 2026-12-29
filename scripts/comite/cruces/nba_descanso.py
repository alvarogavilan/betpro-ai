"""Bloque B: NBA al descanso con el trío. Uso: python3 -I nba_descanso.py <un.pkl> <base.pkl>"""
import sys, os; A = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [A, A + '/../nba_estructural']
from motor import *; from arbitros import tendencias
U = pd.read_pickle(sys.argv[1]); B = pd.read_pickle(sys.argv[2])['nba']; B['id'] = B.id.astype(int); U = U.sort_values('fecha').reset_index(drop=True)
for c in ('fta', 'pf', 'pts', 'fga', 'ore', 'tov', 'tpa', 'tpm', 'fgm', 'ftm'): U[c + '1'] = U['h_' + c] + U['v_' + c]; U[c + 'T'] = U[c + '1'] + U['h_' + c + '2'] + U['v_' + c + '2']
B = B.merge(U[['id', 'ftaT', 'pfT']], on='id', how='left'); B['fta'] = (B.fta_h + B.fta_a).fillna(B.ftaT); B['fou'] = (B.fou_h + B.fou_a).fillna(B.pfT); B = B[B.tipo.isin([2, 3])].sort_values(['fecha', 'id']).reset_index(drop=True)
di = B.groupby('fecha')[['fta', 'fou']].agg(['sum', 'count']).rolling('120D', closed='left').sum()
for c in ('fta', 'fou'): B['r_' + c] = B[c] - B.fecha.map(di[(c, 'sum')] / di[(c, 'count')].where(di[(c, 'count')] > 100))
B['ofic_s'] = B.refs.map(lambda r: '|'.join(sorted(set(r))) if isinstance(r, list) else ''); T = tendencias(B, ['r_fta', 'r_fou']); B = pd.concat([B, T], axis=1); print('partidos', len(B), 'con trío', (B.ofic_s.str.count(r'\|') >= 2).mean().round(3), 'con tiros libres', B.fta.notna().mean().round(3))
c = ['r_fta_rec', 'r_fou_rec', 'r_fta_car', 'r_fou_car']; B.loc[B.r_fta_nmin < 15, c] = np.nan; D = U.merge(B[['id'] + c], on='id', how='left'); print('unidos', len(D), 'con tendencia', D.r_fta_rec.notna().sum())
Y = D.temp.values; f = np.where(Y <= 2014, 1, np.where(Y <= 2018, 2, 3)); e1 = f == 1; z = D.zt.values; print('fases', [int(((f == k) & D.r_fta_rec.notna()).sum()) for k in (1, 2, 3)]); print('tendencia previa frente a tiros libres de la 2.ª parte', D.r_fta_rec.corr(D.ftaT - D.fta1).round(3))
D['pos'] = D.fga1 - D.ore1 + D.tov1 + .44 * D.fta1; m = e1; D['s3'] = 3 * (D.tpm1 - D.tpm1[e1].sum() / D.tpa1[e1].sum() * D.tpa1); D['s2'] = 2 * ((D.fgm1 - D.tpm1) - .49 * (D.fga1 - D.tpa1)); D['p1'] = D.pts1; D['amar'] = (D.h1 - D.v1).abs(); D['ass'] = D.sp.abs()
F = ['pos', 's3', 's2', 'pf1', 'fta1', 'p1', 'l2', 'to', 'amar', 'ass']; p, b = cv(D, e1, F, 'zt', 'temp', l=300.); pt, bt = cv(D, e1, ['r_fta_rec', 'r_fou_rec', 'r_fta_car', 'r_fou_car'], 'zt', 'temp', l=300.); print('modelo', b, '\ntrío', bt, 'corr trío ENTRENO/ELEGIR', [np.corrcoef(pt[q], z[q])[0, 1].round(3) for q in ((f == 1) & ~np.isnan(pt), (f == 2) & ~np.isnan(pt))])
tr = D.r_fta_rec.rank(pct=True) * 0 + D.r_fta_rec / D.r_fta_rec[e1].std() + D.r_fou_rec / D.r_fou_rec[e1].std(); q = lambda x, a: np.nanquantile(x[e1], a); R = lambda n, k, zz: reg(n, k, zz, f, Y)
R('B1 trío alto 20 % → Más', tr >= q(tr, .8), z); R('B2 trío bajo 20 % → Menos', tr <= q(tr, .2), -z); R('B3 trío alto + modelo 20 % alto → Más', (tr >= q(tr, .8)) & (p >= q(p, .8)), z); R('B4 trío bajo + modelo 20 % bajo → Menos', (tr <= q(tr, .2)) & (p <= q(p, .2)), -z)
pj, bj = cv(D, e1, F + c, 'zt', 'temp', l=300.); print('modelo con trío', bj); R('B5 modelo con trío 10 % → Menos', pj <= q(pj, .1), -z); R('B5 modelo con trío 10 % → Más', pj >= q(pj, .9), z); fin()
