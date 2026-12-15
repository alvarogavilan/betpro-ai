"""AUS viento: ¿el viento/lluvia bajan el marcador en AFL, NRL y Super Rugby y lo descuenta mal la línea?

1) EFECTO FÍSICO (sin apuestas): total real − total esperado (medias móviles de 10 partidos de cada equipo: puntos a
   favor y en contra), frente al viento/lluvia/temperatura en la sede a la hora del partido (Open-Meteo, hora de inicio
   y dos siguientes). Control natural: estadios con techo (Marvel Stadium, Forsyth Barr) — el tiempo de fuera no debería
   influir.
2) MERCADO (solo AFL, única liga con línea gratuita y legal): hándicap de cierre aproximado por la fuente «Punters» de
   Squiggle (margen implícito agregado de las casas). Se apuesta al lado que la hipótesis predice a cuota supuesta 1,90
   (la típica de la línea AFL). Protocolo ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha; en el ciego se usa el
   tiempo PREVISTO (previsiones archivadas de Open-Meteo), como se apostaría.
   El TOTAL (más/menos) no se puede probar: no existe línea de total histórica gratuita y legal (aussportsbetting 403 por
   Cloudflare, footywire 406, ESPN sin cuotas para AFL/NRL/Super Rugby, Polymarket y Kalshi solo ganador).

Uso: python3 -I analisis.py partidos.csv.gz
"""
import sys, math, collections
import numpy as np, pandas as pd

P = pd.read_csv(sys.argv[1])
P['ko'] = pd.to_datetime(P.ko.str.replace('Z', ''), format='%Y-%m-%dT%H:%M')
P = P.sort_values('ko').reset_index(drop=True)
P['total'] = P.gl + P.gv
P['margen'] = P.gl - P.gv
for k in ('viento', 'racha', 'lluvia', 'temp', 'lluvia_previa'):
    P[k] = P[f'{k}_real']
    P[f'{k}_x'] = P[f'{k}_prev'].where(P[f'{k}_prev'].notna(), P[f'{k}_real'])  # previsto si hay, si no real

print('=' * 100)
print('AUS VIENTO · partidos por liga:', dict(collections.Counter(P.liga)))
print('con tiempo real:', dict(P[P.viento.notna()].liga.value_counts()), '· con previsto (2022+):', dict(P[P.viento_prev.notna()].liga.value_counts()))
print('techo:', dict(P[P.techo == 1].groupby('liga').size()))

# ---------------------------------------------------------------- total esperado: medias móviles por equipo
def esperado(df, n=10):
    hist = collections.defaultdict(lambda: collections.deque(maxlen=n))
    out = []
    for r in df.itertuples():
        a, b = hist[r.local], hist[r.visit]
        if len(a) >= 5 and len(b) >= 5:
            pf_a = np.mean([x[0] for x in a]); pa_a = np.mean([x[1] for x in a])
            pf_b = np.mean([x[0] for x in b]); pa_b = np.mean([x[1] for x in b])
            out.append((pf_a + pa_b) / 2 + (pf_b + pa_a) / 2)
        else: out.append(np.nan)
        hist[r.local].append((r.gl, r.gv)); hist[r.visit].append((r.gv, r.gl))
    return out
P['esperado'] = np.nan
for lg, g in P.groupby('liga'): P.loc[g.index, 'esperado'] = esperado(g)
P['resid'] = P.total - P.esperado

print('\n' + '=' * 100 + '\n1) EFECTO FÍSICO: puntos totales reales − esperados (medias móviles), por tramo de tiempo')
def ols(y, X):
    X = np.column_stack([np.ones(len(y))] + X); b, *_ = np.linalg.lstsq(X, y, rcond=None)
    e = y - X @ b; s2 = e @ e / (len(y) - X.shape[1]); se = np.sqrt(np.diag(s2 * np.linalg.inv(X.T @ X)))
    return b, se
for lg in ('afl', 'nrl', 'super_rugby'):
    d = P[(P.liga == lg) & P.resid.notna() & P.viento.notna()]
    for techo in (0, 1):
        q = d[d.techo == techo]
        if len(q) < 60: continue
        print(f'\n[{lg.upper()}] {"ESTADIO CON TECHO (control)" if techo else "aire libre"}: n {len(q)}, total medio {q.total.mean():.1f}, desv. típica del residuo {q.resid.std():.1f}')
        b, se = ols(q.resid.values, [q.viento.values, q.lluvia.values, q.temp.values])
        print(f'   regresión residuo ~ viento + lluvia + temp: viento {b[1]:+.2f} pts/mph (z {b[1]/se[1]:+.1f}) · lluvia {b[2]:+.2f} pts/mm (z {b[2]/se[2]:+.1f}) · temp {b[3]:+.2f} pts/°C (z {b[3]/se[3]:+.1f})')
        for nom, col, cortes in (('viento mph', 'viento', [0, 8, 12, 16, 20, 99]), ('lluvia mm (3 h)', 'lluvia', [-1, 0.0001, 1, 3, 6, 999]),
                                 ('temp °C', 'temp', [-50, 10, 15, 20, 25, 99])):
            c = pd.cut(q[col], cortes, right=False)
            t = q.groupby(c, observed=True).resid.agg(['size', 'mean', 'std'])
            print(f'   {nom:16s} ' + ' | '.join(f'{str(i)}: n{int(r["size"])} {r["mean"]:+.1f} (±{1.96 * r["std"] / math.sqrt(max(r["size"], 1)):.1f})' for i, r in t.iterrows()))

# ---------------------------------------------------------------- 2) mercado AFL: hándicap «Punters»
print('\n' + '=' * 100 + '\n2) MERCADO AFL: hándicap de cierre aproximado (Squiggle «Punters»), cuota supuesta 1,90')
A = P[(P.liga == 'afl') & P.mkt_hmargen.notna() & P.viento.notna()].copy().reset_index(drop=True)
A['linea'] = A.mkt_hmargen.astype(float)   # margen esperado del local según el mercado
dif = A.margen - A.linea                    # >0: cubre el local
A['p_local'] = np.where(dif > 0, 0.90, np.where(dif < 0, -1.0, 0.0))
A['p_visit'] = np.where(dif < 0, 0.90, np.where(dif > 0, -1.0, 0.0))
A['p_tapado'] = np.where(A.linea >= 0, A.p_visit, A.p_local)    # al que recibe ventaja (no favorito)
A['p_favorito'] = np.where(A.linea >= 0, A.p_local, A.p_visit)
n = len(A); c1, c2 = int(n * .5), int(n * .75)
T = [np.arange(n) < c1, (np.arange(n) >= c1) & (np.arange(n) < c2), np.arange(n) >= c2]
print(f'partidos con línea: {n} ({A.ko.min():%Y-%m} … {A.ko.max():%Y-%m}) · ENTRENO hasta {A.ko[c1-1]:%Y-%m-%d} · ELEGIR hasta {A.ko[c2-1]:%Y-%m-%d} · CIEGO después')
print(f'calibración del mercado: error medio |margen−línea| {abs(dif).mean():.1f} pts; local cubre {100*(dif>0).mean():.1f}%; tapado cubre {100*(A.p_tapado>0).mean():.1f}%')
# en el ciego el tiempo es el PREVISTO
W = {k: pd.Series(np.where(T[2], A[f'{k}_x'], A[k]), index=A.index) for k in ('viento', 'racha', 'lluvia', 'temp', 'lluvia_previa')}
print(f'ciego con tiempo previsto: {int((T[2] & A.viento_prev.notna()).sum())} de {int(T[2].sum())}')
def zr(x):
    n = len(x)
    if n < 30: return n, float('nan'), 0.0
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)
APR, NVAR, NFAM = [], 0, 0
def fam(nom, vs, col):
    global NVAR, NFAM
    NFAM += 1; NVAR += len(vs)
    fil = [(et, *[zr(A[col].values[m.fillna(False).values & t]) for t in T]) for et, m in vs]
    for et, tr, el, ci in fil: print(f'   {nom:36s} {et:22s} entreno {tr[1]:+6.1f}% n{tr[0]:4d} | elegir {el[1]:+6.1f}% n{el[0]:4d} z{el[2]:+.2f} | CIEGO {ci[1]:+6.1f}% n{ci[0]:4d} z{ci[2]:+.2f}')
    ok = [f for f in fil if f[1][2] > 1 and f[2][2] > 1]
    if ok:
        et, tr, el, ci = max(ok, key=lambda f: f[2][2]); a = ci[1] > 0 and ci[2] > 1.65
        print(('✅ APRUEBA ' if a else '✗ elegida, falla a ciegas ') + f'{nom} «{et}»: CIEGO {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f})')
        if a: APR.append((nom, et, round(ci[1], 1), ci[0], round(ci[2], 2)))
    else: print(f'   ✗ {nom}: no pasa entreno+elegir')
fuera = A.techo == 0
w, ll, ra, te = W['viento'], W['lluvia'], W['racha'], W['temp']
fam('viento → tapado', [(f'≥{u} mph', fuera & (w >= u)) for u in (10, 12, 15, 18)], 'p_tapado')
fam('rachas → tapado', [(f'racha ≥{u} mph', fuera & (ra >= u)) for u in (25, 30, 35)], 'p_tapado')
fam('lluvia → tapado', [(f'≥{u} mm', fuera & (ll >= u)) for u in (0.5, 1, 2, 4)], 'p_tapado')
fam('lluvia previa → tapado', [(f'previa ≥{u} mm', fuera & (W['lluvia_previa'] >= u)) for u in (1, 3)], 'p_tapado')
fam('viento o lluvia → tapado', [(f'≥{u} mph o ≥{v} mm', fuera & ((w >= u) | (ll >= v))) for u, v in ((12, 1), (15, 2))], 'p_tapado')
fam('frío → tapado', [(f'≤{u} °C', fuera & (te <= u)) for u in (8, 10, 12)], 'p_tapado')
fam('mal tiempo y línea grande → tapado', [(f'≥{u} mph o ≥1 mm, |línea|≥{h}', fuera & ((w >= u) | (ll >= 1)) & (A.linea.abs() >= h)) for u in (12,) for h in (18, 30)], 'p_tapado')
fam('buen tiempo → favorito', [(f'<{u} mph, seco, ≥{t}°C', fuera & (w < u) & (ll == 0) & (te >= t)) for u, t in ((8, 15), (10, 18))], 'p_favorito')
fam('viento → favorito (contraste)', [(f'≥{u} mph', fuera & (w >= u)) for u in (12, 15)], 'p_favorito')
fam('techo (Marvel) → tapado (placebo)', [('Marvel', A.techo == 1), ('Marvel y fuera ≥12 mph', (A.techo == 1) & (w >= 12))], 'p_tapado')
print(f'\nAFL hándicap: {NFAM} familias, {NVAR} variantes. Esperadas por azar ≈ {0.05 * NFAM:.1f} aprobadas (z>1,65 en el ciego con signo correcto, 5 % por familia).')
print('APRUEBAN:', APR or 'ninguna')

# ---------------------------------------------------------------- 3) ¿cuánto pesa el tiempo frente al total? (referencia para el total)
print('\n' + '=' * 100 + '\n3) Tamaño del efecto en el TOTAL que la línea debería descontar (aire libre, previsto si hay)')
for lg in ('afl', 'nrl', 'super_rugby'):
    q = P[(P.liga == lg) & (P.techo == 0) & P.resid.notna() & P.viento_x.notna()]
    if len(q) < 100: continue
    base = q.resid.mean()
    for nom, m in ((f'viento ≥12 mph', q.viento_x >= 12), (f'viento ≥15 mph', q.viento_x >= 15), ('lluvia ≥1 mm', q.lluvia_x >= 1),
                   ('lluvia ≥3 mm', q.lluvia_x >= 3), ('viento ≥12 o lluvia ≥1', (q.viento_x >= 12) | (q.lluvia_x >= 1))):
        s = q.resid[m]
        if len(s) < 20: continue
        print(f'   [{lg}] {nom:26s} n{len(s):5d} ({100*len(s)/len(q):4.1f} % de los partidos) residuo {s.mean() - base:+.1f} pts (z {(s.mean() - base) / (q.resid.std() / math.sqrt(len(s))):+.1f}) · total medio {q.total[m].mean():.1f} vs {q.total.mean():.1f}')
