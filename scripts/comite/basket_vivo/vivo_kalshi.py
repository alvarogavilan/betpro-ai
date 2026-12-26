"""Confirmación con precio real: R1 y R2 (congelados en modelo2h.json) en el total de Kalshi al descanso. Uso: python3 -I vivo_kalshi.py <dir_t> <liga m|w> <lineas.pkl> <fotos.pkl> <modelo2h.json>"""
import sys, os, json, pickle; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun2h import *
DT, LG, PK, FO, MJ = sys.argv[1:6]; MO = json.load(open(MJ)); N = pd.read_pickle(PK); N['id'] = N.id.astype(int)
U = variables(carga(DT, LG), N[['id', 'to', 'sp']].dropna().drop_duplicates('id')).set_index('id'); FOT = [r for r in pickle.load(open(FO, 'rb')) if r[2] == 20]
fee = lambda p: .07 * p * (1 - p)
def mediana(L, q):   # línea que deja 50 % según los precios medios
    m = q.mean(1) / 100; ok = ~np.isnan(m) & ((q[:, 1] - q[:, 0]) <= 12); L, m = L[ok], m[ok]; o = np.argsort(L); L, m = L[o], m[o]
    if len(L) < 1: return np.nan
    i = np.flatnonzero((m[:-1] >= .5) & (m[1:] < .5))
    if len(i): i = i[0]; return L[i] + (m[i] - .5) / (m[i] - m[i + 1]) * (L[i + 1] - L[i])
    j = np.argmin(abs(m - .5)); return L[j] + (m[j] - .5) / .034 if abs(m[j] - .5) <= .12 else np.nan   # ~3,4 céntimos por punto al descanso
Q = {}; R = []
for ev, i, k, ret, t, L, q, Y, _ in FOT: Q[(i, ret)] = (L, q, Y)
for (i, ret), (L, q, Y) in Q.items():
    if ret != 60 or i not in U.index: continue
    u = U.loc[i]; ml = mediana(L, q)
    if ml != ml or not u.val or u.to != u.to or u.rit != u.rit: continue
    R.append(dict(id=i, l2=ml - u.Tpts, ml=ml, **{c: u[c] for c in dict.fromkeys(MO['R1']['F'] + MO['R2']['F']) if c != 'l2'}, fecha=u.fecha, fin=np.nan))
D = pd.DataFrame(R); D['temp'] = np.where(D.fecha < '2026-08-01', '2025-26', '2026-27'); H = pd.read_pickle(sys.argv[6]).drop_duplicates('id').set_index('id'); D['real'] = D.id.map(H.ph + H.pa) - D.p1; D['z'] = D.real - D.l2
print('partidos con todo', len(D), D.groupby('temp').size().to_dict(), '· 2.ª parte real − línea viva', D.z.mean().round(2), 'desv', D.z.std().round(1)); X = np.c_[np.ones(len(D)), D.p1, D.to, D.rit, D.Tsu if 'Tsu' in D else D.Ts3 + D.Ts2 + D.TsL]
print('línea viva ~', np.linalg.lstsq(X, D.l2.values, rcond=None)[0].round(3), 'puntos reales ~', np.linalg.lstsq(X, D.real.values, rcond=None)[0].round(3), '(cte, puntos 1.ª, total previo, ritmo, puntería)')
def compra(i, ret, lado, mas=0, tope=5):   # lado +1 Más, −1 Menos; mas = puntos de margen a favor
    if (i, ret) not in Q: return None
    L, q, Y = Q[(i, ret)]; ok = ~np.isnan(q).any(1) & (q[:, 1] - q[:, 0] <= tope) & (q[:, 1] < 99) & (q[:, 0] > 1)
    if not ok.any(): return None
    L, q, Y = L[ok], q[ok], Y[ok]; j = np.argmin(abs(q.mean(1) - 50))
    if abs(q[j].mean() - 50) > 15: return None
    if mas: obj = L[j] - lado * mas; j = np.argmin(abs(L - obj)); 
    if mas and abs(L[j] - obj) > .6: return None
    p = q[j, 1] / 100 if lado > 0 else 1 - q[j, 0] / 100; g = Y[j] if lado > 0 else 1 - Y[j]; return p, g, g / (p + fee(p)) - 1, L[j]
f = lambda u: '%4d ac %.1f%% %+.1f%% z%+.2f' % (len(u), 100 * (u > 0).mean(), *est(u)[1:]) if len(u) > 20 else f'{len(u)} pocas'
def mide(p, lo, hi, ret=60, mas=0, tope=5):
    A = []
    for i, x, t, fe in zip(D.id, p, D.temp, D.fecha):
        s = -1 if x <= lo else 1 if x >= hi else 0
        if s:
            c = compra(i, ret, s, mas, tope)
            if c: A.append((s, t, fe, *c))
    return pd.DataFrame(A, columns=['s', 't', 'fecha', 'p', 'g', 'u', 'L'])
if __name__ == '__main__':
    P0 = [compra(i, 60, s) for i in D.id for s in (1, -1)]; print('sin elegir (coste medio)', f(np.array([c[2] for c in P0 if c])))
    for nom in ('R1', 'R2'):
        m = MO[nom]; p = m['m'] + ((D[m['F']].values.astype(float) - m['mu']) / m['sd']) @ np.array(m['b']); print(f'\n{nom}: corr con (real − línea) {np.corrcoef(p, D.z)[0, 1]:.3f}, media {p.mean():.2f}')
        a = mide(p, m['lo'], m['hi']); print('  >>> 10%:', f(a.u.values), '| precio medio', a.p.mean().round(3), {t: f(g.u.values) for t, g in a.groupby('t')}, {('Menos' if s < 0 else 'Más'): f(g.u.values) for s, g in a.groupby('s')})
        a = mide(p, m['lo5'], m['hi5']); print('  informativo 5%:', f(a.u.values))
        for ret in (180, 300, 600): print(f'  informativo a {ret // 60} min:', f(mide(p, m['lo'], m['hi'], ret).u.values))
        for mas in (3, 6): print(f'  informativo +{mas} puntos:', f(mide(p, m['lo'], m['hi'], 60, mas).u.values))
    if len(sys.argv) > 7:   # reglas simples T1 y T4 (cortes de SBR ≤ 2014-15, tabla d2h.pkl)
        B = pd.read_pickle(sys.argv[7]); B = B[B.temp < 2015]; T = D.merge(U.reset_index()[['id', 'Tsu']], on='id') if 'Tsu' not in D else D; print()
        for q in (.10, .05):
            m = T.rit >= B.rit.quantile(1 - q); x = pd.Series(np.where(m, 1., 0.)); print(f'T4 ritmo muy alto → Más ({int(q * 100)}%):', f(mide(x, -9, .5).u.values)); m = (T.rit >= B.rit.quantile(1 - 2.5 * q)) & (T.Tsu <= B.Tsu.quantile(2.5 * q)); x = pd.Series(np.where(m, 1., 0.)); print(f'T1 ritmo alto + mala puntería → Más ({int(q * 100)}%·2,5):', f(mide(x, -9, .5).u.values))
        for n in ('R1',):
            m = MO[n]; p = m['m'] + ((D[m['F']].values.astype(float) - m['mu']) / m['sd']) @ np.array(m['b']); s = np.where(p <= m['lo'], -1, np.where(p >= m['hi'], 1, 0)); w = D.z.values * s; k = s != 0; print('R1 contra la línea mediana viva, sin horquilla y a 1,909:', f(np.where(w[k] > 0, 1 / 1.1, np.where(w[k] < 0, -1., 0.))))
