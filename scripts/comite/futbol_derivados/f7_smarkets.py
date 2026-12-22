"""Familia 7: Smarkets (cierre, 9-22/12/2026): del 1X2 + más/menos 2,5 (punto medio back/lay) sale la distribución conjunta 1.ª×2.ª parte y se
comparan descanso/final, combinados, márgenes, partes… con el back real (comisión 2 %). OJO: el registro no guarda el resultado de las
selecciones que mueren antes del final; si el mercado tiene resultado, la que falta es perdedora."""
import sys, os, json, re, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import base, modelo as M; from base import medir, informe
D = sys.argv[1]; C = json.load(open(os.path.dirname(os.path.abspath(__file__)) + '/calib.json')); d = pd.read_pickle(D + '/smk.pkl'); pd.set_option('display.width', 200)
d['mid'] = np.where(d.lay.notna() & d.back.notna(), (1 / d.back + 1 / d.lay) / 2, np.nan)
e = d.nom.str.split(' vs ', n=1); d['h'], d['a'] = e.str[0], e.str[1]
w = d[d.s == 'winner']; H = w[w.sel == w.h].set_index('ev').mid; A = w[w.sel == w.a].set_index('ev').mid; X = w[w.sel == 'Draw'].set_index('ev').mid
O = d[(d.s == 'over-under-2.5') & d.sel.str.startswith('Over')].drop_duplicates('ev').set_index('ev').mid
z = pd.concat([H, X, A, O], axis=1, keys=list('HXAO')).dropna(); z = z[~z.index.duplicated()]; s = z.H + z.X + z.A; z = z[s.between(.95, 1.06)]; z[['H', 'X', 'A']] = z[['H', 'X', 'A']].div(z.H + z.X + z.A, axis=0)
lh, la, rho, err = M.ajustar(z.H.values, z.A.values, z.O.values, np.full(len(z), 2.5)); ok = err < .01; z, lh, la, rho = z[ok], lh[ok], la[ok], rho[ok]; c1 = C['c1']; print('partidos', len(z))
i, j, k, l = np.indices((7, 7, 7, 7)).reshape(4, -1); po = lambda x: M.pois(x)[:, :7]
P = po(lh * c1)[:, i] * po(la * c1)[:, j] * po(lh * (1 - c1))[:, k] * po(la * (1 - c1))[:, l]; g, v = i + k, j + l; T = np.ones_like(P)
for a_, b_, t in ((0, 0, 1 - lh * la * rho), (0, 1, 1 + lh * rho), (1, 0, 1 + la * rho), (1, 1, 1 - rho)): T[:, (g == a_) & (v == b_)] = np.clip(t, .01, None)[:, None]
P *= T; P /= P.sum(1, keepdims=True); pos = {ev: n for n, ev in enumerate(z.index)}
sg = lambda x, n: {n[0]: x > 0, n[1]: x < 0, 'Draw': x == 0}
def masc(s, sel, h, a):
    W, W1, W2 = sg(g - v, (h, a)), sg(i - j, (h, a)), sg(k - l, (h, a)); ou = re.search(r'(over|under) ([\d.]+)', sel); tot = lambda t: (t > float(ou[2])) if ou[1] == 'over' else (t < float(ou[2])); b, b1, b2 = (g > 0) & (v > 0), (i > 0) & (j > 0), (k > 0) & (l > 0); p = sel.split(' / ')
    if s == 'half-full': return W1[p[0]] & W[p[1]]
    if s == 'half-time-winner': return W1[sel]
    if s == 'second-half-winner': return W2[sel]
    if s == 'winner-and-btts': return W[p[0]] & (b if p[1] == 'Yes' else ~b)
    if s.startswith('winner-and-over'): return W[p[0]] & tot(g + v)
    if s.startswith('first-half-winner-and-over'): return W1[p[0]] & tot(i + j)
    if s == 'first-half-winner-and-btts': return W1[p[0]] & (b1 if p[1] == 'Yes' else ~b1)
    if s.startswith('btts-and-over'): L = float(s.split('-')[-1]); return (b if p[0] == 'Yes' else ~b) & ((g + v > L) if p[1] == 'Over' else (g + v < L))
    if s == 'both-teams-score': return b if sel == 'Yes' else ~b
    if s == 'btts-first-half': return b1 if sel == 'Yes' else ~b1
    if s == 'btts-second-half': return b2 if sel == 'Yes' else ~b2
    if s == 'btts-both-halves': return (b1 if p[0] == 'Yes' else ~b1) & (b2 if p[1] == 'Yes' else ~b2)
    if s == 'highest-scoring-half': t = i + j - k - l; return {'First Half': t > 0, 'Equal': t == 0, 'Second Half': t < 0}[sel]
    if s == 'odd-even': return (g + v) % 2 == (sel == 'Odd')
    if s == 'goal-range': n = [int(q) for q in re.findall(r'\d+', sel)]; return (g + v >= n[0]) & (g + v <= (n[1] if len(n) > 1 else 99))
    if s in ('correct-score', 'half-time-correct-score'):
        n = re.fullmatch(r'(\d+) - (\d+)', sel); x, y = (g, v) if s[0] == 'c' else (i, j); return (x == int(n[1])) & (y == int(n[2])) if n else None
    if re.match(r'(over-under|first-half|second-half)-[\d.]+$', s) and s != 'over-under-2.5':
        t = g + v if s[0] == 'o' else (i + j if s[0] == 'f' else k + l); L = float(s.split('-')[-1]); return t > L if sel.startswith('Over') else t < L
    return None
R = []
for r in d[d.ev.isin(pos) & d.back.notna()].itertuples(index=False):
    try: q = masc(r.s, r.sel, r.h, r.a)
    except (KeyError, ValueError, TypeError, IndexError): q = None
    if q is not None: R.append((r.ev, r.ini, r.k, r.sel, r.back, r.lay, r.vb, r.win, P[pos[r.ev]][q].sum()))
y = pd.DataFrame(R, columns='par ini k sel o lay vb win pm'.split()); t = pd.to_datetime(y.ini).dt.tz_localize(None); q1, q2 = pd.Timestamp('2026-12-14'), pd.Timestamp('2026-12-18'); y['f'] = np.where(t < q1, 'E', np.where(t < q2, 'L', 'C'))
y['gana'] = y.win.astype(float); y['p'] = 1 / y.o; y['pl'] = np.where(y.win, (y.o - 1) * .98, -1.); y['e'] = y.pm * (1 + (y.o - 1) * .98) - 1; y = y[y.o < 60]
print('cobertura', len(y), 'media p', y.p.mean().round(4), 'modelo', y.pm.mean().round(4), 'real', y.gana.mean().round(4)); F = []
for k_, gk in [('TODOS', y)] + list(y.groupby('k')):
    for u in (-9, 0, .03, .06, .1): 
        h = gk[gk.e > u]
        if len(h): F.append(dict(k=k_, u=u, **medir(h)))
r = informe(F, 'F7 Smarkets'); r.to_csv(D + '/F7.csv', index=False); print(r[(r.k == 'TODOS') | r.pasa].drop(columns=['aprueba']).round(3).to_string())
