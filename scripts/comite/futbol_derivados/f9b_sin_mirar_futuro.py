"""F8c repetida SIN mirar al futuro: la 1.ª pasada comparaba la cuota de APERTURA del derivado con el modelo sacado del CIERRE del 1X2+total (8
«aprobadas» falsas, +15/+30 %). Aquí el modelo sale de la apertura del 1X2+total."""
import sys, os, gzip, json, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import modelo as M; from base import medir, informe; from calibra_fd import derivados, logit
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'f9_dk_pruebas.py')).read(); exec(src[src.index('def clave(r):'):src.index("g = d[~d.k.isin")])
D = sys.argv[2]; pd.set_option('display.width', 200); R = []
for l in gzip.open(sys.argv[1], 'rt'):
    r = json.loads(l); m = r['m']; o = m.get('open') or {}; dc = lambda z: z.get('decimal') if isinstance(z, dict) else None
    ml = [dc(((m.get(x) or {}).get('open') or {}).get('moneyLine')) for x in ('homeTeamOdds', 'awayTeamOdds')]
    try: t = float((o.get('total') or {}).get('american') or 'nan')
    except ValueError: t = np.nan
    R.append((r['ev'], ml[0], dc(o.get('draw')), ml[1], dc(o.get('over')), dc(o.get('under')), t))
h = pd.DataFrame(R, columns='ev H X A O U L'.split()).drop_duplicates('ev').dropna(); h = h[(h.L % 1 == .5) & (h[list('HXAOU')] > 1).all(axis=1)]
p = M.sin_margen(h[['H', 'X', 'A']].values.astype(float)); o = M.sin_margen(h[['O', 'U']].values.astype(float)); lh, la, rho, err = M.ajustar(p[:, 0], p[:, 2], o[:, 0], h.L.values); ok = err < .01; print('con apertura', len(h), ok.mean())
C = json.load(open(os.path.dirname(os.path.abspath(__file__)) + '/calib.json')); sig = lambda z: 1 / (1 + np.exp(-z)); P = pd.DataFrame({a: sig(C['ab'].get(a, [0, 1])[0] + C['ab'].get(a, [0, 1])[1] * logit(v)) for a, v in derivados(lh, la, rho, C['c1']).items()}, index=h.ev.values)[ok]
d = pd.read_pickle(D + '/dk.pkl'); g = d[(d.i < 2) & ~d.k.isin(['corn', 'eqc', 'corn_h', 'corn_1', 'impar']) & d.ev.isin(P.index)].copy(); g['c'] = [clave(r) for r in g[['k', 'tg', 'eq']].itertuples()]; g = g[g.c.isin(P.columns)]
v = P.values[P.index.get_indexer(g.ev), P.columns.get_indexer(g.c)]; inv = (g.k == 'cero') ^ (g.i == 1); g['pm'] = np.where(inv, 1 - v, v); g['e'] = g.pm * g.o - 1; F = []
for k_, gk in [('TODOS', g)] + list(g.groupby('k')):
    for w in ('apert', 'cierre'):
        for th in (0, .03, .06, .1): F.append(dict(k=k_, w=w, u=th, **medir(gk[(gk.w == w) & (gk.e > th)])))
r = informe(F, 'F8c goles vs modelo de apertura'); r.to_csv(D + '/F8c2.csv', index=False); print(r[(r.k == 'TODOS') | r.pasa].drop(columns=['p', 'g']).round(3).to_string())
