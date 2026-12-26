"""Familia M: LightGBM con el BSP como punto de partida y todas las memorias como variables (PROTOCOLO.md, enmienda 1).
Uso: python3 -I modelo.py <dir galgos> <dir trotones> <dir tiempo> <Greyhounds|Harness> <salida.json> [--ciego]"""
import sys, json, numpy as np, pandas as pd, lightgbm as lgb
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from motor import *
DG, DH, DT, tipo, SAL = sys.argv[1:6]; ci = '--ciego' in sys.argv
X = prepara(tipo, DG, DH, DT, ci); C = {**cats(X, tipo), **cats2(X, tipo)}; k = X.mk.values; V = []
for merc, e, p, ok, o, f, vol in [('gan', X.e.values, X.pp.values, X.ok.values, X.bsp.values, X.f.values, X.bvol.values), ('col', X.epl.values, X.ppl.values, X.okp.values, X.pbsp.values, X.fp.values, X.PLACE_BSP_VOLUME.values)]:
    F = {}
    for nom, v in C.items():
        K = (v[2] if len(v) > 2 else (20, 60))[0]
        for ven in (None, 120):
            se, sp, _ = memoria(X, v[0], np.asarray(v[1]), e, p, ven); F[f'{nom[:4]}{ven or ""}'] = (se / (sp + K)).astype('float32')
    F['lb'] = np.log(X.bsp).astype('float32'); F['lpb'] = np.log(X.pbsp.where(X.pbsp > 1)).astype('float32') if merc == 'col' else np.zeros(len(X), 'float32')
    F['mov'] = np.log(X.mid_prog / X.bsp).astype('float32'); F['vw'] = np.log(X.vwap / X.bsp).astype('float32'); F['vol'] = np.log1p(np.nan_to_num(vol)).astype('float32')
    for c in ['tab', 'n', 'gaps', 'dist', 'rno', 'np', 'dias', 'll', 'vi', 'te', 'rk']: F[c] = X[c].astype('float32').values
    A = pd.DataFrame(F); del F; p = np.clip(p, 1e-4, .995); of = np.log(p / (1 - p)); y = (f > 0).astype(int)
    a = ok & (X.fecha >= '2021-01-01').values & (X.fecha < '2022-10-01').values; b = ok & (X.fase == 'ENTRENO').values & (X.fecha >= '2022-10-01').values
    da = lgb.Dataset(A[a], y[a], init_score=of[a]); db = lgb.Dataset(A[b], y[b], init_score=of[b], reference=da)
    m = lgb.train(dict(objective='binary', boost_from_average=False, learning_rate=.03, num_leaves=15, min_child_samples=1500, subsample=.7, subsample_freq=1, colsample_bytree=.5, reg_lambda=20, num_threads=2, verbose=-1, seed=7), da, 500, valid_sets=[db], callbacks=[lgb.early_stopping(40, verbose=False)])
    q = 1 / (1 + np.exp(-(of + m.predict(A, raw_score=True)))); w = ok & (X.fase == 'ELEGIR').values; ll = lambda z: -np.mean(np.where(y[w] == 1, np.log(z[w]), np.log(1 - z[w])))
    print(f'\n{tipo} {merc}: árboles {m.best_iteration}, logloss ELEGIR precio {ll(p):.5f} modelo {ll(q):.5f}; variables', sorted(zip(m.feature_importance("gain").round(), A.columns), reverse=True)[:10])
    c = X.c.values; eb = q * (1 + (o - 1) * (1 - c)) - 1; el = ((1 - q) * (1 - c) - q * (o - 1)) / (o - 1); base.COM = .08; ib = back_imp(f, o, vol); il = lay_imp(f, o, vol)
    for lado, ev, us, fn, (ri, wi) in [('back', eb, (0, .03, .06, .10), rb, ib), ('lay', el, (0, .01, .02, .04), rl, il)]:
        for u in us:
            r = {}
            for G in FASES[1:3 if ci else 2]:
                z = ok & (o < 30) & (ev > u) & (X.fase.values == G); r[G] = est(fn(f[z], o[z], c[z]), k[z]); r[G]['impacto50'] = estw(ri[z], wi[z], k[z])
            t = r['ELEGIR']; pa = t['n'] >= 300 and t['roi'] > 0 and t['z'] > 1.65; V.append(dict(nombre=f'M {tipo} {merc} {lado} ventaja>{u}', pasa=pa, **r)); print(V[-1]['nombre'], ' | '.join(f"{G[:3]} n {x['n']} {x['roi']:+.2f}% z {x['z']:+.2f} (con 50 € propios {x['impacto50']['roi']:+.2f}% z {x['impacto50']['z']:+.2f})" for G, x in r.items()), 'PASA' if pa else '', flush=True)
    del A, da, db
json.dump(V, open(SAL, 'w'), ensure_ascii=False)
