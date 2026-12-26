"""Estudio 3: otros momentos del universitario con precio real de Kalshi. Uso: python3 -I momentos.py <dir_t> <ncaab.pkl> <h_m.pkl> <f_mt> <f_ms> <f_m1> <modelo2h.json> <un.pkl/um.pkl SBR> [ciego]"""
import sys, os, json, pickle, re; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun2h import *
DT, PK, HM, FT, FS, F1T, MJ, UM = sys.argv[1:9]; CIE = len(sys.argv) > 9; MO = json.load(open(MJ)); N = pd.read_pickle(PK); N['id'] = N.id.astype(int); N = N[['id', 'to', 'sp']].dropna().drop_duplicates('id'); H = pd.read_pickle(HM).drop_duplicates('id').set_index('id')
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vivo_kalshi.py')).read(); exec(src[src.index('fee ='):src.index('Q = {}')])
def indice(f): return {(r[1], r[2], r[3]): r[4:] for r in pickle.load(open(f, 'rb'))}
QT = indice(FT); NV = [0, 0]; FIN = []; fase = lambda fe: 0 if fe < '2026-02-01' else 1 if fe < '2026-08-01' else 2; F0 = {i: str(x)[:10] for i, x in H.f.items()}
def elige(L, q, tope=5):
    ok = ~np.isnan(q).any(1) & (q[:, 1] - q[:, 0] <= tope) & (q[:, 1] < 99) & (q[:, 0] > 1) & (abs(q.mean(1) - 50) <= 15); return np.flatnonzero(ok)[np.argmin(abs(q[ok].mean(1) - 50))] if ok.any() else None
def pag(q, y, s): p = q[1] / 100 if s > 0 else 1 - q[0] / 100; return (y if s > 0 else 1 - y) / (p + fee(p)) - 1
def total(S, k, Q=QT, ret=60):   # S: {id: lado}
    A = []
    for i, s in S.items():
        r = Q.get((i, k, ret))
        if r is None: continue
        j = elige(r[1], r[2])
        if j is not None: A.append((i, pag(r[2][j], r[3][j], s)))
    return A
def var(nom, A):
    NV[0] += 1; u = np.array([a[1] for a in A]); f = np.array([fase(F0[a[0]]) for a in A]); a, b = est(u[f == 0]), est(u[f == 1]); ok = a[2] > 1 and b[2] > 1; NV[1] += ok; print(('>> ' if ok else '   ') + f'{nom:58s} ENT n{a[0]:5d} {a[1]:+6.1f}% z{a[2]:+5.2f} | ELE n{b[0]:5d} {b[1]:+6.1f}% z{b[2]:+5.2f}' + ('' if not (ok and CIE) else ' | CIEGO n%d %+.1f%% z%+.2f' % est(u[f == 2])))
F = ['rit', 'Ts3', 'Ts2', 'TsL', 'Tpf', 'Tfta', 'p1', 'l2', 'to', 'amar', 'asp']; US = {}
CO = list(dict.fromkeys(F[:7] + ['to', 'sp', 'amar', 'asp', 'mar', 'Tsu', 'Tpts', 'fecha', 'Ds3', 'Ds2', 'DsL', 'Dore', 'Dtov', 'Dpf', 'Dfta']))
import comun2h; comun2h.DESDE = 2022   # solo temporadas recientes: menos memoria
for k in (8, 10, 12, 16, 20, 24, 28, 32): US[k] = variables(carga(DT, 'm', k), N).query('val').set_index('id')[CO].copy()
for k in (8, 12, 16, 24, 28, 32):
    R = []
    for i in US[k].index.intersection([a for a, b, c in QT if b == k and c == 60]):
        r = QT[(i, k, 60)]; ml = mediana(r[1], r[2]); u = US[k].loc[i]
        if ml == ml and u.rit == u.rit: R.append(dict(id=i, l2=ml - u.Tpts, z=H.ph[i] + H.pa[i] - ml, me=F0[i][:7], **{c: u[c] for c in F if c != 'l2'}))
    D = pd.DataFrame(R); e = D.id.map(F0) < '2026-02-01'; E = D[e]; p = ridge(E, F)[0](D)
    for m in E.me.unique(): x = (D.me == m).values; p[x] = ridge(E[E.me != m], F)[0](D[x])
    lo, hi = np.quantile(p[e.values], .1), np.quantile(p[e.values], .9); var(f'V1 modelo min {k} → Menos (10%)', total({i: -1 for i in D.id[p <= lo]}, k)); var(f'V1 modelo min {k} → Más (10%)', total({i: 1 for i in D.id[p >= hi]}, k))
Q1 = indice(F1T)
for k in (8, 10):
    U = US[k]; w = U.fecha.dt.year.isin([2023, 2024]); a = U[w]; n = lambda c: (U[c] - a[c].mean()) / a[c].std(); s = n('rit') - n('Tsu'); lo, hi = s[w].quantile(.1), s[w].quantile(.9); var(f'V2 1.ª parte min {k}: ritmo alto y mala puntería → Más', total({i: 1 for i in U.index[s >= hi]}, k, Q1)); var(f'V2 1.ª parte min {k}: ritmo bajo y buena puntería → Menos', total({i: -1 for i in U.index[s <= lo]}, k, Q1))
C = {}
for f in ('m2026', 'm2027'):
    z = np.load(f'{DT}/{f}.npz')
    M_, X_ = z['M'], z['X'][:, :, :, 9].copy()
    for a, i in enumerate(z['ids']): C[int(i)] = (M_[a], X_[a])
md = lambda k: {i: abs(int(m[k, 0]) - int(m[k, 1])) for i, (m, _) in C.items()}
for k, r in ((36, 4), (37, 3), (38, 2), (39, 1)): var(f'V3 a {r} min, diferencia 4-10 → Más', total({i: 1 for i, d in md(k).items() if 4 <= d <= 10}, k))
for k, r in ((38, 2), (39, 1)): var(f'V4 a {r} min, diferencia 0-3 → Más', total({i: 1 for i, d in md(k).items() if d <= 3}, k))
for k, r in ((32, 8), (36, 4)): var(f'V5 a {r} min, diferencia ≥18 → Menos', total({i: -1 for i, d in md(k).items() if d >= 18}, k))
for k, b in ((10, 0), (30, 20)): g = {i: x[k] - x[b] for i, (_, x) in C.items()}; var(f'V6 min {k}: un equipo con ≥7 faltas → Más', total({i: 1 for i, v in g.items() if max(v) >= 7}, k)); var(f'V6 min {k}: los dos con ≤2 faltas → Menos', total({i: -1 for i, v in g.items() if max(v) <= 2}, k))
QS = {}
for r in pickle.load(open(FS, 'rb')):
    if r[2] == 20 and r[3] == 60: QS[r[1]] = r[5:]
def hcp(S):   # lado: +1 local, −1 visitante; el mercado «X gana por más de L»: se compra Sí del equipo o No del otro, la más cercana a 0,50
    A = []
    for i, s in S.items():
        if i not in QS: continue
        L, q, Y, eq = QS[i]; j = elige(L, q)
        if j is None: continue
        h, a = str(H.ha[i]).upper(), str(H.aa[i]).upper(); m = H.ph[i] - H.pa[i]; loc = eq[j] == h or (eq[j] != a and (eq[j][:2] == h[:2]) and eq[j][:2] != a[:2]); vis = eq[j] == a or (eq[j] != h and eq[j][:2] == a[:2] and h[:2] != a[:2])
        if loc == vis or ((m if loc else -m) > L[j]) != (Y[j] == 1): continue   # la liquidación tiene que cuadrar con el lado
        A.append((i, pag(q[j], Y[j], s if loc else -s)))
    return A
U = US[20].copy(); fv = np.where(U.sp < 0, 1, -1); m = (U.asp >= 8) & (U.mar * fv <= 0) & (-U.Ds3 * fv >= 6); var('V7 favorito ≥8 que no gana por triples del rival → favorito', hcp({i: s for i, s in zip(U.index[m], fv[m])}))
S = pd.read_pickle(UM)[['id', 's2', 'zs']]; W = US[20].reset_index(); comun2h.DESDE = 0; B = variables(carga(DT, 'm', 20), N).merge(S, on='id').query('val'); FH = ['Ds3', 'Ds2', 'DsL', 'Dore', 'Dtov', 'Dpf', 'Dfta', 'mar', 'sp']; B = B[B[FH].notna().all(axis=1)]; g = ridge(B, FH, 'zs')[0]; p = g(B); c = np.quantile(abs(p - p.mean()), .8); W = W[W[FH].notna().all(axis=1)]; x = g(W) - p.mean(); var('V8 modelo hándicap al descanso (20% más claro)', hcp({i: int(np.sign(v)) for i, v in zip(W.id, x) if abs(v) >= c}))
print(f'Variantes {NV[0]}, pasan {NV[1]} (azar sin coste ~{NV[0] * .025:.1f})')
