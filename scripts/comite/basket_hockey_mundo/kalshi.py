"""Confirmación con precios reales de Kalshi (independientes de Polymarket). Uso: python3 kalshi.py <kalshi.pkl> <poly.pkl>
Equipo 0 = visitante y 1 = local en los partidos de Kalshi. Hipótesis principal escrita ANTES de mirar estos precios (salió en Polymarket):
hockey fuera de la NHL, un equipo jugó ayer (<1,35 días) y el otro no → comprar el descansado."""
import sys, os, pickle, re, collections, unicodedata, bisect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from motor import probar, informe, est
from protocolo import CORTES
DIA = 86400; HOCK = {'KXAHLGAME', 'KXKHLGAME', 'KXSHLGAME', 'KXDELGAME', 'KXLIIGAGAME', 'KXELHGAME', 'KXNLGAME', 'KXIIHFGAME', 'KXNCAAHGAME', 'KXNCAAHOCKEYGAME'}
L = [r for r in pickle.load(open(sys.argv[1], 'rb')) if .8 < (r['cie'] - r['gi']) / 3600 < 6]; L.sort(key=lambda r: r['gi'])
g = lambda s: 'hockey' if s in HOCK else 'ncaaw' if s.startswith('KXNCAAW') else 'basket'
G = np.array([g(r['serie']) for r in L]); SR = np.array([r['serie'][2:-4] for r in L]); GI = np.array([r['gi'] for r in L])
F = np.array([0 if r['gi'] < CORTES[x][0] else 1 if r['gi'] < CORTES[x][1] else 2 for r, x in zip(L, G)])
PM = {'hockey': 'ahl-2026 khl-2026'}


def pago(r, s, w='cierre'):
    x = r['p'][w][s]
    return np.nan if x is None else r['res'][s] / (x[1] + .07 * x[1] * (1 - x[1])) - 1


def medio(r, w='cierre'):
    a, b = r['p'][w]; v = ([a[1]] if a else []) + ([1 - b[1]] if b else [])
    return sum(v) / len(v) if v else np.nan


P0, P1 = (np.array([pago(r, s) for r in L]) for s in (0, 1)); p1 = 1 - np.array([medio(r) for r in L]); R1 = np.array([r['res'][1] for r in L])
t1 = 1 - np.array([medio(r, 't60') for r in L]); e1 = 1 - np.array([medio(r, 'pronto') for r in L])


def nz(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower(); s = re.sub(r'\b(bc|kk|bk|hc|basket|basketball|club|if|hk|ev|ec|sc|as|fc|the|of)\b', ' ', s)
    return re.sub(r'\W+', ' ', s).strip()


# ¿el mismo partido tenía precio en Polymarket? (misma hora ±3 h y algún nombre en común)
pm = sorted((m for m in pickle.load(open(sys.argv[2], 'rb')) if m['mt'] in ('moneyline', '-') and m['gi'] and any(m['p']['cierre'])), key=lambda m: m['gi']); pg_ = [m['gi'] for m in pm]
EN = np.zeros(len(L), bool); casa = collections.defaultdict(list)
for i, r in enumerate(L):
    A = [set(w for w in nz(n).split() if len(w) > 3) for n in r['nom']]
    for m in pm[bisect.bisect_left(pg_, r['gi'] - 10800):bisect.bisect_right(pg_, r['gi'] + 10800)]:
        if m['g'] != G[i]: continue
        B = [set(w for w in nz(n).split() if len(w) > 3) for n in m['lados']]
        if A[0] & B[0] and A[1] & B[1]: EN[i] = True; casa[SR[i]].append(1); break
        if A[0] & B[1] and A[1] & B[0]: EN[i] = True; casa[SR[i]].append(0); break
print('orden igual que en Polymarket (1 = igual):', {k: (len(v), round(sum(v) / len(v), 2)) for k, v in casa.items()})
hist = collections.defaultdict(list); dsc = np.full((len(L), 2), np.nan); n4 = np.zeros((len(L), 2))
for i, r in enumerate(L):
    for s in (0, 1):
        k = (G[i], nz(r['nom'][s])); h = hist[k]
        if h: dsc[i, s] = (GI[i] - h[-1]) / DIA; n4[i, s] = sum(GI[i] - a < 3.6 * DIA for a in h[-4:])
    for s in (0, 1): hist[(G[i], nz(r['nom'][s]))].append(GI[i])
hk = G == 'hockey'; b = dsc < 1.35


def contra(m0, m1): return np.where(m0 & ~m1, P1, np.where(m1 & ~m0, P0, np.nan)), np.where(m0 & ~m1, P0, np.where(m1 & ~m0, P1, np.nan))


for n_ in ('hockey', 'basket', 'ncaaw'):
    x = G == n_; fv = np.where(p1 >= .5, P1, P0); nf = np.where(p1 >= .5, P0, P1); a, c = est(fv[x & ~np.isnan(fv)]), est(nf[x & ~np.isnan(nf)])
    print(f'base {n_}: partidos {x.sum()} con precio {np.sum(x & ~np.isnan(p1))} por fase {[int(np.sum(x & (F == k) & ~np.isnan(p1))) for k in (0, 1, 2)]} · favorito {a[1]:+.1f}% · no favorito {c[1]:+.1f}% · también en Polymarket {np.sum(x & EN)}')
D, C = contra(b[:, 0], b[:, 1]); une = b[:, 0] != b[:, 1]
for et, y in (('todas', hk), ('sin precio en Polymarket (independiente)', hk & ~EN), ('AHL', SR == 'AHL'), ('KHL', SR == 'KHL'), ('Europa', hk & (SR != 'AHL') & (SR != 'KHL') & (SR != 'IIHF')), ('descansado en casa', hk & b[:, 0]), ('descansado fuera', hk & b[:, 1])):
    probar('K1 hockey, uno jugó ayer', f'{et} → el descansado', D, y, F, 60); probar('K1 hockey, uno jugó ayer', f'{et} → el que jugó', C, y, F, 60)
a, c = contra(n4[:, 0] >= 2, n4[:, 1] >= 2); probar('K1 hockey, uno jugó ayer', '3.er partido en 4 días → el otro', a, hk, F, 60); probar('K1 hockey, uno jugó ayer', '3.er partido en 4 días → el cansado', c, hk, F, 60)
probar('K1 hockey, uno jugó ayer', 'los dos jugaron ayer → local', P1, hk & b.all(1), F, 60); probar('K1 hockey, uno jugó ayer', 'los dos jugaron ayer → visitante', P0, hk & b.all(1), F, 60)
for et, y in (('KBL', SR == 'KBL'), ('CBA', SR == 'CBA'), ('NBL', SR == 'NBL'), ('Asia y Australia', np.isin(SR, ('KBL', 'CBA', 'NBL')))):
    b2 = dsc < 1.6; a, c = contra(b2[:, 0], b2[:, 1]); probar('K2 Asia, uno jugó ayer', f'{et} → el descansado', a, y, F, 60); probar('K2 Asia, uno jugó ayer', f'{et} → el que jugó', c, y, F, 60)
eu = np.isin(SR, ('EUROLEAGUE', 'EUROCUP')); b3 = dsc <= 2.6; a, c = contra(b3[:, 0], b3[:, 1]); probar('K3 Europa', 'solo uno jugó ≤2 días antes → el descansado', a, eu, F, 60); probar('K3 Europa', '… → el que jugó', c, eu, F, 60)
nac = np.isin(SR, ('ACB', 'BBL', 'BSL')); a, c = contra(b3[:, 0], b3[:, 1]); probar('K3 Europa', 'liga nacional: solo uno jugó ≤2 días antes → el descansado', a, nac, F, 60); probar('K3 Europa', 'liga nacional: … → el que jugó', c, nac, F, 60)
bw = dsc < 1.35; a, c = contra(bw[:, 0], bw[:, 1]); probar('K4 NCAAB mujeres', 'una jugó ayer → la descansada', a, G == 'ncaaw', F, 60); probar('K4 NCAAB mujeres', 'una jugó ayer → la otra', c, G == 'ncaaw', F, 60)
fv = np.where(p1 >= .5, P1, P0); nf = np.where(p1 >= .5, P0, P1); q = np.where(p1 >= .5, p1, 1 - p1)
for s in sorted(set(SR)):
    y = SR == s
    for n_, P in (('favorito', fv), ('no favorito', nf), ('local', P1), ('visitante', P0)): probar('K5 por liga', f'{s} {n_}', P, y, F, 60)
for n_ in ('hockey', 'basket', 'ncaaw'):
    for lo, hi in ((.5, .6), (.6, .7), (.7, .8), (.8, .9), (.9, 1.)): y = (G == n_) & (q >= lo) & (q < hi); probar(f'K6 calibración {n_}', f'favorito {lo}-{hi}', fv, y, F, 60); probar(f'K6 calibración {n_}', f'no favorito {lo}-{hi}', nf, y, F, 60)
    m = t1 - e1
    for u in (.03, .06): up = np.where(m >= u, P1, np.where(m <= -u, P0, np.nan)); dn = np.where(m >= u, P0, np.where(m <= -u, P1, np.nan)); probar(f'K7 movimiento {n_}', f'≥{100 * u:.0f} c → seguir', up, G == n_, F, 60); probar(f'K7 movimiento {n_}', f'≥{100 * u:.0f} c → contra', dn, G == n_, F, 60)
informe('Kalshi, ganador', 2)
# lectura sin comisión: resultado menos precio del que jugó ayer
print('\nHockey, uno jugó ayer y el otro no: resultado − precio del CANSADO (sin comisión)')
cans = np.where(b[:, 0], (1 - R1) - (1 - p1), R1 - p1)
for et, y in [('todas', hk), ('sin Polymarket', hk & ~EN), ('con Polymarket', hk & EN), ('cansado visitante', hk & b[:, 0]), ('cansado local', hk & b[:, 1])] + [(f'fase {k}', hk & (F == k)) for k in (0, 1, 2)] + [(s, SR == s) for s in sorted(set(SR[hk]))]:
    m = y & une & ~np.isnan(cans); n, r_, z = est(cans[m])
    if n > 5: print(f'  {et:20s} n {n:4d} {r_:+6.1f} pp z {z:+.2f}')
D_ = dict(serie=np.array([r['serie'] for r in L]), g=np.array(['kalshi-' + x for x in G]), gi=GI, p0=1 - p1, t0=1 - t1, e0=1 - e1, r0=np.array([r['res'][0] for r in L]), us=np.ones(len(L), bool), dos=np.array([all(r['p']['cierre']) for r in L]), vpre=np.array([r['vpre'] for r in L]))
pickle.dump(D_, open(os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), 'ml_kalshi.pkl'), 'wb'))
