"""Tenis de mesa · TT Elite Series y Czech Liga Pro: registro propio de Smarkets (9-22/12/2026), cuota real de la última foto previa."""
import numpy as np, pandas as pd
from comun import *; from protocolo import SMARKETS; from smk_mesa import cargar, senal
D = cargar(f'{DAT}/reg'); D = D[D.ini < 1797984000].reset_index(drop=True); d = D        # hasta el 22/12/2026 24:00 UTC
sm = lambda p: 0.98 * (1 / p - 1) + 1                       # cobro neto por unidad si gana, con p = 1/cuota
C = Comite(SMARKETS, 'TT Elite Series + Czech Liga Pro, cuota real de Smarkets', coste=sm)
pa, pb = 1 / d.qa.values, 1 / d.qb.values; Y = d.y.values
def lado(fam, var, ca, cb, filt=True):
    ca, cb = np.asarray(ca & filt, bool), np.asarray(cb & filt, bool); i = np.concatenate([np.where(ca)[0], np.where(cb)[0]]); C.add(fam, var, d.ini.values[i], i, np.concatenate([pa[ca], pb[cb]]), np.concatenate([Y[ca], 1 - Y[cb]]))
def ambos(fam, var, ca, cb, filt=True): lado(fam, var + ' → a favor', ca, cb, filt); lado(fam, var + ' → en contra', cb, ca, filt)
for k in (1, 2, 3): ambos('M1 cansancio', f'≥{k} partidos más que el rival hoy', d.hoya - d.hoyb >= k, d.hoyb - d.hoya >= k)
for k in (3, 4, 5): ambos('M1 cansancio', f'lleva ≥{k} hoy y el rival menos', (d.hoya >= k) & (d.hoyb < k), (d.hoyb >= k) & (d.hoya < k))
for x in (30, 40, 60): ambos('M1 cansancio', f'descanso ≤{x} min y rival ≥{x + 30}', (d.desa <= x) & (d.desb >= x + 30), (d.desb <= x) & (d.desa >= x + 30))
ambos('M1 cansancio', 'debuta hoy y el rival no', (d.hoya == 0) & (d.hoyb > 0), (d.hoyb == 0) & (d.hoya > 0)); ambos('M1 cansancio', '≥4 partidos más en 72 h', d.d3a - d.d3b >= 4, d.d3b - d.d3a >= 4)
gu, pu = d.uw == True, d.uw == False; q = d.hha / d.hh.clip(lower=1)
for x, n in ((8, 'hoy'), (72, 'en 3 días'), (400, 'cualquiera')): ambos('M2 repetidos', f'ganó el último cruce, {n}', gu & (d.ut <= x), pu & (d.ut <= x))
for n in (2, 3): ambos('M2 repetidos', f'historial ≥{n} cruces y los ganó todos', (d.hh >= n) & (q == 1), (d.hh >= n) & (q == 0))
A, B = d.gsa == d.hoya, d.gsb == d.hoyb
for k in (2, 3):
    ambos('M3 sesión', f'gana todos (≥{k}) hoy', (d.hoya >= k) & A & ~((d.hoyb >= k) & B), (d.hoyb >= k) & B & ~((d.hoya >= k) & A)); ambos('M3 sesión', f'pierde todos (≥{k}) hoy', (d.hoya >= k) & (d.gsa == 0) & ~((d.hoyb >= k) & (d.gsb == 0)), (d.hoyb >= k) & (d.gsb == 0) & ~((d.hoya >= k) & (d.gsa == 0)))
fa = pd.Series(pa > pb); h = (d.ini % 86400) // 3600
for n, m in (('todas', h >= 0), ('0-5 UTC', h < 6), ('6-11 UTC', (h >= 6) & (h < 12)), ('12-17 UTC', (h >= 12) & (h < 18)), ('18-23 UTC', h >= 18), ('TT Elite', d.lig == 'tt-elite-series'), ('Czech Liga Pro', d.lig == 'czech-liga-pro')): ambos('M4-M5 hora y favorito', f'favorito, {n}', fa, ~fa, m)
for a, b in ((.03, .2), (.2, .35), (.35, .5), (.5, .65), (.65, .8), (.8, .97)): lado('M4-M5 hora y favorito', f'1/cuota {a}-{b}', (pa >= a) & (pa < b), (pb >= a) & (pb < b))
p0 = np.log((1 / d.q0a) / (1 / d.q0b)) ; p1 = np.log((1 / d.qa) / (1 / d.qb))
for u in (.1, .25): ambos('M8 movimiento previo', f'su cuota baja (logit ≥{u}) en la última hora', p1 - p0 >= u, p0 - p1 >= u)
# ---------- M9: mano caliente (diseñada solo con ENTRENO+ELEGIR; ver RESULTADOS.md) ----------
# caliente = jugó hace ≤35 min (w1) o 36-65 min (w2) y el rival lleva ≥20 min más parado; deb = el rival debuta hoy y él ya ha jugado
for a, b in ((35, 55), (35, 60), (35, 90), (50, 75), (50, 90), (50, 100), (60, 85), (60, 100), (60, 120)): lado('M9 mano caliente, regla simple', f'jugó hace ≤{a} min y rival ≥{b} o debuta', (d.desa <= a) & (d.desb >= b), (d.desb <= a) & (d.desa >= b))
for a, b in ((35, 55), (50, 75), (60, 85)): lado('M9 mano caliente, regla simple', f'jugó hace ≤{a} min y rival ≥{b} sin debutantes', (d.desa <= a) & (d.desb >= b) & (d.desb < 400), (d.desb <= a) & (d.desa >= b) & (d.desa < 400))
for lo, hi in ((1, 1.6), (1.6, 2.2), (2.2, 9)): lado('M9 mano caliente, regla simple', f'≤50/≥75, cuota {lo}-{hi}', (d.desa <= 50) & (d.desb >= 75) & (d.qa >= lo) & (d.qa < hi), (d.desb <= 50) & (d.desa >= 75) & (d.qb >= lo) & (d.qb < hi))
for u in (.06, .09, .12): lado('M9 mano caliente, regla simple', f'≤50/≥75, margen <{u}', (d.desa <= 50) & (d.desb >= 75) & (d.m < u), (d.desb <= 50) & (d.desa >= 75) & (d.m < u))
X = senal(d); w1, w2, deb = X[:, 1], X[:, 2], X[:, 3]
ok = np.isfinite(X[:, 0]) & np.isfinite(Y); fase = np.where(d.ini < SMARKETS[0], 0, np.where(d.ini < SMARKETS[1], 1, 2))
def ajusta(m):
    A, y, w = X[m], Y[m], np.array([1., 0, 0, 0])
    for _ in range(30): p = 1 / (1 + np.exp(-A @ w)); Hs = (A * (p * (1 - p))[:, None]).T @ A; w = w + np.linalg.solve(Hs, A.T @ (y - p))
    return w, w / np.sqrt(np.diag(np.linalg.inv(Hs)))
WE, zE = ajusta(ok & (fase == 0)); WT, zT = ajusta(ok & (fase < 2))
print('\nCoeficientes (logit del precio, ≤35 min, 36-65 min, rival debuta): ENTRENO', WE.round(3), 'z', zE.round(1), '· ENTRENO+ELEGIR', WT.round(3), 'z', zT.round(1))
pm = 1 / (1 + np.exp(-np.where(fase < 2, X @ WE, X @ WT))); ea = pm * (.98 * (d.qa.values - 1) + 1) - 1; eb = (1 - pm) * (.98 * (d.qb.values - 1) + 1) - 1; warm = w1 + w2 + deb
for u in (0, .02, .04, .06, .1):
    lado('M9 mano caliente, modelo', f'valor del modelo >{u:.0%}, solo el caliente', (warm > 0) & (ea > u), (warm < 0) & (eb > u)); lado('M9 mano caliente, modelo', f'valor del modelo >{u:.0%}, cualquiera', ea > u, eb > u)
C.informe()

# ¿Se repite el efecto en el CIEGO? Descriptivo, con los coeficientes congelados de ENTRENO+ELEGIR
wz, zz = ajusta(ok & (fase == 2)); print('\nCIEGO, coeficientes reajustados', wz.round(3), 'z', zz.round(1), 'n', int((ok & (fase == 2)).sum()))
for n, m in (('ENTRENO', fase == 0), ('ELEGIR', fase == 1), ('CIEGO', fase == 2)):
    k = ok & m; p0 = 1 / (1 + np.exp(-X[k, 0] * WT[0])); sc = X[k, 1:] @ WT[1:]; z = (sc * (Y[k] - p0)).sum() / math.sqrt((sc ** 2 * p0 * (1 - p0)).sum())
    c = sc != 0; pc = np.where(sc > 0, p0, 1 - p0)[c]; yc = np.where(sc > 0, Y[k], 1 - Y[k])[c]; print(f'   {n}: el caliente gana {yc.mean():.3f}, el precio decía {pc.mean():.3f} (n {c.sum()}, z ponderado {z:+.1f})')
pd.DataFrame(dict(ini=d.ini, lig=d.lig, m=d.m)).groupby('lig').m.median().pipe(lambda x: print('margen mediano por liga', x.round(3).to_dict()))
