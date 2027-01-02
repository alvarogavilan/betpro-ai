"""Enmienda 1: H1-H4 contra las casas y pruebas para tumbarlo."""
import pickle, warnings, numpy as np, pandas as pd, lightgbm as lgb; warnings.filterwarnings('ignore')
from evalua import prob, zd, ST
def carga(f): M = pickle.load(open(f, 'rb')); return M, {c: lgb.Booster(model_str=s) for c, s in M['M3'].items()}
def une(D, M, M3):
    X = D.merge(M['TE'], on=['id', 'j'], suffixes=('_d', '')); X['k'] = (X.lc + .5).astype(int); X['q'] = np.nan
    for c in ST: i = (X.c == c).values; X.loc[i, 'q'] = prob(c, X[i], X.k[i].values, M['MD'], M3) if i.any() else np.nan
    X['y'] = (np.select([X.c == c for c in ST], [X[c] for c in ST]) >= X.k).astype(float); X['mar'] = 1 / X.co + 1 / X.cu - 1; X['po'] = (1 / X.co) / (1 + X.mar); X['f'] = X.f.astype(str); return X
def reglas(X, tit):
    print('\n' + tit, '· filas', len(X), 'jugador-línea', len(X.drop_duplicates(['id', 'j', 'c'])))
    for l, q, o, y in (('Más', X.q, X.co, X.y), ('Menos', 1 - X.q, X.cu, 1 - X.y)):
        for u in (-9, .05, .10):
            m = (q * o - 1 >= u) & o.between(1.3, 4); r = zd((y * o - 1)[m], X.f[m]); print(f'   {l:5s} {"todas " if u < 0 else f"≥{u:.2f} "} ROI {r[1]:+6.1f}% n {r[0]:6d} únicas {len(X[m].drop_duplicates(["id", "j", "c"])):5d} z {r[2]:+.2f} acierto {100 * y[m].mean():.1f} cuota {o[m].mean():.2f}')
if __name__ == '__main__':
    M, M3 = carga('datos/m23.pkl'); D = pd.read_parquet('/home/user/ag_datos/ola2_disciplina_basket/dk_nba.parquet', columns='id casa c j lc co cu'.split()); D = D[D.c.isin(ST) & D.lc.notna() & D.co.notna() & (D.lc % 1 == .5)].drop_duplicates(['id', 'j', 'c', 'casa'], keep='last'); X = une(D, M, M3); X = X[X.mar.between(.03, .12)]; X.to_pickle('/tmp/claude-0/s/121186258727/scratchpad/Xh.pkl')
    for s in (2024, 2025): reglas(X[X.ses == s], f'TEMPORADA {s - 1}-{s}')
    for h in sorted(X.casa.unique()): reglas(X[(X.ses == 2024) & (X.casa == h)], f'2023-24 casa {h}') if (X.casa == h).sum() > 3000 else 0
    nov = ~((X.dv_min.abs() <= 15) & (X.salta == 0) & (X.tit == X.tit_1) & (X.e_n != 1)); reglas(X[~nov], '(b) SIN novedades'); reglas(X[nov], '(b) CON novedades')
    for c in ST: reglas(X[X.c == c], 'estadística ' + c)
    g = X.groupby(['id', 'j', 'c', 'lc']).po; X['otras'] = (g.transform('sum') - X.po) / (g.transform('size') - 1).replace(0, np.nan); d = X[X.otras.notna()]; print('\n(c) desviación de una casa respecto a las demás, misma línea: media abs', (100 * (d.po - d.otras).abs()).mean().round(2), 'puntos'); reglas(d[(d.po - d.otras).abs() <= .01], '(c) cuota igual que las demás (≤1 punto)')
    # 2026
    M, M3 = carga('datos/m25.pkl'); C = pd.read_parquet('datos/C26.parquet').drop_duplicates(['id', 'j', 'c', 'casa', 'lc'], keep='last'); C['u'] = C[['da', 'db']].max(axis=1); Z = une(C, M, M3); Z = Z[(Z.con_parte == 1) & ~Z.est.isin(['Out', 'Doubtful'])]
    K = pd.read_parquet('datos/K.parquet', columns=['id', 'j', 'c', 'k', 'am', 'an']); K['med'] = (K.am + 1 - K.an) / 2; J = Z.merge(K[['id', 'j', 'c', 'k', 'med']], on=['id', 'j', 'c', 'k']); J['tr'] = pd.cut(J.u, [-1e9, -240, -35, 10, 1e9], labels=['<-240', '-240..-35', '-35..+10', 'después'])
    print('\n(d) misma línea en DraftKings y Kalshi'); br = lambda p, y: 1000 * ((p - y) ** 2).mean()
    for t, d in J.groupby('tr'): r = zd(1000 * ((d.po - d.y) ** 2 - (d.med - d.y) ** 2) + 1e-9, d.f); print(f'  hora {t:10s} n {len(d):5d} dif. media abs {100 * (d.po - d.med).abs().mean():.1f} pt · Brier DK {br(d.po, d.y):.1f} Kalshi {br(d.med, d.y):.1f} modelo {br(d.q, d.y):.1f} (DK−Kalshi z {r[2]:+.1f})')
    Z['tr'] = pd.cut(Z.u, [-1e9, -240, -35, 10, 1e9], labels=['<-240', '-240..-35', '-35..+10', 'después'])
    for t in ('-35..+10', '-240..-35', '<-240'): reglas(Z[Z.tr == t], f'(a) DraftKings 2025-26 y 2026-27, hora de la cuota {t} min')
    Z.to_pickle('/tmp/claude-0/s/121186258727/scratchpad/Z26.pkl')
