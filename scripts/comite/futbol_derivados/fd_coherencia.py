"""Familia F: coherencia entre mercados en football-data. Del 1X2 + más/menos 2,5 de cierre de Pinnacle (o de la media) sale un modelo de
goles; se compara con el hándicap asiático de cierre. Y al revés: ¿el AH de Pinnacle dice algo del 1X2 de Bet365?"""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import modelo as M
d = pd.read_parquet(sys.argv[1]); d['Date'] = pd.to_datetime(d['Date']); d = d[d.Date >= '2019-07-01']
num = lambda c: pd.to_numeric(d[c], errors='coerce') if c in d else np.nan
out = []
def fase(x): return np.where(x < pd.Timestamp('2022-07-01'), 'E', np.where(x < pd.Timestamp('2024-07-01'), 'L', 'C'))
def mide(nom, pl, sel, f, det):
    r = [nom, det]
    for k in 'ELC':
        y = pl[sel & (f == k)]; r += [len(y), y.mean() if len(y) else np.nan, y.mean() / (y.std() / len(y) ** .5) if len(y) > 5 else np.nan]
    out.append(r)
def ah(g, h, o):   # beneficio de back a hándicap h con margen g, cuartos incluidos
    r = np.zeros(len(g))
    for hh in (np.floor(h * 2 + 1e-9) / 2, np.ceil(h * 2 - 1e-9) / 2):
        v = g + hh; r += .5 * np.where(v > 0, o - 1, np.where(v == 0, 0, -1))
    return r
def ev_ah(m, h, o):
    e = np.zeros(len(h)); P = {k: (m * (M.D == k)).sum((1, 2)) for k in range(-10, 11)}
    for k, p in P.items(): e += p * ah(np.full(len(h), k), h, o)
    return e
for ref, c in (('PSC', ['PSCH', 'PSCD', 'PSCA', 'PC>2.5', 'PC<2.5']), ('AvgC', ['AvgCH', 'AvgCD', 'AvgCA', 'AvgC>2.5', 'AvgC<2.5'])):
    X = pd.concat([num(q) for q in c + ['FTHG', 'FTAG', 'AHCh', 'B365CAHH', 'B365CAHA', 'PCAHH', 'PCAHA', 'B365CH', 'B365CD', 'B365CA', 'B365C>2.5', 'B365C<2.5', 'MaxCAHH', 'MaxCAHA', 'BFECAHH', 'BFECAHA']], axis=1)
    X['f'] = fase(d.Date); X = X[X[c + ['FTHG', 'FTAG', 'AHCh']].notna().all(axis=1) & (X[c] > 1).all(axis=1)].reset_index(drop=True)
    p = M.sin_margen(X[c[:3]].values); o = M.sin_margen(X[c[3:]].values)
    lh, la, rho, err = M.ajustar(p[:, 0], p[:, 2], o[:, 0], np.full(len(X), 2.5)); ok = err < .003
    m = M.matriz(lh, la, rho); g = (X.FTHG - X.FTAG).values; f = X.f.values
    print(ref, len(X), 'ajuste ok', ok.mean(), 'rho', np.median(rho), pd.Series(f).value_counts().to_dict())
    fl = np.abs(X.AHCh * 4 % 2) == 1; tot = lh + la
    for casa in ('B365C', 'PC', 'MaxC', 'BFEC'):
        for lado, h, cc, gg, mm in (('local', X.AHCh.values, casa + 'AHH', g, m), ('visit', -X.AHCh.values, casa + 'AHA', -g, m.transpose(0, 2, 1))):
            od = X[cc].values; v = ok & np.isfinite(od) & (od > 1)
            od = np.where(v, od, 2); e = ev_ah(mm, h, od); pl = ah(gg, h, od)
            if casa == 'BFEC': pl = np.where(pl > 0, pl * .95, pl); e = e - .02
            mide(f'{ref} {casa} AH {lado}', pl, v, f, 'todo')
            for u in (0, .02, .04, .06): mide(f'{ref} {casa} AH {lado}', pl, v & (e > u), f, f'EV>{u}')
            for u in (0, .02): mide(f'{ref} {casa} AH {lado} cuartos', pl, v & (e > u) & fl.values, f, f'EV>{u}')
    # al revés: λ que cuadran AH (como prob. de cubrir) + total → 1X2 de Bet365: residuo del empate por ρ implícita
    q = pd.qcut(pd.Series(rho).where(ok), 5, labels=False)
    for k in range(5):
        for nom, cc, win in (('empate', 'B365CD', g == 0), ('local', 'B365CH', g > 0), ('visit', 'B365CA', g < 0), ('mas', 'B365C>2.5', (X.FTHG + X.FTAG).values > 2), ('menos', 'B365C<2.5', (X.FTHG + X.FTAG).values < 3)):
            od = X[cc].values; mide(f'{ref} rho q{k} B365 {nom}', np.where(win, od - 1, -1.), np.isfinite(od) & (q == k).values, f, 'rho implícita')
o = pd.DataFrame(out, columns='var det nE roiE zE nL roiL zL nC roiC zC'.split()); o.to_csv(sys.argv[2], index=False)
pas = o[(o.roiE > 0) & (o.zE > 1) & (o.roiL > 0) & (o.zL > 1) & (o.nE >= 60) & (o.nL >= 60)]
print('variantes', len(o), 'pasan', len(pas)); print(pas.round(3).to_string()); pd.set_option('display.width', 200)
print(o[o.det.isin(['todo', 'EV>0.02'])].round(3).to_string())
