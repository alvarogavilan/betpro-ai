"""Bloque A del protocolo: NCAAB masculino con línea de cierre de casa. Uso: python3 ncaab.py <ncaab.pkl>"""
import sys, os, collections, datetime as dt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
from motor import probar, informe
D = pd.read_pickle(sys.argv[1]); N = len(D)
L = (D.fuente != '').values
f = pd.to_datetime(D.fecha); c1, c2 = f[L].quantile(.5), f[L].quantile(.75)
fase = np.where(f < c1, 0, np.where(f < c2, 1, 2))
print('cortes', c1.date(), c2.date(), 'n con línea', L.sum(), np.bincount(fase[L]))
mar, pts = (D.ph - D.pa).values, (D.ph + D.pa).values
sp, to = D.sp.values, D.to.values


def pago(dif, q):
    r = np.where(dif > 0, q - 1, np.where(dif < 0, -1.0, 0.0)); r[np.isnan(dif)] = np.nan; return r


P = dict(mas=pago(pts - to, D.qo.values), menos=pago(to - pts, D.qu.values), local=pago(mar + sp, D.qh.values), visita=pago(-mar - sp, D.qa.values))
g = lambda q, s: np.where(np.isnan(q), np.nan, np.where(s, q - 1, -1.0))
P['mlloc'] = g(D.mh.values, mar > 0); P['mlvis'] = g(D.ma.values, mar < 0)
P['fav'] = np.where(sp < 0, P['local'], np.where(sp > 0, P['visita'], np.nan)); P['nofav'] = np.where(sp < 0, P['visita'], np.where(sp > 0, P['local'], np.nan))
for k, v in P.items():
    print(f'base {k:7s}', ' | '.join(f'{100 * np.nanmean(v[L & (fase == j)]):+.1f}%' for j in (0, 1, 2)))
# --- calendario por equipo (todos los partidos ESPN, con o sin línea)
fe = D.fecha.values; ord_ = np.array([d.toordinal() for d in D.fecha]); H, A, T = D.h.values, D.a.values, D.temp.values
neu, conf = D.neu.values, D.conf.values
hist = collections.defaultdict(list)
Z = {k: np.full(N, np.nan) for k in 'dh da nh na conh cona enf rev ultcasa mteh mtea parh para'.split()}
casa = collections.defaultdict(list)
for i in range(N):
    for lado, t in (('h', H[i]), ('a', A[i])):
        x = hist[(t, T[i])]
        Z['n' + lado][i] = len(x)
        if x:
            Z['d' + lado][i] = ord_[i] - x[-1][0]
            k, d = 0, ord_[i]                       # días seguidos jugando justo antes
            for o, j in reversed(x):
                if o == d - 1: k += 1; d = o
                else: break
            Z['con' + lado][i] = k
            Z['mte' + lado][i] = sum(1 for o, j in x[-3:] if ord_[i] - o <= 4 and neu[j])   # neutrales en los 4 días previos
        else: Z['con' + lado][i] = 0; Z['mte' + lado][i] = 0
    prev = [j for o, j in hist[(H[i], T[i])] if A[i] in (H[j], A[j])]
    Z['enf'][i] = len(prev)
    if prev:
        j = prev[-1]; Z['rev'][i] = 1 if (mar[j] < 0) == (H[j] == H[i]) else -1      # 1: el local de hoy perdió el último
    hist[(H[i], T[i])].append((ord_[i], i)); hist[(A[i], T[i])].append((ord_[i], i))
    if not neu[i]: casa[(H[i], T[i])].append(i)
Z = pd.DataFrame(Z)
# último partido en casa (el calendario se conoce de antemano) de conferencia, a partir del 15 de febrero
ult = np.zeros(N, bool)
for v in casa.values():
    v = [i for i in v if conf[i] and D.tipo.values[i] == 2]
    if v and 2 <= D.fecha.values[v[-1]].month <= 3: ult[v[-1]] = True
# --- nivel que el mercado da a cada equipo (hándicap y total de cierre anteriores)
rs, rt = collections.defaultdict(float), collections.defaultdict(float); n_r = collections.Counter(); hca, mu = 3.5, 138.0
eS, eT, nivH, nivA, nm = (np.full(N, np.nan) for _ in range(5)); act = None
for i in range(N):
    if act != T[i]:
        act = T[i]; n_r.clear()
        for r, a in ((rs, .8), (rt, .5)):
            for k in r: r[k] *= a
    if not L[i]: continue
    h, a = H[i], A[i]; ps = rs[h] - rs[a] + (0 if neu[i] else hca); pt = mu + rt[h] + rt[a]
    nivH[i], nivA[i], nm[i] = rs[h], rs[a], min(n_r[h], n_r[a])
    es, et = -sp[i] - ps, to[i] - pt; eS[i], eT[i] = es, et
    lr = lambda k: max(.12, 1 / (n_r[k] + 2))
    lh, la = lr(h), lr(a); rs[h] += lh * es * .7; rs[a] -= la * es * .7; rt[h] += lh * et * .7; rt[a] += la * et * .7
    hca += .001 * es * (not neu[i]); mu += .005 * et; n_r[h] += 1; n_r[a] += 1
print('error del nivel de mercado: hándicap dt', np.nanstd(eS[nm >= 5]).round(2), 'total dt', np.nanstd(eT[nm >= 5]).round(2))
med = pd.Series(np.concatenate([nivH, nivA])).median()
m, dd = np.array([d.month for d in fe]), np.array([d.day for d in fe])
xmas = ((m == 12) & (dd >= 18)) | ((m == 1) & (dd <= 3)); nav = xmas & ~neu
tor = (D.tipo.values != 3) & neu & (m == 3) | (m == 3) & ((Z.conh >= 1) | (Z.cona >= 1)).values
tor = tor & conf
dh, da = Z.dh.values, Z.da.values; ch, ca = Z.conh.values, Z.cona.values; nh, na = Z.nh.values, Z.na.values
nov = neu & np.isin(m, (11, 12)) & ~conf
def S(fam, nom, mas, lados):
    for l in lados.split(): probar(fam, f'{nom} → {l}', P[l], L & np.asarray(mas), fase)
S('A1 Navidad sin estudiantes (18/12-3/1), pista propia', 'todos', nav, 'visita mlvis mas menos')
S('A1 Navidad sin estudiantes (18/12-3/1), pista propia', 'conferencia', nav & conf, 'visita menos mas')
S('A1 Navidad sin estudiantes (18/12-3/1), pista propia', 'local favorito', nav & (sp < 0), 'visita')
S('A1 Navidad sin estudiantes (18/12-3/1), pista propia', 'igualado |h|≤5', nav & (abs(sp) <= 5), 'visita mlvis')
S('A1 Navidad sin estudiantes (18/12-3/1), pista propia', '22-30/12', nav & (m == 12) & (dd >= 22) & (dd <= 30), 'visita menos mas')
S('A2 Repetición del enfrentamiento', '2.º partido', Z.enf.values == 1, 'menos mas'); S('A2 Repetición del enfrentamiento', '3.er partido', Z.enf.values >= 2, 'menos mas')
S('A2 Repetición del enfrentamiento', 'local que perdió el anterior', (Z.enf.values >= 1) & (Z.rev.values == 1), 'local visita')
S('A2 Repetición del enfrentamiento', 'visitante que perdió el anterior', (Z.enf.values >= 1) & (Z.rev.values == -1), 'visita local')
S('A2 Repetición del enfrentamiento', '3.er partido, el que perdió el último', (Z.enf.values >= 2) & (Z.rev.values == 1), 'local visita')
S('A3 Último partido en casa', 'todos', ult, 'local mlloc visita mas menos'); S('A3 Último partido en casa', 'local no favorito', ult & (sp > 0), 'local mlloc')
S('A3 Último partido en casa', 'igualado |h|≤4', ult & (abs(sp) <= 4), 'local')
for k in (1, 2): S('A4 Torneo de conferencia, días seguidos', f'alguno ≥{k + 1}.º día seguido', tor & (np.maximum(ch, ca) >= k), 'menos mas')
S('A4 Torneo de conferencia, días seguidos', 'los dos ≥2.º día', tor & (np.minimum(ch, ca) >= 1), 'menos mas')
S('A4 Torneo de conferencia, días seguidos', 'los dos ≥3.er día', tor & (np.minimum(ch, ca) >= 2), 'menos mas')
cans = lambda a, b, la, lb: np.where(tor & (ch >= a) & (ca <= b), P[lb], np.where(tor & (ca >= a) & (ch <= b), P[la], np.nan))
for a in (1, 2): probar('A4 Torneo de conferencia, días seguidos', f'cansado ≥{a} días vs descansado → descansado', cans(a, 0, 'local', 'visita'), L, fase); probar('A4 Torneo de conferencia, días seguidos', f'cansado ≥{a} días vs descansado → el que viene jugando', cans(a, 0, 'visita', 'local'), L, fase)
mt = np.maximum(Z.mteh.values, Z.mtea.values)
S('A5 Torneos de noviembre en pista neutral', '1.er día', nov & (mt == 0), 'mas menos fav nofav'); S('A5 Torneos de noviembre en pista neutral', '2.º día', nov & (mt == 1), 'mas menos fav nofav'); S('A5 Torneos de noviembre en pista neutral', '3.er día o más', nov & (mt >= 2), 'mas menos fav nofav')
S('A6 Primer partido de la temporada', 'de los dos', (nh == 0) & (na == 0), 'mas menos fav nofav'); S('A6 Primer partido de la temporada', 'solo de uno', (nh == 0) ^ (na == 0), 'mas menos')
S('A6 Primer partido de la temporada', '2.º-3.º de los dos', (np.maximum(nh, na) <= 2) & (np.minimum(nh, na) >= 1), 'mas menos fav nofav')
probar('A6 Primer partido de la temporada', 'uno debuta y el otro ya jugó → el que ya jugó', np.where((nh == 0) & (na > 0), P['visita'], np.where((na == 0) & (nh > 0), P['local'], np.nan)), L, fase)
peq = (np.maximum(nivH, nivA) < med) & (nm >= 5); gra = (np.minimum(nivH, nivA) > med + 8) & (nm >= 5)
S('A7 Conferencias pequeñas (nivel de mercado bajo)', 'los dos pequeños', peq & ~neu, 'local visita fav nofav mas menos'); S('A7 Conferencias pequeñas (nivel de mercado bajo)', 'muy pequeños', (np.maximum(nivH, nivA) < med - 5) & (nm >= 5) & ~neu, 'local visita fav nofav mas menos')
S('A7 Conferencias pequeñas (nivel de mercado bajo)', 'pequeño que recibe a otro, local no favorito', peq & (sp > 0) & ~neu, 'local mlloc'); S('A7 Conferencias pequeñas (nivel de mercado bajo)', 'grandes (contraste)', gra & ~neu, 'local visita mas menos')
for u in (15, 20, 25): S('A8 Paliza prevista', f'|hándicap| ≥{u}', abs(sp) >= u, 'mas menos'); S('A8 Paliza prevista', f'|hándicap| ≥{u}, desde enero', (abs(sp) >= u) & np.isin(m, (1, 2, 3)), 'mas menos')
S('A8 Paliza prevista', 'igualado |h|≤2', abs(sp) <= 2, 'mas menos')
for u in (7, 10): S('A9 Parón de exámenes', f'los dos ≥{u} días', (np.minimum(dh, da) >= u) & (np.maximum(dh, da) <= 30), 'mas menos'); probar('A9 Parón de exámenes', f'solo uno ≥{u} días → contra el parado', np.where((dh >= u) & (da <= 5), P['visita'], np.where((da >= u) & (dh <= 5), P['local'], np.nan)), L, fase); probar('A9 Parón de exámenes', f'solo uno ≥{u} días → el parado', np.where((dh >= u) & (da <= 5), P['local'], np.where((da >= u) & (dh <= 5), P['visita'], np.nan)), L, fase)
for u in (2, 3, 4):
    x = nm >= 5; probar('A10 Línea frente al nivel del propio mercado', f'hándicap ≥{u} pts más a favor de uno → seguir', np.where(eS >= u, P['local'], np.where(eS <= -u, P['visita'], np.nan)), L & x, fase); probar('A10 Línea frente al nivel del propio mercado', f'hándicap ≥{u} pts → contra', np.where(eS >= u, P['visita'], np.where(eS <= -u, P['local'], np.nan)), L & x, fase)
    S('A10 Línea frente al nivel del propio mercado', f'total ≥{u + 1} por encima', x & (eT >= u + 1), 'mas menos'); S('A10 Línea frente al nivel del propio mercado', f'total ≥{u + 1} por debajo', x & (eT <= -u - 1), 'mas menos')
meses = len({(d.year, d.month) for d, k in zip(fe, fase) if k == 2 and d.month in (11, 12, 1, 2, 3)})
informe(sys.argv[2] if len(sys.argv) > 2 else 'NCAAB masculino, línea de casa', meses)
