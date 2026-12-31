"""V1-V4: en directo en Kalshi tras una falta que mete al jugador en problemas. Uso: directo_kalshi.py <dir_nba_fondo> <dir_mio> [ciego: lista de variantes ya elegidas en ciego.txt]
Señal = hora real de la falta. Se decide y se compra con la vela vigente a los +90 s (columna y) y +180 s (y2). Comisión 0,07·p·(1−p)."""
import sys, os, pickle, numpy as np, pandas as pd
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H + '/../nba_fondo')
from comun import fase, ganancia, zg
from cotiza import Kalshi, props_kalshi
from estado import carga
S, D = sys.argv[1:3]; INV = {'GS': 'GSW', 'NY': 'NYK', 'SA': 'SAS', 'NO': 'NOP', 'UTAH': 'UTA', 'WSH': 'WAS'}
F = pd.read_parquet(S + '/jf.parquet'); F['id'] = F.id.astype(int); F['j'] = F.j.astype(int)
km = pd.read_parquet(S + '/km.parquet'); km = km[km.id.notna()]; km['id'] = km.id.astype(int); G, P, _ = carga(S, set(km.id))
X = props_kalshi(S, F); X['id'] = X.id.astype(int); X['j'] = X.j.astype(int); X = X[X.c.isin(['pts', 'reb', 'ast']) & X.y.isin([0, 1])]
T = km[km.s.isin(['TOTAL', 'SPREAD']) & km.y.isin([0, 1])].copy(); T['L'] = pd.to_numeric(T.floor_strike, errors='coerce'); T['eq'] = T.ticker.str.rsplit('-', n=1).str[1].str.extract(r'^([A-Z]+)')[0]
T['ah'] = (T['eq'] == T.id.map(G.h).map(lambda x: INV.get(x, x))).astype(int)
F = F[F.id.isin(P) & (F['min'] > 0) & F.e_min.notna()]; Q = {k: d.set_index('j') for k, d in F[['id', 'j', 'eq', 'pos', 'tit', 'e_min', 'e_pts', 'e_reb', 'e_ast', 'e_pf', 'pts', 'min', 'pf', 'n']].groupby('id')}
A = Kalshi(S, np.r_[X.tid.unique(), T.tid.unique()]); XG = {k: d for k, d in X.groupby('id')}; TG = {k: d for k, d in T.groupby('id')}; R = []
def principal(w, t, hor=.05, dm=.2):
    c = [(abs((a + b) / 2 - .5), q) for q in w.itertuples() for b, a in [A.cot(q.tid, t)] if a - b <= hor]
    if not c: return None
    m, q = min(c, key=lambda z: z[0]); return q if m <= dm else None
def precio(q, t): b, a = A.cot(q.tid, t); return a, 1 - b
def pon(v, lado, g, j, q, pa, pb, gana, extra=()):
    R.append((v, lado, g, j, G.fecha[g], pa, pb, gana, G.sp_c[g], q.tid, int(t[i]), float(s[i]), int(per[i]), q.x if 'x' in q._fields else q.L) + tuple(extra))
K = [('2 en 1.er cuarto', 2, lambda per, s: per <= 1), ('3 en 1.ª parte', 3, lambda per, s: per <= 2), ('4 antes de acabar el 3.º', 4, lambda per, s: per <= 3), ('5 a más de 6 min', 5, lambda per, s: (per <= 4) & (s >= 360))]
gp = lambda p: 'C' if p == 'C' else 'F' if p in ('PF', 'SF', 'F') else 'G'
for g, d in P.items():
    if g not in Q or g not in A.ix and False: continue
    t, s, per = d.t.values, d.s.values, d.per.values; ti = d.tipo.astype(str); fal = (ti.str.contains('Foul') & ~ti.str.contains('Turnover|Technical|No Foul')).values; q = Q[g]; vis = set()
    for i in np.flatnonzero(fal):
        j = d.j1.values[i]
        if j not in q.index: continue
        r = q.loc[j]; k = int((fal[:i + 1] & (d.j1.values[:i + 1] == j)).sum())
        for n, kk, c in K:
            if k != kk or not c(per[i], s[i]): continue
            hid = G.hid[g]; loc = int(r.eq == hid)
            for u in (18, 20, 23):
                if r.e_pts >= u and g in TG:
                    for tp in ('TOTAL', 'SPREAD'):
                        w = TG[g][TG[g].s == tp]; m = principal(w, t[i] + 90)
                        if m is None: continue
                        a1, b1 = precio(m, t[i] + 90); a2, b2 = precio(m, t[i] + 180)
                        if tp == 'TOTAL': pon(f'V1 total, estrella ≥{u}, {n}', 'Menos', g, j, m, b1, b2, 1 - m.y); pon(f'V1 total, estrella ≥{u}, {n}', 'Más', g, j, m, a1, a2, m.y)
                        else:
                            es = m.ah == loc; ec, ec2, gc = (b1, b2, 1 - m.y) if es else (a1, a2, m.y); ef, ef2, gf = (a1, a2, m.y) if es else (b1, b2, 1 - m.y)
                            pon(f'V2 hándicap, estrella ≥{u}, {n}', 'contra su equipo', g, j, m, ec, ec2, gc); pon(f'V2 hándicap, estrella ≥{u}, {n}', 'con su equipo', g, j, m, ef, ef2, gf)
            if r.e_min < 24 or g not in XG: continue
            x = XG[g]; cu = pd.Series(d.j1.values[:i + 1][fal[:i + 1]]).value_counts()
            for jo in q.index[(q.e_min >= 24) & (q.index != j)]:
                if cu.get(jo, 0) >= kk - 1: continue
                for c_ in ('pts', 'reb', 'ast'):
                    m = principal(x[(x.j == jo) & (x.c == c_)], t[i] + 90, .08, .25)
                    if m is not None: a1, b1 = precio(m, t[i] + 90); a2, b2 = precio(m, t[i] + 180); pon(f'V0 control {c_}, {n}', 'Menos', g, jo, m, b1, b2, 1 - m.y); pon(f'V0 control {c_}, {n}', 'Más', g, jo, m, a1, a2, m.y)
            for c_ in ('pts', 'reb', 'ast'):
                m = principal(x[(x.j == j) & (x.c == c_)], t[i] + 90, .08, .25)
                if m is not None: a1, b1 = precio(m, t[i] + 90); a2, b2 = precio(m, t[i] + 180); pon(f'V3 {c_}, {n}', 'Menos', g, j, m, b1, b2, 1 - m.y); pon(f'V3 {c_}, {n}', 'Más', g, j, m, a1, a2, m.y)
            z = q[(q.eq == r.eq) & (q.pos.map(gp) == gp(r.pos)) & q.e_min.between(8, 24) & (q.index != j)].sort_values('e_min', ascending=False)
            for js in z.index[:1]:
                for c_ in ('pts', 'reb', 'ast'):
                    m = principal(x[(x.j == js) & (x.c == c_)], t[i] + 90, .08, .3)
                    if m is not None: a1, b1 = precio(m, t[i] + 90); a2, b2 = precio(m, t[i] + 180); pon(f'V4 suplente {c_}, {n}', 'Más', g, js, m, a1, a2, m.y)
R = pd.DataFrame(R, columns='v lado g j fecha p p2 gana sp tid t s per L'.split()); R['et'] = fase(R.fecha, 'mercado')
for a, b in (('p', 'y'), ('p2', 'y2')): R[b] = [ganancia(p, w, 'k') if p == p and .05 <= p <= .95 else np.nan for p, w in zip(R[a], R.gana)]
k = R.v.str[:2].isin(['V0', 'V3', 'V4']); R.loc[k, 'et'] = np.where(R.fecha[k] < '2026-07-01', 0, np.where(R.fecha[k] < '2026-11-15', 1, 2))
R = R.drop_duplicates(['v', 'lado', 'g', 'j']); 
for h in (30, 300, 600): R[f'p{h}'] = [(lambda b, a: a if l in ('Más',) else 1 - b)(*A.cot(k, x + h)) if v[:2] in ('V0', 'V3', 'V4') else np.nan for v, l, k, x in zip(R.v, R.lado, R.tid, R.t)]
R.to_parquet(D + '/directo.parquet'); print('apuestas', len(R), 'partidos', R.g.nunique())
