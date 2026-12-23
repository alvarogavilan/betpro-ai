"""Auditoría de las reglas de colocado que pasaron: nº de plazas conocido ANTES (deducido de la suma de 1/VWAP de colocado), empates,
años, volumen, comisión del 8 % y dinero que cabe. Uso: python -I auditoria.py <dir>  (necesita familias.py --ciego --guarda)"""
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).parent))
from base import *
D = sys.argv[1]
def linea(nm, q, r, w): print(f'  {nm:<44}' + ' | '.join(f"{f[:3]} n {e['n']} {e['roi']:+.1f}% z {e['z']:+.2f} cabe {e.get('cabe',0)*S:.0f} AUD" for f in FASES for e in [estw(r[(q.fase == f).values], w[(q.fase == f).values], q.mk.values[(q.fase == f).values])]))
for t in ['Greyhounds', 'Harness', 'Thoroughbreds']:
    Y = pd.read_parquet(f'{D}/colocado_{t}.parquet'); g = Y.groupby('mk')
    Y['sv'] = (1 / Y.pvwap).groupby(Y.mk).transform('sum'); Y['compl'] = g.pvwap.transform(lambda s: s.notna().all()); Y['Knom'] = Y.sv.round(); Y['sb'] = (1 / Y.pbsp).groupby(Y.mk).transform('sum')
    r1 = Y[Y.rk == 1]; print('\n##', t, 'plazas observadas (fila) frente a deducidas del precio previo'); print(pd.crosstab(r1.K[r1.compl], r1.Knom[r1.compl]).to_string())
    Y['fpl2'] = np.where(Y.pl, np.minimum(1, Y.Knom / Y.K), 0.0); bien = Y.compl & (Y.Knom == Y.K); mal = Y.compl & (Y.Knom < Y.K)
    fair = 1 / Y.pp2; v = (fair < 2) & (Y.pbsp < 15)
    for th in (.2, .35):
        for nm, m in [('original', v), ('plazas coinciden', v & bien), ('plazas observadas > deducidas (empates)', v & mal), ('coinciden, sin 2020-21', v & bien & (Y.fecha.dt.year >= 2022))]:
            q = Y[m & (Y.ev2 > th)]; r, w = back_imp(q.fpl2, q.pbsp, q.PLACE_BSP_VOLUME, (1 + th) / q.pp2); linea(f'back <2 +{th:.0%} {nm}', q, r, w)
    for nm, m in [('original', Y.compl | True), ('plazas coinciden', bien), ('plazas observadas > deducidas', mal)]:
        q = Y[m & (Y.pbsp < 15) & (Y.pp * Y.pbsp - 1 > .35) & (Y.PLACE_BSP_VOLUME > 20)]; r, w = back_imp(q.fpl2, q.pbsp, q.PLACE_BSP_VOLUME, 1.35 / q.pp); linea(f'C back +35% {nm}', q, r, w)
        q = Y[m & (Y.pbsp < 15) & (Y.pp * Y.pbsp - 1 < -.35) & (Y.PLACE_BSP_VOLUME > 20)]; r, w = lay_imp(q.fpl2, q.pbsp, q.PLACE_BSP_VOLUME, .65 / q.pp); linea(f'C lay −35% {nm}', q, r, w)
print('\n## Trotones: lay al BSP acortado ≥35 % (y ≥20 %), cuota 20+ a la hora programada')
X = cargar(D, 'Harness', True)
for th in (.2, .35):
    q = X[X.ok & (1 / X.pprog >= 20) & (X.bsp * X.pprog <= 1 / (1 + th))].copy(); lim = 1 / (1 + th) / q.pprog
    for com in (.05, .08):
        globals()['COM'] = com; import base; base.COM = com; r, w = base.lay_imp(q.f, q.bsp, q.bvol, lim); linea(f'≥{th:.0%}, comisión {com:.0%}', q, r, w)
    base.COM = .05; r, w = base.lay_imp(q.f, q.bsp, q.bvol, lim); q['r'] = r; q['ww'] = w
    for c in [q.fecha.dt.year, 'est', pd.cut(q.bsp, [0, 10, 15, 20, 30, 50, 1000]), pd.cut(q.bvol.fillna(0), [-1, 20, 100, 500, 1e9])]:
        g = q.groupby(c, observed=True).agg(n=('r', 'size'), roi=('r', 'sum'), w=('ww', 'sum'), A=('f', 'sum'), E=('p', 'sum'), Eprog=('pprog', 'sum')); g['roi'] = g.roi / g.w * 100; g['A/E BSP'] = g.A / g.E; g['A/E prog'] = g.A / g.Eprog; print(g[['n', 'roi', 'A/E BSP', 'A/E prog']].round(2).T.to_string())
