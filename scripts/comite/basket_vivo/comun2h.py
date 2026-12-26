"""Tabla única de estadísticas al descanso (y en otros minutos) para el universitario, con todo calculado solo con días anteriores. La usan modelo2h.py y vivo_kalshi.py."""
import glob, re, os
import numpy as np, pandas as pd, warnings; warnings.filterwarnings("ignore")
ST = ['fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm', 'ore', 'dre', 'tov', 'pf', 'pts']
DESDE = 0
def carga(DT, lg='m', corte=20, T=40):
    """estadísticas acumuladas hasta el minuto `corte` y del partido entero (40 min)"""
    B = []
    for f in sorted(glob.glob(f'{DT}/{lg}20*.npz')):
        if int(re.search(r'(\d{4})', os.path.basename(f)).group(1)) < DESDE: continue
        z = np.load(f); X = z['X']; d = pd.DataFrame(dict(id=z['ids'].astype(int), h=z['h'], a=z['a'], nj=z['n'], fecha=pd.to_datetime(z['f']), ty=int(re.search(r'(\d{4})', os.path.basename(f)).group(1))))
        for j, l in enumerate('hv'):
            for i, s in enumerate(ST): d[f'{l}_{s}'] = X[:, corte, j, i].astype(float); d[f'{l}_{s}T'] = X[:, T, j, i].astype(float); d[f'{l}_{s}M'] = X[:, max(corte - 8, 0), j, i].astype(float)
            d['mk_' + l] = z['M'][:, corte, j]
        B.append(d)
    return pd.concat(B).drop_duplicates('id').sort_values(['fecha', 'id']).reset_index(drop=True)
def variables(U, lineas):
    """lineas: DataFrame id,to,sp (previas). Devuelve U con ritmo, puntería y tendencias de los equipos."""
    U = U.merge(lineas, on='id', how='left'); P = {}
    for s in 'hv':
        for x in ('', 'T', 'M'): P[f'{s}_pos{x}'] = U[f'{s}_fga{x}'] - U[f'{s}_ore{x}'] + U[f'{s}_tov{x}'] + .44 * U[f'{s}_fta{x}']; P[f'{s}_dpa{x}'] = U[f'{s}_fga{x}'] - U[f'{s}_tpa{x}']; P[f'{s}_dpm{x}'] = U[f'{s}_fgm{x}'] - U[f'{s}_tpm{x}']
    U = pd.concat([U, pd.DataFrame(P)], axis=1); val = (U.nj > 150) & (U.ty >= 2010) & (U.h_tov + U.v_tov > 3); U['val'] = val
    dia = U[val].groupby('fecha')[[f'{s}_{c}T' for s in 'hv' for c in ('dpa', 'dpm', 'tpa', 'tpm', 'fta', 'ftm')]].sum(); r = dia.rolling('365D', closed='left').sum()
    for k, a, b, v in (('3', 'tpm', 'tpa', 3), ('2', 'dpm', 'dpa', 2), ('L', 'ftm', 'fta', 1)):
        p = (r[f'h_{a}T'] + r[f'v_{a}T']) / (r[f'h_{b}T'] + r[f'v_{b}T']); p = p.where(r[f'h_{b}T'] > 3000).bfill(); pp = U.fecha.map(p)
        for s in 'hv': U[f'{s}_s{k}'] = v * (U[f'{s}_{a}'] - pp * U[f'{s}_{b}'])
    for s in 'hv': U[s + '_su'] = U[s + '_s3'] + U[s + '_s2'] + U[s + '_sL']
    for c in ('pos', 'posT', 'posM', 's3', 's2', 'sL', 'su', 'tpa', 'ore', 'tov', 'pf', 'fta', 'pts'): U['T' + c] = U['h_' + c] + U['v_' + c]; U['D' + c] = U['h_' + c] - U['v_' + c]
    # ritmo esperado: recta de las posesiones hasta el corte frente al total previo, con los partidos de los 365 días anteriores
    q = val & U.to.notna(); e = U[q]; s = pd.DataFrame(dict(n=1., x=e.to, y=e.Tpos, xx=e.to ** 2, xy=e.to * e.Tpos, f=e.fecha)).groupby('f').sum().rolling('365D', closed='left').sum(); b = (s.n * s.xy - s.x * s.y) / (s.n * s.xx - s.x ** 2); a = (s.y - b * s.x) / s.n; ok = s.n > 800
    U['rit'] = U.Tpos - (U.fecha.map(a.where(ok)) + U.fecha.map(b.where(ok)) * U.to)
    # tendencias de cada equipo en la temporada (partidos anteriores): posesiones por mitad, 2.ª − 1.ª, puntos por posesión propios y encajados
    L = []
    for s, o in (('h', 'v'), ('v', 'h')):
        d = U[val][['fecha', 'id', 'ty', 'h' if s == 'h' else 'a']].copy(); d.columns = ['fecha', 'id', 'ty', 'e']; V = U[val]; d['pos'] = V.TposT / 2; d['d2'] = V.TposT - 2 * V.Tpos; d['ef'] = V[f'{s}_ptsT'] / (V.TposT / 2); d['efc'] = V[f'{o}_ptsT'] / (V.TposT / 2); d['f3'] = V[f'{s}_tpaT']; d['ftm'] = V[f'{s}_ftaT'] + V[f'{o}_ftaT']; d['lado'] = s; L.append(d)
    L = pd.concat(L).sort_values(['fecha', 'id']); C = ['pos', 'd2', 'ef', 'efc', 'f3', 'ftm']; m = L.groupby('ty')[C].transform('mean')   # solo para centrar; se corrige abajo con media causal
    lg = L.groupby('fecha')[C].agg(['sum', 'size']); cm = pd.DataFrame({c: lg[(c, 'sum')].rolling('365D', closed='left').sum() / lg[(c, 'size')].rolling('365D', closed='left').sum() for c in C}).bfill()
    for c in C: L[c] = L[c] - L.fecha.map(cm[c])
    g = L.groupby(['ty', 'e']); n = g.cumcount()
    for c in C: L['e_' + c] = (g[c].cumsum() - L[c]) / (n + 5)
    H = L.set_index(['id', 'lado'])[['e_' + c for c in C]].unstack()
    for c in C: U['E' + c] = U.id.map(H[('e_' + c, 'h')]) + U.id.map(H[('e_' + c, 'v')])
    U['Eef'] = U.Eef + U.Eefc; U['mar'] = U.h_pts - U.v_pts; U['p1'] = U.Tpts; U['amar'] = U.mar.abs(); U['asp'] = U.sp.abs(); U['rfin'] = (U.Tpos - U.TposM) - .42 * U.Tpos; return U
def ridge(d, F, y='z', l=300., w=None):
    X = d[F].values.astype(float); mu, sd = X.mean(0), X.std(0) + 1e-9; X = (X - mu) / sd; t = d[y].clip(-30, 30).values; b = np.linalg.solve(X.T @ X + l * np.eye(len(F)), X.T @ (t - t.mean())); m = t.mean()
    return (lambda q: m + ((q[F].values.astype(float) - mu) / sd) @ b), dict(zip(F, np.round(b, 2)))
def est(u): u = np.asarray(u, float); return (len(u), 100 * u.mean(), u.mean() / (u.std(ddof=1) / len(u) ** .5)) if len(u) > 20 else (len(u), np.nan, 0.)
F1 = ['rit', 'Ts3', 'Ts2', 'TsL', 'Ttpa', 'Tore', 'Tpf', 'Tfta', 'p1', 'l2', 'to', 'amar', 'asp']
