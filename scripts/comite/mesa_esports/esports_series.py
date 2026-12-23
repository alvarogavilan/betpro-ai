"""Esports con solo operaciones de Polymarket: E5 mismo día/descanso, E6 directo tras cada mapa, E8 incoherencia entre mercados, E9 LAN."""
import numpy as np, pandas as pd, math, itertools
from comun import *; from protocolo import ESPORTS
D = pd.read_pickle(f'{DAT}/esports.pkl'); O = Ops(); C = Comite(ESPORTS, 'Esports, operaciones reales de Polymarket')
ini, Y = D.ini.values, D.y.values; J = {'todos': np.ones(len(D), bool), **{g: (D.j == g).values for g in ('cs2', 'lol', 'dota2', 'val')}}
def lado(fam, var, ca, cb, pa=D.pa.values, pb=D.pb.values, ya=Y, juegos=J):
    ca, cb = np.asarray(ca, bool), np.asarray(cb, bool)
    for g, m in juegos.items():
        a, b = ca & m, cb & m; i = np.concatenate([np.where(a)[0], np.where(b)[0]]); C.add(fam, f'{g}: {var}', ini[i], i, np.concatenate([pa[a], pb[b]]), np.concatenate([ya[a], 1 - ya[b]]))
def ambos(fam, var, ca, cb, **k): lado(fam, var + ' → a favor', ca, cb, **k); lado(fam, var + ' → en contra', cb, ca, **k)
d = D
# E5: el que ya ha jugado hoy frente al que debuta («mano caliente» o cansancio)
ambos('E5 mismo día', 'ya jugó hoy y el rival debuta', (d.hoya > 0) & (d.hoyb == 0), (d.hoyb > 0) & (d.hoya == 0))
ambos('E5 mismo día', 'jugó hace ≤3 h y el rival debuta', (d.desa <= 3) & (d.hoyb == 0), (d.desb <= 3) & (d.hoya == 0))
ambos('E5 mismo día', '≥2 series hoy y el rival ≤1', (d.hoya >= 2) & (d.hoyb <= 1), (d.hoyb >= 2) & (d.hoya <= 1))
ambos('E5 mismo día', 'los dos jugaron, él hace ≥1,5 h menos', (d.hoya > 0) & (d.hoyb > 0) & (d.desb - d.desa >= 1.5), (d.hoya > 0) & (d.hoyb > 0) & (d.desa - d.desb >= 1.5))
ambos('E5 mismo día', '≥3 series más en 7 días', d.d7a - d.d7b >= 3, d.d7b - d.d7a >= 3)
# E9
fa = (d.p0 >= .5).values; fb = (d.p0 < .5).values
for n, m in (('LAN', d.lan), ('online/menor', ~d.lan)):
    ambos('E9 LAN', f'favorito en {n}', fa & m, fb & m); ambos('E9 LAN', f'favorito ≥0,70 en {n}', (d.p0 >= .7) & m, (d.p0 <= .3) & m)
# E6: tras el mapa k, con la serie viva
def mercado(col, s_col, t0, espera, ventana=600):
    """precio comprable de a y de b en [t0+espera, +ventana] del mercado col (s_col = lado de a)"""
    mid = pd.to_numeric(d[col], errors='coerce').values if col in d else np.full(len(d), np.nan); s = (np.zeros(len(d)) if s_col is None else pd.to_numeric(d[s_col], errors='coerce').values); k = np.isfinite(mid) & np.isfinite(s) & np.isfinite(t0)
    pa, pb = np.full(len(d), np.nan), np.full(len(d), np.nan); i = np.where(k)[0]; t = (t0[i] + espera).astype(np.int64)
    pa[i], _ = O.despues(mid[i].astype(np.int64), s[i].astype(int), t, t + ventana); pb[i], _ = O.despues(mid[i].astype(np.int64), 1 - s[i].astype(int), t, t + ventana); return pa, pb
g1, g2, g3 = d.g1.values, d.g2.values, d.g3.values; bo = d.bo.values
EST = [('tras mapa 1', d.f1.values, g1, bo >= 3, 'm2', 's2', 'y2'), ('tras mapa 2 con 1-1', d.f2.values, g2, (bo >= 3) & (g1 != g2), 'm3', 's3', 'y3'), ('tras mapa 2 con 2-0 (Bo5+)', d.f2.values, g2, (bo >= 5) & (g1 == g2), 'm3', 's3', 'y3')]
for (n, t0, g, viva, mc, sc, yc), esp in itertools.product(EST, (60, 300)):
    ga, gb = viva & (g == 1), viva & (g == 0)
    for merc in ('siguiente mapa', 'serie'):
        pa, pb = mercado(mc, sc, t0, esp) if merc == 'siguiente mapa' else mercado('ml', None, t0, esp); ya = pd.to_numeric(d[yc], errors='coerce').values if merc == 'siguiente mapa' else Y
        if merc == 'siguiente mapa' and '1-1' in n: pa3, pb3 = pa, pb
        for nf, ca, cb in (('cualquiera', ga, gb), ('era favorito ≥0,6', ga & (d.p0 >= .6), gb & (d.p0 <= .4)), ('no favorito ≤0,4', ga & (d.p0 <= .4), gb & (d.p0 >= .6)), ('parejo 0,4-0,6', ga & d.p0.between(.4, .6), gb & d.p0.between(.4, .6))):
            fam = 'E6 ' + n; v = f'{merc}, ganador {nf}, +{esp // 60} min'
            JJ = J if nf != 'parejo 0,4-0,6' else {'todos': J['todos']}
            lado(fam, v + ' → ganador del mapa', ca, cb, pa=pa, pb=pb, ya=ya, juegos=JJ); lado(fam, v + ' → perdedor del mapa', cb, ca, pa=pa, pb=pb, ya=ya, juegos=JJ)
# E8: coherencia. Con el precio de la serie (medio, p0) se estima cómo salen los mercados derivados (ajuste solo con ENTRENO) y se compra lo barato
ent = ini < ESPORTS[0]; Lg = lambda p: np.log(np.clip(p, .02, .98) / (1 - np.clip(p, .02, .98)))
def logit(X, y):
    w = np.zeros(X.shape[1])
    for _ in range(40): p = 1 / (1 + np.exp(-X @ w)); w = w + np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X + 1e-6 * np.eye(X.shape[1]), X.T @ (y - p))
    return w
T = ini - 60; der = []
der += [(f'ganador mapa {k}, Bo3', f'm{k}', f's{k}', f'y{k}', bo == 3, False) for k in (1, 2)] + [(f'ganador mapa {k}, Bo5', f'm{k}', f's{k}', f'y{k}', bo == 5, False) for k in (1, 2, 3)]
der += [('hándicap −1,5 del 1.º, Bo3', 'ha1.5', None, 'rha1.5', bo == 3, False), ('hándicap −1,5 del 2.º, Bo3', 'hb1.5', None, 'rhb1.5', bo == 3, True), ('total 2,5 mapas, Bo3', 'ou2.5', None, 'ro2.5', bo == 3, None), ('total 3,5 mapas, Bo5', 'ou3.5', None, 'ro3.5', bo == 5, None), ('total 4,5 mapas, Bo5', 'ou4.5', None, 'ro4.5', bo == 5, None)]
for n, mc, sc, yc, m, esp in der:
    mid = pd.to_numeric(d[mc], errors='coerce').values; s = np.zeros(len(d)) if sc is None else pd.to_numeric(d[sc], errors='coerce').values; y = pd.to_numeric(d[yc], errors='coerce').values
    p0 = d.p0.values if esp is not True else 1 - d.p0.values; x = Lg(p0); X = np.column_stack([np.ones(len(d)), x]) if esp is not None else np.column_stack([np.ones(len(d)), np.abs(x), x ** 2])
    k = m & np.isfinite(p0) & np.isin(y, [0, 1]); w = logit(X[k & ent], y[k & ent]); just = 1 / (1 + np.exp(-X @ w)); i = np.where(k & np.isfinite(mid) & np.isfinite(s))[0]
    pa, pb = np.full(len(d), np.nan), np.full(len(d), np.nan); M = mid[i].astype(np.int64); S = s[i].astype(int); pa[i], _ = O.antes(M, S, T[i], T[i] - 6 * 3600); pb[i], _ = O.antes(M, 1 - S, T[i], T[i] - 6 * 3600)
    C.add('E8 coherencia', f'{n}: lado 1 sin filtro', ini[i], i, pa[i], y[i]); C.add('E8 coherencia', f'{n}: lado 2 sin filtro', ini[i], i, pb[i], 1 - y[i])
    # Orden temporal estricto (la 1.ª versión comparaba la última operación del derivado con un precio de la serie POSTERIOR: fuga).
    # En cada operación del derivado se mira el precio de la serie ANTERIOR a ella; si hay valor, se compra en la SIGUIENTE operación
    # comprable de ese lado (≥5 s y ≤30 min después) y solo si a ese precio sigue habiendo valor (orden limitada).
    sel = {.03: [], .08: []}
    for q in i:
        for lad in (0, 1):
            sd = int(s[q]) if lad == 0 else 1 - int(s[q]); t, p = O.serie(int(mid[q]), sd); z = (t >= T[q] - 6 * 3600) & (t < T[q]); t, p = t[z], p[z]
            if len(t) < 2: continue
            m0, _ = O.antes(np.full(len(t), d.ml.values[q]), 0, t, t - 3600); m1, _ = O.antes(np.full(len(t), d.ml.values[q]), 1, t, t - 3600); pm = (m0 + 1 - m1) / 2; pm = 1 - pm if esp is True else pm; xx = Lg(pm)
            XX = np.column_stack([np.ones(len(t)), xx]) if esp is not None else np.column_stack([np.ones(len(t)), np.abs(xx), xx ** 2]); jj = 1 / (1 + np.exp(-XX @ w)); jj = jj if lad == 0 else 1 - jj; ev = jj / coste(p) - 1
            for u in sel:
                for h in np.where(ev > u)[0]:
                    nx = np.where((t >= t[h] + 5) & (t <= t[h] + 1800))[0]
                    if len(nx) and jj[h] / coste(p[nx[0]]) - 1 > u: sel[u].append((t[nx[0]], q, p[nx[0]], y[q] if lad == 0 else 1 - y[q])); break
    for u, L in sel.items():
        L.sort(); L = [(ini[q], q, p, yy) for t, q, p, yy in L]
        C.add('E8 coherencia', f'{n}: valor >{u:.0%} frente a la serie', *(zip(*L) if L else ([], [], [], [])))
if __name__ == '__main__': C.informe()
