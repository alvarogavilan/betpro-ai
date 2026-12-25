# Familias C, D, E, F, G, H. Uso: python3 fisico.py <base.pkl> <arb__nhl_arbitros.jsonl.gz> <ncaab.pkl> <dir espn ncaab>
import sys, gzip, json, glob, numpy as np, pandas as pd
from motor import *
B = pd.read_pickle(sys.argv[1])
for x in B.values(): x['nom'] = x.nom.fillna('').astype(str)
def lados(n, D, s, **k):
    for u in ('uM', 'uO'): fila(n, D, np.asarray(s, bool), u, siempre=True, **k)
G = pd.DataFrame([{k: r[k] for k in ('fecha', 'tipo', 'h', 'a', 'gh', 'ga')} for r in map(json.loads, gzip.open(sys.argv[2], 'rt'))]); G['fecha'] = pd.to_datetime(G.fecha); print('NHL', len(G), G.fecha.min().date(), G.fecha.max().date())
G['fin'] = (G.gh + G.ga) > 0
PIS = [('BOS', 'TD Garden', 0, 9999), ('NYR', 'Madison Square Garden', 0, 9999), ('PHI', 'Xfinity Mobile Arena', 0, 9999), ('WSH', 'Capital One Arena', 0, 9999), ('TOR', 'Scotiabank Arena', 0, 9999), ('CHI', 'United Center', 0, 9999), ('DET', 'Little Caesars Arena', 2017.7, 9999),
       ('DAL', 'American Airlines Center', 0, 9999), ('COL', 'Ball Arena', 0, 9999), ('LAK', 'crypto.com Arena', 0, 9999), ('NJD', 'Prudential Center', 0, 9999), ('NYI', 'Barclays Center', 2015.7, 2020.3), ('UTA', 'Delta Center', 2024.7, 9999), ('CAR', 'Lenovo Center', 0, 9999), ('STL', 'Enterprise Center', 0, 9999),
       ('NSH', 'Bridgestone Arena', 0, 9999), ('CBJ', 'Nationwide Arena', 0, 9999), ('TBL', 'Benchmark International Arena', 0, 9999), ('PIT', 'PPG Paints Arena', 2010.7, 9999), ('BUF', 'KeyBank Center', 0, 9999), ('VGK', 'T-Mobile Arena', 2017.7, 9999), ('ANA', 'Honda Center', 0, 9999), ('SEA', 'Climate Pledge Arena', 2021.7, 9999), ('SJS', 'SAP Center at San Jose', 0, 9999)]
PIS += [('MIN', 'Grand Casino Arena', 0, 9999), ('FLA', 'Amerant Bank Arena', 0, 9999)]
H = {}
for e, p, a, b in PIS:
    g = G[(G.h == e)]; y = g.fecha.dt.year + g.fecha.dt.month / 12; g = g[(y >= a) & (y < b)]; H.setdefault(p, set()).update(g.fecha)
d1 = pd.Timedelta(days=1)
def hielo(D, nom):
    pist = D[nom].isin(H); q = lambda k: np.array([p in H and (f + k * d1) in H[p] for p, f in zip(D[nom], D.fecha)])
    return pist.values, q(-1), q(0), q(-2), q(1)
def familia_c(n, D, nom):
    p, ay, hoy, an, man = hielo(D, nom); m = D.to.notna(); print(f'{n}: en pista de la NHL {p.sum()} · hockey ayer {ay.sum()} · hoy {hoy.sum()}')
    for t, s in (('hockey ayer', ay), ('hockey hoy', hoy), ('hockey ayer u hoy', ay | hoy), ('hockey en los 2 días previos', ay | an), ('ayer y anteayer', ay & an), ('placebo: pista NHL sin hockey ±2 días', p & ~(ay | hoy | an | man)), ('placebo: hockey mañana y no antes', man & ~(ay | hoy | an))):
        print(f'   puntos − línea medio {D.z[s & m & (D.f < 3)].mean():+.2f}'); lados(f'{n} {t}', D, s)

N = B['nba']; D = apuestas(N[N.tipo != 1].reset_index(drop=True).copy()); D['f'] = fases(D, 2016, 2020); print('\n== C NBA'); familia_c('NBA', D, 'nom')
print('\n== D pista rara NBA'); hab = D.groupby(['h', 'temp']).nom.agg(lambda s: s.value_counts().index[0] if s.notna().any() else ''); rara = np.array([x != hab[(h, t)] for x, h, t in zip(D.nom, D.h, D.temp)]); bur = D.nom.str.contains('Wide World').values
lados('NBA neutral o no habitual, sin burbuja', D, (rara | D.neu) & ~bur, nmin=20); lados('NBA burbuja', D, bur, nmin=20)
D['nj'] = D.groupby('h').cumcount(); pr = {}; nue = []; vis = {}
for h, n, t in zip(D.h, D.nom, D.temp):
    k = (h, n); pr.setdefault(k, t); vis[k] = vis.get(k, 0) + 1; nue.append(pr[k] > 2008 and vis[k])
nue = np.array([x if x else 999 for x in nue]); hb = ~rara & ~bur
for q in (20, 41): lados(f'NBA pabellón nuevo, primeros {q} partidos', D, (nue <= q) & hb)
print('\n== E cambio de hora')
def marzo(y): d = pd.Timestamp(y, 3, 8); return d + pd.Timedelta(days=(6 - d.dayofweek) % 7)
dd = np.array([(f - marzo(f.year)).days for f in D.fecha])
for a, b in ((0, 1), (0, 3), (1, 3)): lados(f'NBA días {a}-{b} tras el cambio de hora', D, (dd >= a) & (dd <= b))
nov = lambda y: (lambda d: d + pd.Timedelta(days=(6 - d.dayofweek) % 7))(pd.Timestamp(y, 11, 1)); dn = np.array([(f - nov(f.year)).days for f in D.fecha]); lados('NBA días 0-3 tras el cambio de noviembre', D, (dn >= 0) & (dn <= 3))
W = B['wnba']; W = apuestas(W[W.tipo != 1].reset_index(drop=True).copy()); W['f'] = fases(W, 2021, 2023)
def misma(n, X):
    u = {}; o = np.full(len(X), np.nan)
    for i, (h, a, f, z, p) in enumerate(zip(X.h, X.a, X.fecha, X.z, X.nom)):
        k = (min(h, a), max(h, a), p)
        if k in u and (f - u[k][0]).days <= 3: o[i] = u[k][1]
        u[k] = (f, z)
    for c in (0, 10):
        fila(f'{n} mismo rival y pista ≤3 días, el anterior quedó ≥{c} por encima', X, o >= max(c, .5), 'uO', siempre=True); fila(f'{n} ídem', X, o >= max(c, .5), 'uM', siempre=True)
        fila(f'{n} mismo rival y pista ≤3 días, el anterior quedó ≥{c} por debajo', X, o <= -max(c, .5), 'uM', siempre=True); fila(f'{n} ídem', X, o <= -max(c, .5), 'uO', siempre=True)
print('\n== G mismo rival'); misma('NBA', D); misma('WNBA', W)
print('\n== D/F/H WNBA')
hab = W.groupby(['h', 'temp']).nom.agg(lambda s: s.value_counts().index[0] if s.notna().any() else ''); rara = np.array([x != hab[(h, t)] for x, h, t in zip(W.nom, W.h, W.temp)]); bur = (W.nom == 'IMG Academy').values
lados('WNBA pista no habitual', W, rara & ~bur, nmin=15); peq = W.nom.isin(['Gateway Center', 'CareFirst Arena', 'Westchester County Center', 'Angel of the Winds Arena', 'College Park Center', 'Corteva Coliseum', 'Hinkle Fieldhouse', 'McCamish Pavilion', 'Los Angeles Convention Center', 'Alaska Airlines Arena', 'Coca-Cola Coliseum']).values
lados('WNBA pabellón pequeño', W, peq); lados('WNBA pabellón grande de NBA', W, W.nom.isin(['State Farm Arena', 'United Center', 'TD Garden', 'American Airlines Center', 'Chase Center', 'Gainbridge Fieldhouse', 'Target Center', 'Barclays Center', 'Madison Square Garden', 'Mortgage Matchup Center', 'crypto.com Arena', 'Capital One Arena', 'Moda Center', 'Scotiabank Arena', 'Bell Centre', 'Rogers Arena']))
TZ = dict(CA='America/Los_Angeles', WA='America/Los_Angeles', NV='America/Los_Angeles', OR='America/Los_Angeles', AZ='America/Phoenix', TX='America/Chicago', IL='America/Chicago', MN='America/Chicago', BC='America/Los_Angeles')
hl = np.array([t.tz_convert(TZ.get(e, 'America/New_York')).hour for t, e in zip(W.t, W.est)]); wd = W.fecha.dt.dayofweek.values
lados('WNBA matinal en laborable (< 14 h)', W, (hl < 14) & (wd < 5), nmin=15); lados('WNBA antes de las 14 h, todos', W, hl < 14); lados('WNBA fin de semana por la tarde (12-16 h)', W, (hl >= 12) & (hl <= 16) & (wd >= 5))
ini = W.groupby('temp').fecha.transform('min'); k = (W.fecha - ini).dt.days
for q in (7, 14, 21): lados(f'WNBA primeros {q} días', W, k < q, nmin=20)
P = apuestas(N[(N.tipo == 1)].reset_index(drop=True).copy()); P['f'] = fases(P, 2022, 2024); print('\n== H/D pretemporada NBA', P[P.to.notna()].f.value_counts().to_dict(), 'puntos − línea medio (fases 1 y 2)', round(P.z[P.f < 3].mean(), 2))
ini = P.groupby('temp').fecha.transform('min'); k = (P.fecha - ini).dt.days; c = {}; pj = []
for t, h, a in zip(P.temp, P.h, P.a): x, y = c.get((t, h), 0), c.get((t, a), 0); pj.append(min(x, y)); c[(t, h)] = x + 1; c[(t, a)] = y + 1
pj = np.array(pj); comp = set(D.nom)
lados('Pretemporada: todos', P, np.ones(len(P)), nmin=20)
for q in (4, 7): lados(f'Pretemporada primeros {q} días', P, k < q, nmin=20)
lados('Pretemporada: alguno estrena', P, pj == 0, nmin=20); lados('Pretemporada: los dos con ≥3 partidos', P, pj >= 3, nmin=20); lados('Pretemporada neutral o pista rara', P, P.neu | ~P.nom.isin(comp), nmin=20)
# C2 NHL
import re; nb = N[(N.tipo != 1)]; J = {}
for p, f in zip(N.nom, N.fecha): J.setdefault(p, set()).add(f)
E = [json.loads(l) for f in ('/home/user/datos/arb__nhl_espn_cuotas.jsonl.gz', '/home/user/datos/arb__nhl_espn_cuotas2.jsonl.gz') for l in gzip.open(f, 'rt')]
am = lambda a: (lambda a: np.nan if a != a or a == 0 else (1 + 100 / abs(a) if a < 0 else 1 + a / 100))(pd.to_numeric(a, errors='coerce'))
import os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sobrerreaccion')); import datos as SB
S = SB.sbr_nhl('/home/user/datos/sbr_html'); AB = dict(Boston='BOS', NYRangers='NYR', Philadelphia='PHI', Washington='WSH', Toronto='TOR', Chicago='CHI', Detroit='DET', Dallas='DAL', Colorado='COL', LosAngeles='LAK', NewJersey='NJD', NYIslanders='NYI', Utah='UTA')
R = [dict(fecha=a, e=AB.get(b), pts=c + d, to=e, qo=am(f), qu=am(g)) for a, b, c, d, e, f, g in zip(S.fecha, S['loc'], S.pl, S.pv, S.to_c, S.q_o, S.q_u)]
E2 = {'LA': 'LAK', 'NJ': 'NJD', 'UTAH': 'UTA'}; ult = S.fecha.max()
for r in E:
    f = pd.Timestamp(r['fecha']).tz_convert('America/New_York').tz_localize(None).normalize(); t = r['tot']
    if t and f > ult and f.month not in (9,): a = r['eq']['home']['abr']; R.append(dict(fecha=f, e=E2.get(a, a), pts=float(r['eq']['home']['g']) + float(r['eq']['away']['g']), to=t['to_c'], qo=am(t['q_o']), qu=am(t['q_u'])))
X = pd.DataFrame(R).drop_duplicates(['fecha', 'e', 'pts']); X['to'] = pd.to_numeric(X.to, errors='coerce'); X = X[X.qo.between(1.4, 2.8) & X.qu.between(1.4, 2.8) & X.to.between(4, 8)].sort_values('fecha').reset_index(drop=True)
X['temp'] = np.where(X.fecha.dt.month >= 8, X.fecha.dt.year + 1, X.fecha.dt.year); X = apuestas(X); X['f'] = fases(X, 2016, 2020); PP = {e: (p, a, b) for e, p, a, b in PIS}
def nba(k): return np.array([e in PP and (lambda y: PP[e][1] <= y < PP[e][2])(f.year + f.month / 12) and (f + k * d1) in J.get(PP[e][0], ()) for e, f in zip(X.e, X.fecha)])
ay, hoy, an = nba(-1), nba(0), nba(-2); print('\n== C2 NHL', len(X), 'NBA ayer', ay.sum(), 'hoy', hoy.sum(), 'por fase', X.f.value_counts().to_dict())
for t, s in (('NBA ayer', ay), ('NBA hoy', hoy), ('NBA ayer u hoy', ay | hoy), ('NBA ayer y anteayer', ay & an)): lados('NHL ' + t, X, s)
# C3 universitario
Q = pd.read_pickle(sys.argv[3]); NM = {}
for f in glob.glob(sys.argv[4] + '/nbaest__espn_ncaab_*.jsonl.gz'):
    for l in gzip.open(f, 'rt'):
        i = l.find('"sede":'); s = json.loads(l[i + 7:l.index('}', i) + 1]) if i > 0 else {}
        if s.get('id'): NM[str(s['id'])] = s.get('nom')
Q['nom'] = Q.sede.astype(str).map(NM); al = {'PNC Arena': 'Lenovo Center', 'Wells Fargo Center (PA)': 'Xfinity Mobile Arena', 'Wells Fargo Center': 'Xfinity Mobile Arena'}; Q['nom'] = Q.nom.replace(al); Q['pts'] = Q.ph + Q.pa; Q['fecha'] = pd.to_datetime(Q.fecha)
Q = Q[Q.to.between(90, 220) & (Q.pts >= 70)].sort_values(['fecha', 't']).reset_index(drop=True); Q['qu'] = Q.qu.where(Q.qu.between(1.6, 2.3), 1.909); Q['qo'] = Q.qo.where(Q.qo.between(1.6, 2.3), 1.909); Q = Q.drop(columns=['sp']); Q = apuestas(Q); Q['f'] = np.where(Q.temp <= 2015, 1, np.where(Q.temp <= 2019, 2, 3))
print('\n== C3 universitario; pistas NHL', Q[Q.nom.isin(H)].nom.value_counts().to_dict()); familia_c('NCAAB', Q, 'nom')
fin()
