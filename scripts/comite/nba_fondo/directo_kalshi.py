"""Bloque D3/D4: directo en Kalshi con compra/venta por minuto (ganador, hándicap y total, todas las líneas). Uso: python3 directo_kalshi.py <dir>
D3: señales simples sobre total y hándicap. D4: modelo 2020-24 contra el ask. Estado en t (hora real de la jugada) → se decide con el libro de t+60 s y se
ejecuta al ask de t+120 s; en D4 solo si no ha subido más de 1 ¢. Horquilla ≤ 5 ¢. Una apuesta por partido y variante."""
import pickle, sys
import numpy as np, pandas as pd
from comun import Bloque, fase, ganancia
from cotiza import Kalshi
from estado import carga, senales
S = sys.argv[1]; M = pickle.load(open(S + '/modelo.pkl', 'rb')); INV = {'GS': 'GSW', 'NY': 'NYK', 'SA': 'SAS', 'NO': 'NOP', 'UTAH': 'UTA', 'WSH': 'WAS'}
km = pd.read_parquet(S + '/km.parquet'); km = km[km.s.isin(['GAME', 'TOTAL', 'SPREAD']) & km.id.notna() & km.y.isin([0, 1])]; km['id'] = km.id.astype(int); G, P, E = carga(S, set(km.id)); km = km[km.id.isin(P)]
km['eq'] = km.ticker.str.rsplit('-', n=1).str[1].str.extract(r'^([A-Z]+)')[0]; km['ah'] = np.where(km.s == 'TOTAL', -1, (km['eq'] == km.id.map(G.h).map(lambda x: INV.get(x, x))).astype(int)); km['L'] = pd.to_numeric(km.floor_strike, errors='coerce')
A = Kalshi(S, km.tid.unique()); km = km[km.tid.isin(A.ix)]; por = {g: d for g, d in km.groupby('id')}; print('partidos', len(por), 'mercados', len(km))
def serie(tid, t):
    a, b = A.ix[tid]; j = np.searchsorted(A.ts[a:b], t, side='right') - 1; ok = j >= 0; bb, aa = np.where(ok, A.b[a + j], np.nan), np.where(ok, A.a[a + j], np.nan); return bb, aa
B3 = []; C = []
for g, mk in por.items():
    r, d = G.loc[g], P[g]
    if not (r.sp_c == r.sp_c and r.to_c == r.to_c): continue
    t, s, per, m, q = d.t.values, d.s.values, d.per.values, (d.sh - d.sa).values, (d.sh + d.sa).values
    # ---- señales simples
    SG = {n: v for n, v in senales(r, d, E.get(g, {})).items()}; SR = {}
    def pon(n, c):
        i = np.flatnonzero(c)
        if len(i): SR[n] = i[0]
    for a, b in ((0, 3), (4, 10), (11, 15), (16, 60)): pon(f'T a 3 min, diferencia {a}-{b}', (per == 4) & (s <= 180) & (s > 120) & (np.abs(m) >= a) & (np.abs(m) <= b))
    for a, b in ((3, 8), (9, 14)): pon(f'T a 1 min, diferencia {a}-{b}', (per == 4) & (s <= 60) & (s > 30) & (np.abs(m) >= a) & (np.abs(m) <= b))
    fin = d.tipo.values == 'End Period'; desv = q - r.to_c * (1 - s / 2880)
    for k, n in ((1, '1Q'), (2, 'descanso'), (3, '3Q')):
        for u in (8, 14): pon(f'T {n}: anotación ≥{u} sobre lo esperado', fin & (per == k) & (desv >= u)); pon(f'T {n}: anotación ≥{u} bajo lo esperado', fin & (per == k) & (desv <= -u))
    for u in (15, 20): pon(f'T ventaja ≥{u} antes del último cuarto', (per <= 3) & (np.abs(m) >= u))
    pon('T ventaja ≥15 al empezar el último cuarto', fin & (per == 3) & (np.abs(m) >= 15))
    for n, (tt, f, i) in SG.items():
        if n.startswith('L4') : SR['T ' + n[3:]] = i
    for tp, dd in (('TOTAL', SR), ('SPREAD', SG)):
        x = mk[mk.s == tp]
        if x.empty: continue
        for n, v in dd.items():
            i = v if tp == 'TOTAL' else v[2]; c = [(abs((a + b) / 2 - .5), w) for w in x.itertuples() for b, a in [A.cot(w.tid, t[i] + 60)] if a - b <= .05]
            if not c: continue
            dm, w = min(c, key=lambda z: z[0])
            if dm > .2: continue
            b, a = A.cot(w.tid, t[i] + 120)
            if tp == 'TOTAL': pa, pb, ga, na, nb = a, 1 - b, w.y, 'Más', 'Menos'
            else:
                es = w.ah == v[1]; pa, pb, ga = (a, 1 - b, w.y) if es else (1 - b, a, 1 - w.y); na, nb = 'hándicap a favor', 'hándicap en contra'
            for p, w_, nn in ((pa, ga, na), (pb, 1 - ga, nb)): B3.append((n, nn, g, r.fecha, ganancia(p, w_, 'k') if p == p and .05 <= p <= .95 else np.nan))
    # ---- modelo
    e = np.flatnonzero((per <= 4) & (s > 20)); ck = e[np.unique(np.searchsorted(-s[e], -np.arange(2820, 20, -60)).clip(0, len(e) - 1))]
    for w in mk.itertuples():
        b0, a0 = serie(w.tid, t[ck] + 60); b1, a1 = serie(w.tid, t[ck] + 120); ok = (a0 - b0 <= .05) & (a0 < .97) & (b0 > .03); k = ck[ok]; n = len(k)
        if n: C.append(pd.DataFrame(dict(g=g, mt=w.s[0], ah=w.ah, L=w.L, y=w.y, t=t[k], s=s[k], m=m[k], q=q[k], b0=b0[ok], a0=a0[ok], b1=b1[ok], a1=a1[ok], sp=r.sp_c, to=r.to_c, fecha=r.fecha)))
B3 = pd.DataFrame(B3, columns='v l g fecha y'.split()); B3['et'] = fase(B3.fecha, 'mercado'); B = Bloque('D3 · señales simples sobre total y hándicap en directo (Kalshi)')
for (v, l), d in B3.groupby(['v', 'l']): B.var('total' if v[0] == 'T' else 'hándicap', f'{v} → {l}', d.y, d.g, d.et)
B.resumen()
C = pd.concat(C); C = C[(C.mt != 'T') | (C.L > C.q)]
def fg(s, m, l0): return np.c_[s, m, l0, 0 * s, m / np.sqrt(s + 15), l0 * np.sqrt(np.minimum(s, 2880) / 2880)]
def ft(s, am, to, f): e = to * s / 2880; return np.c_[s, am, to, f - e, (f - e) / np.sqrt(s + 30), f]
def fm(s, m, sp, x): e = m - sp * s / 2880; return np.c_[s, m, sp, x - e, (x - e) / np.sqrt(s + 15), x]
C['p'] = np.nan; loc = (C.ah == 1).values; v = lambda k, *c: [C.loc[k, x].values.astype(float) for x in c]
k = (C.mt == 'G').values; s_, m_, sp = v(k, 's', 'm', 'sp'); a = M['mg'].predict(fg(s_, m_, -sp * M['K'])); C.loc[k, 'p'] = np.where(loc[k], a, 1 - a)
k = (C.mt == 'T').values; s_, m_, to, L, q_ = v(k, 's', 'm', 'to', 'L', 'q'); C.loc[k, 'p'] = M['mt'].predict(ft(s_, np.abs(m_), to, L - q_))
k = (C.mt == 'S').values; s_, m_, sp, L = v(k, 's', 'm', 'sp', 'L'); x = np.where(loc[k], L, -L); a = M['mm'].predict(fm(s_, m_, sp, x)); C.loc[k, 'p'] = np.where(loc[k], a, 1 - a)
C['et'] = fase(C.fecha, 'mercado'); C.to_parquet(S + '/c_d4.parquet'); u = C[C.et < 2]; print('\nBrier modelo / punto medio (ENTRENO+ELEGIR)', {a: (round(((d.p - d.y) ** 2).mean(), 4), round((((d.a0 + d.b0) / 2 - d.y) ** 2).mean(), 4), len(d)) for a, d in u.groupby('mt')})
c = lambda p: p + .07 * p * (1 - p)
Y = pd.concat([C.assign(lado='sí', p0=C.a0, p1=C.a1, pm=C.p, w=C.y), C.assign(lado='no', p0=1 - C.b0, p1=1 - C.b1, pm=1 - C.p, w=1 - C.y)]); Y['e'] = Y.pm - c(Y.p0); Y = Y[(Y.e >= .02) & Y.p1.notna() & (Y.p1 <= Y.p0 + .0101) & Y.p0.between(.05, .95)].sort_values(['g', 't', 'e'], ascending=[True, True, False]); Y['y1'] = [ganancia(p, w, 'k') for p, w in zip(Y.p1, Y.w)]
B = Bloque('D4 · modelo contra el ask en directo (Kalshi)'); NM = dict(G='ganador', S='hándicap', T='total')
SEG = {'cualquier momento': lambda d: d.s > 0, '1.ª parte': lambda d: d.s > 1440, '3.er cuarto': lambda d: (d.s <= 1440) & (d.s > 720), 'último cuarto': lambda d: d.s <= 720, 'precio < 0,35': lambda d: d.p0 < .35, 'precio 0,35-0,65': lambda d: d.p0.between(.35, .65), 'precio > 0,65': lambda d: d.p0 > .65}
for mt in 'GST':
    D = Y[Y.mt == mt]
    for ln, lm in ({'': D.e > 0} if mt != 'T' else {'Más ': D.lado == 'sí', 'Menos ': D.lado == 'no'}).items():
        for e in (.03, .06, .10):
            for sn, sf in SEG.items(): d = D[lm & (D.e >= e) & sf(D)].drop_duplicates('g'); B.var(NM[mt], f'{NM[mt]} {ln}modelo ≥{e:.2f}, {sn}', d.y1, d.g, d.et)
B.resumen()
