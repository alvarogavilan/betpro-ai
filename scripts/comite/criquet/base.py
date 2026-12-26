"""Rasgos conocidos ANTES de cada partido (Elo, par y ventaja de perseguir del estadio con memoria, fuerza de jugadores) para todos los T20.
python3 -I base.py <tabla.pkl> <salida.pkl>"""
import sys, numpy as np, pandas as pd
from collections import defaultdict
D = pd.read_pickle(sys.argv[1]); OV = sys.argv[3] if len(sys.argv) > 3 else 'T20'
D = D[D.tipo.isin(['T20', 'IT20'] if OV == 'T20' else ['ODI', 'ODM']) & D.eq2.notna()].copy(); N = 20 if OV == 'T20' else 50; BL = N * 6
D['f'] = pd.to_datetime(D.fecha); D['vk'] = D.sede.str.split(',').str[0].str.strip().str.lower() + '|' + D.g
E = defaultdict(lambda: 1500.); nE = defaultdict(int)
comp = defaultdict(lambda: [0., 0.]); ven = defaultdict(list); vch = defaultdict(list); umpm = defaultdict(list)
B = defaultdict(lambda: [0., 0.]); W = defaultdict(lambda: [0., 0., 0.]); base = defaultdict(lambda: [7.3 if N == 20 else 5., 120.]); H = 730.
out = []
for fe, G in D.groupby('f', sort=True):
    pend = []
    for r in G.itertuples():
        a, b = (r.eq1, r.g), (r.eq2, r.g); hoy = fe.toordinal()
        p1 = 1 / (1 + 10 ** ((E[b] - E[a]) / 400)); ck = (r.ev, r.g); gc = comp[r.g]
        cm = (comp[ck][0] + 6 * (gc[0] / gc[1] if gc[1] else (150 if N == 20 else 230))) / (comp[ck][1] + 6)
        def mem(L, k):
            w = [0.5 ** ((hoy - d) / H) for d, v in L]; return sum(x * v for x, (d, v) in zip(w, L)) / (sum(w) + k) if L else 0.
        par = mem(ven[r.vk], 6); cha = mem(vch[r.vk], 20); rpb = base[r.g][0] / 6
        def sq(once, d):
            z = []; 
            for p in once: z.append(d(p))
            return z
        eb = lambda p: B[(p, r.g)][0] / (B[(p, r.g)][1] + 120); ew = lambda p: W[(p, r.g)][0] / (W[(p, r.g)][1] + 120)
        o1, o2 = r.once.get(r.eq1, []), r.once.get(r.eq2, [])
        s1 = sum(sorted((eb(p) for p in o1), reverse=True)[:7]) - sum(sorted(ew(p) for p in o1)[:5]) ; s2 = sum(sorted((eb(p) for p in o2), reverse=True)[:7]) - sum(sorted(ew(p) for p in o2)[:5])
        prev = [d for d, v in ven[r.vk]]
        out.append(dict(id=r.id, elo1=p1, nelo=min(nE[a], nE[b]), cm=cm, par=par, cha=cha, sq1=s1, sq2=s2, nven=len(prev), n21=sum(hoy - d <= 21 for d in prev), dult=hoy - prev[-1] if prev else 999,
                        rb={p: eb(p) for p in o1 + o2}, rw={p: ew(p) for p in o1 + o2}, nw={p: W[(p, r.g)][1] for p in o1 + o2}))
        pend.append((r, a, b, p1, cm, hoy))
    for r, a, b, p1, cm, hoy in pend:
        ok = r.gan in (r.eq1, r.eq2) or r.elim in (r.eq1, r.eq2)
        if ok:
            w1 = 1. if (r.gan or r.elim) == r.eq1 else 0.; k = 32 if min(nE[a], nE[b]) < 15 else 20
            E[a] += k * (w1 - p1); E[b] -= k * (w1 - p1); nE[a] += 1; nE[b] += 1; vch[r.vk].append((hoy, (1 - w1) - (1 - p1)))
        if (r.b1 >= BL or r.w1 >= 10) and not r.met and r.overs == N:
            ven[r.vk].append((hoy, r.r1 - cm)); comp[(r.ev, r.g)][0] += r.r1; comp[(r.ev, r.g)][1] += 1
            comp[(r.ev, r.g)][0] *= .985; comp[(r.ev, r.g)][1] *= .985; comp[r.g][0] = comp[r.g][0] * .998 + r.r1; comp[r.g][1] = comp[r.g][1] * .998 + 1
        elif not ven[r.vk]: pass
        tr = tb = 0
        for k in (1, 2):
            for p, (x, y) in getattr(r, f'bat{k}').items(): tr += x; tb += y
        m = base[r.g]; rb = (tr + 1e-9) / max(tb, 1); ref = .5 * rb + .5 * m[0] / 6 if tb > 60 else m[0] / 6   # medio partido, media general: corrige por la cancha
        if tb: m[0] = m[0] * .998 + rb * 6 * .002
        for k in (1, 2):
            for p, (x, y) in getattr(r, f'bat{k}').items(): u = B[(p, r.g)]; u[0] = u[0] * .97 + x - ref * y; u[1] = u[1] * .97 + y
            for p, (x, y, z) in getattr(r, f'bol{k}').items(): u = W[(p, r.g)]; u[0] = u[0] * .97 + x - (ref + .05) * y - 0 * z; u[1] = u[1] * .97 + y; u[2] = u[2] * .97 + z
F = pd.DataFrame(out); D = D.merge(F, on='id'); D.to_pickle(sys.argv[2])
q = D[(D.fecha > '2015') & D.gan.notna() & (D.nelo >= 10)]; w = (q.gan == q.eq1).astype(float)
print(len(D), len(q)); X = np.c_[np.log(q.elo1 / (1 - q.elo1)), q.sq1 - q.sq2, q.cha, q.par]
from sklearn.linear_model import LogisticRegression
m = LogisticRegression(C=1e3).fit(X[:len(X) // 2], w[:len(X) // 2]); p = m.predict_proba(X[len(X) // 2:])[:, 1]; w2 = w[len(X) // 2:]
print('coef', m.coef_.round(2), 'logloss elo', -np.mean(w2 * np.log(q.elo1[len(X) // 2:]) + (1 - w2) * np.log(1 - q.elo1[len(X) // 2:])).round(4), 'todo', -np.mean(w2 * np.log(p) + (1 - w2) * np.log(1 - p)).round(4))
z = q[(q.b1 >= BL) | (q.w1 >= 10)]; z = z[z.nven >= 5]; print('par estadio: pendiente r1-cm ~ par', np.polyfit(z.par, z.r1 - z.cm, 1).round(2), 'corr', np.corrcoef(z.par, z.r1 - z.cm)[0, 1].round(3))
