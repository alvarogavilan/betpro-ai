"""Evaluación ENTRENO → ELEGIR → CIEGO con z por partido y Benjamini-Hochberg sobre todas las variantes evaluables."""
import math
import numpy as np
REG = []


def est(x):
    n = len(x)
    if n < 2: return n, float('nan'), 0.0
    s = x.std(ddof=1); return n, 100 * x.mean(), (x.mean() / s * math.sqrt(n) if s > 0 else 0.0)


def probar(fam, nom, pago, masc, fase, nmin=80):
    """pago: ganancia por unidad (nan = sin precio); masc: partidos con la señal; fase: 0/1/2."""
    m = masc & ~np.isnan(pago)
    e = [est(pago[m & (fase == k)]) for k in (0, 1, 2)]
    ev = e[0][0] >= nmin and e[1][0] >= nmin / 2 and e[2][0] >= nmin / 2
    REG.append(dict(fam=fam, nom=nom, e=e, ev=ev, pasa=ev and e[0][2] > 1 and e[1][2] > 1))


def p1(z): return 0.5 * math.erfc(z / math.sqrt(2))


def informe(titulo, meses_ciego=None, todo=True):
    ev = [r for r in REG if r['ev']]; ps = [r for r in ev if r['pasa']]
    # BH sobre TODAS las variantes evaluables: la p del ciego solo cuenta en las que pasan; el resto p = 1
    orden = sorted(ps, key=lambda r: p1(r['e'][2][2])); corte = 0
    for i, r in enumerate(orden, 1):
        if p1(r['e'][2][2]) <= 0.10 * i / max(1, len(ev)): corte = i
    bh = {id(r) for r in orden[:corte]}
    ap = [r for r in ps if r['e'][2][1] > 0 and r['e'][2][2] > 1.65 and r['e'][2][0] >= 80]
    f = lambda e: f'{e[1]:+6.1f}% n{e[0]:5d} z{e[2]:+5.2f}' if e[0] > 1 else f'{"—":>7s} n{e[0]:5d}       '
    if todo:
        fam = None
        for r in REG:
            if r['fam'] != fam: fam = r['fam']; print(f'\n[{fam}]')
            print(f"  {r['nom'][:62]:62s} {f(r['e'][0])} | {f(r['e'][1])} | {f(r['e'][2])} {'· PASA' if r['pasa'] else '' if r['ev'] else '· n corta'}{' ✔BH' if id(r) in bh else ''}")
    print(f"\n{titulo}: {len({r['fam'] for r in REG})} familias, {len(REG)} variantes ({len(ev)} evaluables) · pasan ENTRENO+ELEGIR {len(ps)} (azar ≈ {len(ev) * .0252:.1f}) · "
          f"ciego ROI>0 y z>1,65: {len(ap)} (azar ≈ {len(ev) * .0252 * .05:.2f}) · tras Benjamini-Hochberg 10 %: {len(bh)}")
    for r in ps: print('   pasa:', r['fam'], '·', r['nom'], '· CIEGO', f(r['e'][2]), (f"· {r['e'][2][0] / meses_ciego:.0f}/mes" if meses_ciego else ''))
    return ps
