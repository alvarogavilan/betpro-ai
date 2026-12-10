"""Comité de sobrerreacción del mercado y sesgo del público (10/12/2026).
Literatura: Levitt (2004), Paul & Weinbach, Woodland, Borghesi, Moskowitz «Asset Pricing and Sports Betting».
Familias (cada una con varias variantes; se elige la variante con mejor z en ELEGIR entre las que pasan ENTRENO y ELEGIR):
  1 resaca de paliza / partido extremo (hándicap o dinero y totales tras partido de muchos o pocos puntos)
  2 rachas (ATS, victorias/derrotas, más/menos) a favor o en contra
  3 Moskowitz: movimiento apertura→cierre, seguir o ir en contra (NBA, NHL, NFL; NCAAB/MLB ya hechos en opensource_8dic)
  4 equipos populares (gran mercado) como favoritos, no favoritos, ir en contra, a favor, más/menos
  5 tras prórroga: total y hándicap del partido siguiente
  6 extremos: totales más altos/bajos (respecto a la media reciente de la liga), grandes no favoritos, grandes favoritos
  7 fase de temporada: primeras jornadas, final de liga regular, tras el All-Star (NBA), eliminatorias
Método: orden cronológico; ENTRENO 50 % de partidos → ELEGIR 25 % (z>1 en ambos) → CIEGO 25 % (ROI>0, z>1,65, n≥80).
Umbrales de percentil calculados SOLO con ENTRENO. Cuota real si se conoce (NHL/MLB dinero y totales, NFL nflverse), si no −110.
Uso: python3 -I comite_sobrerreaccion.py <dir con nba.pkl nhl.pkl mlb.pkl ncaab.pkl nflv.pkl nfl.pkl> <salida.json>"""
import sys, os, math, json
from collections import defaultdict
import numpy as np, pandas as pd

DIR, OUT = sys.argv[1:3]
LOG = []
def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)


def pago(q, gana, empate=None):
    """q americana (NaN → −110). gana/empate booleanos (arrays)."""
    q = np.where(np.isnan(q), -110., q)
    w = np.where(q < 0, 100. / -q, q / 100.)
    r = np.where(gana, w, -1.)
    if empate is not None: r = np.where(empate, 0., r)
    return r


def zr(x):
    x = np.asarray(x, float); x = x[~np.isnan(x)]; n = len(x)
    if n < 30: return n, float('nan'), 0.
    sd = x.std(ddof=1)
    return n, 100 * x.mean(), (x.mean() / sd * math.sqrt(n)) if sd > 0 else 0.


POP = {  # equipos populares / gran mercado (núcleo, ampliado)
    'nba': (['LALakers', 'Boston', 'GoldenState', 'NewYork'], ['LALakers', 'Boston', 'GoldenState', 'NewYork', 'Chicago', 'Miami', 'Philadelphia', 'Brooklyn']),
    'nhl': (['Toronto', 'Montreal'], ['Toronto', 'Montreal', 'NYRangers', 'Chicago', 'Boston', 'Pittsburgh', 'Detroit', 'Philadelphia']),
    'mlb': (['NYY', 'LOS', 'BOS'], ['NYY', 'LOS', 'BOS', 'CUB', 'STL', 'SFO', 'NYM']),
    'nflv': (['DAL'], ['DAL', 'GB', 'PIT', 'NE', 'KC']),
    'ncaab': (['Duke', 'Kentucky', 'NorthCarolina', 'Kansas'], ['Duke', 'Kentucky', 'NorthCarolina', 'Kansas', 'UCLA', 'Michigan', 'MichiganState', 'Indiana', 'Syracuse', 'Louisville']),
}


def preparar(G, dep):
    G = G.sort_values('fecha').reset_index(drop=True).copy()
    spread = 'sp_c' in G and G.sp_c.notna().mean() > 0.5
    G['spread'] = spread
    tot = G.pl + G.pv
    # --- pagos por lado ---
    if spread:
        m = G.pl - G.pv + G.sp_c   # >0 cubre el local
        G['p_L'] = pago(G.get('q_hl', pd.Series(np.nan, index=G.index)).values.astype(float), m.values > 0, m.values == 0)
        G['p_V'] = pago(G.get('q_hv', pd.Series(np.nan, index=G.index)).values.astype(float), m.values < 0, m.values == 0)
        G.loc[G.sp_c.isna(), ['p_L', 'p_V']] = np.nan
    else:   # NHL/MLB: dinero de cierre (precio real)
        G['p_L'] = pago(G.ml_l.values.astype(float), (G.pl > G.pv).values)
        G['p_V'] = pago(G.ml_v.values.astype(float), (G.pv > G.pl).values)
        G.loc[G.ml_l.isna() | G.ml_v.isna(), ['p_L', 'p_V']] = np.nan
    qo = G.q_o.values.astype(float) if 'q_o' in G else np.full(len(G), np.nan)
    qu = G.q_u.values.astype(float) if 'q_u' in G else np.full(len(G), np.nan)
    G['p_O'] = pago(qo, (tot > G.to_c).values, (tot == G.to_c).values)
    G['p_U'] = pago(qu, (tot < G.to_c).values, (tot == G.to_c).values)
    G.loc[G.to_c.isna(), ['p_O', 'p_U']] = np.nan
    # probabilidad implícita del local (dinero de cierre) si hay
    if 'ml_l' in G:
        il = np.where(G.ml_l < 0, -G.ml_l / (-G.ml_l + 100), 100 / (G.ml_l + 100)); iv = np.where(G.ml_v < 0, -G.ml_v / (-G.ml_v + 100), 100 / (G.ml_v + 100))
        G['pr_L'] = il / (il + iv)
        if 'mlo_l' in G:
            ol = np.where(G.mlo_l < 0, -G.mlo_l / (-G.mlo_l + 100), 100 / (G.mlo_l + 100)); ov = np.where(G.mlo_v < 0, -G.mlo_v / (-G.mlo_v + 100), 100 / (G.mlo_v + 100))
            ok = ((ol + ov) > 0.98) & ((ol + ov) < 1.12) & ((il + iv) > 0.98) & ((il + iv) < 1.12)
            G['pro_L'] = np.where(ok, ol / (ol + ov), np.nan)
    # línea del equipo para «favorito»: hándicap si hay, si no prob. implícita
    G['fav_L'] = (G.sp_c < 0) if spread else (G.pr_L > 0.5)
    # --- fase: eliminatorias = desde la primera fecha a partir de la cual juegan ≤20 equipos distintos ---
    if 'post' not in G:
        G['post'] = False
        for s, g in G.groupby('ses'):
            if dep == 'ncaab': G.loc[g.index, 'post'] = g.fecha.dt.month.isin([3, 4]) & (g.fecha.dt.day >= 15) | (g.fecha.dt.month == 4); continue
            fs = sorted(g.fecha.unique()); eq = set(); corte = None
            for f in reversed(fs):
                gg = g[g.fecha == f]; eq |= set(gg['loc']) | set(gg.vis)
                if len(eq) > 20: break
                corte = f
            if corte is not None and len(fs) > 60: G.loc[g.index[g.fecha >= corte], 'post'] = True
    # media reciente de totales de la liga (últimos 300 partidos, solo pasado)
    G['tot_med'] = G.to_c.shift(1).rolling(300, min_periods=100).mean()
    # --- historial por equipo (temporada a temporada) ---
    fe = defaultdict(list)   # (ses, equipo) → lista de dicts de partidos previos
    cols = defaultdict(list)
    for r in G.itertuples():
        for lado, t, o in (('L', r.loc, r.vis), ('V', r.vis, r.loc)):
            H = fe[(r.ses, t)]
            last = H[-1] if H else None
            cols[f'{lado}_gp'].append(len(H))
            cols[f'{lado}_desc'].append((r.fecha - last['f']).days if last else np.nan)
            for k in ('mar', 'ats', 'tot', 'totl', 'ot'):
                cols[f'{lado}_u{k}'].append(last[k] if last else np.nan)
        # registrar este partido
        tot = r.pl + r.pv
        for lado, t, pf, pa, sp in (('L', r.loc, r.pl, r.pv, r.sp_c if r.spread else np.nan), ('V', r.vis, r.pv, r.pl, -r.sp_c if r.spread else np.nan)):
            ats = pf - pa + sp if not np.isnan(sp) else np.nan
            fe[(r.ses, t)].append(dict(f=r.fecha, mar=pf - pa, ats=ats, tot=tot, totl=tot - r.to_c if not np.isnan(r.to_c) else np.nan,
                                       ot=float(r.ot)))
    for k, v in cols.items(): G[k] = v
    return G


def racha(H_vals):
    st = 0
    for v in reversed(H_vals):
        if np.isnan(v) or v == 0: break
        if st == 0: st = 1 if v > 0 else -1
        elif (v > 0) == (st > 0): st += 1 if st > 0 else -1
        else: break
    return st


def recalcular_rachas(G):
    """Rachas firmadas por equipo y temporada: +k = k seguidos ganando/cubriendo/«más», −k = k seguidos al revés."""
    fe = defaultdict(list); out = defaultdict(list)
    for r in G.itertuples():
        for lado, t in (('L', r.loc), ('V', r.vis)):
            H = fe[(r.ses, t)]
            for k in ('win', 'cov', 'ov'): out[f'{lado}_r{k}'].append(racha([x[k] for x in H]))
        tot = r.pl + r.pv
        for t, pf, pa, sp in ((r.loc, r.pl, r.pv, r.sp_c if r.spread else np.nan), (r.vis, r.pv, r.pl, -r.sp_c if r.spread else np.nan)):
            ats = pf - pa + sp if not np.isnan(sp) else np.nan
            fe[(r.ses, t)].append(dict(win=float(np.sign(pf - pa)), cov=float(np.sign(ats)) if not np.isnan(ats) else np.nan,
                                       ov=float(np.sign(tot - r.to_c)) if not np.isnan(r.to_c) else np.nan))
    for k, v in out.items(): G[k] = v
    return G


# ---------------- motor de familias ----------------
RES = {}; NVAR = 0


def apuestas(G, mL, mV, lado_eq):
    """Apuesta de equipo: si mL (condición sobre el local) → apostar al local (lado_eq='a favor') o al visitante ('en contra').
    Partidos con condición en ambos equipos se descartan (apuestas opuestas)."""
    mL = np.asarray(mL, bool); mV = np.asarray(mV, bool); both = mL & mV
    mL, mV = mL & ~both, mV & ~both
    if lado_eq == 'favor': return np.where(mL, G.p_L, np.where(mV, G.p_V, np.nan))
    return np.where(mL, G.p_V, np.where(mV, G.p_L, np.nan))


def familia(dep, G, nombre, variantes, T):
    """variantes: lista de (etiqueta, array de pagos con NaN donde no se apuesta)."""
    global NVAR
    fil = []
    for et, pay in variantes:
        NVAR += 1; pay = np.asarray(pay, float)
        fil.append((et, *[zr(pay[t]) for t in T]))
    ok = [f for f in fil if f[1][2] > 1 and f[2][2] > 1 and f[1][0] >= 30 and f[2][0] >= 30]
    clave = f'{dep} · {nombre}'
    if ok:
        et, tr, el, ci = max(ok, key=lambda f: f[2][2])
        apr = ci[1] > 0 and ci[2] > 1.65 and ci[0] >= 80
        sos = apr and ci[1] > 30
        P(('✅ APRUEBA ' if apr else '✗ pasa T+C, falla ciego ') + ('⚠ SOSPECHOSA ' if sos else '') +
          f'{clave} «{et}»: entreno {tr[1]:+.1f}% (n {tr[0]}, z {tr[2]:+.2f}) · elegir {el[1]:+.1f}% (n {el[0]}, z {el[2]:+.2f}) · CIEGO {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f})')
        RES[clave] = dict(pasa=True, aprueba=apr, sospechosa=sos, variante=et, entreno=tr, elegir=el, ciego=ci, nvar=len(variantes))
    else:
        best = max(fil, key=lambda f: (f[1][2] if not np.isnan(f[1][1]) else -9) + (f[2][2] if not np.isnan(f[2][1]) else -9))
        et, tr, el, ci = best
        RES[clave] = dict(pasa=False, aprueba=False, variante=et, entreno=tr, elegir=el, ciego=ci, nvar=len(variantes))
        P(f'   no pasa {clave} (mejor «{et}»: entreno {tr[1]:+.1f}% z{tr[2]:+.2f} · elegir {el[1]:+.1f}% z{el[2]:+.2f} · ciego {ci[1]:+.1f}% n{ci[0]})')


def comite(dep, G):
    n = len(G); orden = np.arange(n)
    T = [orden < n * 0.5, (orden >= n * 0.5) & (orden < n * 0.75), orden >= n * 0.75]
    tr = T[0]
    P(f'\n===== {dep.upper()}: {n} partidos {G.fecha.min().date()}..{G.fecha.max().date()} · '
      f'ENTRENO hasta {G.fecha[tr].max().date()} · CIEGO desde {G.fecha[T[2]].min().date()} · '
      f'{"hándicap −110" if G.spread.iloc[0] else "dinero (cuota real)"}; totales {"cuota real" if "q_o" in G else "−110"}')
    P(f'  control: local cubre/gana {np.nanmean(G.p_L > 0):.3f} · más {np.nanmean(G.p_O > 0):.3f} · ROI local {np.nanmean(G.p_L)*100:+.1f}% visit {np.nanmean(G.p_V)*100:+.1f}% más {np.nanmean(G.p_O)*100:+.1f}% menos {np.nanmean(G.p_U)*100:+.1f}%')
    reg = ~G.post.values
    L, V = 'L', 'V'
    def c(lado, k): return G[f'{lado}_{k}'].values
    def q(col, p):  # percentil de ENTRENO (ambos lados)
        v = np.concatenate([G[f'L_{col}'].values[tr], G[f'V_{col}'].values[tr]]); return np.nanquantile(v, p)
    # ===== 1. Resaca de paliza =====
    ths_hi = {p: q('umar', p) for p in (0.90, 0.95, 0.975)}; ths_lo = {p: q('umar', 1 - p) for p in (0.90, 0.95, 0.975)}
    ata_hi = {p: q('uats', p) for p in (0.90, 0.95, 0.975)}; ata_lo = {p: q('uats', 1 - p) for p in (0.90, 0.95, 0.975)}
    for nombre, cond, sent in (('paliza a favor → en contra', 'hi', 'contra'), ('paliza a favor → a favor', 'hi', 'favor'),
                               ('paliza en contra → a favor (rebote)', 'lo', 'favor'), ('paliza en contra → en contra', 'lo', 'contra')):
        vs = []
        for p in (0.90, 0.95, 0.975):
            th = ths_hi[p] if cond == 'hi' else ths_lo[p]
            mL = c(L, 'umar') >= th if cond == 'hi' else c(L, 'umar') <= th
            mV = c(V, 'umar') >= th if cond == 'hi' else c(V, 'umar') <= th
            vs.append((f'margen top {100*(1-p):.1f}% ({th:+.0f})', apuestas(G, mL, mV, sent)))
            if G.spread.iloc[0]:
                th2 = ata_hi[p] if cond == 'hi' else ata_lo[p]
                mL = c(L, 'uats') >= th2 if cond == 'hi' else c(L, 'uats') <= th2
                mV = c(V, 'uats') >= th2 if cond == 'hi' else c(V, 'uats') <= th2
                vs.append((f'vs hándicap top {100*(1-p):.1f}% ({th2:+.1f})', apuestas(G, mL, mV, sent)))
        familia(dep, G, nombre, vs, T)
    # totales tras partido de muchos / pocos puntos
    for nombre, cond, lado in (('tras partido de muchos puntos → menos', 'hi', 'p_U'), ('tras partido de muchos puntos → más', 'hi', 'p_O'),
                               ('tras partido de pocos puntos → más', 'lo', 'p_O'), ('tras partido de pocos puntos → menos', 'lo', 'p_U')):
        vs = []
        for col in ('utot', 'utotl'):
            for p in (0.90, 0.95, 0.975):
                th = q(col, p if cond == 'hi' else 1 - p)
                a = c(L, col) >= th if cond == 'hi' else c(L, col) <= th; b = c(V, col) >= th if cond == 'hi' else c(V, col) <= th
                et = 'puntos' if col == 'utot' else 'puntos−línea'
                vs.append((f'{et} top {100*(1-p):.1f}% algún equipo', np.where(a | b, G[lado], np.nan)))
                vs.append((f'{et} top {100*(1-p):.1f}% ambos', np.where(a & b, G[lado], np.nan)))
        familia(dep, G, nombre, vs, T)
    # ===== 2. Rachas =====
    ks = (3, 4, 5, 6, 7) if dep in ('nflv', 'nfl') else (4, 5, 6, 7, 8)
    for nombre, col, signo, sent in (('racha ATS/ganadora ≥k → en contra', 'rcov', 1, 'contra'), ('racha ATS/ganadora ≥k → a favor', 'rcov', 1, 'favor'),
                                      ('racha sin cubrir ≥k → a favor', 'rcov', -1, 'favor'), ('racha sin cubrir ≥k → en contra', 'rcov', -1, 'contra'),
                                      ('racha de victorias ≥k → en contra', 'rwin', 1, 'contra'), ('racha de victorias ≥k → a favor', 'rwin', 1, 'favor'),
                                      ('racha de derrotas ≥k → a favor', 'rwin', -1, 'favor'), ('racha de derrotas ≥k → en contra', 'rwin', -1, 'contra')):
        if col == 'rcov' and not G.spread.iloc[0]: continue
        vs = [(f'k={k}', apuestas(G, c(L, col) * signo >= k, c(V, col) * signo >= k, sent)) for k in ks]
        familia(dep, G, nombre, vs, T)
    for nombre, signo, lado in (('racha de «más» ≥k → menos', 1, 'p_U'), ('racha de «más» ≥k → más', 1, 'p_O'),
                                ('racha de «menos» ≥k → más', -1, 'p_O'), ('racha de «menos» ≥k → menos', -1, 'p_U')):
        vs = []
        for k in (3, 4, 5, 6):
            a = c(L, 'rov') * signo >= k; b = c(V, 'rov') * signo >= k
            vs.append((f'k={k} algún equipo', np.where(a | b, G[lado], np.nan))); vs.append((f'k={k} ambos', np.where(a & b, G[lado], np.nan)))
        familia(dep, G, nombre, vs, T)
    # ===== 3. Moskowitz: movimiento apertura → cierre =====
    if dep in ('nba', 'nhl', 'nfl'):
        if G.spread.iloc[0] and 'sp_o' in G:
            d = (G.sp_c - G.sp_o).values   # <0: la línea se movió hacia el local
            for nombre, sent in (('hándicap: seguir el movimiento', 'favor'), ('hándicap: contra el movimiento', 'contra')):
                vs = [(f'|Δ|≥{u}', apuestas(G, d <= -u, d >= u, sent)) for u in (0.5, 1, 1.5, 2, 3)]
                familia(dep, G, nombre, vs, T)
        if 'pro_L' in G:
            d = (G.pr_L - G.pro_L).values
            for nombre, sent in (('dinero: seguir el movimiento', 'favor'), ('dinero: contra el movimiento', 'contra')):
                vs = [(f'|Δp|≥{u}', apuestas(G, d >= u, d <= -u, sent)) for u in (0.02, 0.03, 0.04, 0.06, 0.08)]
                familia(dep, G, nombre, vs, T)
        if 'to_o' in G:
            d = (G.to_c - G.to_o).values
            us = (0.5, 1) if dep == 'nhl' else (0.5, 1, 2, 3, 4, 5)
            familia(dep, G, 'total: seguir el movimiento', [(f'|Δ|≥{u}', np.where(d >= u, G.p_O, np.where(d <= -u, G.p_U, np.nan))) for u in us], T)
            familia(dep, G, 'total: contra el movimiento', [(f'|Δ|≥{u}', np.where(d >= u, G.p_U, np.where(d <= -u, G.p_O, np.nan))) for u in us], T)
    # ===== 4. Equipos populares =====
    if dep in POP:
        for nucleo, lista in (('núcleo', POP[dep][0]), ('ampliado', POP[dep][1])):
            pl_ = G['loc'].isin(lista).values; pv_ = G.vis.isin(lista).values
            G[f'_popL_{nucleo}'] = pl_; G[f'_popV_{nucleo}'] = pv_
        P(f'  equipos populares encontrados: {sorted(set(POP[dep][1]) & (set(G["loc"]) | set(G.vis)))}')
        fl = G.fav_L.values.astype(bool)
        for nombre, sent, cf in (('popular favorito → en contra', 'contra', 'fav'), ('popular favorito → a favor', 'favor', 'fav'),
                                 ('popular no favorito → a favor', 'favor', 'dog'), ('popular no favorito → en contra', 'contra', 'dog'),
                                 ('popular (todos) → en contra', 'contra', 'all')):
            vs = []
            for nucleo in ('núcleo', 'ampliado'):
                a = G[f'_popL_{nucleo}'].values; b = G[f'_popV_{nucleo}'].values
                if cf == 'fav': a, b = a & fl, b & ~fl
                elif cf == 'dog': a, b = a & ~fl, b & fl
                vs.append((f'{nucleo}', apuestas(G, a, b, sent)))
                vs.append((f'{nucleo} en casa', apuestas(G, a, np.zeros(len(G), bool), sent)))
                vs.append((f'{nucleo} fuera', apuestas(G, np.zeros(len(G), bool), b, sent)))
                if G.spread.iloc[0] and cf == 'fav':
                    big = np.abs(G.sp_c.values) >= (7 if dep in ('nba', 'nflv') else 10)
                    vs.append((f'{nucleo} favorito grande', apuestas(G, a & big, b & big, sent)))
            familia(dep, G, nombre, vs, T)
        for nombre, lado in (('partido de popular → más', 'p_O'), ('partido de popular → menos', 'p_U')):
            vs = [(nu, np.where(G[f'_popL_{nu}'].values | G[f'_popV_{nu}'].values, G[lado], np.nan)) for nu in ('núcleo', 'ampliado')]
            familia(dep, G, nombre, vs, T)
    # ===== 5. Tras prórroga =====
    oL = c(L, 'uot') == 1; oV = c(V, 'uot') == 1
    dL = c(L, 'desc'); dV = c(V, 'desc')
    for nombre, lado in (('tras prórroga → menos', 'p_U'), ('tras prórroga → más', 'p_O')):
        vs = [('algún equipo', np.where(oL | oV, G[lado], np.nan)), ('ambos', np.where(oL & oV, G[lado], np.nan)),
              ('prórroga y jugó ayer', np.where((oL & (dL <= 1)) | (oV & (dV <= 1)), G[lado], np.nan))]
        familia(dep, G, nombre, vs, T)
    for nombre, sent in (('tras prórroga → en contra del equipo', 'contra'), ('tras prórroga → a favor del equipo', 'favor')):
        vs = [('todos', apuestas(G, oL, oV, sent)), ('jugó ayer', apuestas(G, oL & (dL <= 1), oV & (dV <= 1), sent))]
        familia(dep, G, nombre, vs, T)
    # ===== 6. Extremos =====
    rel = (G.to_c - G.tot_med).values
    for nombre, lado, hi in (('total más alto → menos', 'p_U', True), ('total más alto → más', 'p_O', True),
                             ('total más bajo → más', 'p_O', False), ('total más bajo → menos', 'p_U', False)):
        vs = []
        for p in (0.95, 0.975, 0.99):
            th = np.nanquantile(rel[tr], p if hi else 1 - p)
            m = rel >= th if hi else rel <= th
            vs.append((f'vs media liga top {100*(1-p):.1f}% ({th:+.1f})', np.where(m, G[lado], np.nan)))
        familia(dep, G, nombre, vs, T)
    if G.spread.iloc[0]:
        us = {'nba': (10, 12, 13.5, 15), 'nflv': (9.5, 10.5, 13, 14), 'nfl': (9.5, 10.5, 13, 14), 'ncaab': (15, 20, 25, 30)}[dep]
        sp = G.sp_c.values
        familia(dep, G, 'gran no favorito → no favorito', [(f'+{u}', apuestas(G, sp >= u, sp <= -u, 'favor')) for u in us], T)
        familia(dep, G, 'gran no favorito → favorito', [(f'+{u}', apuestas(G, sp >= u, sp <= -u, 'contra')) for u in us], T)
    else:
        pr = G.pr_L.values
        for nombre, sent in (('gran favorito → favorito', 'favor'), ('gran favorito → no favorito', 'contra')):
            vs = [(f'p≥{u}', apuestas(G, pr >= u, pr <= 1 - u, sent)) for u in (0.62, 0.65, 0.68, 0.70, 0.72)]
            familia(dep, G, nombre, vs, T)
    # ===== 7. Fase de temporada =====
    gpm = np.minimum(c(L, 'gp'), c(V, 'gp'))
    sp_or_fav = G.fav_L.values.astype(bool)
    ini = {k: (gpm < k) & reg for k in ((1, 2, 3) if dep in ('nflv', 'nfl') else (3, 5, 10))}
    for nombre, f in (('inicio de temporada → menos', lambda m: np.where(m, G.p_U, np.nan)), ('inicio de temporada → más', lambda m: np.where(m, G.p_O, np.nan)),
                      ('inicio de temporada → local', lambda m: np.where(m, G.p_L, np.nan)), ('inicio de temporada → visitante', lambda m: np.where(m, G.p_V, np.nan)),
                      ('inicio de temporada → favorito', lambda m: apuestas(G, m & sp_or_fav, m & ~sp_or_fav, 'favor')),
                      ('inicio de temporada → no favorito', lambda m: apuestas(G, m & sp_or_fav, m & ~sp_or_fav, 'contra'))):
        familia(dep, G, nombre, [(f'<{k} partidos', f(m)) for k, m in ini.items()], T)
    # final de la liga regular: último 10 % / 15 % / 20 % de los días de cada temporada regular
    fin = {}
    if dep in ('nflv', 'nfl'):
        sem = G.semana.values if 'semana' in G else None
        if sem is not None: fin = {f'semana ≥{w}': (sem >= w) & reg for w in (15, 16, 17)}
    else:
        frac = np.full(len(G), np.nan)
        for s, g in G[reg].groupby('ses'):
            f0, f1 = g.fecha.min(), g.fecha.max(); frac[g.index] = (g.fecha - f0).dt.days / max((f1 - f0).days, 1)
        fin = {f'último {round(100*(1-u))}%': (frac >= u) & reg for u in (0.80, 0.85, 0.90)}
    if fin:
        for nombre, f in (('final de liga regular → menos', lambda m: np.where(m, G.p_U, np.nan)), ('final de liga regular → más', lambda m: np.where(m, G.p_O, np.nan)),
                          ('final de liga regular → favorito', lambda m: apuestas(G, m & sp_or_fav, m & ~sp_or_fav, 'favor')),
                          ('final de liga regular → no favorito', lambda m: apuestas(G, m & sp_or_fav, m & ~sp_or_fav, 'contra')),
                          ('final de liga regular → local', lambda m: np.where(m, G.p_L, np.nan)), ('final de liga regular → visitante', lambda m: np.where(m, G.p_V, np.nan))):
            familia(dep, G, nombre, [(k, f(m)) for k, m in fin.items()], T)
    if dep == 'nba':
        mo, dy = G.fecha.dt.month.values, G.fecha.dt.day.values
        post_as = {'desde 20-feb': reg & (((mo == 2) & (dy >= 20)) | np.isin(mo, [3, 4, 5, 6, 7, 8])),
                   'desde 1-mar': reg & np.isin(mo, [3, 4, 5, 6, 7, 8]),
                   '20-feb a 15-mar': reg & (((mo == 2) & (dy >= 20)) | ((mo == 3) & (dy <= 15)))}
        for nombre, lado in (('tras el All-Star → más', 'p_O'), ('tras el All-Star → menos', 'p_U'), ('tras el All-Star → favorito', 'fav'), ('tras el All-Star → no favorito', 'dog')):
            vs = []
            for k, m in post_as.items():
                if lado in ('fav', 'dog'): vs.append((k, apuestas(G, m & sp_or_fav, m & ~sp_or_fav, 'favor' if lado == 'fav' else 'contra')))
                else: vs.append((k, np.where(m, G[lado], np.nan)))
            familia(dep, G, nombre, vs, T)
    po = G.post.values
    if po.sum() > 200:
        for nombre, f in (('eliminatorias → menos', lambda m: np.where(m, G.p_U, np.nan)), ('eliminatorias → más', lambda m: np.where(m, G.p_O, np.nan)),
                          ('eliminatorias → favorito', lambda m: apuestas(G, m & sp_or_fav, m & ~sp_or_fav, 'favor')),
                          ('eliminatorias → no favorito', lambda m: apuestas(G, m & sp_or_fav, m & ~sp_or_fav, 'contra'))):
            familia(dep, G, nombre, [('todas', f(po))], T)
        # zig-zag: en eliminatorias, a favor del equipo que perdió el partido anterior
        lL, lV = (c(L, 'umar') < 0) & po, (c(V, 'umar') < 0) & po
        familia(dep, G, 'eliminatorias: zig-zag (a favor del que perdió)', [('todos', apuestas(G, lL, lV, 'favor')),
                ('perdió por mucho', apuestas(G, lL & (c(L, 'umar') <= np.nanquantile(c(L, 'umar')[tr], 0.25)), lV & (c(V, 'umar') <= np.nanquantile(c(V, 'umar')[tr], 0.25)), 'favor'))], T)


def main():
    datos = {}
    for dep in ('nba', 'nhl', 'nflv', 'nfl', 'mlb', 'ncaab'):
        f = os.path.join(DIR, f'{dep}.pkl')
        if os.path.exists(f): datos[dep] = pd.read_pickle(f)
    for dep, G in datos.items():
        if dep == 'nfl':   # SBR NFL solo para el movimiento apertura→cierre (nflverse no trae apertura)
            G = preparar(G, dep); G = recalcular_rachas(G)
            n = len(G); o = np.arange(n); T = [o < n * .5, (o >= n * .5) & (o < n * .75), o >= n * .75]
            P(f'\n===== NFL (SBR, solo movimiento): {n} partidos {G.fecha.min().date()}..{G.fecha.max().date()}')
            d = (G.sp_c - G.sp_o).values
            for nombre, sent in (('hándicap: seguir el movimiento', 'favor'), ('hándicap: contra el movimiento', 'contra')):
                familia(dep, G, nombre, [(f'|Δ|≥{u}', apuestas(G, d <= -u, d >= u, sent)) for u in (0.5, 1, 1.5, 2, 3)], T)
            d = (G.to_c - G.to_o).values
            familia(dep, G, 'total: seguir el movimiento', [(f'|Δ|≥{u}', np.where(d >= u, G.p_O, np.where(d <= -u, G.p_U, np.nan))) for u in (0.5, 1, 1.5, 2, 3)], T)
            familia(dep, G, 'total: contra el movimiento', [(f'|Δ|≥{u}', np.where(d >= u, G.p_U, np.where(d <= -u, G.p_O, np.nan))) for u in (0.5, 1, 1.5, 2, 3)], T)
            continue
        G = preparar(G, dep); G = recalcular_rachas(G)
        comite(dep, G)
    pas = [k for k, v in RES.items() if v['pasa']]; apr = [k for k, v in RES.items() if v['aprueba']]
    P(f'\nRESUMEN: {len(RES)} familias, {NVAR} variantes; pasan ENTRENO+ELEGIR {len(pas)} '
      f'(por azar ~{len(RES) * 0.16 ** 2:.1f} si fueran independientes); aprueban {len(apr)} (por azar ~{0.05 * len(pas):.1f} = 5 % de las que pasan)')
    top = sorted([(k, v) for k, v in RES.items() if v['pasa']], key=lambda kv: -kv[1]['ciego'][2])
    for k, v in top[:12]:
        P(f'  {k} «{v["variante"]}»: ciego {v["ciego"][1]:+.1f}% n {v["ciego"][0]} z {v["ciego"][2]:+.2f}' + (' APRUEBA' if v['aprueba'] else ''))
    P('Top 8 por z ciego entre TODAS las familias (variante elegida con ENTRENO+ELEGIR, sin mirar el ciego; informativo):')
    todo = sorted([(k, v) for k, v in RES.items() if v['ciego'][0] >= 80], key=lambda kv: -kv[1]['ciego'][2])
    for k, v in todo[:8]:
        P(f'  {k} «{v["variante"]}»: ciego {v["ciego"][1]:+.1f}% n {v["ciego"][0]} z {v["ciego"][2]:+.2f}' + (' (pasó T+C)' if v['pasa'] else ' (no pasó T+C)'))
    json.dump(dict(familias=RES, variantes=NVAR, pasan=pas, aprueban=apr, log=LOG), open(OUT, 'w'), ensure_ascii=False, indent=1, default=float)


if __name__ == '__main__':
    main()
