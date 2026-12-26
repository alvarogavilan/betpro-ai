"""Velocidad de cada torneo y estilo de cada jugador, sin mirar al futuro (Sackmann 2009-2026, todos los niveles con estadística).
Ajuste multiplicativo en línea: aces/punto y puntos ganados al saque = base(superficie) × sacador × restador × ciudad. Se procesa por torneo; la ciudad solo
aprende de ediciones empezadas ≥ 16 días antes. Guarda: (1) tabla histórica por partido para medir el efecto físico; (2) fotos por fecha para cruzar con precios.
Uso: python3 -W ignore velocidad.py <biblioteca_datos/tenis> <salida.pkl>"""
import sys, re, pickle, unicodedata, math, bisect
import numpy as np, pandas as pd
from collections import defaultdict
B, OUT = sys.argv[1:3]
nn = lambda s: ' '.join(re.sub(r'[^a-z]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split())
def ciudad(t): return ' '.join(w for w in nn(re.sub(r'\b(CH|W\d+|M\d+|125|125K|Masters|Indoor|Outdoor|Qualification|\+H)\b', ' ', str(t))).split() if len(w) > 2)
C = ['tourney_id', 'tourney_name', 'surface', 'tourney_level', 'tourney_date', 'winner_name', 'loser_name', 'winner_hand', 'loser_hand', 'best_of', 'round', 'score', 'w_ace', 'w_svpt', 'w_1stWon', 'w_2ndWon', 'l_ace', 'l_svpt', 'l_1stWon', 'l_2ndWon', 'winner_ioc', 'loser_ioc', 'winner_rank', 'loser_rank']
D = []
for f, sx in (('atp_principal_1991_2026', 'M'), ('atp_qual_challenger_2000_2026', 'M'), ('wta_principal_1991_2026', 'F'), ('wta_qual_itf_2010_2026', 'F')):
    d = pd.read_parquet(f'{B}/sackmann_{f}.parquet', columns=C); d['f'] = pd.to_datetime(d.tourney_date, errors='coerce'); D.append(d[d.f >= '2009-01-01'].assign(sx=sx, prin='principal' in f))
M = pd.concat(D, ignore_index=True)
for k in C[12:20] + C[22:24]: M[k] = pd.to_numeric(M[k], errors='coerce')
RND = {'Q1': 0, 'Q2': 1, 'Q3': 1.5, 'R128': 2, 'R64': 3, 'R32': 3.5, 'R16': 4.5, 'QF': 5.5, 'SF': 6.3, 'F': 7, 'RR': 3}
M['o'] = M['round'].map(RND).fillna(3); M = M.sort_values(['f', 'tourney_id', 'o'], kind='stable').reset_index(drop=True); M['c'] = M.tourney_name.map(ciudad); M['w'] = M.winner_name.map(nn); M['l'] = M.loser_name.map(nn); M['su'] = M.surface.astype(str).str.lower().str[:5]
M['ok'] = (M.w_svpt > 20) & (M.l_svpt > 20) & M.w_ace.notna() & M.l_ace.notna() & M[['w_1stWon', 'w_2ndWon', 'l_1stWon', 'l_2ndWon']].notna().all(axis=1)
print('partidos', len(M), 'con estadística', M.ok.sum(), 'ciudades', M.c.nunique())
# estado: [suma real, suma esperada] encogida
S, R_, SW, RW = [defaultdict(lambda: [0., 0.]) for _ in range(4)]; TA, TW = [defaultdict(lambda: [0., 0.]) for _ in range(2)]; GA = defaultdict(lambda: [1., 14.]); GW = defaultdict(lambda: [58., 100.]); HIST = defaultdict(list); PH = defaultdict(list)
ELO = defaultdict(lambda: 1500.); ES = defaultdict(lambda: 1500.); N = defaultdict(int); NS = defaultdict(int); H2H = defaultdict(int); AF = defaultdict(lambda: [0., 0.])
r = lambda x, k: (x[0] + k) / (x[1] + k)
def estilo(sx, p): return math.log(r(S[(sx, p)], 8)), math.log(r(R_[(sx, p)], 12)), r(SW[(sx, p)], 150) - 1, r(RW[(sx, p)], 150) - 1, SW[(sx, p)][1]
cola = []; F = []
def aplica(hasta):
    while cola and cola[0][0] <= hasta:
        f, k, a, ea, w, ew = cola.pop(0); x = TA[k]; x[0] = x[0] * 1 + a; x[1] += ea; y = TW[k]; y[0] += w; y[1] += ew; HIST[k].append((f, r(x, 40), y[0] / y[1] if y[1] else 1, x[1], (y[0] + 1500 * GWm(k)) / (y[1] + 1500 * GWm(k))))
def GWm(k): return .6
for tid, g in M.groupby('tourney_id', sort=False):
    f0 = g.f.iloc[0].to_pydatetime().timestamp(); aplica(f0 - 16 * 86400)
    sx, su, c = g.sx.iloc[0], g.su.iloc[0], g.c.iloc[0]; k = (sx, c, su); ta, tw = r(TA[k], 40), (TW[k][0] + 900) / (TW[k][1] + 900); nt = TW[k][1]; AC = [0., 0., 0., 0.]
    for x in g.itertuples():
        a, b = estilo(sx, x.w), estilo(sx, x.l); E, Es = ELO[(sx, x.w)] - ELO[(sx, x.l)], ES[(sx, x.w, su)] - ES[(sx, x.l, su)]
        wo = 'W/O' in str(x.score)
        if not wo: F.append((x.f, sx, su, c, x.prin, x.best_of, ta, tw, nt, E, Es, N[(sx, x.w)], N[(sx, x.l)], *a, *b, H2H[(sx, x.w, x.l)], H2H[(sx, x.l, x.w)], r(AF[(sx, x.w)], 6) - r(AF[(sx, x.l)], 6), str(x.winner_hand), str(x.loser_hand), x.score, x.w, x.l, x.round, x.tourney_level, x.o, x.winner_rank, x.loser_rank))
        if wo: continue
        p = 1 / (1 + 10 ** (-E / 400)); kw, kl = 250 / (N[(sx, x.w)] + 5) ** .4, 250 / (N[(sx, x.l)] + 5) ** .4; ELO[(sx, x.w)] += kw * (1 - p); ELO[(sx, x.l)] -= kl * (1 - p)
        ps = 1 / (1 + 10 ** (-Es / 400)); ES[(sx, x.w, su)] += 250 / (NS[(sx, x.w, su)] + 5) ** .4 * (1 - ps); ES[(sx, x.l, su)] -= 250 / (NS[(sx, x.l, su)] + 5) ** .4 * (1 - ps); N[(sx, x.w)] += 1; N[(sx, x.l)] += 1; NS[(sx, x.w, su)] += 1; NS[(sx, x.l, su)] += 1; H2H[(sx, x.w, x.l)] += 1
        PH[(sx, x.w)].append((f0, k, 1 - p)); PH[(sx, x.l)].append((f0, k, -(1 - p)))
        if not x.ok: continue
        ga, gw = GA[(sx, su)], GW[(sx, su)]; ba, bw = ga[0] / ga[1], gw[0] / gw[1]
        for s_, o_, ac, sp, wn in ((x.w, x.l, x.w_ace, x.w_svpt, x.w_1stWon + x.w_2ndWon), (x.l, x.w, x.l_ace, x.l_svpt, x.l_1stWon + x.l_2ndWon)):
            sa, ra = r(S[(sx, s_)], 8), r(R_[(sx, o_)], 12); sw, rw = r(SW[(sx, s_)], 150), r(RW[(sx, o_)], 150)
            for z, v, e in ((S[(sx, s_)], ac, sp * ba * ra * ta), (R_[(sx, o_)], ac, sp * ba * sa * ta), (SW[(sx, s_)], wn, sp * bw * rw * tw), (RW[(sx, o_)], wn, sp * bw * sw * tw)): z[0] = z[0] * .985 + v; z[1] = z[1] * .985 + e
            AC[0] += ac; AC[1] += sp * ba * sa * ra; AC[2] += wn; AC[3] += sp * bw * sw * rw; ga[0] += ac; ga[1] += sp; gw[0] += wn; gw[1] += sp
    if AC[3]: cola.append((f0, k, *AC)); cola.sort(key=lambda z: z[0])
aplica(9e12)
CO = 'f sx su c prin bo ta tw nt E Es nw nl wsa wra wsw wrw wn lsa lra lsw lrw ln h2w h2l af wh lh score w l ro niv o rw rl'.split()
F = pd.DataFrame(F, columns=CO)
EST = {k: estilo(*k) for k in set(S) | set(SW)}
pickle.dump(dict(F=F, HIST=dict(HIST), EST=EST, ELO=dict(ELO), H2H=dict(H2H), PH=dict(PH), MANO={(x, y): z for x, y, z in list(zip(M.sx, M.w, M.winner_hand)) + list(zip(M.sx, M.l, M.loser_hand))}), open(OUT, 'wb'), protocol=4)
q = pd.DataFrame([(k[0], k[1], k[2], v[-1][1], v[-1][4], v[-1][3]) for k, v in HIST.items() if v[-1][3] > 300], columns='sexo ciudad sup aces saque n'.split()).sort_values('aces')
print(q.head(12).round(3).to_string(index=False)); print(q.tail(15).round(3).to_string(index=False))
