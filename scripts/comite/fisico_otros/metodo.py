"""Método común: ENTRENO 50 % → ELEGIR 25 % (z > 1 en ambos) → CIEGO 25 % (ROI > 0, z > 1,65, n ≥ 80), cortes cronológicos.
Cada variante es una lista de apuestas (fecha, gana 0/1, cuota decimal). Los cortes son fechas comunes a todo el universo del deporte,
no de la variante (así ninguna variante elige su propio corte)."""
import numpy as np
P_AZAR = 0.16 * 0.16 * 0.05   # prob. de aprobar por azar si las tres fases fueran independientes y el ROI real fuera 0


def cortes(fechas):
    f = np.sort(np.asarray(fechas))
    return f[len(f) // 2], f[3 * len(f) // 4]


def resumen(g, c):
    g, c = np.asarray(g, float), np.asarray(c, float)
    n = len(g)
    if n < 2: return n, float('nan'), float('nan')
    r = g * c - 1
    sd = r.std(ddof=1)
    return n, r.mean(), (r.mean() / (sd / np.sqrt(n)) if sd > 0 else float('nan'))


def evaluar(fechas, gana, cuota, c1, c2, n_min=80):
    fechas, gana, cuota = np.asarray(fechas), np.asarray(gana, float), np.asarray(cuota, float)
    ok = np.isfinite(cuota) & (cuota > 1)
    fechas, gana, cuota = fechas[ok], gana[ok], cuota[ok]
    fases = [fechas < c1, (fechas >= c1) & (fechas < c2), fechas >= c2]
    res = [resumen(gana[m], cuota[m]) for m in fases]
    (n1, r1, z1), (n2, r2, z2), (n3, r3, z3) = res
    pasa = bool(n1 >= 30 and n2 >= 20 and z1 > 1 and z2 > 1)
    aprueba = bool(pasa and n3 >= n_min and r3 > 0 and z3 > 1.65)
    return dict(n_e=n1, roi_e=r1, z_e=z1, n_l=n2, roi_l=r2, z_l=z2, n_c=n3, roi_c=r3, z_c=z3, pasa=pasa, aprueba=aprueba,
                sospechosa=bool(aprueba and r3 > 0.30), n=len(gana), roi=resumen(gana, cuota)[1])


def informe(filas, titulo):
    import pandas as pd
    d = pd.DataFrame(filas)
    if d.empty: print(titulo, 'sin variantes'); return d
    ev = d[d.n_e >= 30]
    print(f'\n=== {titulo}: {d.familia.nunique()} familias, {len(d)} variantes ({len(ev)} con n entreno ≥30) · pasan entreno+elegir {int(d.pasa.sum())} '
          f'(azar ~{len(ev) * 0.16 * 0.16:.1f}) · aprueban {int(d.aprueba.sum())} (azar ~{len(ev) * P_AZAR:.2f}) · sospechosas {int(d.sospechosa.sum())}')
    cols = ['familia', 'variante', 'n', 'roi', 'n_e', 'roi_e', 'z_e', 'n_l', 'roi_l', 'z_l', 'n_c', 'roi_c', 'z_c', 'aprueba']
    with pd.option_context('display.width', 250, 'display.max_columns', 30, 'display.max_rows', 500, 'display.float_format', '{:.3f}'.format):
        print(d[d.pasa][cols].to_string(index=False) if d.pasa.any() else '(ninguna pasa entreno+elegir)')
        print('-- mejores 10 por ROI ciego con n_c≥80 (solo informativo):')
        print(d[d.n_c >= 80].sort_values('z_c', ascending=False).head(10)[cols].to_string(index=False))
    return d
