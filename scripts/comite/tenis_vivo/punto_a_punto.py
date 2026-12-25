"""Tenis en directo · F: ¿quién saca primero en el set decisivo y quién ganó más puntos aunque perdiera el set? (Match Charting Project, CC BY-NC-SA).
Se mide contra lo esperado con el Elo previo y, en los partidos con cuota de cierre 2025-26, contra la cuota. Solo mide.
Uso: python3 -I punto_a_punto.py <dir_mcp> <repo> <salida.txt>"""
import sys, re, glob, math, unicodedata
import numpy as np, pandas as pd
from collections import defaultdict, Counter
D, REPO, OUT = sys.argv[1:4]; LOG = open(OUT, 'w'); BD = f'{REPO}/biblioteca_datos/tenis'
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
nn = lambda s: ' '.join(re.sub(r'[^a-z]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split())
lg = lambda p: math.log(min(max(p, .01), .99) / (1 - min(max(p, .01), .99)))
def ajusta(X, y, l2=.5):
    X = np.asarray(X, float); y = np.asarray(y, float); b = np.zeros(X.shape[1])
    for _ in range(40):
        p = 1 / (1 + np.exp(-X @ b)); H = (X.T * (p * (1 - p))) @ X + l2 * np.eye(len(b)); st = np.linalg.solve(H, X.T @ (y - p) - l2 * b); b += st
        if np.abs(st).max() < 1e-7: break
    return b, b / np.sqrt(np.diag(np.linalg.inv(H)))
# Elo previo por jugador y año-mes
E, N, H = defaultdict(lambda: 1500.), Counter(), defaultdict(list)
for sx, fs in (('m', ('sackmann_atp_principal_1991_2026', 'sackmann_atp_qual_challenger_2000_2026')), ('w', ('sackmann_wta_principal_1991_2026', 'sackmann_wta_qual_itf_2010_2026'))):
    d = pd.concat([pd.read_parquet(f'{BD}/{f}.parquet', columns=['tourney_date', 'winner_name', 'loser_name']) for f in fs]).sort_values('tourney_date')
    for t, w, l in zip(d.tourney_date, d.winner_name, d.loser_name):
        a, b = (sx, nn(w)), (sx, nn(l)); H[a].append((t, E[a])); H[b].append((t, E[b])); p = 1 / (1 + 10 ** ((E[b] - E[a]) / 400)); E[a] += 250 / (N[a] + 5) ** .4 * (1 - p); E[b] -= 250 / (N[b] + 5) ** .4 * (1 - p); N[a] += 1; N[b] += 1
def elo(k, t):
    h = H.get(k)
    if not h or len(h) < 20: return None
    i = np.searchsorted(np.array([x[0].value for x in h]), t.value) - 1
    return h[i][1] if i >= 15 else None
cu = pd.read_parquet(f'{BD}/cuotas_atp_wta_2025_2026.parquet'); C = {}
for r in cu.itertuples():
    k = frozenset((nn(r.winner_name).split()[0], nn(r.loser_name).split()[0])); C.setdefault(k, []).append((pd.Timestamp(r.start_time_utc).tz_localize(None), nn(r.winner_name).split()[0], r.winner_close_prob))
XS, YS, XP, YP, XC, YC, XA, YA = [], [], [], [], [], [], [], []; desc = Counter()
for sx in 'mw':
    m = pd.read_csv(glob.glob(f'{D}/*/charting-{sx}-matches.csv')[0], on_bad_lines='skip', low_memory=False); IN = {r.match_id: r for r in m.itertuples()}
    for f in sorted(glob.glob(f'{D}/*/charting-{sx}-points-*.csv')):
        d = pd.read_csv(f, usecols=['match_id', 'Pt', 'Set1', 'Set2', 'Gm1', 'Gm2', 'Svr', 'PtWinner'], on_bad_lines='skip', low_memory=False)
        for c in ('Pt', 'Set1', 'Set2', 'Gm1', 'Gm2', 'Svr', 'PtWinner'): d[c] = pd.to_numeric(d[c], errors='coerce')
        d = d.dropna().sort_values(['match_id', 'Pt'])
        for mid, g in d.groupby('match_id', sort=False):
            r = IN.get(mid)
            if r is None: continue
            a = g[['Set1', 'Set2', 'Gm1', 'Gm2', 'Svr', 'PtWinner']].values.astype(int); s = a[:, 0] + a[:, 1]; bo = 5 if str(r[13]) == '5' or '5' == str(getattr(r, '_13', '')) else 3
            try: t = pd.Timestamp(str(r.Date))
            except Exception: continue
            bo5 = '5' in str(m.loc[m.match_id == mid, 'Best of'].iloc[0]) if False else None
            j1, j2 = nn(r[2]), nn(r[3]); e1, e2 = elo((sx, j1), t), elo((sx, j2), t)
            if e1 is None or e2 is None: continue
            u = a[-1]; gan = 1 if u[5] == 1 else 2       # el último punto lo gana el ganador
            if s.max() < 1 or a[:, 0].max() > 1 and a[:, 1].max() > 1: bo_dec = 4
            l = math.log(10) * (e1 - e2) / 400; F = float(sx == 'w')
            # set 1: puntos y juegos
            q1 = a[s == 0]; q2 = a[s == 1]
            if not len(q2): continue
            w1 = 1 if q2[0][0] == 1 else 2; k = 1 if w1 == 1 else -1; pg = k * ((q1[:, 5] == 1).sum() - (q1[:, 5] == 2).sum()); jg = q1[-1][2] - q1[-1][3]; jg = k * jg + 1
            nsets = s.max() + 1; mejor3 = nsets <= 3 and max(u[0], u[1]) <= 1
            if mejor3 and str(r.Tournament).lower() not in ('davis cup finals',) and not (sx == 'm' and re.search('open|wimbledon|roland', str(r.Tournament).lower()) and max(u[0], u[1]) > 1):
                x = [1, F, k * l, jg, pg / 10]; y = float(gan == w1); XP.append(x); YP.append(y); desc['perdió el set con más puntos'] += pg < 0
                ap = [z for z in (j1.split()[-1], j2.split()[-1])]
                for (dt, wn, pc) in C.get(frozenset(ap), []):
                    if abs((dt - t).days) <= 1 and pc == pc: lp = lg(pc) * (1 if wn == ap[0] else -1); XC.append([1, F, k * lp, jg, pg / 10]); YC.append(y); break
                if nsets == 3:
                    q3 = a[s == 2]
                    if len(q3) and q3[0][2] + q3[0][3] == 0:
                        sv = q3[0][4]; kk = 1 if sv == 1 else -1; XS.append([1, kk * l]); YS.append(float(gan == sv)); desc['decisivos'] += 1
                        tp = (a[s < 2][:, 5] == 1).sum() - (a[s < 2][:, 5] == 2).sum(); w2 = 1 if q3[0][0] + 0 == 1 and w1 == 2 else 2 if w1 == 1 else 1; k2 = 1 if w2 == 1 else -1; XA.append([1, k2 * l, k2 * tp / 10]); YA.append(float(gan == w2))
P(dict(desc))
b, z = ajusta(XS, YS); P(f'Sacar primero en el 3.er set: n {len(YS)}, gana {100 * np.mean(YS):.1f} % · a igualdad de Elo {100 / (1 + math.exp(-b[0])):.1f} % (z {z[0]:+.1f})')
b, z = ajusta(XP, YP); P(f'Tras el 1.er set (n {len(YP)}) coef (z):', ' '.join(f'{n} {x:+.3f} ({w:+.1f})' for n, x, w in zip(('cte', 'mujer', 'Elo', 'margen de juegos', 'ventaja de puntos /10'), b, z)))
XP, YP = np.array(XP), np.array(YP); i = XP[:, 4] < 0; P(f'  ganó el set con MENOS puntos: n {i.sum()}, gana el partido {100 * YP[i].mean():.1f} %; resto {100 * YP[~i].mean():.1f} %')
if len(YC) > 50: b, z = ajusta(XC, YC); P(f'  con la cuota de cierre en vez del Elo (n {len(YC)}):', ' '.join(f'{n} {x:+.3f} ({w:+.1f})' for n, x, w in zip(('cte', 'mujer', 'cuota', 'margen de juegos', 'ventaja de puntos /10'), b, z)))
b, z = ajusta(XA, YA); P(f'Al 1-1 (n {len(YA)}): coef (z)', ' '.join(f'{n} {x:+.3f} ({w:+.1f})' for n, x, w in zip(('ganador del 2.º set', 'Elo', 'puntos totales de más /10'), b, z)))
