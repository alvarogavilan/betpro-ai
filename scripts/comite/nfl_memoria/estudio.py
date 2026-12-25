"""Todas las familias del PROTOCOLO. El ciego solo se imprime para lo que pasa ENTRENO y ELEGIR. Uso: python3 -I estudio.py <t.pkl>"""
import sys, collections, warnings
import numpy as np, pandas as pd
warnings.filterwarnings('ignore')
d = pd.read_pickle(sys.argv[1]); g, T, FG = d['g'], d['T'], d['FG']
g = g[g.jugado].reset_index(drop=True); g['f'] = np.where(g.season <= 2014, 1, np.where(g.season <= 2019, 2, 3)); f = g.f.values; anyo = g.season.values
z = (g.total - g.total_line); m = (g.result - g.spread_line)
def paga(x, q): return np.where(x > 0, q - 1, np.where(x < 0, -1.0, 0.0))
U = {'Menos': paga(-z, g.qu), 'Más': paga(z, g.qo), 'local': paga(m, g.qh), 'visitante': paga(-m, g.qa)}
H = T[T.local].set_index('gid').reindex(g.game_id).reset_index(); A = T[~T.local].set_index('gid').reindex(g.game_id).reset_index()
r5 = lambda x: np.round(x * 2) / 2
lh, la = r5((g.total_line + g.spread_line) / 2), r5((g.total_line - g.spread_line) / 2)
def info(u):
    u = u[~np.isnan(u)]; n = len(u)
    return (n, 100 * (u > 0).sum() / max(1, (u != 0).sum()), 100 * u.mean(), u.mean() / (u.std(ddof=1) / n ** .5)) if n >= 30 else (n, 0, 0, 0)
tx = lambda r: f'n {r[0]:4d} {r[1]:4.1f}% {r[2]:+6.1f}% z {r[3]:+.2f}'
RES = []; fam = ''
def seccion(s):
    global fam; fam = s; print(f'\n## {s}')
def reg(nombre, u, fu=None, yy=None, supuesto=False):
    fu = f if fu is None else fu; yy = anyo if yy is None else yy; a, b = info(u[fu == 1]), info(u[fu == 2]); ok = a[2] > 0 and b[2] > 0 and a[3] > 1 and b[3] > 1
    s = f'{nombre[:66]:66s} | {tx(a)} | {tx(b)}'; c = None
    if ok:
        c = info(u[fu == 3]); v = u[fu == 3]; y3 = yy[fu == 3]; por = ' '.join(f'{y}:{100 * np.nanmean(v[y3 == y]):+.0f}' for y in sorted(set(y3[~np.isnan(v)])))
        s += f' | CIEGO {tx(c)} [{por}]' + (' (precio supuesto)' if supuesto else '')
    print(s); RES.append((fam, nombre, a, b, c, ok, supuesto))
def tot(nombre, mask, lados=('Menos',)):
    mk = np.asarray(pd.Series(np.asarray(mask)).fillna(False).astype(bool))
    for l in lados: reg(f'{nombre} → {l}', np.where(mk, U[l], np.nan))
def ats(nombre, mh, ma, contra=True):
    """mh/ma: marca del local/visitante. contra=True apuesta al rival. Si marcan los dos, no hay apuesta."""
    mh, ma = (np.asarray(pd.Series(np.asarray(x)).fillna(False).astype(bool)) for x in (mh, ma))
    if not contra: mh, ma = ma, mh
    reg(nombre + (' → en contra' if contra else ' → a favor'), np.where(mh & ~ma, U['visitante'], np.where(ma & ~mh, U['local'], np.nan)))
def teq(nombre, mh, ma, lado='Menos', rival=False):
    """total del equipo marcado (o del rival), línea y cuota supuestas"""
    if rival: mh, ma = ma, mh
    s = 1 if lado == 'Más' else -1; o = []
    for mk, p, l in ((mh, g.home_score, lh), (ma, g.away_score, la)):
        mk = np.asarray(pd.Series(np.asarray(mk)).fillna(False).astype(bool)); o.append(np.where(mk, paga(s * (p - l), 1.87), np.nan))
    reg(f'{nombre} → total del {"rival" if rival else "equipo"} {lado}', np.concatenate(o), np.tile(f, 2), np.tile(anyo, 2), True)
dia = (g.fecha - pd.Timestamp('1999-01-01')).dt.days.values
def memo(claves, y, vm, K, dias=None):
    """media encogida por clave con días anteriores; claves = lista de Series (se suman las memorias) con signo"""
    dd = dia if dias is None else dias; o = np.zeros(len(g)); nada = np.zeros(len(g), bool); Hh = {}; i = 0; n = len(g); col = [(s, k.values) for s, k in claves]; y = np.asarray(y)
    while i < n:
        j = i
        while j < n and dd[j] == dd[i]: j += 1
        for r in range(i, j):
            for s, k in col:
                h = Hh.get(k[r]) if isinstance(k[r], str) else None
                if h is None: nada[r] |= True; continue
                w = .5 ** ((dd[i] - h[2]) / vm); o[r] += s * h[0] * w / (h[1] * w + K)
        for r in range(i, j):
            for s, k in col:
                if isinstance(k[r], str): S, N, t = Hh.get(k[r], (0., 0., dd[i])); w = .5 ** ((dd[i] - t) / vm); Hh[k[r]] = (S * w + s * y[r], N * w + 1, dd[i])
        i = j
    o[nada] = np.nan; return o
def cola(p, lado, q=.15):
    """umbral aprendido en la fase ANTERIOR (en ENTRENO, el propio)"""
    o = np.zeros(len(g), bool)
    for k in (1, 2, 3):
        x = p[(f == max(1, k - 1)) & ~np.isnan(p)]; t = np.quantile(x, q if lado == 'bajo' else 1 - q); o |= (f == k) & ((p <= t) if lado == 'bajo' else (p >= t))
    return o
if __name__ == '__main__':
    S = lambda *c: pd.Series(['|'.join(map(str, x)) for x in zip(*c)]); se = g.season; mes = np.where(g.fecha.dt.month.isin([9, 10]), 'temprano', 'tarde'); hh = g.gametime.fillna('').str[:2]
    for l in ('Menos', 'Más', 'local', 'visitante'): print(f'base {l:10s}', ' | '.join(tx(info(U[l][f == k])) for k in (1, 2)))
    zz = z.clip(-30, 30); mm = m.clip(-28, 28)
    seccion('A. Memoria del total')
    techo = g.roof.fillna('?'); par = pd.Series(['|'.join(sorted(x)) for x in zip(H.team, A.team)])
    CAT = {'estadio': [(1, g.stadium_id)], 'estadio × techo': [(1, S(g.stadium_id, techo))], 'estadio × tramo': [(1, S(g.stadium_id, mes))], 'local en su temporada': [(1, S(H.team, se))], 'visitante en su temporada': [(1, S(A.team, se))],
           'entrenador local': [(1, S(H.coach))], 'entrenador visitante': [(1, S(A.coach))], 'dos entrenadores': [(1, S(H.coach)), (1, S(A.coach))], 'dos QB': [(1, H.qb.astype(str)), (1, A.qb.astype(str))], 'superficie': [(1, g.surface.where(g.surface != ''))],
           'hora': [(1, hh.where(hh != ''))], 'día y hora': [(1, S(g.weekday, hh))], 'pareja': [(1, par)], 'dos pateadores': [(1, H.k_hoy), (1, A.k_hoy)]}
    def dossum(c): return len(c) == 2
    for c, k in CAT.items():
        for vm in (730, 1e9):
            if 'temporada' in c and vm == 730: continue
            p = memo(k, zz, vm, 20); ok = (f < 3) & ~np.isnan(p); r = np.corrcoef(p[ok], zz[ok])[0, 1]
            for lado, q in (('Menos', 'bajo'), ('Más', 'alto')): reg(f'{c}, {"2 años" if vm == 730 else "sin olvido"} (r {r:+.3f}) → {lado}', np.where(cola(p, q), U[lado], np.nan))
    seccion('B. Memoria del hándicap')
    for c, k in {'estadio': [(1, g.stadium_id)], 'entrenadores': [(1, S(H.coach)), (-1, S(A.coach))], 'QB': [(1, H.qb.astype(str)), (-1, A.qb.astype(str))]}.items():
        for vm in (730, 1e9):
            p = memo(k, mm, vm, 20); alto, bajo = cola(p, 'alto'), cola(p, 'bajo')
            reg(f'{c}, {"2 años" if vm == 730 else "sin olvido"} → seguir', np.where(alto, U['local'], np.where(bajo, U['visitante'], np.nan))); reg(f'{c}, {"2 años" if vm == 730 else "sin olvido"} → contra', np.where(alto, U['visitante'], np.where(bajo, U['local'], np.nan)))
    seccion('C. Techo retráctil'); ret = g.stadium_id.isin(['ATL97', 'DAL00', 'HOU00', 'IND00', 'PHO00'])
    tot('techo retráctil ABIERTO', ret & (g.roof == 'open'), ('Menos', 'Más')); tot('techo retráctil CERRADO', ret & (g.roof == 'closed'), ('Menos', 'Más'))
    seccion('D. Fuera de EE. UU. y neutral'); intl = g.stadium_id.str.startswith(('LON', 'MEX', 'GER', 'FRA', 'MUN', 'MAD', 'MEL', 'PAR', 'RIO', 'SAO', 'BUF01')); tot('fuera de EE. UU.', intl, ('Más',)); tot('sede neutral', g.location == 'Neutral', ('Menos', 'Más'))
    seccion('E. Césped compartido con el universitario'); gr = g.surface.isin(['grass', 'dessograss']); tarde = g.fecha.dt.month.isin([11, 12, 1, 2])
    tot('universitario el día antes', gr & (g.uni <= 1)); tot('universitario ≤ 2 días antes', gr & (g.uni <= 2)); tot('universitario ≤ 2 días, desde noviembre', gr & (g.uni <= 2) & tarde); tot('campo de hierba compartido, desde noviembre', gr & tarde & g.stadium_id.isin(['MIA00', 'PIT00', 'TAM00', 'PHI00', 'SDG00', 'NAS00']))
    seccion('F. Pateadores'); w1 = g.week > 1
    nk = lambda c: (H['nuevo_' + c].fillna(False).values & w1, A['nuevo_' + c].fillna(False).values & w1)
    a, b = nk('k_hoy'); tot('pateador que estrena equipo', a | b); ats('pateador que estrena equipo', a, b); teq('pateador que estrena equipo', a, b)
    a, b = nk('ls'); tot('centrador de patadas nuevo', a | b); ats('centrador de patadas nuevo', a, b); a, b = nk('punter'); ats('puntuador nuevo', a, b)
    # memoria de acierto por patada
    F = FG.sort_values('fecha'); est = {}; 
    def mem_fg(col, K, vm):
        o = collections.defaultdict(dict); h = {}
        for (t), x in F.groupby('fecha'):
            dd = (t - pd.Timestamp('1999-01-01')).days
            for k, v in x.groupby(col): S0, N, t0 = h.get(k, (0., 0., dd)); w = .5 ** ((dd - t0) / vm); h[k] = (S0 * w + v.res.sum(), N * w + len(v), dd); o[k][dd] = h[k]
        return {k: (sorted(v), v) for k, v in o.items()}
    import bisect
    def lee(M, k, dd, K, vm):
        if k not in M: return 0.
        ds, v = M[k]; i = bisect.bisect_left(ds, dd)
        if i == 0: return 0.
        S0, N, t0 = v[ds[i - 1]]; w = .5 ** ((dd - t0) / vm); return S0 * w / (N * w + K)
    Mk, Me = mem_fg('kid', 40, 730), mem_fg('stadium_id', 40, 1460)
    kk = np.array([lee(Mk, a, x, 40, 730) + lee(Mk, b, x, 40, 730) for a, b, x in zip(H.k_hoy, A.k_hoy, dia)]); ke = np.array([lee(Me, s, x, 40, 1460) for s, x in zip(g.stadium_id, dia)]); kk[g.season < 2001] = np.nan; ke[g.season < 2001] = np.nan
    tot('los dos pateadores malos (15 %)', cola(kk, 'bajo')); tot('los dos pateadores buenos (15 %)', cola(kk, 'alto'), ('Más',)); tot('estadio donde se fallan más patadas (15 %)', cola(ke, 'bajo')); tot('estadio donde se fallan menos patadas (15 %)', cola(ke, 'alto'), ('Más',))
    seccion('G. Línea ofensiva'); B = lambda c: (H[c], A[c])
    for n in (2, 3): a, b = [x >= n for x in B('b_OL')]; tot(f'línea ofensiva con ≥ {n} bajas (algún equipo)', a | b); ats(f'línea ofensiva con ≥ {n} bajas', a, b); teq(f'línea ofensiva con ≥ {n} bajas', a, b)
    for c, t in (('b_C', 'centro titular baja'), ('b_LT', 'tackle izquierdo baja')): a, b = [x >= 1 for x in B(c)]; tot(t, a | b); ats(t, a, b); teq(t, a, b)
    tot('línea ofensiva, bajas de los dos ≥ 3', (H.b_OL + A.b_OL) >= 3); dome = g.roof.isin(['dome', 'closed']); reg('visitante con ≥ 2 bajas en la línea, en cúpula → local', np.where((A.b_OL >= 2) & dome & (g.location != 'Neutral'), U['local'], np.nan)); reg('visitante con el centro baja, en cúpula → local', np.where((A.b_C >= 1) & dome & (g.location != 'Neutral'), U['local'], np.nan))
    seccion('H. Defensa'); T['x'] = 0
    H['sec'], A['sec'] = H.b_CB + H.b_S, A.b_CB + A.b_S; H['dfs'], A['dfs'] = H.sec + H.b_FR, A.sec + A.b_FR; H['sk'], A['sk'] = H.b_WR + H.b_TE + H.b_RB, A.b_WR + A.b_TE + A.b_RB; H['tod'], A['tod'] = H.dfs + H.sk + H.b_OL, A.dfs + A.sk + A.b_OL
    for c, n, t in (('b_CB', 2, 'esquinas ≥ 2 bajas'), ('sec', 2, 'secundaria ≥ 2 bajas'), ('sec', 3, 'secundaria ≥ 3 bajas'), ('b_FR', 2, 'frente ≥ 2 bajas'), ('b_FR', 3, 'frente ≥ 3 bajas'), ('dfs', 4, 'defensa ≥ 4 bajas')): a, b = [x >= n for x in B(c)]; tot(t, a | b, ('Más',)); ats(t, a, b); teq(t, a, b, 'Más', True)
    seccion('I. Ataque y equipo entero')
    for c, n, t in (('b_WR', 2, 'receptores ≥ 2 bajas'), ('sk', 2, 'WR+TE+RB ≥ 2 bajas'), ('sk', 3, 'WR+TE+RB ≥ 3 bajas')): a, b = [x >= n for x in B(c)]; tot(t, a | b); ats(t, a, b); teq(t, a, b)
    for n in (4, 6): ats(f'≥ {n} bajas más que el rival', (H.tod - A.tod) >= n, (A.tod - H.tod) >= n)
    tot('bajas de los dos equipos ≥ 8', (H.tod + A.tod) >= 8)
    seccion('J. QB tocado o que vuelve')
    for c, t in (('qb_q', 'QB titular «Questionable» que juega'), ('qb_l', 'QB titular con entrenamiento limitado')): a, b = [x.fillna(False).astype(bool) for x in B(c)]; tot(t, a | b); ats(t, a, b); teq(t, a, b)
    for n in (3, 5): a, b = [x.between(n, 40) for x in B('qb_ausente')]; tot(f'QB que vuelve tras ≥ {n} partidos', a | b); ats(f'QB que vuelve tras ≥ {n} partidos', a, b)
    seccion('K. Virus en el vestuario')
    for n in (2, 3): a, b = [x >= n for x in B('ill')]; tot(f'≥ {n} con enfermedad', a | b); ats(f'≥ {n} con enfermedad', a, b)
    seccion('L. Defensa agotada')
    for n, ds in ((75, 7), (80, 7), (75, 6)): a, b = [(x.prev_def >= n) & (x.rest <= ds) for x in (H, A)]; tot(f'defendió ≥ {n} jugadas y ≤ {ds} días', a | b, ('Más',)); ats(f'defendió ≥ {n} jugadas y ≤ {ds} días', a, b)
    seccion('M. Segundo cruce de división'); prev = {}; r1 = []; 
    for s, p, t, zv, tp in zip(g.season, par, g.fecha, z, g.game_type): k = (s, p); r1.append(prev.get(k, (None, None))); prev[k] = (t, zv)
    dd = np.array([(t - x[0]).days if x[0] is not None else 999 for t, x in zip(g.fecha, r1)]); z1 = np.array([x[1] if x[1] is not None else np.nan for x in r1]); dv = (g.div_game == 1) & (dd < 999)
    tot('2.º cruce', dv); tot('2.º cruce a ≤ 21 días', dv & (dd <= 21)); tot('2.º cruce y el 1.º pasó la línea por ≥ 14', dv & (z1 >= 14)); tot('2.º cruce y el 1.º quedó ≥ 14 por debajo', dv & (z1 <= -14), ('Más',))
    seccion('N. Superficie que no es la suya'); art = (~gr) & (g.surface != ''); a1 = art & (A.casa_h > .5) & (H.casa_h < .5); a2 = gr & (A.casa_h < .5) & (H.casa_h > .5)
    for t, x in (('visitante de hierba en artificial', a1), ('visitante de artificial en hierba', a2)): tot(t, x); reg(t + ' → local', np.where(x, U['local'], np.nan))
    seccion('O. Banda al sol y altura'); frio = A.team.isin(['BUF', 'NE', 'GB', 'CHI', 'MIN', 'DET', 'CLE', 'PIT', 'CIN', 'NYG', 'NYJ', 'PHI', 'DEN', 'SEA', 'IND', 'KC']); sol = frio & g.stadium_id.isin(['MIA00', 'TAM00', 'JAX00']) & g.fecha.dt.month.isin([9, 10]) & hh.isin(['13', '12'])
    reg('visitante de clima frío en Florida, sep-oct 13 h → local', np.where(sol, U['local'], np.nan)); tot('visitante de clima frío en Florida, sep-oct 13 h', sol)
    a, b = [x.prev_stad.isin(['DEN00', 'MEX00']) & (x.team != 'DEN') & (x.rest <= 8) for x in (H, A)]; ats('semana después de la altura', a, b)
    seccion('P. Lluvia por horas'); ll = g.aire
    tot('lluvia ≥ 3 mm', ll & (g.ll_tot >= 3)); tot('lluvia ≥ 1,5 mm en una hora', ll & (g.ll_max >= 1.5)); tot('lluvia ≥ 3 mm con viento < 10', ll & (g.ll_tot >= 3) & (g.viento < 10)); tot('lluvia ≥ 3 mm sobre hierba', ll & gr & (g.ll_tot >= 3))
    seccion('Q. Viento ≥ 10 combinado (¿mejor que el resto de la regla?)'); v = ll & (g.viento >= 10); ps = (H.pase16 + A.pase16) / 2; med = ps.groupby(g.season).transform('mean')
    for t, x in (('viento ≥ 10 (regla vigente, referencia)', v), ('viento ≥ 10 y pateadores por debajo de lo esperado', v & (kk < 0)), ('viento ≥ 10 y equipos de carrera', v & (ps < med - .015)), ('viento ≥ 10 y línea ofensiva con ≥ 2 bajas', v & ((H.b_OL >= 2) | (A.b_OL >= 2)))): tot(t, x)
    N = len(RES); P = [r for r in RES if r[5]]; ev = sum(r[2][0] >= 30 and r[3][0] >= 30 for r in RES)
    print(f'\n=== {N} variantes ({ev} evaluables) · pasan ENTRENO+ELEGIR {len(P)} (azar ~{ev * .1587 ** 2:.1f}) ===')
    for r in P: c = r[4]; print(f'   {"APRUEBA" if c[2] > 0 and c[3] >= 2.4 and c[0] >= 100 else "no     "} [{r[0]}] {r[1]}: CIEGO {tx(c)}')
