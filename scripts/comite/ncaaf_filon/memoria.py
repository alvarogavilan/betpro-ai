"""Bloque A del protocolo. Uso: memoria.py <base.pkl> <dir calendario>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from comun import *
D0 = carga(*sys.argv[1:3]); NV = 0; PAS = []
def corre(D, fase, cats, zc, lados, tit):
    global NV; print(f'== {tit}: {len(D)} partidos', D[fase].value_counts().sort_index().to_dict(), '| lado fijo:', ' '.join(f"{l} {tx(inf(D[u]))}" for l, u in lados)); dia = D.dia.values; z = D[zc].values; f = D[fase].values
    for c, k in cats.items():
        k = k.where(k.notna()).astype(object).values
        for vm in (730, 1e9):
            if 'temporada' in c and vm == 730: continue
            for K in (5, 20):
                p = memo(dia, k, z, vm, K); ok = (f < 3) & ~np.isnan(p) & ~np.isnan(z); r = np.corrcoef(p[ok], z[ok])[0, 1] if ok.sum() > 50 else np.nan
                for i, (l, u) in enumerate(lados):
                    NV += 1; q = lambda x: np.nanquantile(p[f == x], .1 if i == 0 else .9) if (~np.isnan(p[f == x])).any() else np.nan; s = lambda x, c_: (f == x) & ((p <= c_) if i == 0 else (p >= c_))
                    a, b = inf(D[u][s(1, q(1))]), inf(D[u][s(2, q(1))]); ok2 = a[3] > 1 and b[3] > 1 and min(a[0], b[0]) >= 40
                    print(f'{c:26s} vm {vm:.0f} K {K:2d} {l:9s} r {r:+.3f} | {tx(a)} | {tx(b)}' + (' | PASA' if ok2 else ''))
                    if ok2: PAS.append((tit, c, vm, K, l)); g = D[u][s(3, q(2))]; print('      CIEGO', tx(inf(g)), ' '.join(f'{y}:{100*x.mean():+.0f}({len(x)})' for y, x in g.groupby(D.temp)))
s = lambda D, *c: pd.Series(['|'.join(map(str, x)) for x in D[list(c)].values], D.index).where(D[list(c)].notna().all(axis=1))
F = D0[D0.fbs & D0.tot.notna()].reset_index(drop=True); lt = pd.Series([t.tz_convert(z).hour if isinstance(z, str) else None for t, z in zip(F.t, F.tz)], F.index, dtype=object); F['hl_'] = lt
F['par'] = [f'{min(a, b)}|{max(a, b)}' for a, b in zip(F.h, F.a)]; F['temp_'] = F.temp
C = {'estadio': s(F, 'sid'), 'sede neutral': s(F, 'sid').where(F.neu), 'local en su estadio': s(F, 'h', 'sid').where(~F.neu), 'local temporada': s(F, 'h', 'temp'), 'visitante temporada': s(F, 'a', 'temp'), 'pareja': F.par, 'conf. del local': s(F, 'hconf').where(~F.neu),
     'conf. local temporada': s(F, 'hconf', 'temp').where(~F.neu), 'estado': s(F, 'est'), 'hora local': s(F, 'hl_'), 'césped y estado': s(F, 'cesped', 'est')}
MM = (('Menos', 'uM'), ('Más', 'uO')); corre(F, 'f', C, 'z', MM, 'FBS total')
H = D0[D0.fbs & D0.hl.notna()].reset_index(drop=True)
corre(H, 'f', {'estadio (local)': s(H, 'sid').where(~H.neu), 'visitante fuera': s(H, 'a').where(~H.neu), 'conf. local vs otra conf.': s(H, 'hconf').where((H.hconf != H.aconf) & ~H.neu)}, 'zh', (('Visitante', 'uV'), ('Local', 'uL')), 'FBS hándicap')
A = D0[D0.fcs & D0.tot.notna()].reset_index(drop=True)
corre(A, 'fc', {'conf. del local': s(A, 'hconf').where(~A.neu), 'local temporada': s(A, 'h', 'temp'), 'visitante temporada': s(A, 'a', 'temp')}, 'z', MM, 'FCS total')
print('variantes', NV, 'pasan', len(PAS), PAS)
