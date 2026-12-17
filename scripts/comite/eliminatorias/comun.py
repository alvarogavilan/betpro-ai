"""Utilidades comunes: evaluación ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha y registro de variantes."""
import math
import numpy as np

VAR = []


def z_(x):
    x = np.asarray(x, float)
    if len(x) < 2 or x.std(ddof=1) == 0:
        return 0.0
    return x.mean() / x.std(ddof=1) * math.sqrt(len(x))


def st(x):
    x = np.asarray(x, float)
    x = x[~np.isnan(x)]
    return (len(x), 100 * x.mean() if len(x) else float('nan'), z_(x))


def evalua(fam, nom, fechas, pago, pago_b=None, nmin=40, extra=None):
    """fechas y pagos (beneficio por unidad, NaN = sin cuota) de cada apuesta. Divide por fecha."""
    fechas = np.asarray(fechas); pago = np.asarray(pago, float)
    m = ~np.isnan(pago)
    o = np.argsort(fechas[m], kind='stable')
    x = pago[m][o]; f = fechas[m][o]
    xb = np.asarray(pago_b, float)[m][o] if pago_b is not None else None
    n = len(x)
    if n < nmin:
        return None
    i1, i2 = int(n * 0.5), int(n * 0.75)
    r = {'fam': fam, 'var': nom, 'n': n, 'tr': st(x[:i1]), 'el': st(x[i1:i2]), 'ci': st(x[i2:]),
         'ci_b': st(xb[i2:]) if xb is not None else None, 'cortes': (str(f[i1])[:10], str(f[i2])[:10]), 'todo': st(x)}
    if extra:
        r.update(extra)
    VAR.append(r)
    return r


def pasa(r, nmin_ci=60):
    return (r['tr'][0] >= 30 and r['tr'][1] > 0 and r['tr'][2] > 1 and r['el'][0] >= 20 and r['el'][1] > 0 and r['el'][2] > 1)


def aprueba(r, nmin_ci=60):
    return pasa(r) and r['ci'][0] >= nmin_ci and r['ci'][1] > 0 and r['ci'][2] > 1.65


def fmt(t):
    n, roi, z = t
    return f'{roi:+6.1f}% n{n:5d} z{z:+5.2f}' if n else '     —            '


def informe(P, titulo):
    P(f'\n=== {titulo}: todas las variantes (ENTRENO | ELEGIR | CIEGO, precio de cierre) ===')
    fam = None
    for r in VAR:
        if r['fam'] != fam:
            fam = r['fam']; P(f'\n[{fam}]')
        marca = '✓' if aprueba(r) else ('·' if pasa(r) else ' ')
        b = f"  [Bet365 ciego {fmt(r['ci_b'])}]" if r.get('ci_b') and r['ci_b'][0] else ''
        P(f" {marca} {r['var'][:70]:70s} {fmt(r['tr'])} | {fmt(r['el'])} | {fmt(r['ci'])}{b}")
    N = len(VAR); E = sum(pasa(r) for r in VAR); A = sum(aprueba(r) for r in VAR)
    p1 = 0.159 ** 2  # P(z>1 y ROI>0) en dos tramos independientes ≈ 0,159²
    P(f'\nRESUMEN {titulo}: {N} variantes · pasan ENTRENO+ELEGIR {E} (azar ≈ {N * p1:.1f}) · aprueban CIEGO {A} (azar ≈ {N * p1 * 0.05:.2f})')
    for r in VAR:
        if pasa(r):
            P(f"   {'✓ APRUEBA' if aprueba(r) else '✗ falla  '} [{r['fam']}] {r['var']}: CIEGO {fmt(r['ci'])} · cortes {r['cortes']}")
    top = sorted([r for r in VAR if r['ci'][0] >= 60], key=lambda r: -r['ci'][2])[:8]
    P('Top por z a ciegas (informativo):')
    for r in top:
        P(f"   [{r['fam']}] {r['var']}: {fmt(r['tr'])} | {fmt(r['el'])} | {fmt(r['ci'])}")
    return N, E, A
