"""Bloque D: ritmo al descanso a precio real de Kalshi. Uso: python3 -I liga_vivo.py <nba_vivo.pkl> <base.pkl> <dir t2w> <h_wn.pkl> <f_wn.pkl> <dir t2> <h_w.pkl> <f_wt.pkl> <ncaaw.pkl>"""
import sys, os, pickle; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import *
a = sys.argv[1:]; ST = ['fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm', 'ore', 'dre', 'tov', 'pf', 'pts']
def liga(DT, ys, H, FO, ln):
    L = []
    for y in ys:
        z = np.load(f'{DT}/w{y}.npz'); L.append(pd.DataFrame(z['X'][:, 20].sum(1).astype(float), columns=[s + '1' for s in ST]).assign(id=z['ids'].astype(int), p1=z['M'][:, 20].sum(1), nj=z['n']))
    D = pd.concat(L).drop_duplicates('id').merge(ln, on='id'); D = D[(D.nj > 150) & D.to.notna()]; h = pd.read_pickle(H).drop_duplicates('id').set_index('id'); D['fecha'] = pd.to_datetime(D.id.map(h.f).astype(str).str[:10]); D['fin'] = D.id.map(h.ph + h.pa); R = []
    for ev, i, k, ret, t, L_, q, Y, _ in pickle.load(open(FO, 'rb')):
        if k != 20 or ret != 60: continue
        ok = ~np.isnan(q).any(1) & (q[:, 1] - q[:, 0] <= 6) & (q[:, 1] < 99) & (q[:, 0] > 1) & ~np.isnan(L_)
        if not ok.any(): continue
        l, w, y = L_[ok], q[ok], Y[ok]; j = np.argmin(abs(w.mean(1) - 50))
        if abs(w[j].mean() - 50) > 15: continue
        c = lambda p, g: g / (p + .07 * p * (1 - p)) - 1; R.append((i, l[j], y[j], c(w[j, 1] / 100, y[j]), c(1 - w[j, 0] / 100, 1 - y[j])))
    D = D.merge(pd.DataFrame(R, columns=['id', 'L', 'y', 'mas', 'men']).drop_duplicates('id'), on='id'); print('  control liquidación', ((D.fin > D.L) == (D.y == 1)).mean().round(3)); return D
B = pd.read_pickle(a[1]); wn = B['wnba'][['id', 'to']].assign(id=lambda x: x.id.astype(int)); cw = pd.read_pickle(a[8])[['id', 'to']].assign(id=lambda x: x.id.astype(int)).dropna().drop_duplicates('id'); N = pd.read_pickle(a[0]).reset_index(); N = N[N.mas.notna() & N.men.notna()]
def corre(nom, D):
    D = D.sort_values(['fecha', 'id']).reset_index(drop=True); d = D.fecha.rank(method='min', pct=True).values; f = np.where(d <= .5, 1, np.where(d <= .75, 2, 3)); e = f == 1; D['pos'] = D.fga1 - D.ore1 + D.tov1 + .44 * D.fta1; c = np.polyfit(D.to[e], D.pos[e], 1); D['rit'] = D.pos - np.polyval(c, D.to); r3 = D.tpm1[e].sum() / D.tpa1[e].sum(); r2 = (D.fgm1 - D.tpm1)[e].sum() / (D.fga1 - D.tpa1)[e].sum(); D['su'] = 3 * (D.tpm1 - r3 * D.tpa1) + 2 * ((D.fgm1 - D.tpm1) - r2 * (D.fga1 - D.tpa1))
    print(f'\n{nom}: {len(D)} partidos, fases', [int((f == k).sum()) for k in (1, 2, 3)], str(D.fecha.min())[:10], str(D.fecha.max())[:10], '| sin elegir Más', tx(est(D.mas)), 'Menos', tx(est(D.men))); q = lambda x, p: np.quantile(D[x][e], p)
    for n, m, u in (('D1 ritmo 20 % alto → Más', D.rit >= q('rit', .8), D.mas), ('D2 ritmo 20 % bajo → Menos', D.rit <= q('rit', .2), D.men), ('D3 ritmo alto + mala puntería → Más', (D.rit >= q('rit', .5)) & (D.su <= q('su', .5)), D.mas), ('D4 ritmo bajo + buena puntería → Menos', (D.rit <= q('rit', .5)) & (D.su >= q('su', .5)), D.men)):
        x, y = est(u[m & (f == 1)]), est(u[m & (f == 2)]); ok = min(x[0], y[0]) >= 30 and x[1] > 0 and y[1] > 0 and x[2] > 1 and y[2] > 1; RES.append((nom + n, x, y, ok)); print('>>' if ok else '  ', f'{n:42s} ENT {tx(x)} | ELE {tx(y)}' + (f' | CIEGO {tx(est(u[m & (f == 3)]))}' if ok else ''))
corre('NBA', N); corre('WNBA', liga(a[2], (2025, 2026), a[3], a[4], wn)); corre('NCAA femenino', liga(a[5], (2025, 2026, 2027), a[6], a[7], cw)); fin()
