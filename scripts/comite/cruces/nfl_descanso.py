"""Bloque A. Uso: python3 -I nfl_descanso.py <nfl_base.pkl>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import *
D = pd.read_pickle(sys.argv[1]).reset_index(drop=True); T = D.season.values; f = np.where(T <= 2013, 1, np.where(T <= 2017, 2, 3)); e1 = f == 1; zt, zs = D.zt.values, D.zs.values
print('partidos por fase', [int((f == k).sum()) for k in (1, 2, 3)]); print('base Más', tx(est(paga(zt[f < 3]))), 'Menos', tx(est(paga(-zt[f < 3]))), 'local', tx(est(paga(zs[f < 3]))))
# puntos merecidos por equipo: puntos de ataque ~ yardas, jugadas, primeros downs, series, zona roja (ajuste en ENTRENO)
Q = pd.concat([pd.DataFrame({c: D[f'{s}_{c}'] for c in ('yd', 'jug', 'fd', 'ser', 'rz')}).assign(p=D.h1 if s == 'h' else D.v1, x=D[f'{s}_tdx'], e=e1) for s in 'ha']); A = np.c_[np.ones(len(Q)), Q[['yd', 'jug', 'fd', 'ser', 'rz']]]; b = np.linalg.lstsq(A[Q.e], (Q.p - 7 * Q.x)[Q.e], rcond=None)[0]; m = A @ b; print('merecidos: cte, yd, jug, 1.os downs, series, zona roja', b.round(3))
N = len(D); D['mh'], D['ma'] = m[:N], m[N:]; D['lh'] = D.h1 - D.mh; D['la'] = D.v1 - D.ma; D['suerte'] = D.lh + D.la; D['jug'] = D.h_jug + D.a_jug; D['mar'] = D.h1 - D.v1; v = (D.aire & (D.wind >= 10)).values; D['vv'] = np.where(D.aire, D.wind.fillna(0), 0); D['tdx'] = D.h_tdx + D.a_tdx; D['pas'] = (D.h_pas * D.h_jug + D.a_pas * D.a_jug) / D.jug; D['rec'] = np.where(D.hok == 1, -1, np.where(D.hok == 0, 1, np.nan)); q = lambda c, p: np.nanquantile(D[c][e1], p)
R = lambda n, k, z: reg(n, k, z, f, T)
R('A1 viento ≥10 y 1.ª por encima de total/2 → Menos', v & (D.p1 > D.tc / 2), -zt); R('A2 viento ≥10 y por debajo → Menos', v & (D.p1 < D.tc / 2), -zt); R('A3 viento ≥10 y los dos pasadores (≥60 %) → Menos', v & (D.h_pas >= .6) & (D.a_pas >= .6), -zt); R('A4 viento ≥10 y puntos sobre los merecidos (tercio) → Menos', v & (D.suerte >= q('suerte', 2 / 3)), -zt)
R('A5 touchdown de defensa o equipos especiales → Menos', D.tdx > 0, -zt)
for p in (.1, .2):
    R(f'A6 muy por encima de los merecidos {p:.0%} → Menos', D.suerte >= q('suerte', 1 - p), -zt); R(f'A7 muy por debajo de los merecidos {p:.0%} → Más', D.suerte <= q('suerte', p), zt); R(f'A8 pocas jugadas {p:.0%} → Menos', D.jug <= q('jug', p), -zt); R(f'A9 muchas jugadas {p:.0%} → Más', D.jug >= q('jug', 1 - p), zt)
D['amar'] = D.mar.abs(); D['ass'] = D.sc.abs(); D['fg0'] = D.h_fg0 + D.a_fg0; D['tov'] = D.h_int + D.a_int + D.h_fum + D.a_fum; D['yd'] = D.h_yd + D.a_yd
p, w = cv(D, e1, ['suerte', 'jug', 'yd', 'tdx', 'fg0', 'tov', 'pas', 'vv', 'p1', 'l2', 'tc', 'amar', 'ass'], 'zt', 'season'); print('modelo total', w, 'corr validación ENTRENO', np.corrcoef(p[e1], zt[e1])[0, 1].round(3), 'ELEGIR', np.corrcoef(p[f == 2], zt[f == 2])[0, 1].round(3))
for c in (.1, .2): R(f'A10 modelo total {c:.0%} → Menos', p <= np.quantile(p[e1], c), -zt); R(f'A10 modelo total {c:.0%} → Más', p >= np.quantile(p[e1], 1 - c), zt)
r = D.rec.values; R('A11 recibe la 2.ª mitad → a favor', ~np.isnan(r), zs * r); R('A12 recibe la 2.ª mitad con viento ≥10', ~np.isnan(r) & v, zs * r)
d = (D.h_fum - D.a_fum).values; R('A13 perdió ≥2 balones sueltos más → a favor', abs(d) >= 2, zs * np.sign(d)); fav = np.where(D.sc < 0, 1, -1); s = (D.sc.abs() >= 3) & (D.mar * fav <= 0) & ((D.mh - D.ma) * fav > 0); R('A14 favorito ≥3 que no gana y mereció más → favorito', s, zs * fav)
D['ds'] = D.lh - D.la; D['dyd'] = D.h_yd - D.a_yd; D['dtov'] = D.h_int + D.h_fum - D.a_int - D.a_fum; D['dfg'] = D.h_fg0 - D.a_fg0; D['dtd'] = D.h_tdx - D.a_tdx; D['rc0'] = np.nan_to_num(r)
p, w = cv(D, e1, ['ds', 'dyd', 'dtov', 'dfg', 'dtd', 'rc0', 'mar', 's2', 'sc'], 'zs', 'season'); print('modelo hándicap', w, 'corr', np.corrcoef(p[e1], zs[e1])[0, 1].round(3), np.corrcoef(p[f == 2], zs[f == 2])[0, 1].round(3))
for c in (.1, .2): k = np.quantile(abs(p - np.median(p[e1]))[e1], 1 - c); x = p - np.median(p[e1]); R(f'A15 modelo hándicap, {c:.0%} más claro', abs(x) >= k, zs * np.sign(x))
hq, aq = (D.h_qb1 != D.h_qbu) & D.h_qbu.notna() & (D.h_qbu != D.home_qb_id), (D.a_qb1 != D.a_qbu) & D.a_qbu.notna() & (D.a_qbu != D.away_qb_id); R('A16 mariscal cambiado → contra su equipo', hq != aq, zs * np.where(hq, -1, 1)); fin()
