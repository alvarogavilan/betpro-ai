"""Paso sin precio: ¿existe la causa? Velocidad de la ciudad (ediciones anteriores) × estilo → ganador; velocidad → juegos, tie-breaks, 3 sets. Sackmann hasta sep-2025 (antes del primer precio).
Uso: python3 -W ignore fisico.py <vel.pkl>"""
import sys, re, pickle, numpy as np, pandas as pd
from scipy.optimize import minimize
F = pickle.load(open(sys.argv[1], 'rb'))['F']; F = F[(F.f >= '2013-01-01') & (F.f < '2025-10-01')]; F = F[~F.score.astype(str).str.contains('RET|DEF|ABD')]
g = F.score.map(lambda s: [(int(a), int(b)) for a, b in re.findall(r'(\d+)-(\d+)', re.sub(r'\(\d+\)|\[.*?\]', '', str(s)))]); F['jg'] = g.map(lambda x: sum(a + b for a, b in x)); F['ns'] = g.map(len); F['tb'] = g.map(lambda x: sum(a + b == 13 for a, b in x)); F['dif'] = g.map(lambda x: sum(a - b for a, b in x))
F['lta'] = np.log(F.ta); med = F.groupby(['sx', 'su']).lta.transform('mean'); F['v'] = F.lta          # velocidad relativa a su superficie
F['vabs'] = F.v + F.su.map({'hard': 0, 'clay': -.35, 'grass': .2, 'carpe': .2}).fillna(0)
q = F[(F.nt > 1500) & (F.wn > 500) & (F.ln > 500) & (F.nw > 15) & (F.nl > 15)].copy(); print('con ciudad y estilo conocidos', len(q))
def logit(X):
    f = lambda b: np.logaddexp(0, -X @ b).sum(); j = lambda b: -(X.T @ (1 / (1 + np.exp(X @ b)))); r = minimize(f, np.zeros(X.shape[1]), jac=j, method='BFGS'); p = 1 / (1 + np.exp(-X @ r.x)); H = (X * (p * (1 - p))[:, None]).T @ X; return r.x, r.x / np.sqrt(np.diag(np.linalg.inv(H)))
for sx in 'MF':
    d = q[q.sx == sx]; e, es = d.E / 173.7, d.Es / 173.7; ds, dr = d.wsa - d.lsa, d.wra - d.lra; dsw, drw = (d.wsw - d.lsw) * 10, (d.wrw - d.lrw) * 10
    h = lambda a, z: ((a == 'L') & (z == 'R')).astype(float); zu = h(d.wh, d.lh) - h(d.lh, d.wh)
    X = dict(elo=e, elo_sup=es, saca=ds, saca_x_vel=ds * d.v, saca_x_tierra=ds * (d.su == 'clay'), saca_x_hierba=ds * (d.su == 'grass'), saque=dsw, saque_x_vel=dsw * d.v, resto=drw, resto_x_vel=drw * d.v, h2h=(d.h2w - d.h2l).clip(-3, 3), zurdo=zu, zurdo_tierra=zu * (d.su == 'clay'), zurdo_hierba=zu * (d.su == 'grass'))
    b, z = logit(np.column_stack([np.asarray(x, float) for x in X.values()])); print(sx, len(d), ' · '.join(f'{k} {u:+.3f} (z {t:+.1f})' for k, u, t in zip(X, b, z)))
    d3 = d[d.bo.astype(float) == 3]; s_ = d3.wsw + d3.lsw - 0; 
    for su in ('hard', 'clay', 'grass'):
        w = d3[d3.su == su]
        if len(w) < 1500: continue
        A = np.column_stack([np.ones(len(w)), w.v, (w.wsw + w.lsw) * 10, (w.wrw + w.lrw) * 10, w.E.abs() / 100]); 
        for nom, y in (('juegos', w.jg), ('tie-breaks', w.tb), ('3 sets', (w.ns == 3).astype(float))):
            c, *_ = np.linalg.lstsq(A, y.astype(float), rcond=None); res = y - A @ c; se = np.sqrt(res.var() * np.diag(np.linalg.inv(A.T @ A))); print('   ', sx, su, len(w), nom, f'media {y.mean():.2f} · velocidad {c[1]:+.2f} por unidad (z {c[1]/se[1]:+.1f}), sd vel {w.v.std():.2f}; saque suma {c[2]:+.2f} (z {c[2]/se[2]:+.1f})')
