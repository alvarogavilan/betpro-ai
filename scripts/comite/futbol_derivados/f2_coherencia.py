"""Familia 2: del 1X2 + total principal de Polymarket (media de las 5 últimas operaciones ANTERIORES a la apuesta) sale el modelo de goles
calibrado con football-data; se compra el derivado si prob. − coste ≥ umbral. Sin ningún dato posterior a la operación que se copia."""
import sys, os, glob, json, re, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import *; import modelo as M; from calibra_fd import derivados, logit
pd.set_option('display.width', 220); pd.set_option('display.max_rows', 500)
D = sys.argv[1]; C = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'calib.json')))
x = cargar(D); x = x[~x.nulo].drop(columns=['slug', 'fin', 'fee', 'nulo', 'g', 'n']).reset_index(drop=True)
eq = x.base.str.split(r' vs\.? ', regex=True); x['loc'] = eq.str[0]; x['vis'] = eq.str[1]; x = x[x.vis.notna()]
q = x.q.astype(str); mt = x.mt.astype(str)
empieza = np.array([re.sub(r'^(Will |1st Half Spread: |2nd Half Spread: |Spread: )', '', a).startswith(b) for a, b in zip(q, x['loc'])])
def equipo(a, b):   # texto tras «A vs. B: »
    r = a.split(': ', 1)[-1]; return r.startswith(b)
eql = np.array([equipo(a, b) for a, b in zip(q, x['loc'])]); eqv = np.array([equipo(a, b) for a, b in zip(q, x.vis)])
X_ = q.str.contains('draw|Neither', case=False).values; L = x.linea.values.astype(float)
k = np.full(len(x), None, object)
def pon(sel, f): k[sel] = f(np.where(sel)[0])
t3 = np.where(X_, 'X', np.where(empieza, '1', '2')); ls = np.char.mod('%g', np.nan_to_num(L))
s = (mt == 'moneyline').values; k[s] = t3[s]
s = (mt == 'soccer_halftime_result').values; k[s] = np.char.add('h1', t3[s])
s = (mt == 'soccer_second_half_result').values; k[s] = np.char.add('h2', t3[s])
s = (mt == 'soccer_first_to_score').values; k[s] = np.char.add('fg', t3[s])
for a, b in (('totals', 'o'), ('first_half_totals', 'h1o'), ('second_half_totals', 'h2o')): s = (mt == a).values; k[s] = np.char.add(b, ls[s])
for a, b in (('both_teams_to_score', 'btts'), ('both_teams_to_score_first_half', 'h1btts'), ('both_teams_to_score_second_half', 'h2btts')): k[(mt == a).values] = b
for a, b in (('soccer_team_totals', ''), ('soccer_first_half_team_totals', 'h1'), ('soccer_second_half_team_totals', 'h2')):
    s = (mt == a).values & (eql ^ eqv); k[s] = np.char.add(np.char.add(b, np.where(eql[s], 'ho', 'ao')), ls[s])
la1 = (x.a.astype(str) == x['loc']).values
for a, b in (('spreads', ''), ('first_half_spreads', 'h1'), ('second_half_spreads', 'h2')):
    s = (mt == a).values & (L < 0); k[s] = np.char.add(np.char.add(b, np.where(la1[s], 'hs', 'as')), np.char.mod('%g', -L[s]))
ex = q.str.extract(r'(\d+) - (\d+)')
for a, b in (('soccer_exact_score', 'cs'), ('soccer_first_half_exact_score', 'h1cs')):
    s = (mt == a).values; cs = (b + ex[0] + '-' + ex[1]).values; cs = np.where(pd.isna(cs), 'csotro' if b == 'cs' else None, cs); k[s] = cs[s]
x['k'] = k; x.loc[x.k.isin(['hs0.5', 'as0.5']), 'k'] = x.k.map({'hs0.5': '1', 'as0.5': '2'})
x['par'] = x.par.astype('category').cat.codes.astype('int32')
print('sin clave', mt[x.k.isna()].value_counts().to_dict())
# --- estado de los mercados principales antes de cada operación
pr = x[mt.isin(['moneyline', 'totals'])].drop_duplicates('m')[['m', 'par', 'k', 'gi']]
import gc; gc.collect(); R = []
for f in sorted(glob.glob(D + '/ops/*.gz')):
    try: o = pd.read_csv(f, sep='\t', header=None, names=['m', 'd', 'l', 'o', 'p', 'a'], usecols=['m', 'd', 'l', 'p'], dtype={'m': 'int64', 'd': 'int32', 'l': 'int8', 'p': 'float32'})
    except pd.errors.EmptyDataError: continue
    R.append(o[(o.d >= 0) & o.m.isin(pr.m)])
o = pd.concat(R, ignore_index=True); del R; o['p'] = np.where(o.l == 1, 1 - o.p, o.p); o['t'] = -o.d; o = o.sort_values(['m', 't'], kind='stable')
n_ = o.groupby('m').cumcount().values; cs_ = np.concatenate([[0], np.cumsum(o.p.values.astype('float64'))]); w_ = np.minimum(n_ + 1, 5); i_ = np.arange(1, len(o) + 1)
o['pm'] = ((cs_[i_] - cs_[i_ - w_]) / w_).astype('float32')
o = o[['m', 't', 'pm']].merge(pr[['m', 'par', 'k']], on='m')
o['t'] = o.t.astype('int64'); print('operaciones principales', len(o))
b = x[x.k.notna() & ~mt.isin(['moneyline'])][['par', 'd']].drop_duplicates(); b['t'] = -b.d.astype('int64'); b = b.sort_values('t').reset_index(drop=True)
lineas = {'1': '1', 'X': 'X', '2': '2', 'o1.5': 'o1.5', 'o2.5': 'o2.5', 'o3.5': 'o3.5'}
o = o.sort_values('t')
for kk in lineas:
    y = o[o.k == kk][['t', 'par', 'pm']].rename(columns={'pm': 'P' + kk}); y['T' + kk] = y.t; b = pd.merge_asof(b, y, on='t', by='par')
b = b[b[['P1', 'PX', 'P2']].notna().all(axis=1)]; sm = b.P1 + b.PX + b.P2; b = b[(sm > .9) & (sm < 1.12)]
for c in ('P1', 'PX', 'P2'): b[c] = b[c] / (b.P1 + b.PX + b.P2) if c == 'P2' else b[c] / sm[b.index]
b['P2'] = 1 - b.P1 - b.PX
tl = b[['Po2.5', 'Po1.5', 'Po3.5']].values; dist = np.where(np.isfinite(tl), np.abs(tl - .5), 9) - np.array([.08, 0, 0]); j = dist.argmin(1); b['Lp'] = np.array([2.5, 1.5, 3.5])[j]; b['PO'] = tl[np.arange(len(b)), j]
b = b[b.PO.between(.05, .95)]; del o; print('estados', len(b), flush=True)
def trozo(z):
    lh, la, rho, err = M.ajustar(*[z[c].values.astype(float) for c in ('P1', 'P2', 'PO')], z.Lp.values, it=12)
    return lh, la, rho, err, {a: v.astype('float32') for a, v in derivados(lh, la, rho, C['c1']).items()}
RR = [trozo(b.iloc[i:i + 10000]) for i in range(0, len(b), 10000)]
lh, la, rho, err = [np.concatenate([r[i] for r in RR]) for i in range(4)]; P0 = {a: np.concatenate([r[4][a] for r in RR]) for a in RR[0][4]}; del RR
print('ajuste', len(b), 'ok', (err < .01).mean())
Q = {a: (1 / (1 + np.exp(-(C['ab'].get(a, [0, 1])[0] + C['ab'].get(a, [0, 1])[1] * logit(v))))) for a, v in P0.items()}
b = b.reset_index(drop=True); b['ok'] = err < .01; b['i'] = b.index; b['lt'] = lh + la; b['P1'] = b.P1
y = x[x.k.notna()].merge(b[['par', 'd', 'i', 'ok', 'P1', 'P2', 'Lp', 'lt']], on=['par', 'd']); y = y[y.ok & y.k.isin(list(Q))]
QQ = pd.DataFrame(Q); y['q0'] = QQ.values[y.i.values, QQ.columns.get_indexer(y.k)]; y['pm'] = np.where(y.l == 0, y.q0, 1 - y.q0); y['e'] = y.pm - y.coste
y = y[~((y.k.str.fullmatch(r'o[123]\.5')) & (y.k == 'o' + y.Lp.astype(str)))]
y['grupo'] = y.k.str.replace(r'[ha]([os])\d.*', r'equipo_\1', regex=True).str.replace(r'\d+\.\d+$', '', regex=True).str.replace(r'cs\d-\d|csotro', 'cs', regex=True)
y['lado'] = np.where(y.l == 0, 'Sí/Más', 'No/Menos'); y.drop(columns=['t', 'q']).to_pickle(D + '/F2.pkl')
print('apuestas', len(y), 'partidos', y.par.nunique())
# calibración del modelo frente al mercado (solo ENTRENO+ELEGIR)
z = y[y.f != 'C']; print('Brier mercado', ((z.p - z.gana) ** 2).mean(), 'modelo', ((z.pm - z.gana) ** 2).mean()); g = z.groupby('grupo'); print(pd.DataFrame(dict(n=g.size(), p=g.p.mean(), mod=g.pm.mean(), real=g.gana.mean(), bm=g.apply(lambda s: ((s.p - s.gana) ** 2).mean()), bq=g.apply(lambda s: ((s.pm - s.gana) ** 2).mean()))).round(4).to_string())
F = []
for (gr, la_), gg in y.groupby(['grupo', 'lado']):
    for v in (0, 1, 2):
        h = gg if v == 2 else gg[gg.v == v]
        for u in (-1, 0, .02, .04, .08):
            w = h[h.e > u]
            if w.par.nunique() >= 60: F.append(dict(grupo=gr, lado=la_, v=['2-48h', '<2h', 'todo'][v], u=u, **medir(w)))
for v in (0, 1, 2):
    for u in (0, .02, .04, .08):
        w = y[(y.e > u) & ((y.v == v) | (v == 2))]; F.append(dict(grupo='TODOS', lado='*', v=['2-48h', '<2h', 'todo'][v], u=u, **medir(w)))
r = informe(F, 'F2 coherencia'); r.to_csv(D + '/F2.csv', index=False)
print(r[(r.u == .02) & (r.v == 'todo') | (r.grupo == 'TODOS')].drop(columns=['nC', 'roiC', 'zC', 'pasa', 'aprueba']).round(3).to_string()); print(r[r.pasa].drop(columns=['nC', 'roiC', 'zC', 'aprueba']).round(3).to_string())
