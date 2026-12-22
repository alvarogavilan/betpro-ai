"""Bloque P: props de jugador antes del partido (Kalshi: ask a T−10 min; Polymarket: primera compra de tomador de T−35 min a T+5).
Uso: python3 props.py <dir> <k|p>.  T = hora PREVISTA (el salto real es ~10 min después). DNP: se liquida como lo hizo el mercado."""
import pickle, sys
import numpy as np, pandas as pd
from comun import Bloque, fase, ganancia
from cotiza import Kalshi, Poly, props_kalshi, props_poly
from jugadores import STATS, filas
S, Q = sys.argv[1:3]; F = pd.read_parquet(S + '/jf.parquet'); F['T'] = F.t.astype('datetime64[ns, UTC]').astype('int64') // 10**9
X = props_kalshi(S, F) if Q == 'k' else props_poly(S, F)
U = F.drop_duplicates(['id', 'j']); X = X[['id', 'j', 'c', 'x', 'y', 'tid'] if Q == 'k' else ['id', 'j', 'c', 'x', 'ra', 'rb', 'mid']].merge(U, on=['id', 'j'])
if Q == 'k':
    A = Kalshi(S, X.tid.unique()); q = np.array([A.cot(t, T - 600) for t, T in zip(X.tid, X['T'])]); X['am'], X['an'] = q[:, 1], 1 - q[:, 0]; X['gm'], X['gn'] = X.y, 1 - X.y
    X = X[((X.am + X.an - 1) <= .12) & X.y.notna()]                                       # libro con los dos lados y ≤12 c de horquilla (se ve antes de apostar)
else:
    A = Poly(S, X.mid.unique()); X['am'] = [A.compra(m, 0, T - 2100, T + 300) for m, T in zip(X.mid, X['T'])]; X['an'] = [A.compra(m, 1, T - 2100, T + 300) for m, T in zip(X.mid, X['T'])]; X['gm'], X['gn'] = X.ra, X.rb
X['et'] = fase(X.fecha, 'mercado'); M = pickle.load(open(S + '/proy.pkl', 'rb')); X['q'] = np.nan
for c in STATS:
    k = (X.c == c) & X.e_min.notna()
    if k.any(): X.loc[k, 'q'] = M[c].predict(filas(X[k], c, X.x[k].values))
X['mu'] = .6 * X.apply(lambda r: r['e_' + r.c], axis=1) + .4 * X.apply(lambda r: r['u_' + r.c], axis=1); X['riv_c'] = X.apply(lambda r: r['r_' + r.c], axis=1)
print(Q, 'props con precio', len(X), 'partidos', X.id.nunique(), 'por fase', X.et.value_counts().sort_index().to_dict(), 'filas con partido por fase', X.groupby('et').id.nunique().to_dict())
for l in 'mn': X['y' + l] = [ganancia(p, g, Q) if p == p and .03 <= p <= .97 else np.nan for p, g in zip(X['a' + l], X['g' + l])]; X['e' + l] = (X.q if l == 'm' else 1 - X.q) - X['a' + l] - (.07 if Q == 'k' else .05) * X['a' + l] * (1 - X['a' + l]) - (.01 if Q == 'p' else 0)
X['med'] = np.where(X.am.notna() & X.an.notna(), (X.am + 1 - X.an) / 2, X.am.fillna(1 - X.an)); X.to_parquet(f'{S}/xp_{Q}.parquet')
# línea principal de cada jugador y estadística: la más cercana a 0,5 en ese momento
P = X.assign(d=(X.med - .5).abs()).sort_values('d').drop_duplicates(['id', 'j', 'c']); P = P[P.d <= .22]
B = Bloque(f'P · props antes del partido ({"Kalshi" if Q == "k" else "Polymarket"})'); LN = dict(m='Más', n='Menos'); CN = dict(pts='puntos', reb='rebotes', ast='asistencias', tpm='triples', stl='robos', blk='tapones')
def var(fam, nom, d, lados='mn'):
    for l in lados: B.var(fam, f'{nom} → {LN[l]}', d['y' + l], d.id, d.et)
for c in STATS:
    var('P1 sesgo, línea principal', CN[c], P[P.c == c]); d = X[X.c == c]
    for l in 'mn':
        for a, b in ((.03, .2), (.2, .4), (.4, .6), (.6, .8), (.8, .97)): B.var('P1 sesgo por precio', f'{CN[c]}, precio {a:.2f}-{b:.2f} → {LN[l]}', d['y' + l].where((d['a' + l] >= a) & (d['a' + l] < b)), d.id, d.et)
pr = ['pts', 'reb', 'ast', 'tpm']
for c in pr:
    d = P[(P.c == c) & P.con_parte & P.est.ne('Out')]
    for u in (15, 20, 25): var('P2 compañero ausente en el parte', f'{CN[c]}: baja de un compañero de ≥{u} pts de media', d[d.b_max >= u])
    var('P2 compañero ausente en el parte', f'{CN[c]}: baja ≥15 y él es titular habitual', d[(d.b_max >= 15) & (d.tit_r >= .5)]); var('P2 compañero ausente en el parte', f'{CN[c]}: baja ≥15 y él es suplente habitual', d[(d.b_max >= 15) & (d.tit_r < .5)])
    d = X[(X.c == c) & X.con_parte & X.est.ne('Out') & (X.b_max >= 15) & X.med.between(.15, .4)].sort_values('med', ascending=False).drop_duplicates(['id', 'j']); var('P2 compañero ausente en el parte', f'{CN[c]}: baja ≥15, línea alta (0,15-0,40)', d)
    d = P[P.c == c]
    for u in (10, 14): var('P3 riesgo de paliza', f'{CN[c]}: titular, hándicap ≥{u}', d[(d.sp.abs() >= u) & (d.e_min >= 28)]); var('P3 riesgo de paliza', f'{CN[c]}: suplente, hándicap ≥{u}', d[(d.sp.abs() >= u) & (d.e_min < 24)])
    var('P3 riesgo de paliza', f'{CN[c]}: titular del que pierde por ≥10', d[(d.sp >= 10) & (d.e_min >= 28)])
    var('P4 segundo día seguido', f'{CN[c]}: ≥34 min de media', d[(d.desc == 1) & (d.e_min >= 34)]); var('P4 segundo día seguido', f'{CN[c]}: <34 min', d[(d.desc == 1) & (d.e_min < 34)])
    var('P5 rival', f'{CN[c]}: rival que concede ≥5 % más', d[d.riv_c >= 1.05]); var('P5 rival', f'{CN[c]}: rival que concede ≥5 % menos', d[d.riv_c <= .95])
    if c == 'pts': var('P5 rival', 'puntos: total ≥240', d[d.to_c >= 240]); var('P5 rival', 'puntos: total ≤220', d[d.to_c <= 220])
    for u, w in ((8, 60), (20, 61)): var('P7 vuelta de baja', f'{CN[c]}: primer partido tras ≥{u} días', d[(d.desc >= u) & (d.desc <= w) & (d.nj > 5)])
    var('P9 dudoso en el parte', f'{CN[c]}: «Questionable» en el último parte', d[d.est == 'Questionable']); var('P9 dudoso en el parte', f'{CN[c]}: «Probable» en el último parte', d[d.est == 'Probable'])
    var('P11 racha reciente', f'{CN[c]}: últimos 5 ≥25 % por encima de su media', d[d['u_' + c] >= 1.25 * d['e_' + c]]); var('P11 racha reciente', f'{CN[c]}: últimos 5 ≥25 % por debajo', d[d['u_' + c] <= .75 * d['e_' + c]])
    var('P12 línea contra su media', f'{CN[c]}: línea ≥15 % por encima de su media', d[d.x >= 1.15 * d.mu + .5]); var('P12 línea contra su media', f'{CN[c]}: línea ≥15 % por debajo', d[d.x <= .85 * d.mu - .5])
var('P8 recién traspasado', 'todas: equipo distinto al del último partido', P[P.eq_ult.notna() & (P.eq_ult != P.eq) & (P.nj > 20)])
var('P10 estrellas', 'puntos: media ≥25', P[(P.c == 'pts') & (P.e_pts >= 25)]); var('P10 estrellas', 'puntos: eliminatorias', P[(P.c == 'pts') & (P.tipo == 3)])
for c in pr:
    for l in 'mn':
        for e in (.03, .06, .10):
            d = X[(X.c == c) & (X['e' + l] >= e) & X.con_parte & ~X.est.isin(['Out', 'Doubtful'])].sort_values('e' + l, ascending=False).drop_duplicates(['id', 'j']); B.var('P6 proyección propia', f'{CN[c]}: proyección − precio ≥{e:.2f} → {LN[l]}', d['y' + l], d.id, d.et)
B.resumen()
