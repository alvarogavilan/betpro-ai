"""Ideas 3 y 4. Uso: mlb.py <mlb_ctx.pkl>"""
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__))]
from comun import *
J = pd.read_pickle(sys.argv[1]).sort_values(['fecha', 't', 'pk']).reset_index(drop=True); d = (J.fecha - pd.Timestamp('2000-01-01')).dt.days.values
L_ = J.v_lon; of = np.where(L_.isna() | (L_ > -65), np.nan, np.where(L_ > -87, -4, np.where(L_ > -100, -5, np.where(L_ > -108, -6, -7))))   # huso de verano por longitud (Phoenix = Pacífico)
U = {}; g, e, h = [np.full(len(J), np.nan) for _ in range(3)]
for i, (u, n, o) in enumerate(zip(J.ump, J.n_ent, of)):
    if u != u: continue
    if u in U: x = U[u]; g[i] = d[i] - x[0]; e[i] = x[1]; h[i] = o - x[2]
    U[u] = (d[i], n, o)
J['g'], J['e'], J['h'] = g, e, h; print(len(J), 'días entre homes', pd.Series(g).value_counts().head(6).to_dict(), 'husos', pd.Series(h).round().value_counts().head(7).to_dict())
lados(3, 'árbitro repite home a ≤ 3 días', J.g.between(1, 3), J, TOT); lados(3, 'árbitro viene de ≥ 11 entradas (≤ 5 días)', (J.e >= 11) & (J.g <= 5), J, TOT)
lados(3, 'árbitro viajado ≥ 2 husos (≤ 5 días)', (J.h.abs() >= 2) & (J.g <= 5), J, TOT); lados(3, 'árbitro viajado al este ≥ 1 huso (≤ 5 días)', (J.h >= 1) & (J.g <= 5), J, TOT)
# días seguidos jugando ANTES de hoy y calendario publicado
C = {}
for i in range(len(J)):
    for q in ('loc_id', 'vis_id'): C.setdefault(J.at[i, q], []).append(i)
rac = {q: np.zeros(len(J)) for q in ('loc_id', 'vis_id')}; lib = {q: np.full(len(J), 99.) for q in rac}; ult = np.zeros(len(J), bool); via = {q: np.zeros(len(J), bool) for q in rac}
for eq, L in C.items():
    r = 0
    for k, i in enumerate(L):
        q = 'loc_id' if J.at[i, 'loc_id'] == eq else 'vis_id'
        if k: x = d[i] - d[L[k - 1]]; r = r + 1 if x == 1 else r if x == 0 else 0
        rac[q][i] = r
        lib[q][i] = r if k and r < 90 else 99           # días desde el último día libre
        if k + 1 < len(L):
            s = L[k + 1]; via[q][i] = J.venue[s] != J.venue[i] and d[s] - d[i] <= 2; 
J['rl_'], J['rv_'] = rac['loc_id'], rac['vis_id']; mn, mx = np.minimum(J.rl_, J.rv_), np.maximum(J.rl_, J.rv_); reg = J.tipo == 'R'
for q in (10, 14): lados(4, f'los dos llevan ≥ {q} días seguidos', reg & (mn >= q), J, TOT)
lados(4, 'los dos libres ayer', reg & (mx == 0) & (J.fecha.dt.month > 4), J, TOT)
lados(4, 'fin de serie de día y los dos viajan', reg & (J.dn == 'day') & via['loc_id'] & via['vis_id'], J, TOT)
a, b = reg & (J.rl_ <= 2) & (J.rv_ >= 10), reg & (J.rv_ <= 2) & (J.rl_ >= 10); J['uD'] = np.where(a, J.uL, np.where(b, J.uV, np.nan)); J['uC'] = np.where(a, J.uV, np.where(b, J.uL, np.nan))
lados(4, 'descansado (≤ 2 días) contra cansado (≥ 10)', a | b, J, [('uD', 'descansado'), ('uC', 'cansado')]); fin('MLB')
