"""Familia M2: modelo ejecutable (ver PROTOCOLO.md, enmienda 2). Todo lo que usa se conoce a la hora programada; la orden va al BSP con límite o al libro.
Uso: python3 -I modelo2.py <dir galgos> <dir trotones> <dir tiempo> <Greyhounds|Harness> <salida.json> [--limpio] [--ciego]"""
import sys, json, numpy as np, pandas as pd, lightgbm as lgb
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from motor import *
DG, DH, DT, tipo, SAL = sys.argv[1:6]; ci = '--ciego' in sys.argv; np.seterr(all='ignore')
X = prepara(tipo, DG, DH, DT, ci); X['bspr'] = X.bsp; ok = X.ok.values & X.pprog.notna().values
X['p'] = X.pprog; X['bsp'] = 1 / X.pprog; X['rk'] = X.groupby('mk').bsp.rank(method='first'); X['rk3'] = X.rk.clip(upper=4); X['ban'] = pd.cut(X.bsp, [1, 2, 3, 5, 8, 15, 30, 1e9], labels=False)
e = np.where(ok, X.f - X.p, 0.0); p0 = np.where(ok, X.p, 0.0); C = {**cats(X, tipo), **cats2(X, tipo)}; k = X.mk.values; F = {}
for nom, v in C.items():
    K = (v[2] if len(v) > 2 else (20, 60))[0]
    for ven in (None, 120):
        se, sp, _ = memoria(X, v[0], np.asarray(v[1]), e, p0, ven); F[f'{nom[:4]}{ven or ""}'] = (se / (sp + K)).astype('float32')
F['lk'] = np.log(X.mid_prog).astype('float32'); F['mov'] = np.log(X.mid_prog / X.vwap).astype('float32'); F['spr'] = np.log(X.ly / X.bk).astype('float32'); F['pos'] = np.log(X.mid_prog / X.pmin).astype('float32'); F['hora'] = (X.prog / 3600).astype('float32')
tv = np.bincount(k, X.vol.fillna(0))[k]; F['tvol'] = np.log1p(tv).astype('float32'); F['din'] = np.log((X.vol / tv).clip(lower=1e-6) * X.vwap).astype('float32')
for c in ['tab', 'n', 'gaps', 'dist', 'rno', 'np', 'dias', 'll', 'vi', 'te', 'rk']: F[c] = X[c].astype('float32').values
if '--limpio' in sys.argv:  # vwap, mínimo y volumen previos incluyen lo casado DESPUÉS de la hora programada: fuga
    for c_ in ('mov', 'pos', 'tvol', 'din'): F.pop(c_)
A = pd.DataFrame(F); del F; f = X.f.values; p = np.clip(p0, 1e-4, .995); of = np.log(p / (1 - p)); y = (f > 0).astype(int)
a = ok & (X.fecha >= '2021-01-01').values & (X.fecha < '2022-10-01').values; b = ok & (X.fase == 'ENTRENO').values & (X.fecha >= '2022-10-01').values
da = lgb.Dataset(A[a], y[a], init_score=of[a]); db = lgb.Dataset(A[b], y[b], init_score=of[b], reference=da)
m = lgb.train(dict(objective='binary', boost_from_average=False, learning_rate=.03, num_leaves=15, min_child_samples=1500, subsample=.7, subsample_freq=1, colsample_bytree=.5, reg_lambda=20, num_threads=2, verbose=-1, seed=7), da, 500, valid_sets=[db], callbacks=[lgb.early_stopping(40, verbose=False)])
q = 1 / (1 + np.exp(-(of + m.predict(A, raw_score=True)))); w = ok & (X.fase == 'ELEGIR').values; ll = lambda z: -np.mean(np.where(y[w] == 1, np.log(z[w]), np.log(1 - z[w]))); pb = np.clip(np.nan_to_num(1 / X.bspr.values, nan=.1), 1e-4, .995)
print(f'{tipo}: árboles {m.best_iteration}, logloss ELEGIR libro {ll(p):.5f} modelo {ll(q):.5f} BSP {ll(pb):.5f}; variables', [(str(v), int(g)) for g, v in sorted(zip(m.feature_importance("gain"), A.columns), reverse=True)[:12]], flush=True)
V = []; c = X.c.values; P = X.bspr.values.astype(float); bv = X.bvol.values; base.COM = c; lib = ok & X.bkpct.between(.99, 1.06).values & X.lypct.between(.94, 1.01).values; just = 1 / X.p.values; fs = X.fase.values
VIEJA = (just >= 20)  # la regla ya conocida solo actúa aquí
def anota(nom, r, w, z):
    res = {}
    for G in FASES[1:3 if ci else 2]:
        i = z & (fs == G) & np.isfinite(r); res[G] = estw(r[i], w[i], k[i]); res[G]['apuestas_mes'] = round(res[G]['n'] / {'ELEGIR': 20.8, 'CIEGO': 20.7}[G])
    return res
fmt = lambda r: ' | '.join(f"{G[:3]} n {x['n']} {x['roi']:+.2f}% z {x['z']:+.2f}" for G, x in r.items())
for lado, us in [('back', (0, .03, .06, .10)), ('lay', (0, .01, .02, .04))]:
    for u in us:
        # back: q(1+(o-1)(1-c))-1 ≥ u  -> o mínimo; lay: ((1-q)(1-c) - q(o-1))/(o-1) ≥ u -> o máximo
        lim = 1 + ((1 + u) / q - 1) / (1 - c) if lado == 'back' else 1 + (1 - q) * (1 - c) / (q + u)
        z = ok & (lim > 1.02) & ((lim < 30) if lado == 'back' else (lim < 60)); r = {}
        for nm, S in [('20€', 34.), ('50€', 85.)]:
            base.S = S; ri, wi = (back_imp if lado == 'back' else lay_imp)(f, P, bv, lim); r[nm] = anota('', ri, wi, z); r[nm + ' sin cuota≥20'] = anota('', ri, wi, z & ~VIEJA)
        t = r['20€']['ELEGIR']; pa = t['n'] >= 300 and t['roi'] > 0 and t['z'] > 1.65; V.append(dict(nombre=f'M2 {tipo} {lado} BSP con límite, ventaja>{u}', pasa=bool(pa), **r))
        print(V[-1]['nombre'], '|| 20€', fmt(r['20€']), '|| 50€', fmt(r['50€']), '|| 20€ sin cuota≥20', fmt(r['20€ sin cuota≥20']), f"|| cabe {t.get('cabe', 0):.0%}", 'PASA' if pa else '', flush=True)
        o = (X.bk if lado == 'back' else X.ly).values.astype(float); z2 = lib & ((o >= lim) & (o < 30) if lado == 'back' else (o <= lim)); rr = (rb if lado == 'back' else rl)(f, o, c); r2 = anota('', rr, np.ones(len(X)), z2); t = r2['ELEGIR']; pa = t['n'] >= 300 and t['roi'] > 0 and t['z'] > 1.65
        V.append(dict(nombre=f'M2 {tipo} {lado} libro hora programada, ventaja>{u}', pasa=bool(pa), libro=r2)); print('   ', V[-1]['nombre'], fmt(r2), 'PASA' if pa else '', flush=True)
json.dump(V, open(SAL, 'w'), ensure_ascii=False); X.assign(q=q)[['mk', 'fecha', 'jor', 'est', 'pista', 'dist', 'tab', 'sel', 'f', 'p', 'q', 'bspr', 'bvol', 'bk', 'ly', 'vwap', 'mid_prog', 'c', 'fase', 'bkpct', 'lypct']].assign(ok=ok).to_parquet(SAL.replace('.json', '.parquet'))
