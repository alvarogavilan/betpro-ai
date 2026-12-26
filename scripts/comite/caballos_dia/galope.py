"""Familias A-H del protocolo (galope ANZ). Uso: python galope.py <rasgos.parquet> [--ciego]"""
import sys, numpy as np, pandas as pd
sys.path.insert(0, __file__.rsplit('/', 2)[0] + '/carreras_fondo')
from base import *
import base
X = pd.read_parquet(sys.argv[1]); CIEGO = '--ciego' in sys.argv
if not CIEGO: X = X[X.fecha < C2]
X = X.reset_index(drop=True); L = Libro(); TR = X.fase.eq('ENTRENO').values
RB = back(X, X.bsp); RL = lay(X, X.bsp); IB = back_imp(X.f, X.bsp, X.bvol); IL = lay_imp(X.f, X.bsp, X.bvol)
BASE = (X.ok & X.bsp.between(2, 30)).values; jor = pd.factorize(X.jor)[0]; IDX = {}
def zjor(m, r):  # z agrupado por jornada
    return {f: est(r[q], jor[q]) for f in FASES for q in [m & np.isfinite(r) & (X.fase.values == f)]}
def regla(fam, nom, m, lado):
    m = np.asarray(m, bool) & BASE; r, i = (RB, IB) if lado == 'back' else (RL, IL)
    e = L.mide(fam, f'{nom} · {lado}', X, m, r, imp=i); v = L.v[-1]; v['jor'] = {f: q['z'] for f, q in zjor(m, r).items()}; IDX[v['nombre']] = (m, lado)
    if v['pasa'] and not all(v['jor'][f] > 1 for f in FASES[:2]): v['pasa'] = False; v['cae_jornada'] = True
def senal(fam, nom, s, q=(.05, .10), extra=None):
    s = np.asarray(s, float); m0 = BASE & np.isfinite(s) & (s != 0)
    if extra is not None: m0 &= np.asarray(extra, bool)
    for u in q:
        a, b = np.quantile(s[m0 & TR], [1 - u, u])
        regla(fam, f'{nom} top {u:.0%}', m0 & (s >= a), 'back'); regla(fam, f'{nom} bottom {u:.0%}', m0 & (s <= b), 'lay')
def zr(s): s = pd.Series(np.asarray(s, float), index=X.index); g = s.groupby(X.mk); return ((s - g.transform('mean')) / g.transform('std').replace(0, np.nan)).fillna(0).clip(-3, 3).values
# --- A. mismo día
P = {'delantero': zr(X.estilo), 'peso': zr(X.tab), 'favoritismo': zr(-X.lp), 'cambio dist': zr(X.ddist), 'descanso': zr(np.log1p(X.descanso.clip(0, 400))), 'experiencia': zr(np.log1p(X.expis))}
C = X.drop_duplicates('mk')[['mk', 'jor', 'prog']].copy(); nm = len(C)
def previas(num, den):
    """suma de num y den de las carreras de la misma jornada programadas ≥25 min antes."""
    C['a'] = num[C.mk.values]; C['b'] = den[C.mk.values]; A = np.zeros(nm); B = np.zeros(nm); K = np.zeros(nm)
    for _, g in C.groupby('jor', sort=False):
        t = g.prog.values; a = np.r_[0, np.cumsum(g.a.values)]; b = np.r_[0, np.cumsum(g.b.values)]; k = np.searchsorted(t, t - 1500, side='right')
        k = np.minimum(k, np.arange(len(t))); A[g.mk.values] = a[k]; B[g.mk.values] = b[k]; K[g.mk.values] = k
    return A, B, K
kk = X.mk.values; DIA = {}
for y in ('y1', 'y2'):
    yy = np.where(X.ok, X[y], 0); pv = np.where(X.ok, X.p * (1 - X.p), 0)
    for n, x in P.items():
        A, B, K = previas(np.bincount(kk, yy * x), np.bincount(kk, pv * x * x)); s = A / (B + 2.0); DIA[n, y] = s
        senal('A', f'día {n} ({y})', s[kk] * x, extra=K[kk] >= 2)
ganc = np.bincount(kk, np.where(X.w & X.e_col.notna(), X.e_col, 0)); hay = np.bincount(kk, (X.w & X.e_col.notna()).astype(float))
A, B, K = previas(ganc, hay); senal('A', 'día de rematadores × delantero', (A / (B + 2))[kk] * P['delantero'], extra=K[kk] >= 2)
yf = np.where(X.ok & (X.rk == 1), X.y1, 0); A, B, K = previas(np.bincount(kk, yf), np.bincount(kk, (X.rk == 1) * X.p * (1 - X.p)))
s = (A / (B + 1))[kk]; fav = (X.rk == 1).values
for u in (.5, 1.0):
    regla('A', f'favoritos ganando ese día (≥{u}) → favorito', fav & (s >= u), 'back'); regla('A', f'favoritos perdiendo ese día (≤−{u}) → favorito', fav & (s <= -u), 'lay'); regla('A', f'favoritos perdiendo ese día (≤−{u}) → favorito', fav & (s <= -u), 'back')
# --- B. viento
de = P['delantero']; al, ba = de >= 1, de <= -1
for v in (20, 30):
    for nb, c in (('delantero', al), ('rematador', ba)):
        for l in ('back', 'lay'): regla('B', f'viento ≥{v} km/h, {nb}', (X.vien >= v).values & c, l)
def memoria(clave, x, k=2.0, dias=1):
    """pendiente encogida de y2 sobre x por categoría, solo días anteriores."""
    q = pd.DataFrame({'c': pd.factorize(clave)[0], 'd': X.dia.values, 'a': np.where(X.ok, X.y2, 0) * x, 'b': np.where(X.ok, X.p * (1 - X.p), 0) * x * x})
    nulo = pd.isna(clave).values if hasattr(pd.isna(clave), 'values') else pd.isna(clave)
    t = q.groupby(['c', 'd'], as_index=False)[['a', 'b']].sum(); g = t.groupby('c'); t['A'] = g.a.cumsum() - t.a; t['B'] = g.b.cumsum() - t.b
    r = q[['c', 'd']].merge(t[['c', 'd', 'A', 'B']], on=['c', 'd'], how='left'); return np.where(nulo, 0, r.A / (r.B + k)), np.where(nulo, 0, r.B)
sec = pd.Series(np.where(X.vien >= 12, ((X.dirv + 22.5) // 45 % 8), np.nan), index=X.index); cs = (X.pista.astype(str) + '|' + sec.astype(str)).where(sec.notna())
for k in (5, 20): s, _ = memoria(cs, de, k); senal('B', f'pista×sector viento×delantero k{k}', s * de)
s, _ = memoria(cs, P['favoritismo'], 20); senal('B', 'pista×sector viento×favoritismo k20', s * P['favoritismo'])
# --- C. ritmo
nd = np.bincount(kk, al.astype(float))[kk]; conest = np.bincount(kk, X.estilo.notna().astype(float))[kk] >= .7 * X.n.values
for l in ('back', 'lay'):
    regla('C', 'único delantero', al & (nd == 1) & conest, l); regla('C', '≥3 delanteros → rematador', ba & (nd >= 3) & conest, l); regla('C', '≥3 delanteros → delantero', al & (nd >= 3) & conest, l)
    regla('C', 'único delantero en mojado (≥5 mm)', al & (nd == 1) & conest & (X.ll24 >= 5).values, l); regla('C', 'único delantero en corta (≤1250)', al & (nd == 1) & conest & (X.dist <= 1250).values, l)
# --- D. mojado
mo = (X.ll24 >= 5).values; mm = (X.m_moj_s / (X.m_moj_n + 3)).fillna(0).values
senal('D', 'memoria de mojado del caballo, hoy mojado', mm, extra=mo & (X.m_moj_n >= 1).values)
em = ((X.lldur >= 2) & (X.llantes < 1)).values; senal('D', 'memoria de mojado, llueve durante la jornada', mm, extra=em & (X.m_moj_n >= 1).values)
for l in ('back', 'lay'):
    regla('D', 'debut en mojado (≥5 carreras)', mo & (X.m_moj_n == 0).values & (X.ncar >= 5).values, l); regla('D', 'llueve durante la jornada, favorito', em & fav, l)
    regla('D', 'llueve durante la jornada, 8-30', em & (X.bsp >= 8).values, l)
# --- E. memoria por categoría
pi = X.pista.astype(str); uno = np.ones(len(X)); bd = X.bd.astype(str); mes = X.fecha.dt.month.astype(str); rk = X.rk.fillna(6).clip(upper=6).astype(int).astype(str); llu = pd.cut(X.ll24, [-1, 1, 5, 15, 999], labels=False).astype(str)
tb = pd.cut(X.tab, [0, 2, 4, 7, 10, 99], labels=False).astype(str); hb = (X.hora.fillna(12) // 2).astype(str)
for n, c in {'pista×dist×fav': pi + bd + rk, 'pista×fav': pi + rk, 'pista×peso': pi + tb, 'pista×dist×peso': pi + bd + tb, 'pista×mes×fav': pi + mes + '|' + rk, 'pista×lluvia×fav': pi + llu + rk, 'pista×lluvia×peso': pi + llu + tb,
             'pista×hora×fav': pi + hb + '|' + rk, 'clase×fav': X.clase.astype(str) + rk, 'clase×dist×peso': X.clase.astype(str) + bd + tb, 'estado×lluvia×peso': X.est.astype(str) + llu + tb, 'pista anterior→pista': X.groupby('sel').pista.shift(1).astype(str) + '>' + pi}.items():
    s, B = memoria(pd.Series(c, index=X.index), uno, 10); senal('E', f'memoria {n}', s, extra=B >= 5)
for n, a in (('caballo', 'm_cab'), ('caballo×pista', 'm_cabpis'), ('caballo×distancia', 'm_cabdis')): senal('E', f'memoria {n}', X[a + '_s'] / (X[a + '_n'] + 4), extra=X[a + '_n'] >= 2)
# --- F. retraso
for u in (3, 6, 10):
    rr = X.retraso.between(u, 60).values
    for nb, c in (('favorito', fav), ('3-8', X.bsp.between(3, 8).values & ~fav), ('8-30', (X.bsp > 8).values)):
        for l in ('back', 'lay'): regla('F', f'salida retrasada ≥{u} min, {nb}', rr & c, l)
# --- G. días grandes
vj = X.groupby(['dia', 'jor']).vol.sum().reset_index().sort_values('dia'); vj['u'] = vj.set_index(pd.to_datetime(vj.dia, unit='D')).vol.rolling('365D', closed='left').quantile(.98).values
gr = X.jor.map(vj.assign(g=vj.vol > vj.u).set_index('jor').g).values.astype(bool)
for nb, c in (('favorito', fav), ('2-5', X.bsp.between(2, 5).values), ('5-12', X.bsp.between(5, 12).values), ('12-30', (X.bsp > 12).values)):
    for l in ('back', 'lay'): regla('G', f'jornada grande, {nb}', gr & c, l)
# --- H. viaje
ea = X.est_ant.astype(str).values; eh = X.est.astype(str).values; nz = np.isin(ea, ['NZ', 'NZL']); hz = np.isin(eh, ['NZ', 'NZL']); hayp = (X.ncar > 0).values
for nb, c in (('cambia de estado', hayp & (ea != eh) & ~nz & ~hz), ('NZ → Australia', nz & ~hz), ('Australia → NZ', hayp & ~nz & hz), ('primera vez en la pista (≥5 carreras)', (X.expis == 0).values & (X.ncar >= 5).values), ('≥5 veces en la pista', (X.expis >= 5).values)):
    for l in ('back', 'lay'): regla('H', nb, c, l)
L.imprime(); print('\nCaen solo por el z de jornada:', [v['nombre'] for v in L.v if v.get('cae_jornada')])
print('PASAN:', [v['nombre'] for v in L.v if v['pasa']])
