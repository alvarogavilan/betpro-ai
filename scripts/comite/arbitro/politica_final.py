"""Política final de envío e importes: ¿qué maximiza el dinero Y los días en verde? (sobre el libro a ciegas del árbitro)
Compara con los picks que el sistema puede mandar hoy (VIVO) y con todos. Elegir en la 1.ª mitad, comprobar en la 2.ª."""
import sys, numpy as np, pandas as pd, json
E = pd.read_csv(sys.argv[1], parse_dates=['fecha']); E['dia'] = E.fecha.dt.normalize()
VIVO = {'P1T_2GOLES', 'GRATIS_EMPATE', 'NBA2_K2', 'TENIS_ATP', 'ESPORTS_ELO'}
E['r'] = np.where(E.gano == 1, E.cuota - 1, -1.0)
def kelly(d, f=1.0, tope=3.0):  # importe ∝ ventaja/(cuota−1), normalizado a 1 de media en los picks con valor ≥ 0
    k = (d.ev_arb.clip(lower=0) / (d.cuota - 1)); return (k / 0.04 * f).clip(0, tope)
POL = {
 'todo a 1': lambda d: pd.Series(1.0, d.index),
 'quitar valor<0, todo a 1': lambda d: (d.ev_arb >= 0).astype(float),
 'solo ⭐': lambda d: (d.ev_arb >= 0.06).astype(float),
 '⭐ a 2, resto a 1, fuera <0': lambda d: np.where(d.ev_arb >= 0.06, 2.0, np.where(d.ev_arb >= 0, 1.0, 0)),
 '⭐ a 3, resto a 1, fuera <0': lambda d: np.where(d.ev_arb >= 0.06, 3.0, np.where(d.ev_arb >= 0, 1.0, 0)),
 'importe según valor (Kelly, tope 3)': lambda d: kelly(d),
 'importe según valor (Kelly, tope 2)': lambda d: kelly(d, tope=2),
}
out = {}
for nombre, sub in (('lo que se envía hoy', E[E.estrategia.isin(VIVO)]), ('todos los especialistas', E)):
    print(f'\n=== {nombre} ===')
    print(f"{'política':38s} | {'ELEGIR: €/día · días verdes · peor racha €':44s} | CIEGO: €/día · días verdes · bache máx · € por € apostado")
    for k, f in POL.items():
        fila = {}
        for fase in ('elegir', 'ciego'):
            d = sub[sub.fase == fase]; s = pd.Series(np.asarray(f(d), float), d.index)
            pnl = (s * d.r * 100).groupby(d.dia).sum(); dias = pnl[(s.groupby(d.dia).sum() > 0)]
            cum = pnl.cumsum(); dd = float((cum.cummax() - cum).max())
            n_dias = (d.fecha.max() - d.fecha.min()).days + 1
            fila[fase] = dict(eur_dia=round(pnl.sum() / n_dias, 1), total=int(pnl.sum()), verdes=round(100 * float((dias > 0).mean()), 1),
                              bache=int(dd), roi=round(100 * float((s * d.r).sum() / max(1e-9, s.sum())), 1), apostado_dia=round(100 * s.sum() / n_dias))
        out[f'{nombre} · {k}'] = fila
        a, b = fila['elegir'], fila['ciego']
        print(f"{k:38s} | {a['eur_dia']:7.1f} €/día · {a['verdes']:5.1f} % · {a['bache']:6d} € | {b['eur_dia']:7.1f} €/día · {b['verdes']:5.1f} % · {b['bache']:6d} € · ROI {b['roi']:+.1f} % · {b['apostado_dia']} €/día apostados")
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False, indent=1)
