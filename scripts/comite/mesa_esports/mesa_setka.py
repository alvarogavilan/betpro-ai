"""Tenis de mesa · Setka Cup (Polymarket, 22/7-5/12/2026): efecto real sobre TODOS los partidos y prueba con las operaciones reales."""
import sys, re, collections
import numpy as np, pandas as pd
from comun import *; from protocolo import SETKA
E = [e for e in catalogo('tt') if str(e['serie']).startswith('setka')]
F = []
for e in E:
    ml = [m for m in e['m'] if m['mt'] == 'moneyline']
    if len(ml) != 1: continue
    m = ml[0]; a, b = m['lados']; r = dict(ev=e['ev'], lig=e['serie'], ini=m['gi'] or e['ini'], a=a, b=b, y=m['res'][0], ml=m['id'], fin=e['fin'])
    for x in e['m']:
        if x['mt'] == 'table_tennis_match_totals': r[f'ou{x["l"]}'] = x['id']; r[f'ro{x["l"]}'] = x['res'][0]
        if x['mt'] == 'table_tennis_game_handicap' and x['l'] == -1.5: s = 'a' if x['lados'][0] == a else 'b'; r['h' + s] = x['id']; r['rh' + s] = x['res'][0]
    F.append(r)
D = pd.DataFrame(F).sort_values(['ini', 'ev']).drop_duplicates(['ini', 'a', 'b']).reset_index(drop=True)
print(len(D), 'partidos;', D.lig.value_counts().to_dict(), '· nulos', (D.y == .5).sum())
# rasgos solo con partidos cuyo inicio es ≥25 min anterior (el partido dura ~20-25 min)
El = collections.defaultdict(lambda: 1500.); N = collections.Counter(); H = collections.defaultdict(list); HH = collections.defaultdict(list)
pend = collections.deque(); out = []
def cierra(hasta):
    while pend and pend[0][0] + 1500 <= hasta:
        t, l, a, b, y, z = pend.popleft()
        if y == .5: continue
        ka, kb = (l, a), (l, b); pe = 1 / (1 + 10 ** ((El[kb] - El[ka]) / 400)); k = 32 if min(N[ka], N[kb]) > 20 else 48
        El[ka] += k * (y - pe); El[kb] -= k * (y - pe); N[ka] += 1; N[kb] += 1; H[ka].append((t, y, z)); H[kb].append((t, 1 - y, z)); HH[(l,) + tuple(sorted((a, b)))].append((t, a if y == 1 else b))
S = 8 * 3600
for r in D.itertuples():
    cierra(r.ini); ka, kb = (r.lig, r.a), (r.lig, r.b); o = dict(elo=1 / (1 + 10 ** ((El[kb] - El[ka]) / 400)), nn=min(N[ka], N[kb]))
    for s, k in (('a', ka), ('b', kb)):
        h = [x for x in H[k][-12:] if x[0] > r.ini - S]; o['hoy' + s] = len(h); o['des' + s] = (r.ini - h[-1][0]) / 60 if h else 999; o['gs' + s] = sum(x[1] for x in h)
        d = [x for x in H[k][-40:] if x[0] > r.ini - 72 * 3600]; o['d3' + s] = len(d)
    hh = HH[(r.lig,) + tuple(sorted((r.a, r.b)))]; o['hh'] = len(hh); o['hha'] = sum(x[1] == r.a for x in hh); o['uw'] = hh[-1][1] == r.a if hh else None; o['ut'] = (r.ini - hh[-1][0]) / 3600 if hh else 1e9
    out.append(o); pend.append((r.ini, r.lig, r.a, r.b, r.y, getattr(r, 'ro4.5', None) if False else 0))
D = pd.concat([D, pd.DataFrame(out)], axis=1); D.to_pickle(f'{DAT}/setka.pkl')
ent = D.ini < SETKA[1]                      # la parte física se mira solo en ENTRENO+ELEGIR
X = D[ent & (D.nn >= 15) & (D.y != .5)]
import scipy.optimize as so
L = lambda p: np.log(p / (1 - p))
def logit(cols, y):
    A = np.column_stack(cols); w = np.zeros(A.shape[1])
    for _ in range(30):
        p = 1 / (1 + np.exp(-A @ w)); Hs = (A * (p * (1 - p))[:, None]).T @ A; w = w + np.linalg.solve(Hs, A.T @ (y - p))
    return w, w / np.sqrt(np.diag(np.linalg.inv(Hs)))
f = dict(elo=L(X.elo.clip(.02, .98)), partidos_hoy=(X.hoya - X.hoyb).clip(-4, 4), sin_descanso=(X.desa < 40).astype(float) - (X.desb < 40), debut_dia=(X.hoya == 0).astype(float) - (X.hoyb == 0),
         ultimos3d=(X.d3a - X.d3b).clip(-15, 15), racha_sesion=(2 * X.gsa - X.hoya) - (2 * X.gsb - X.hoyb), gano_ultimo_cruce=np.where(X.hh > 0, np.where(X.uw == True, 1., -1.), 0.),
         historial=np.where(X.hh > 0, (2 * X.hha - X.hh) / np.sqrt(X.hh.clip(1)), 0.), cte=np.ones(len(X)))
w, z = logit([np.asarray(v, float) for v in f.values()], X.y.values.astype(float))
print(f'\nEfecto real en el ganador (logit, n {len(X)}, ENTRENO+ELEGIR, sin precio):'); [print(f'   {k:20s} {a:+.4f}  z {b:+.1f}') for k, a, b in zip(f, w, z)]
print('   Elo solo:', np.mean((X.elo > .5) == (X.y == 1)).round(3), 'aciertos')

# ---------- precio real ----------
O = Ops(); C = Comite(SETKA, 'Setka Cup, operaciones reales de Polymarket')
T = D.ini.values - 60; ml = D.ml.values
fin_prev = D.ini - np.minimum(D.desa, D.desb) * 60 + 1500                      # fin aprox. del último partido de cualquiera de los dos
fin_prev = fin_prev.where(np.minimum(D.desa, D.desb) < 900, D.ini - 86400).values
P = {}
for nom, desde in (('dia', D.ini.values - 86400), ('sen', np.maximum(fin_prev, D.ini.values - 86400))):
    pa, ta = O.antes(ml, 0, T, desde); pb, tb = O.antes(ml, 1, T, desde); P[nom] = (pa, pb)
pa, pb = P['dia']; print(f'\npartidos con precio previo: algún lado {np.isfinite(pa) | np.isfinite(pb)}'.split(':')[0], int((np.isfinite(pa) | np.isfinite(pb)).sum()), '· los dos', int((np.isfinite(pa) & np.isfinite(pb)).sum()), '· tras la señal', int((np.isfinite(P['sen'][0]) | np.isfinite(P['sen'][1])).sum()))
Y = D.y.values
def lado(fam, var, cond_a, cond_b, px='dia', c=C, extra=None):
    """apuesta al jugador a donde cond_a y al b donde cond_b"""
    qa, qb = P[px]; ca, cb = np.asarray(cond_a, bool), np.asarray(cond_b, bool); s = np.concatenate([np.where(ca)[0], np.where(cb)[0]])
    p = np.concatenate([qa[ca], qb[cb]]); y = np.concatenate([Y[ca], 1 - Y[cb]]); c.add(fam, var, D.ini.values[s], s, p, y)
def ambos(fam, var, ca, cb, px='dia'): lado(fam, var + ' → a favor', ca, cb, px); lado(fam, var + ' → en contra', cb, ca, px)
d = D
for k in (1, 2, 3): ambos('M1 cansancio', f'≥{k} partidos más que el rival hoy', d.hoya - d.hoyb >= k, d.hoyb - d.hoya >= k, 'sen')
for k in (4, 5, 6): ambos('M1 cansancio', f'lleva ≥{k} hoy y el rival menos', (d.hoya >= k) & (d.hoyb < k), (d.hoyb >= k) & (d.hoya < k), 'sen')
for x in (30, 40, 60): ambos('M1 cansancio', f'descanso <{x} min y rival ≥{x + 30}', (d.desa < x) & (d.desb >= x + 30), (d.desb < x) & (d.desa >= x + 30), 'sen')
ambos('M1 cansancio', 'debuta hoy y el rival no', (d.hoya == 0) & (d.hoyb > 0), (d.hoyb == 0) & (d.hoya > 0), 'sen')
ambos('M1 cansancio', '≥10 partidos más en 72 h', d.d3a - d.d3b >= 10, d.d3b - d.d3a >= 10, 'sen')
gu = d.uw == True; pu = d.uw == False
for x, n in ((8, 'hoy'), (72, 'en 3 días'), (240, 'en 10 días')): ambos('M2 repetidos', f'ganó el último cruce, {n}', gu & (d.ut <= x), pu & (d.ut <= x), 'sen')
q = d.hha / d.hh.clip(lower=1)
for n in (4, 8):
    for u in (.6, .7, .8): ambos('M2 repetidos', f'historial ≥{n} cruces y gana ≥{u:.0%}', (d.hh >= n) & (q >= u), (d.hh >= n) & (1 - q >= u))
ambos('M2 repetidos', 'domina el historial (≥60 %, ≥4) pero perdió el último', (d.hh >= 4) & (q >= .6) & pu, (d.hh >= 4) & (q <= .4) & gu, 'sen')
ra, rb = d.gsa == d.hoya, d.gsb == d.hoyb
for k in (2, 3):
    ambos('M3 sesión', f'gana todos (≥{k}) hoy', (d.hoya >= k) & ra & ~((d.hoyb >= k) & rb), (d.hoyb >= k) & rb & ~((d.hoya >= k) & ra), 'sen')
    ambos('M3 sesión', f'pierde todos (≥{k}) hoy', (d.hoya >= k) & (d.gsa == 0) & ~((d.hoyb >= k) & (d.gsb == 0)), (d.hoyb >= k) & (d.gsb == 0) & ~((d.hoya >= k) & (d.gsa == 0)), 'sen')
fav = np.where(np.isfinite(pa) & np.isfinite(pb), pa >= pb, np.where(np.isfinite(pa), pa >= .52, pb < .5)); h = (d.ini % 86400) // 3600
for n, m in (('todas las horas', h >= 0), ('0-5 UTC', h < 6), ('6-11 UTC', (h >= 6) & (h < 12)), ('12-17 UTC', (h >= 12) & (h < 18)), ('18-23 UTC', h >= 18)): ambos('M4-M5 hora y favorito', f'favorito, {n}', m & fav, m & ~fav)
for a, b in ((.03, .2), (.2, .35), (.35, .5), (.5, .65), (.65, .8), (.8, .97)): lado('M4-M5 hora y favorito', f'precio {a}-{b}', (pa >= a) & (pa < b), (pb >= a) & (pb < b))
for lg in sorted(d.lig.unique()): ambos('M4-M5 hora y favorito', f'favorito, {lg}', (d.lig == lg) & fav, (d.lig == lg) & ~fav)
# totales y hándicap
def otro(fam, var, mid, s, y, cond, desde=86400):
    k = np.where(np.asarray(cond) & np.isfinite(mid.values.astype(float)))[0]; p, _ = O.antes(mid.values[k].astype(np.int64), s, T[k], T[k] - desde); yy = y.values[k].astype(float); C.add(fam, var, d.ini.values[k], k, p, yy if s == 0 else 1 - yy)
todos = np.ones(len(d), bool); par = d.elo.between(.42, .58); des = ~d.elo.between(.35, .65)
for l in (3.5, 4.5):
    for s, n in ((0, 'más'), (1, 'menos')):
        for cn, c_ in (('todos', todos), ('Elo parejo', par), ('Elo desigual', des), ('los dos llevan ≥3 hoy', (d.hoya >= 3) & (d.hoyb >= 3)), ('se repite cruce hoy', d.ut <= 8)): otro('M6 sets y hándicap', f'{n} {l} sets, {cn}', d[f'ou{l}'], s, d[f'ro{l}'], c_)
for j, nn in (('a', '1.º'), ('b', '2.º')):
    for s, n in ((0, '-1,5'), (1, 'rival +1,5')): otro('M6 sets y hándicap', f'hándicap {nn} {n}', d['h' + j], s, d['rh' + j], todos)
# M7 favorito que cae en directo: previo ≥ u, y una operación en directo de ese lado ≤ v; compra la siguiente operación comprable (≥20 s después)
for u in (.6, .7):
    for v in (.5, .35):
        S1 = {0: [], 1: []}
        for s, q0 in ((0, pa), (1, pb)):
            for i in np.where(q0 >= u)[0]:
                t, p = O.serie(int(ml[i]), s); k = np.where((t > d.ini.values[i] + 60) & (t < d.ini.values[i] + 2400) & (p <= v) & (p > .1))[0]
                if len(k):
                    k2 = np.where((t >= t[k[0]] + 20) & (t < t[k[0]] + 300))[0]
                    if len(k2): S1[s].append((i, p[k2[0]]))
        x = [(d.ini.values[i], i, p, Y[i] if s == 0 else 1 - Y[i]) for s in (0, 1) for i, p in S1[s]]
        if x: C.add('M7 directo', f'previo ≥{u} cae a ≤{v} → comprar al favorito', *zip(*x))
C.informe()
# ---------- M9 mano caliente: réplica con las reglas simples de mesa_smarkets.py (umbrales no elegidos aquí) ----------
print('\nMANO CALIENTE en Setka. Efecto real (todos los partidos), por fase:')
for f0, (a0, a1) in (('ENTRENO', (0, SETKA[0])), ('ELEGIR', SETKA), ('CIEGO', (SETKA[1], CORTE))):
    for x, y_ in ((35, 55), (60, 85), (60, 115)):
        m = (d.ini >= a0) & (d.ini < a1) & (d.y != .5); ca, cb = m & (d.desa <= x) & (d.desb >= y_) & (d.desb < 400), m & (d.desb <= x) & (d.desa >= y_) & (d.desa < 400)
        yy = np.concatenate([Y[ca], 1 - Y[cb]]); print(f'   {f0}: jugó hace ≤{x} min y rival ≥{y_}: gana {yy.mean():.3f} (n {len(yy)}, z {(yy.mean() - .5) * 2 * math.sqrt(len(yy)):+.1f})')
print('Con el precio real de Polymarket (réplica, sin elegir nada aquí):')
for x, y_ in ((35, 55), (60, 85)):
    for px in ('sen', 'dia'):
        qa, qb = P[px]; ca, cb = ((d.desa <= x) & (d.desb >= y_)).values, ((d.desb <= x) & (d.desa >= y_)).values; i = np.concatenate([np.where(ca)[0], np.where(cb)[0]]); p = np.concatenate([qa[ca], qb[cb]]); yy = np.concatenate([Y[ca], 1 - Y[cb]]); t = d.ini.values[i]
        k = np.isfinite(p) & (p > .03) & (p < .97)
        for n, m in (('hasta 21/11', t < SETKA[1]), ('CIEGO', t >= SETKA[1])): z = k & m; r = st(yy[z] / coste(p[z]) - 1, i[z]); print(f'   ≤{x}/≥{y_} precio {"tras la señal" if px == "sen" else "del día"} {n}: {100 * r[1]:+.1f}% n {r[0]} z {r[2]:+.2f} (gana {yy[z].mean():.3f}, paga {p[z].mean():.3f})')
