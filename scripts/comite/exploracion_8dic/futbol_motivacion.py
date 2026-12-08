import glob, os, math, sys, numpy as np, pandas as pd
D = sys.argv[1]; R = []
for f in sorted(glob.glob(os.path.join(D, '*.csv'))):
    div, temp = os.path.basename(f)[:-4].split('_')
    try: d = pd.read_csv(f, encoding='latin-1', on_bad_lines='skip')
    except Exception: continue
    d = d.dropna(subset=['HomeTeam', 'AwayTeam', 'FTHG', 'FTAG'])
    d['fe'] = pd.to_datetime(d.Date, dayfirst=True, errors='coerce'); d = d.dropna(subset=['fe']).sort_values('fe', kind='stable')
    eq = sorted(set(d.HomeTeam) | set(d.AwayTeam)); N = len(eq); J = 2 * (N - 1)
    if N < 10 or len(d) < N * (N - 1) * 0.9: continue   # temporadas completas (la en curso queda fuera)
    pts = dict.fromkeys(eq, 0); pj = dict.fromkeys(eq, 0)
    for r in d.itertuples():
        h, a = r.HomeTeam, r.AwayTeam
        tab = sorted(eq, key=lambda t: -pts[t]); P = [pts[t] for t in tab]
        def estado(t):
            rest = J - pj[t]; mx = pts[t] + 3 * rest
            pos = tab.index(t)
            descenso = P[N - 3]   # puntos del que marca el descenso (antepenúltimo)
            salvado = pts[t] > max(P[N - 3:]) + 0 and pts[t] - P[N - 3] > 3 * rest if rest else True
            # salvado: ni el antepenúltimo puede alcanzarle
            salvado = pts[t] > P[N - 3] + 3 * (J - min(pj[x] for x in tab[N - 3:]))
            sin_europa = mx < P[5]
            peligro = pos >= N - 5 or pts[t] - P[N - 3] <= 3
            return rest, salvado and sin_europa, peligro, pos
        rh, mh_muerto, mh_pel, ph = estado(h); ra, ma_muerto, ma_pel, pa = estado(a)
        R.append(dict(div=div, temp=temp, fe=r.fe, rest=min(rh, ra), hm=mh_muerto, am=ma_muerto, hp=mh_pel, ap=ma_pel,
                      gl=r.FTHG, gv=r.FTAG, qh=getattr(r, 'B365H', np.nan), qd=getattr(r, 'B365D', np.nan), qa=getattr(r, 'B365A', np.nan),
                      qo=getattr(r, '_23', np.nan)))
        g = 3 if r.FTHG > r.FTAG else 1 if r.FTHG == r.FTAG else 0
        pts[h] += g; pts[a] += {3: 0, 1: 1, 0: 3}[g]; pj[h] += 1; pj[a] += 1
X = pd.DataFrame(R); X = X[X.qh.notna() & X.qa.notna()]
X['y'] = X.fe.dt.year + (X.fe.dt.month >= 7)
X['p_h'] = np.where(X.gl > X.gv, X.qh - 1, -1.); X['p_a'] = np.where(X.gl < X.gv, X.qa - 1, -1.); X['p_d'] = np.where(X.gl == X.gv, X.qd - 1, -1.)
T = [(X.y <= 2014).values, X.y.between(2015, 2019).values, (X.y >= 2020).values]
print('partidos', len(X), '· ventanas: entreno ≤2014, elegir 2015-19, ciego 2020-26')
def zr(x):
    n = len(x)
    if n < 40: return n, float('nan'), 0.
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)
APR = []
def fam(nom, vs, col):
    fil = [(et, *[zr(X[col].values[m.values & t]) for t in T]) for et, m in vs]
    for et, a, b, c in fil: print(f'   {nom:44s} {et:12s} entreno {a[1]:+6.1f}% n{a[0]:5d} z{a[2]:+.2f} | elegir {b[1]:+6.1f}% n{b[0]:4d} z{b[2]:+.2f} | CIEGO {c[1]:+6.1f}% n{c[0]:4d} z{c[2]:+.2f}')
    ok = [x for x in fil if x[1][2] > 1 and x[2][2] > 1]
    if ok:
        et, a, b, c = max(ok, key=lambda x: x[2][2]); ap = c[1] > 0 and c[2] > 1.65
        print(('✅ APRUEBA ' if ap else '✗ elegida, falla a ciegas ') + f'{nom} «{et}» CIEGO {c[1]:+.1f}% (n {c[0]}, z {c[2]:+.2f})')
        if ap: APR.append((nom, et))
for k in (6, 4, 3):
    fin = X.rest <= k
    fam('local sin nada en juego vs visitante en peligro → visitante', [(f'≤{k} jornadas', fin & X.hm & X.ap)], 'p_a')
    fam('visitante sin nada vs local en peligro → local', [(f'≤{k} jornadas', fin & X.am & X.hp)], 'p_h')
    fam('local sin nada en juego → visitante', [(f'≤{k} jornadas', fin & X.hm & ~X.am)], 'p_a')
    fam('visitante sin nada en juego → local', [(f'≤{k} jornadas', fin & X.am & ~X.hm)], 'p_h')
    fam('los dos sin nada → empate', [(f'≤{k} jornadas', fin & X.hm & X.am)], 'p_d')
    fam('los dos en peligro → empate', [(f'≤{k} jornadas', fin & X.hp & X.ap)], 'p_d')
print('APRUEBAN:', APR or 'ninguna')
