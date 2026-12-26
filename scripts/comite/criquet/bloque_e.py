"""Bloque E: en directo con el precio real de Betfair (BBL/WBBL).  python3 -I bloque_e.py <vivo.pkl> <t20.pkl> [--ciego]
Precio pagado = lo peor entre compra y venta de la foto y, si la suma de probabilidades baja de 1,005, se empeora hasta 1,005. Comisión 5 %."""
import sys, math, warnings, numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
warnings.filterwarnings('ignore')
P = pd.read_pickle(sys.argv[1]).rename(columns={'b1': 'pb1', 'b2': 'pb2', 'l1': 'pl1', 'l2': 'pl2'}); A = pd.read_pickle(sys.argv[2]); COM = .05; EMP = float(next((a[4:] for a in sys.argv if a.startswith('emp=')), 1))
lg = lambda p: np.log(np.clip(p, .001, .999) / (1 - np.clip(p, .001, .999)))
A['elo'] = lg(A.elo1); A['sq'] = A.sq1 - A.sq2; A['win'] = np.where(A.gan.fillna(A.elim) == A.eq1, 1., np.where(A.gan.fillna(A.elim) == A.eq2, 0., np.nan))
A.loc[A.gan.isna() & A.elim.eq(A.eq1), 'win'] = 1.; A.loc[A.gan.isna() & A.elim.eq(A.eq2), 'win'] = 0.
CP = [(1, 0), (1, 4), (1, 6), (1, 10), (1, 15), (1, 20), (2, 4), (2, 6), (2, 10), (2, 15)]
def st(c, o):
    if o == 0 or not c: return 0, 0
    k = [q for q in c if q <= o]; return c[max(k)] if k else (0, 0)
def rasgos(x, inn, o):
    R, W = zip(*[st(c, o) for c in x[f'cum{inn}']]) if len(x) else ((), ()); R, W = np.array(R, float), np.array(W, float); par = (x.cm + x.par).values
    if inn == 1: return np.c_[(R - par * FR[o]) / 10, W, W * W / 10, x.elo, x.sq, x.cha, x.par / 10]
    falta = np.maximum(x.r1.values + 1 - R, 0); rr = falta / (120 - 6 * o) * 6; esp = par * (1 - FR[o]) / (120 - 6 * o) * 6
    return np.c_[rr - esp, (rr - esp) ** 2 / 10, W, W * W / 10, (rr - esp) * W / 10, x.elo, x.sq, x.par / 10]
B = A[(A.overs == 20) & (A.met == '') & A.win.notna() & (A.nelo >= 8) & (A.fecha >= '2012') & ((A.b1 >= 114) | (A.w1 == 10))]
FR = {o: B.cum1.map(lambda c: st(c, o)[0]).sum() / B.r1.sum() for o in (4, 6, 10, 15, 20)}; FR[0] = 0.
X = P.merge(A.drop(columns=['w1', 'w2']), on='id'); X = X[X.met == '']; X['pm'] = np.nan
for s, lgn in {(a, b) for a, b in zip(X.s, X.lg)}:
    k = (X.s == s) & (X.lg == lgn); t0 = X[k].fecha.min(); g = X[k].g.iloc[0]; Bt = B[(B.fecha < t0) & (B.g == g)]
    for inn, o in CP:
        q = k & (X.inn == inn) & (X.ov == o)
        if not q.any(): continue
        F = rasgos(Bt, inn, o); mu, sd = F.mean(0), F.std(0) + 1e-9
        m = LogisticRegression().fit((F - mu) / sd, Bt.win); X.loc[q, 'pm'] = m.predict_proba((rasgos(X[q], inn, o) - mu) / sd)[:, 1]
for i, j in (('1', '2'), ('2', '1')): X['o' + i] = X[[f'pb{i}', f'pl{i}']].min(axis=1).fillna(X[f'pb{i}'])
s = 1 / X.o1 + 1 / X.o2; f = np.minimum(1, s / 1.005); X['o1'] = X.o1 * f; X['o2'] = X.o2 * f
X['o1'] = 1 + (X.o1 - 1).clip(lower=.005) * EMP; X['o2'] = 1 + (X.o2 - 1).clip(lower=.005) * EMP
X = X[X.ok & X.o1.between(1.02, 34) & X.o2.between(1.02, 34)].copy(); X['orden'] = (X.inn - 1) * 20 + X.ov; X = X.sort_values(['fecha', 'id', 'orden'])
X['q1'] = (1 / X.o1) / (1 / X.o1 + 1 / X.o2); X['rA'] = np.where(X.w1 == 1, (X.o1 - 1) * (1 - COM), -1); X['rB'] = np.where(X.w1 == 0, (X.o2 - 1) * (1 - COM), -1)
X['ant'] = X.groupby('id').q1.shift(1); X['ini'] = X.groupby('id').q1.transform('first'); X['ini'] = np.where(X.groupby('id').orden.transform('min') == 0, X.ini, np.nan)
def fila(r):
    c = r[f'cum{r.inn}']; R, W = st(c, r.ov); R2, W2 = st(c, r.ov - 2); par = r.cm + r.par; d = {}
    d['dpp'] = R - par * FR[6] if r.ov == 6 else np.nan; d['w2'] = W - W2 if r.ov >= 4 else 0; d['W'] = W
    d['drr'] = ((r.r1 + 1 - R) / (120 - 6 * r.ov) - par * (1 - FR[r.ov]) / (120 - 6 * r.ov)) * 6 if r.inn == 2 else np.nan
    if r.ov in (10, 15):
        us = pd.Series(r[f'lan{r.inn}'][:r.ov]).value_counts(); eq = r.eq2 if r.inn == 1 else r.eq1; q = 20 - r.ov
        ca = sorted(((r.rw.get(p, 0.), 4 - us.get(p, 0)) for p in r.once.get(eq, []) if us.get(p, 0) or r.nw.get(p, 0) > 60)); t = n = 0
        for v, k in ca:
            k = min(k, q - n, 4); 
            if k > 0: t += v * k; n += k
        d['lan'] = t / n if n else np.nan
    if 10 <= r.ov < 20:
        eq = r.eq1 if r.inn == 1 else r.eq2; ya = set(p for z in r[f'ent{r.inn}'][:r.ov] for p in z); viv = set(r[f'ent{r.inn}'][r.ov - 1]) if len(r[f'ent{r.inn}']) >= r.ov else set()
        v = sorted((r.rb.get(p, 0.) for p in r.once.get(eq, []) if p not in ya), reverse=True)[:4]; d['pro'] = (sum(v) + sum(r.rb.get(p, 0.) for p in viv)) / 6 if len(v) else np.nan
        s = [a for a, b, t in (r[f'pp{r.inn}'] or []) if t == 'batting']; d['surge'] = bool(s) and s[0] < r.ov
    d['ult5'] = R - st(c, 15)[0] if r.inn == 1 and r.ov == 20 and r.b1 >= 114 else np.nan
    return pd.Series(d)
X = pd.concat([X.reset_index(drop=True), X.reset_index(drop=True).apply(fila, axis=1)], axis=1)
X['favbat'] = X.inn == 1   # el equipo 1 batea en la 1.ª entrada
def est(r):
    n = len(r); return (n, np.nan, np.nan) if n < 2 else (n, r.mean(), r.mean() / (r.std(ddof=1) / math.sqrt(n)) if r.std() else np.nan)
V = []; REG = {}
def add(nom, m, lado):
    """lado: True → equipo 1. Una apuesta por partido (primer momento)."""
    m = np.asarray(m.fillna(False) if hasattr(m, 'fillna') else m, bool); y = X[m].copy(); la = np.asarray(lado)[m] if np.ndim(lado) else np.full(m.sum(), lado); y['r'] = np.where(la, y.rA, y.rB); y['o'] = np.where(la, y.o1, y.o2)
    y = y.drop_duplicates('id'); REG[nom] = y; V.append([nom] + [q for f in 'TE' for q in est(y.r[y.fase == f])] + [y.o.median()])
bat = X.inn == 1
def dos(nom, m, batea=True):
    add(nom + ' → batea', m, (bat if batea else ~bat).values); add(nom + ' → lanza', m, (~bat if batea else bat).values)
eA, eB = X.pm - 1 / X.o1, X.pm.rsub(1) - 1 / X.o2; ela = (eA >= eB); mx = np.maximum(eA, eB); oo = np.where(ela, X.o1, X.o2)
for u in (.03, .05, .08):
    for n, m in (('1.ª', (X.inn == 1) & (X.ov > 0)), ('2.ª', X.inn == 2), ('ambas', X.ov > 0), ('primera bola', X.ov == 0)):
        add(f'E1 modelo ≥{u} {n}', (mx >= u) & m, ela.values); add(f'E1 modelo ≥{u} {n} cuota ≥2', (mx >= u) & m & (oo >= 2), ela.values); add(f'E1 modelo ≥{u} {n} cuota <2', (mx >= u) & m & (oo < 2), ela.values)
for i in (1, 2):
    dos(f'powerplay ≥+10 {i}.ª', (X.inn == i) & (X.dpp >= 10)); dos(f'powerplay ≤−10 {i}.ª', (X.inn == i) & (X.dpp <= -10))
    dos(f'≥2 wickets en 2 overs {i}.ª', (X.inn == i) & (X.w2 >= 2))
    for z in ('gastado', 'sin gastar'): dos(f'surge {z} over 15 {i}.ª', (X.inn == i) & (X.ov == 15) & (X.lg == 'BBL') & ((X.surge == True) if z == 'gastado' else (X.surge == False)))
fin = (X.inn == 1) & (X.ov == 20); dos('final 1.ª, estadio de muchas ≥5', fin & (X.par >= 5)); dos('final 1.ª, estadio de pocas ≤−5', fin & (X.par <= -5))
dos('ritmo necesario ≥+1,5', X.drr >= 1.5); dos('ritmo necesario ≤−1,5', X.drr <= -1.5)
tr = X[X.fase == 'T']
ql, qp = tr.lan.quantile([.25, .75]), tr[tr.W >= 3].pro.quantile([.25, .75])
for o in (10, 15): dos(f'lanzadores que quedan malos over {o}', (X.ov == o) & (X.lan >= ql[.75])); dos(f'lanzadores que quedan buenos over {o}', (X.ov == o) & (X.lan <= ql[.25]))
dos('≥3 caídos, quedan buenos bateadores', (X.W >= 3) & (X.pro >= qp[.75])); dos('≥3 caídos, quedan malos bateadores', (X.W >= 3) & (X.pro <= qp[.25]))
dp = X.q1 - X.ant; g = dp.abs() >= .15
for i in (1, 2): add(f'cambio ≥15 puntos {i}.ª → el que cae', g & (X.inn == i), (dp < 0).values); add(f'cambio ≥15 puntos {i}.ª → el que sube', g & (X.inn == i), (dp > 0).values)
fa = ((X.ini >= .6) & (X.q1 < .45)) | ((X.ini <= .4) & (X.q1 > .55)); add('favorito inicial ahora por debajo → favorito', fa, (X.ini >= .5).values); add('favorito inicial ahora por debajo → rival', fa, (X.ini < .5).values)
dos('últimos 5 overs ≥60', X.ult5 >= 60); dos('últimos 5 overs ≤35', X.ult5 <= 35)
V = pd.DataFrame(V, columns=['regla', 'nT', 'roiT', 'zT', 'nE', 'roiE', 'zE', 'cuota'])
V['pasa'] = (V.nT >= 30) & (V.nE >= 15) & (V.roiT > 0) & (V.roiE > 0) & (V.zT > 1) & (V.zE > 1)
# --- validez del modelo (solo ENTRENO+ELEGIR)
v = X[X.fase != 'C'].copy(); ll = lambda p, w: -np.mean(w * np.log(p) + (1 - w) * np.log(1 - p))
print('log-pérdida precio / modelo por momento:', {f'{i}.{o}': (round(ll(q.q1, q.w1), 3), round(ll(q.pm.clip(.01, .99), q.w1), 3)) for (i, o), q in v.groupby(['inn', 'ov'])})
print(len(V), 'variantes; pasan', V.pasa.sum()); pd.set_option('display.width', 200); print(V[(V.roiT > 0) & (V.roiE > 0)].sort_values('zE', ascending=False).round(3).to_string(index=False)); print(V.round(2).to_string(index=False) if '-v' in sys.argv else '')
if '--ciego' in sys.argv:
    for r in V[V.pasa].regla: y = REG[r]; c = y[y.fase == 'C']; print('CIEGO', r, [round(q, 3) for q in est(c.r)], c.groupby(['lg', 's']).r.agg(['size', 'mean']).round(2).to_dict('index'))
X.to_pickle('/tmp/claude-0/s/121186258727/scratchpad/crq/X_e.pkl')
