"""PROTOCOLO D: ¿cuánto descuenta el precio el cansancio del visitante? Regresión logística de la victoria local sobre logit(precio) y ventaja de descanso.
Uso: python3 descanso.py <kalshi.pkl> <poly.pkl> <nhl.pkl>. Solo partidos hasta el 22/12/2026 (los del examen en papel no entran)."""
import sys, os, io, contextlib, collections; import numpy as np, pandas as pd
B = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'basket_hockey_mundo'); sys.path.insert(0, B)
def corre(f, argv):
    ns = {'__file__': os.path.join(B, f), '__name__': 'x'}; v = sys.argv; sys.argv = [f] + argv
    with contextlib.redirect_stdout(io.StringIO()): exec(compile(open(os.path.join(B, f)).read(), f, 'exec'), ns)
    sys.argv = v; return ns
K, P = sys.argv[1:3]; k = corre('kalshi.py', [K, P]); p = corre('poly.py', [P]); W = lambda ns, n: {w for w in ns['nz'](n).split() if len(w) > 3}; KI = collections.defaultdict(list)
for i, r in enumerate(k['L']): KI[int(r['gi'] // 10800)].append(i)
def en_k(m):
    A = [W(k, n) for n in m['lados']]
    return any(k['G'][i] == m['g'] and ((A[0] & (b0 := W(k, k['L'][i]['nom'][0])) and A[1] & (b1 := W(k, k['L'][i]['nom'][1]))) or (A[0] & W(k, k['L'][i]['nom'][1]) and A[1] & b0)) for h in (-1, 0, 1) for i in KI[int(m['gi'] // 10800) + h])
X = []
for i in np.where(k['hk'] & ~np.isnan(k['p1']))[0]: X.append((k['p1'][i], k['R1'][i], k['b'][i, 1], k['b'][i, 0], k['SR'][i]))          # precio local, gana, local ayer, visitante ayer
for i in np.where(p['hk'] & ~np.isnan(p['p0']))[0]:
    m = p['ML'][i]
    if m['res'] and m['res'][0] in (0, 1) and p['SR'][i] != 'ahl-2026' and not en_k(m): X.append((p['p0'][i], m['res'][0], p['b2b'][i, 0], p['b2b'][i, 1], p['SR'][i]))
X = pd.DataFrame(X, columns=['p', 'y', 'bl', 'bv', 'liga'])
def ajuste(p, y, bl, bv, nom):
    lg = np.log(np.clip(p, .02, .98) / (1 - np.clip(p, .02, .98))); M = np.c_[np.ones(len(p)), lg, (bv & ~bl).astype(float), (bl & ~bv).astype(float)]; b = np.zeros(4)
    for _ in range(30): q = 1 / (1 + np.exp(-M @ b)); H = (M * (q * (1 - q))[:, None]).T @ M; b += np.linalg.solve(H, M.T @ (y - q))
    se = np.sqrt(np.diag(np.linalg.inv(H))); n1, n2 = int((bv & ~bl).sum()), int((bl & ~bv).sum())
    print(f'{nom}: n {len(p)} · local fresco y visitante cansado (n {n1}): {b[2]:+.3f} ± {se[2]:.3f} (≈{25*b[2]:+.1f} puntos) · al revés (n {n2}): {b[3]:+.3f} ± {se[3]:.3f} · pendiente del precio {b[1]:.2f} · local {b[0]:+.2f}'); return b, se
a = lambda d: (d.p.values, d.y.values.astype(float), d.bl.values.astype(bool), d.bv.values.astype(bool)); b1, s1 = ajuste(*a(X), 'Fuera de la NHL 2025-26'); ajuste(*a(X[X.liga == 'AHL']), '  solo AHL'); ajuste(*a(X[X.liga != 'AHL']), '  sin AHL')
N = pd.read_pickle(sys.argv[3]).sort_values('fecha').reset_index(drop=True); N['fecha'] = pd.to_datetime(N.fecha); u = {}; bl, bv = [], []
for r in N.itertuples():
    for e, o in ((r.h, bl), (r.a, bv)): o.append(e in u and (r.fecha - u[e]).days == 1); u[e] = r.fecha
N['bl'], N['bv'] = bl, bv; N['p'] = (1 / N.qh) / (1 / N.qh + 1 / N.qa); N['y'] = (N.uL > 0).astype(float); N = N[N.p.notna()]
b2, s2 = ajuste(*a(N), 'NHL 2007-26'); [ajuste(*a(N[(N.temp >= x) & (N.temp <= z)]), f'  NHL {x}-{z}') for x, z in ((2007, 2013), (2014, 2019), (2020, 2026))]
g = N[N.bv & ~N.bl]; print(f'  NHL, local fresco contra visitante cansado → local: {100*g.uL.mean():+.1f}% (n {len(g)}, z {g.uL.mean()/g.uL.std()*len(g)**.5:+.2f})', {int(y): round(100 * x.uL.mean()) for y, x in g.groupby('temp')})
for t in (.1, .2):                                                       # combinación: el efecto fuera de la NHL se reparte alrededor del de la NHL con desviación t
    v0 = s2[2] ** 2 + t * t; w = (1 / s1[2] ** 2) / (1 / s1[2] ** 2 + 1 / v0); e = w * b1[2] + (1 - w) * b2[2]; print(f'Tamaño creíble (dispersión entre ligas {t}): {e:+.3f} ± {(1/(1/s1[2]**2+1/v0))**.5:.3f} ≈ {25*e:+.1f} puntos de probabilidad de victoria a cuota pareja ≈ {50*e:+.0f}% de rendimiento antes del margen')
