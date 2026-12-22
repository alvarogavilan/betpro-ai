"""Utilidades comunes: ROI y z por apuesta, evaluación de familias ENTRENO → ELEGIR → CIEGO."""
import math
FAMILIAS, VARIANTES, PASAN, APRUEBAN = [0], [0], [], []


def f(x):
    try:
        v = float(x); return None if math.isnan(v) else v
    except Exception: return None


def dec(am, defecto=1.909):
    a = f(am)
    if a is None or a == 0: return defecto
    return 1 + (a / 100 if a > 0 else 100 / -a)


def zr(x, nmin=20):
    n = len(x)
    if n < nmin: return n, float('nan'), 0.0
    mu = sum(x) / n; sd = (sum((v - mu) ** 2 for v in x) / (n - 1)) ** .5
    return n, 100 * mu, (mu / sd * math.sqrt(n) if sd else 0.0)


def txt(t): return f'{t[1]:+6.1f}% n{t[0]:4d} z{t[2]:+.2f}'




def evaluar(nombre, variantes, datos, fase, salida=print, umbral_z=1.0):
    FAMILIAS[0] += 1; VARIANTES[0] += len(variantes)
    res = []
    for et, fn in variantes:
        B = {'E': [], 'L': [], 'C': []}
        for r in datos:
            ph = fase(r)
            if ph is None: continue
            p = fn(r)
            if p is None: continue
            B[ph].append(p)
        res.append((et, zr(B['E']), zr(B['L']), zr(B['C'])))
    salida(f'\n== {nombre}')
    for et, e, l, c in res:
        salida(f'   {et:44s} ENTRENO {txt(e)} | ELEGIR {txt(l)} | CIEGO {txt(c)}')
    ok = [x for x in res if x[1][2] > umbral_z and x[2][2] > umbral_z]
    if not ok:
        salida('   → ninguna pasa ENTRENO+ELEGIR'); return None
    et, e, l, c = max(ok, key=lambda x: x[2][2]); PASAN.append(nombre)
    a = c[1] > 0 and c[2] > 1.65
    salida(('   ✅ APRUEBA ' if a else '   ✗ elegida, falla a ciegas: ') + f'«{et}» CIEGO {txt(c)}' + ('  (⚠ >30 %: sospechoso)' if a and c[1] > 30 else ''))
    if a: APRUEBAN.append((nombre, et, round(c[1], 1), c[0], round(c[2], 2)))
    return (et, c)


def resumen(salida=print):
    nf, nv = FAMILIAS[0], VARIANTES[0]
    salida(f'\nRESUMEN: {nf} familias, {nv} variantes · pasan ENTRENO+ELEGIR {len(PASAN)} (azar ~{nf * 0.16 * 0.16 * 1.5:.1f}) · '
           f'aprueban {len(APRUEBAN)} (azar ~{nf * 0.16 * 0.16 * 1.5 * 0.05:.2f}): {APRUEBAN or "ninguna"}')
