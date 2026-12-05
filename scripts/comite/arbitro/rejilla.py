"""Rejilla de la política: umbral de ⭐, multiplicador, corte inferior y tercer escalón (⭐⭐). Criterio fijado antes de mirar:
máximo Sharpe diario (media/desviación del beneficio diario) en ELEGIR con €/día ≥ el de la política actual; luego CIEGO una vez."""
import sys, itertools, numpy as np, pandas as pd, json
E = pd.read_csv(sys.argv[1], parse_dates=['fecha']); E['dia'] = E.fecha.dt.normalize()
E = E[E.estrategia.isin({'P1T_2GOLES', 'GRATIS_EMPATE', 'NBA2_K2', 'TENIS_ATP', 'ESPORTS_ELO'})]; E['r'] = np.where(E.gano == 1, E.cuota - 1, -1.0)
def met(d, k):
    pnl = (100 * k * d.r).groupby(d.dia).sum(); act = pnl[(pd.Series(k, d.index).groupby(d.dia).sum() > 0)]
    nd = (d.fecha.max() - d.fecha.min()).days + 1; cum = pnl.cumsum()
    return dict(eur_dia=pnl.sum() / nd, sharpe=act.mean() / (act.std() or 1), verdes=100 * (act > 0).mean(), bache=float((cum.cummax() - cum).max()))
def k_de(d, lo, u1, m1, u2, m2): return np.where(d.ev_arb >= u2, m2, np.where(d.ev_arb >= u1, m1, np.where(d.ev_arb >= lo, 1.0, 0.0)))
R = []
for lo, u1, m1, u2, m2 in itertools.product((-0.02, 0, 0.02), (0.04, 0.06, 0.08), (1.5, 2, 2.5), (0.12, 0.2, 9), (2.5, 3, 4)):
    if u2 == 9 and m2 != 3: continue
    if m2 < m1: continue
    a = met(E[E.fase == 'elegir'], k_de(E[E.fase == 'elegir'], lo, u1, m1, u2, m2)); b = met(E[E.fase == 'ciego'], k_de(E[E.fase == 'ciego'], lo, u1, m1, u2, m2))
    R.append(dict(lo=lo, u1=u1, m1=m1, u2=u2, m2=m2, **{f'e_{k}': v for k, v in a.items()}, **{f'c_{k}': v for k, v in b.items()}))
R = pd.DataFrame(R); act = R[(R.lo == 0) & (R.u1 == 0.06) & (R.m1 == 2) & (R.u2 == 9)].iloc[0]
print('ACTUAL', act.round(2).to_dict())
ok = R[R.e_eur_dia >= act.e_eur_dia]; best = ok.sort_values('e_sharpe', ascending=False).head(8)
print(best.round(3).to_string())
json.dump(dict(actual=act.to_dict(), elegida=best.iloc[0].to_dict()), open(sys.argv[2], 'w'), indent=1, default=float)
