"""Estudio 1: 2.ª parte según CÓMO fue la 1.ª (ritmo, puntería, faltas). Uso: python3 -I descanso_ritmo.py <dir con um.pkl/un.pkl> <dir_t> [ciego]
Solo con «ciego» se enseñan los resultados del CIEGO, y solo de lo que pasó las dos primeras fases."""
import sys
import numpy as np, pandas as pd
D, DT = sys.argv[1:3]; CIE = len(sys.argv) > 3; G = 1 / 1.1; CORTE = {'m': (2015, 2018), 'n': (2015, 2019)}; NV = [0, 0]; FIN = []
def est(u): return (len(u), 100 * u.mean(), u.mean() / (u.std(ddof=1) / len(u) ** .5)) if len(u) > 20 else (len(u), np.nan, 0.)
def pago(z): return np.where(z > 0, G, np.where(z < 0, -1., 0.))
def var(nom, d, z, m, lado):   # z: a favor del «Más» o del local; lado ±1 por partido
    m = np.asarray(m, bool) & (np.asarray(lado) != 0); u = pago(z * lado)[m]; f = d.fase.values[m]; NV[0] += 1; a, b = est(u[f == 0]), est(u[f == 1]); ok = a[2] > 1 and b[2] > 1; t = f'{nom:62s} ENT n{a[0]:5d} {a[1]:+6.1f}% z{a[2]:+5.2f} | ELE n{b[0]:5d} {b[1]:+6.1f}% z{b[2]:+5.2f}'
    if ok: NV[1] += 1; FIN.append((nom, d, u, f, d.temp.values[m]))
    print(('>> ' if ok else '   ') + t)
def feats(U, lg):
    U = U.sort_values('fecha').reset_index(drop=True).copy()
    for s in 'hv': U[s + '_dpa'], U[s + '_dpm'] = U[s + '_fga'] - U[s + '_tpa'], U[s + '_fgm'] - U[s + '_tpm']; U[s + '_pos'] = U[s + '_fga'] - U[s + '_ore'] + U[s + '_tov'] + .44 * U[s + '_fta']
    # porcentaje normal: media de la liga en los 60 días anteriores (sin contar hoy)
    dia = U.groupby('fecha')[[f'{s}_{c}' for s in 'hv' for c in ('dpa', 'dpm', 'tpa', 'tpm', 'fta', 'ftm')]].sum(); r = dia.rolling('60D', closed='left').sum(); prev = dia.expanding().sum().shift(1)
    for k, a, b, v in (('3', 'tpm', 'tpa', 3), ('2', 'dpm', 'dpa', 2), ('L', 'ftm', 'fta', 1)):
        n = r[f'h_{a}'] + r[f'v_{a}']; q = r[f'h_{b}'] + r[f'v_{b}']; p = (n / q).where(q > 3000, ((prev[f'h_{a}'] + prev[f'v_{a}']) / (prev[f'h_{b}'] + prev[f'v_{b}']))); pp = U.fecha.map(p)
        for s in 'hv': U[f'{s}_s{k}'] = v * (U[f'{s}_{a}'] - pp * U[f'{s}_{b}'])
    for s in 'hv': U[s + '_su'] = U[s + '_s3'] + U[s + '_s2'] + U[s + '_sL']
    for c in ('pos', 's3', 's2', 'sL', 'su', 'tpa', 'ore', 'tov', 'pf', 'fta'): U['T' + c] = U['h_' + c] + U['v_' + c]; U['D' + c] = U['h_' + c] - U['v_' + c]
    if lg == 'm': U.loc[U.temp < 2009, ['Tpos', 'Ttov', 'Dtov', 'Dpos']] = np.nan
    U['fase'] = np.where(U.temp < CORTE[lg][0], 0, np.where(U.temp < CORTE[lg][1], 1, 2)); e = (U.fase == 0) & U.Tpos.notna() & U.to.notna(); b = np.polyfit(U.to[e], U.Tpos[e], 1); U['rit'] = U.Tpos - np.polyval(b, U.to); U['mar'] = U.h1 - U.v1; U['p1'] = U.h1 + U.v1
    # jugadores importantes (≥ 8 puntos por partido, 12 en la NBA, en sus partidos anteriores) con 2 (3) faltas o más al descanso
    J = pd.concat([pd.read_parquet(f'{DT}/j{lg}{y}.parquet').assign(ty=y) for y in range(2008, 2024 if lg == 'n' else 2022)]); J['id'] = J.game_id.astype(int); J = J.merge(U[['id', 'fecha']], on='id'); J = J.sort_values('fecha'); g = J.groupby(['ty', 'athlete_id_1']).pts; J['ant'] = g.cumsum() - J.pts; J['na'] = g.cumcount(); J['imp'] = (J.na >= 4) & (J.ant / J.na.clip(1) >= (8 if lg == 'm' else 12))
    c = J[J.imp & (J.f1 >= (2 if lg == 'm' else 3))].groupby(['id', 'lado']).size().unstack(fill_value=0).reindex(columns=[0, 1], fill_value=0); U['cg_h'] = U.id.map(c[0]).fillna(0); U['cg_v'] = U.id.map(c[1]).fillna(0); U['Tcg'], U['Dcg'] = U.cg_h + U.cg_v, U.cg_h - U.cg_v
    return U
def extremo(U, c, q, m=None):  # umbrales del ENTRENO
    x = U[c][(U.fase == 0) & U[c].notna()]; return x.quantile(q), x.quantile(1 - q)
def ridge(d, F, y, l=300.):
    X = d[F].values.astype(float); mu, sd = X.mean(0), X.std(0) + 1e-9; X = (X - mu) / sd; t = d[y].clip(-30, 30).values; b = np.linalg.solve(X.T @ X + l * np.eye(len(F)), X.T @ (t - t.mean())); return (lambda q: t.mean() + ((q[F].values.astype(float) - mu) / sd) @ b), dict(zip(F, b.round(2)))
for lg in 'mn':
    U = feats(pd.read_pickle(f'{D}/u{lg}.pkl'), lg); U = U[U.to.notna() & U.sp.notna()].reset_index(drop=True); N = {'m': 'UNIV', 'n': 'NBA'}[lg]; e = U[U.fase == 0]
    print(f'\n===== {N}: por fase', U.groupby('fase').size().to_dict(), '· correlación con (2.ª parte − línea) en ENTRENO:'); print('  total  ', {c: round(e[c].corr(e.zt), 3) for c in ('rit', 'Ts3', 'Ts2', 'TsL', 'Tsu', 'Ttpa', 'Tore', 'Ttov', 'Tpf', 'Tfta', 'Tcg', 'p1', 'l2')}); print('  hándicap', {c: round(e[c].corr(e.zs), 3) for c in ('Dpos', 'Ds3', 'Ds2', 'DsL', 'Dsu', 'Dore', 'Dtov', 'Dpf', 'Dfta', 'Dcg', 'mar', 's2')})
    T, H = U.zt.values, U.zs.values; Q = (.10, .05); a = lambda c, v: (U[c] >= v).values; b = lambda c, v: (U[c] <= v).values; mm = lambda hi, lo: np.where(hi, 1, np.where(lo, -1, 0))
    for q in Q:
        k = f'{int(q * 100)}%'; r0, r1 = extremo(U, 'rit', q * 2.5); s0, s1 = extremo(U, 'Tsu', q * 2.5)
        var(f'{N} T1 ritmo alto + mala puntería → Más ({k}·2,5)', U, T, a('rit', r1) & b('Tsu', s0), np.ones(len(U))); var(f'{N} T1 ritmo bajo + buena puntería → Menos ({k}·2,5)', U, T, b('rit', r0) & a('Tsu', s1), -np.ones(len(U)))
        for n, c, bajo, alto in (('T2 triples', 'Ts3', 1, -1), ('T3 puntería total', 'Tsu', 1, -1), ('T4 ritmo', 'rit', -1, 1), ('T5 faltas', 'Tpf', -1, 1)):
            x0, x1 = extremo(U, c, q); var(f'{N} {n} muy bajo → {"Más" if bajo > 0 else "Menos"} ({k})', U, T, b(c, x0), np.full(len(U), bajo)); var(f'{N} {n} muy alto → {"Más" if alto > 0 else "Menos"} ({k})', U, T, a(c, x1), np.full(len(U), alto))
        for n, c, sg in (('H1 contra el que acertó triples', 'Ds3', -1), ('H2 contra el que tuvo puntería', 'Dsu', -1), ('H5 a favor del más castigado en faltas', 'Dpf', 1)):
            x0, x1 = extremo(U, c, q); var(f'{N} {n} ({k} por lado)', U, H, a(c, x1) | b(c, x0), np.where(U[c] > 0, sg, -sg))
    var(f'{N} T6 ≥3 jugadores importantes cargados de faltas → Más', U, T, U.Tcg >= 3, np.ones(len(U)))
    var(f'{N} T7 igualado (≤5) con favorito ≤5 → Más', U, T, (U.mar.abs() <= 5) & (U.sp.abs() <= 5), np.ones(len(U))); var(f'{N} T7 diferencia ≥20 → Menos', U, T, U.mar.abs() >= 20, -np.ones(len(U)))
    x0, _ = extremo(U, 'Tsu', .25); var(f'{N} T8 pista neutral + mala puntería → Menos', U, T, U.neu.astype(bool) & (U.Tsu <= x0), -np.ones(len(U)))
    fv = np.where(U.sp < 0, 1, -1); m3 = -U.Ds3 * fv; var(f'{N} H3 favorito ≥8 que no gana, con triples del rival → favorito', U, H, (U.sp.abs() >= 8) & (U.mar * fv <= 0) & (m3 >= 6), fv)
    var(f'{N} H4 dos o más jugadores cargados que el rival → contra él', U, H, U.Dcg.abs() >= 2, np.where(U.Dcg > 0, -1, 1))
    for nom, y, F in (('T9 modelo total', 'zt', ['rit', 'Ts3', 'Ts2', 'TsL', 'Ttpa', 'Tore', 'Tpf', 'Tfta', 'Tcg', 'p1', 'l2', 'to', 'amar', 'asp']), ('H6 modelo hándicap', 'zs', ['Ds3', 'Ds2', 'DsL', 'Dore', 'Dtov', 'Dpf', 'Dfta', 'Dcg', 'mar', 's2', 'sp'])):
        U['amar'], U['asp'] = U.mar.abs(), U.sp.abs(); V = U[U[F].notna().all(axis=1)].reset_index(drop=True); E = V[V.fase == 0]; f, co = ridge(E, F, y); p = f(V); print('  ', N, nom, co)
        for t in E.temp.unique(): g, _ = ridge(E[E.temp != t], F, y); k = (V.temp == t).values; p[k] = g(V[k])
        pe = p[(V.fase == 0).values]
        for q in Q:
            lo, hi = np.quantile(pe, q), np.quantile(pe, 1 - q)
            if y == 'zt': var(f'{N} {nom} → Menos ({int(q*100)}%)', V, V.zt.values, p <= lo, -np.ones(len(V))); var(f'{N} {nom} → Más ({int(q*100)}%)', V, V.zt.values, p >= hi, np.ones(len(V)))
            else: c = np.quantile(np.abs(pe - pe.mean()), 1 - 2 * q); var(f'{N} {nom} ({int(q*200)}% más claro)', V, V.zs.values, np.abs(p - pe.mean()) >= c, np.sign(p - pe.mean()))
print(f'\nVariantes {NV[0]}, pasan las dos primeras fases {NV[1]} (azar con apuestas justas ~{NV[0] * .025:.1f})')
for nom, d, u, f, t in FIN:
    if CIE: x = u[f == 2]; r = est(x); print('CIEGO', nom, f'n {r[0]} acierta {100 * (x > 0).sum() / (x != 0).sum():.1f}% ROI {r[1]:+.1f}% z {r[2]:+.2f}', ' '.join(f'{y}:{100 * u[(t == y)].mean():+.0f}({(t == y).sum()})' for y in sorted(set(t)) if (f[t == y] == 2).any()))
