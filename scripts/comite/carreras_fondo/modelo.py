"""Familias B (cerrar en el último minuto) y H (modelo conjunto). LightGBM entrenado SOLO en ENTRENO.
Uso: python -I modelo.py <dir parquet> <salida.json> [--ciego]"""
import sys, numpy as np, pandas as pd, lightgbm as lgb
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from base import *
D, SAL = sys.argv[1:3]; CIE = '--ciego' in sys.argv; V = []
def anota(fam, nom, X, m, r, w):
    e = {f: estw(r[m & (X.fase.values == f)], w[m & (X.fase.values == f)], X.mk.values[m & (X.fase.values == f)]) for f in FASES[1:]}
    q = e['ELEGIR']; pasa = q['n'] >= 300 and q['roi'] > 0 and q['z'] > 1; V.append(dict(fam=fam, nombre=nom, pasa=bool(pasa), **e))
    print(f"{fam} {nom:<58}" + ''.join(f"| {f[:3]} n {e[f]['n']:>7} {e[f]['roi']:+6.2f}% z {e[f]['z']:+5.2f} " for f in FASES[1:] if e[f]['n'] >= 20) + ('| PASA' if pasa else ''), flush=True)
for tipo, t in [('Thoroughbreds', 'Caballos'), ('Harness', 'Trotones'), ('Greyhounds', 'Galgos')]:
    X = cargar(D, tipo, CIE); g = X.groupby('sel', sort=False)
    X['e'] = np.where(X.ok, X.f - X.p, 0); X['lb'] = np.log(X.bsp); X['lk'] = np.log(X.mid_prog); X['nprev'] = g.cumcount()
    for c in ['e', 'rk', 'lb', 'fecha', 'dist', 'tab', 'n', 'imin', 'pl']: X['a_' + c] = g[c].shift()
    X['e5'] = g.a_e.transform(lambda s: s.rolling(5, min_periods=1).mean()) if False else X.groupby('sel', sort=False).a_e.transform(lambda s: s.rolling(5, min_periods=1).sum())
    X['dias'] = (X.fecha - X.a_fecha).dt.days.clip(upper=400); X['rd'] = X.dist / X.a_dist; X['a_cerca'] = np.log(X.a_imin.clip(lower=1.01)) - X.a_lb; X['a_pl'] = X.a_pl.astype('float')
    k = X.mk.values; tv = np.bincount(k, X.vol.fillna(0))[k]; X['din'] = np.log((X.vol / tv).clip(lower=1e-6) * X.vwap); X['tvol'] = np.log1p(tv)
    X['mov'] = np.log(X.mid_prog / X.vwap); X['spr'] = np.log(X.ly / X.bk); X['hora'] = X.prog / 3600; X['dow'] = X.fecha.dt.dayofweek
    X['rango'] = np.log(X.pmax / X.pmin); X['pos'] = np.log(X.mid_prog / X.pmin); X['fav'] = X.groupby('mk').mid_prog.transform('min'); X['rkp'] = X.groupby('mk').mid_prog.rank()
    for c in ['est', 'clase', 'pista']: X['c_' + c] = pd.factorize(X[c].fillna(''), sort=True)[0]
    pre = ['lk', 'tab', 'n', 'gaps', 'dist', 'rno', 'nprev', 'a_e', 'e5', 'a_rk', 'a_lb', 'dias', 'rd', 'a_tab', 'a_n', 'a_cerca', 'a_pl', 'hora', 'dow', 'fav', 'rkp', 'spr', 'c_est', 'c_clase', 'c_pista']
    fin = pre + ['lb', 'din', 'tvol', 'mov', 'rango', 'pos']
    par = dict(learning_rate=.03, num_leaves=15, min_child_samples=1500, subsample=.7, subsample_freq=1, colsample_bytree=.7, reg_lambda=20, num_threads=1, verbose=-1, seed=7)
    tr = (X.fase == 'ENTRENO').values; ini = (X.fecha < '2022-10-01').values; ok = X.ok.values & X.mid_prog.notna().values
    cat = ['c_est', 'c_clase', 'c_pista']
    # H: probabilidad de ganar partiendo del BSP; los últimos 8 meses de ENTRENO deciden el nº de árboles
    A = X[fin].astype('float32'); of = np.log(X.p / (1 - X.p)).values; y = X.w.astype(int).values
    a = tr & ini & ok; b = tr & ~ini & ok
    da = lgb.Dataset(A[a], y[a], init_score=of[a], categorical_feature=cat); db = lgb.Dataset(A[b], y[b], init_score=of[b], reference=da)
    m = lgb.train(dict(par, objective='binary', boost_from_average=False), da, 600, valid_sets=[db], callbacks=[lgb.early_stopping(40, verbose=False)])
    pm = 1 / (1 + np.exp(-(of + m.predict(A, raw_score=True)))); s = np.bincount(k, np.nan_to_num(np.where(ok, pm, X.p))); pm = pm / s[k]
    q = ok & (X.fase == 'ELEGIR').values; ll = lambda p: -np.mean(np.where(y[q] == 1, np.log(p[q]), np.log(1 - p[q]))); print(f'\n{t}: H árboles {m.best_iteration}, logloss ELEGIR BSP {ll(X.p.values):.5f} modelo {ll(pm):.5f}')
    ev = pm * (1 + (X.bsp.values - 1) * (1 - COM)) - 1; evl = ((1 - pm) * (1 - COM) - pm * (X.bsp.values - 1)) / (X.bsp.values - 1)
    rb, wb = back_imp(X.f, X.bsp, X.bvol); rl, wl = lay_imp(X.f, X.bsp, X.bvol)
    for th in (.0, .03, .06, .10): anota('H', f'{t} modelo, back al BSP si ventaja >{th:.0%} (BSP<30)', X, ok & (ev > th) & (X.bsp < 30).values, rb, wb)
    for th in (.0, .01, .02, .04): anota('H', f'{t} modelo, lay al BSP si ventaja >{th:.0%} (BSP<30)', X, ok & (evl > th) & (X.bsp < 30).values, rl, wl)
    # B: predecir ln(BSP/precio de la hora programada) solo con lo sabido a esa hora
    lib = ok & X.bkpct.between(.99, 1.06).values & X.lypct.between(.94, 1.01).values; z = (X.lb - X.lk).clip(-1, 1).values; A2 = X[pre].astype('float32')
    a &= lib; b &= lib; da = lgb.Dataset(A2[a], z[a], categorical_feature=cat); db = lgb.Dataset(A2[b], z[b], reference=da)
    m2 = lgb.train(dict(par, objective='l2'), da, 600, valid_sets=[db], callbacks=[lgb.early_stopping(40, verbose=False)]); ph = m2.predict(A2)
    q = lib & (X.fase == 'ELEGIR').values; print(f'  B árboles {m2.best_iteration}, correlación previsto-real ELEGIR {np.corrcoef(ph[q], z[q])[0, 1]:.3f}')
    un = np.ones(len(X)); gb = (X.bk / X.bsp - 1).values; gl = (1 - X.ly / X.bsp).values
    neto = lambda r: np.where(r > 0, r * (1 - COM), r)
    for th in (.03, .06, .10):
        anota('B', f'{t} back programada + lay al BSP si se prevé acortar >{th:.0%}', X, lib & (np.log(X.bk.values) - X.lk.values - ph > th) & (X.bsp < 30).values, neto(gb), un)
        anota('B', f'{t} lay programada + back al BSP si se prevé alargar >{th:.0%}', X, lib & (ph - (np.log(X.ly.values) - X.lk.values) > th) & (X.bsp < 30).values, neto(gl), un)
    del X, A, A2, da, db
json.dump(V, open(SAL, 'w'), ensure_ascii=False, indent=0); print('variantes', len(V), 'pasan', sum(v['pasa'] for v in V))
