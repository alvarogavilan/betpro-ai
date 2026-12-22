"""Estado del partido en directo desde el jugada a jugada de ESPN (hora real de cada jugada) y señales pre-registradas de la familia D."""
import numpy as np, pandas as pd


def carga(S, ids=None):
    G = pd.read_parquet(S + '/g.parquet'); G = G[G.tipo.isin([2, 3, 5]) & (G.npbp > 100)].drop_duplicates('id').set_index('id')
    b = pd.read_parquet(S + '/base/base.parquet'); b['id'] = b.id.astype(int); G = G.join(b.drop_duplicates('id').set_index('id')[['sp_c', 'to_c', 'sp_o', 'to_o']])
    if ids is not None: G = G[G.index.isin(ids)]
    P = pd.read_parquet(S + '/p.parquet'); P = P[P.id.isin(G.index)].sort_values(['id', 'k'])
    P['t'] = P.w.astype('datetime64[ns, UTC]').astype('int64') // 10**9; P['t'] = P.groupby('id').t.cummax()
    for c in ('sh', 'sa'): P[c] = P[c].astype(float).groupby(P.id).cummax()
    P['clk'] = P.clk.fillna(0); P['s'] = np.where(P.per <= 4, (4 - P.per) * 720 + P.clk, P.clk)
    J = pd.read_parquet(S + '/j.parquet').merge(G[['fecha', 'ses']], left_on='id', right_index=True).sort_values('fecha')
    J['mpts'] = J.groupby(['j', 'ses']).pts.transform(lambda x: x.shift(1).expanding(5).mean())   # media ANTES de este partido
    est = J[J.tit & (J.mpts >= 20)].sort_values('mpts').groupby(['id', 'eq']).tail(1)
    E = {i: dict(zip(d['eq'], d['j'])) for i, d in est.groupby('id')}
    return G, {i: d for i, d in P.groupby('id')}, E


def senales(g, d, est):
    """→ dict variante: (t, foco local 1/0). Solo la primera vez en cada partido."""
    t, s, per = d.t.values, d.s.values, d.per.values; m = (d.sh - d.sa).values; R = {}; reg = per <= 4; sp = g.sp_c
    def pon(n, c, foco):
        i = np.flatnonzero(c)
        if len(i): i = i[0]; R[n] = (t[i], int(foco[i] if hasattr(foco, '__len__') else foco), i)
    lid = np.where(m > 0, 1, 0)
    if sp == sp and abs(sp) >= 5:
        f = 1 if sp < 0 else 0; mf = m if f else -m
        for a in (5, 9):
            if abs(sp) < a: continue
            for u in (5, 10, 15): pon(f'L1 favorito previo ≥{a} pierde de ≥{u} (antes del último cuarto)', (per <= 3) & (mf <= -u), f)
            pon(f'L1 favorito previo ≥{a} pierde al descanso', (d.tipo.values == 'End Period') & (per == 2) & (mf < 0), f)
            pon(f'L1 favorito previo ≥{a} pierde de 1-8 a falta de 6 min', (per == 4) & (s <= 360) & (mf < 0) & (mf >= -8), f)
    for u in (15, 20, 25): pon(f'L2 ventaja ≥{u} antes del último cuarto', (per <= 3) & (np.abs(m) >= u), lid)
    for u, x in ((10, 720), (6, 360), (5, 180), (3, 60)): pon(f'L2 ventaja ≥{u} a falta de {x // 60} min', (per == 4) & (s <= x) & (s > x - 60) & (np.abs(m) >= u), lid)
    # parciales sin respuesta
    dh, da = np.diff(d.sh.values, prepend=0), np.diff(d.sa.values, prepend=0); rh = ra = 0; rl = np.zeros(len(t)); rf = np.zeros(len(t))
    for i in range(len(t)):
        if dh[i] > 0: rh += dh[i]; ra = 0
        if da[i] > 0: ra += da[i]; rh = 0
        rl[i] = max(rh, ra); rf[i] = 1 if rh >= ra else 0
    for u in (10, 14): pon(f'L3 parcial de {u}-0', reg & (s > 300) & (rl >= u), rf); pon(f'L3 parcial de {u}-0 y sigue por detrás', reg & (s > 300) & (rl >= u) & (np.where(rf == 1, m, -m) < 0), rf)
    fal = d.tipo.str.contains('Foul', na=False).values & ~d.tipo.str.contains('Turnover|Technical', na=False, regex=True).values
    for eq, j in est.items():
        c = np.cumsum(fal & (d.j1.values == j)); es = 1 if eq == g.hid else 0
        for n, x in (('3 faltas en la 1.ª parte', (c >= 3) & (per <= 2)), ('4 faltas en el 3.er cuarto', (c >= 4) & (per <= 3)), ('5 faltas a más de 6 min del final', (c >= 5) & (per <= 4) & (s >= 360))):
            nn = 'L4 estrella con ' + n; i = np.flatnonzero(x)
            if len(i) and (nn not in R or t[i[0]] < R[nn][0]): R[nn] = (t[i[0]], es, i[0])
    fin = d.tipo.values == 'End Period'; ml_ = m
    for q, n in ((1, '1.er cuarto'), (2, 'descanso'), (3, '3.er cuarto')):
        pon(f'L6 líder al final del {n}', fin & (per == q) & (m != 0), lid)
        pon(f'L6 local al final del {n}', fin & (per == q), 1)
    if sp == sp and per.max() >= 5:
        fv = 1 if sp < 0 else 0
        u = np.flatnonzero((per == 4) & (dh + da > 0)); ult = (1 if dh[u[-1]] > 0 else 0) if len(u) else 1
        i = np.flatnonzero(per == 4)[-1]
        R['L7 prórroga: favorito previo'] = (t[i], fv, i); R['L7 prórroga: local'] = (t[i], 1, i); R['L7 prórroga: el que empató'] = (t[i], ult, i)
    return R
