"""2.ª ronda S: pretemporada NFL, reglas fijas. Uso: python3 -I pretemporada.py <pre.json> <games.csv>"""
import sys, json, statistics as st
import numpy as np, pandas as pd
G = pd.read_csv(sys.argv[2]); FR = {'OAK': 'LV', 'SD': 'LAC', 'STL': 'LA', 'LAR': 'LA', 'WSH': 'WAS', 'JAC': 'JAX'}; ent = {}
for r in G[G.game_type == 'REG'].sort_values('week', ascending=False).itertuples(): ent[r.season, FR.get(r.home_team, r.home_team)] = r.home_coach; ent[r.season, FR.get(r.away_team, r.away_team)] = r.away_coach
dec = lambda x: None if not x else round(1 + (x / 100 if x > 0 else 100 / -x), 3)
P = []; med = lambda v: st.median_low(v) if v else None
for e in json.load(open(sys.argv[1])):
    c = [x for x in e['cu'] if 'live' not in x['casa'].lower()]; o = lambda k, a, b: med([x[k] for x in c if x.get(k) is not None and a <= x[k] <= b])
    q = lambda k: (lambda v: v if v and 1.7 <= v <= 2.2 else 1.909)(dec(o(k, -1000, 1000))); h, a = (FR.get(e[k], e[k]) for k in 'ha')
    P.append(dict(fecha=pd.Timestamp(e['f']).tz_localize(None) - pd.Timedelta(hours=6), t=e['temp'], sem=e['sem'], h=h, a=a, ch=ent.get((e['temp'], h)), ca=ent.get((e['temp'], a)), ph=e['ph'], pa=e['pa'], hcp=o('hcp', -20, 20), tot=o('tot', 25, 55), qo=q('qo'), qu=q('qu'), qh=q('qh'), qa=q('qa')))
D = pd.DataFrame(P).sort_values('fecha').reset_index(drop=True); D['dia'] = (D.fecha.dt.normalize() - pd.Timestamp('2000-01-01')).dt.days
D['m'] = D.ph - D.pa + D.hcp; D['z'] = D.ph + D.pa - D.tot   # hcp de ESPN: negativo = local favorito
print('partidos', len(D), 'sin entrenador', D.ch.isna().sum() + D.ca.isna().sum()); print(D.groupby('t').agg(n=('h', 'size'), hcp=('hcp', 'count'), tot=('tot', 'count'), m=('m', 'mean'), z=('z', 'mean')).round(2).T.to_string()); print('signo del hándicap: correlación con el margen', round(np.corrcoef(*D.dropna(subset=['hcp'])[['hcp', 'm']].assign(x=lambda d: d.m - d.hcp)[['hcp', 'x']].T.values)[0, 1], 3))
pag = lambda x, q: np.where(np.isnan(x), np.nan, np.where(x > 0, q - 1, np.where(x < 0, -1.0, 0.0)))
def memo(col, sg, vm, K):
    y = D[col].clip(-24, 24).values; o = np.zeros(len(D)); H = {}; i = 0; n = len(D); d = D.dia.values
    while i < n:
        j = i
        while j < n and d[j] == d[i]: j += 1
        for r in range(i, j):
            for c, s in ((D.ch[r], 1), (D.ca[r], sg)):
                if c in H: S, N, t = H[c]; w = .5 ** ((d[i] - t) / vm); o[r] += s * S * w / (N * w + K)
        for r in range(i, j):
            if np.isnan(y[r]): continue
            for c, s in ((D.ch[r], 1), (D.ca[r], sg)): S, N, t = H.get(c, (0, 0, d[i])); w = .5 ** ((d[i] - t) / vm); H[c] = (S * w + s * y[r], N * w + 1, d[i])
        i = j
    return o
def inf(u, det=True):
    v = u[~np.isnan(u)]; n = len(v)
    if n < 10: return f'n {n}'
    s = f'n {n:4d} {100 * (v > 0).sum() / max(1, (v != 0).sum()):.1f}% {100 * v.mean():+.1f}% z {v.mean() / (v.std(ddof=1) / n ** .5):+.2f}'
    return s + (' [' + ' '.join(f'{str(t)[2:]}:{100 * np.nanmean(u[D.t == t]):+.0f}' for t in sorted(set(D.t)) if (~np.isnan(u[D.t == t])).any()) + ']' if det else '')
Uh, Ua, Uo, Uu = pag(D.m, D.qh), pag(-D.m, D.qa), pag(D.z, D.qo), pag(-D.z, D.qu)
S1 = lambda u=1, y=4, K=6: (lambda p: np.where(p >= u, Uh, np.where(p <= -u, Ua, np.nan)))(memo('m', -1, 365.25 * y, K)); S2 = lambda u=1, y=4, K=6: (lambda p: np.where(p >= u, Uo, np.where(p <= -u, Uu, np.nan)))(memo('z', 1, 365.25 * y, K))
ini = D.groupby('t').dia.transform('min'); ult = D.groupby('t').dia.transform('max')
print('base local/visitante/Más/Menos', *[inf(x, False) for x in (Uh, Ua, Uo, Uu)], sep=' | ')
print('S1 hándicap, memoria de entrenadores:', inf(S1())); print('S2 total, memoria de entrenadores   :', inf(S2())); print('S3 primera semana → Menos           :', inf(np.where(D.dia <= ini + 9, Uu, np.nan))); print('S4 última semana → Menos            :', inf(np.where(D.dia >= ult - 4, Uu, np.nan)))
print('Robustez (solo cuenta si el principal aprueba)')
for u, y in ((.5, 4), (1.5, 4), (2, 4), (1, 2), (1, 8)): print(f'  umbral {u} vida {y}: S1', inf(S1(u, y), False), '| S2', inf(S2(u, y), False))
