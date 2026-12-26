"""Modelo de victoria del que persigue (descanso y 2.ª entrada), elegido por log-pérdida en cricsheet SIN precios.  python3 -I modelo.py <t20.pkl>"""
import sys, warnings, numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler, PolynomialFeatures
from sklearn.pipeline import make_pipeline
from sklearn.ensemble import HistGradientBoostingClassifier
warnings.filterwarnings('ignore')
def estado(D, ovs, N=20):
    """una fila por partido y over completo de la 2.ª entrada (0 = descanso)"""
    R = []; lg = lambda p: np.log(p / (1 - p))
    for r in D.itertuples():
        w = r.gan if isinstance(r.gan, str) else r.elim
        y = 1. if w == r.eq2 else 0. if w == r.eq1 else np.nan; par = r.cm + r.par
        b2 = sorted((r.rb.get(p, 0.) for p in r.once.get(r.eq2, [])), reverse=True); best = sum(b2[:7])
        bo = sorted(((r.rw.get(p, 0.), p) for p in r.once.get(r.eq1, []) if r.nw.get(p, 0) > 60)); q5 = sum(v for v, p in bo[:5]) / 5 if bo else 0.
        us = {}; ya = set(); mx = max(r.cum2) if r.cum2 else 0
        for o in range(0, N):
            if o > 0:
                if o > len(r.lan2) or o > mx: break
                us[r.lan2[o - 1]] = us.get(r.lan2[o - 1], 0) + 1; ya |= set(r.ent2[o - 1])
            if o not in ovs: continue
            run, wk = r.cum2.get(o, (None, None)) if o else (0, 0)
            if run is None or run > r.r1 or wk >= 10: continue
            bl = (N - o) * 6; falta = r.r1 + 1 - run; mxo = N // 5
            t = n = 0
            for v, p in bo:
                k = min(mxo - us.get(p, 0), (N - o) - n, mxo)
                if k > 0: t += v * k; n += k
            lq = t / n if n else 0.
            if o: viv = r.ent2[o - 1]; rem = sorted((r.rb.get(p, 0.) for p in r.once.get(r.eq2, []) if p not in ya), reverse=True)[:max(0, 5)]; bq = (sum(rem) + sum(r.rb.get(p, 0.) for p in viv)) / 7
            else: bq = best / 7
            R.append((r.id, r.f, r.g, r.ev, o, y, falta / bl * 6, falta, bl, wk, par / N, r.r1 - par, lg(r.elo1), r.sq1 - r.sq2, lq, bq, r.cha, r.par, r.cm, run - par * o / N))
    return pd.DataFrame(R, columns='id f g ev o y rr falta bl wk parr exc elo sq lq bq cha par cm ade'.split())
def X1(S):   # escala natural: carreras que sobran o faltan / desviación de lo que queda por anotar
    esp = S.parr * S.bl / 6 * np.array([[1, .985, .96, .92, .87, .80, .71, .60, .47, .30][int(w)] for w in S.wk]) ** (0.35 + .65 * S.bl / 120); sd = 1.75 * np.sqrt(S.bl) * np.sqrt(S.parr / 7.5)
    z = (esp - S.falta) / sd
    return np.c_[z, z * z * np.sign(z), S.wk, z * S.wk, -S.elo, -S.sq, S.lq * S.bl / 120 * 10, S.bq * S.bl / 120 * 10, S.cha, S.par / 10, S.bl / 120 * z]
LO = lambda C=1.: make_pipeline(StandardScaler(), LogisticRegression(C=C))
def ll(p, y): p = np.clip(p, .005, .995); return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))
BUENAS = 'Premier League|Super League|Super Smash|Blast|Hundred|SA20|International League|Caribbean|Lanka|Bangladesh|Challenge|T20I|World Cup|tour of|Big Bash|CSA|Mushtaq'
if __name__ == '__main__':
    A = pd.read_pickle(sys.argv[1]); D = A[(A.overs == 20) & (A.met == '') & (A.res != 'no result') & A.nelo.ge(6) & A.fecha.ge('2010') & ((A.b1 >= 114) | (A.w1 == 10))]
    S = estado(D, {0, 4, 6, 10, 15}); S = S[S.y.notna()]; S.to_pickle('/tmp/claude-0/s/121186258727/scratchpad/crq/S20.pkl')
    res = {}
    for an in range(2016, 2024):
        tr = S[S.f < f'{an}-01-01']; te = S[(S.f >= f'{an}-01-01') & (S.f < f'{an + 1}-01-01') & S.ev.str.contains(BUENAS) & ~S.ev.str.contains('Big Bash')]
        for g in ('male', 'female'):
            a, b = tr[tr.g == g], te[te.g == g]
            if len(b) < 50: continue
            for o in (0, 4, 6, 10, 15):
                a1, b1 = a[a.o == o], b[b.o == o]; res.setdefault((g, o, 'log por over'), []).append((ll(LO().fit(X1(a1), a1.y).predict_proba(X1(b1))[:, 1], b1.y), len(b1)))
            m = LO().fit(X1(a), a.y); h = HistGradientBoostingClassifier(max_iter=150, learning_rate=.04, max_leaf_nodes=8, min_samples_leaf=200, l2_regularization=5).fit(np.c_[X1(a), a.bl], a.y)
            for o in (0, 4, 6, 10, 15):
                b1 = b[b.o == o]; p1, p2 = m.predict_proba(X1(b1))[:, 1], h.predict_proba(np.c_[X1(b1), b1.bl])[:, 1]
                res.setdefault((g, o, 'log conjunta'), []).append((ll(p1, b1.y), len(b1))); res.setdefault((g, o, 'árboles'), []).append((ll(p2, b1.y), len(b1))); res.setdefault((g, o, 'mezcla'), []).append((ll((p1 + p2) / 2, b1.y), len(b1)))
    print(pd.Series({k: np.average([x for x, n in v], weights=[n for x, n in v]) for k, v in res.items()}).unstack().round(4))
