"""Utilidades comunes: ROI y z de apuestas a cuota real, y criterio del repo.
ENTRENO 50 % → ELEGIR 25 % (z > 1 en ambos y ROI > 0) → CIEGO 25 % (ROI > 0, z > 1,65, n ≥ 80).
Esperadas por azar: N × 0,159² pasan entreno+elegir; × 0,0495 aprueban."""
import numpy as np

PT = 0.1587 ** 2; PA = PT * 0.0495


def ganancia(gana, cuota):
    """gana: 1 / 0 / nan (nulo). Devuelve beneficio por unidad (nan si nulo)."""
    gana = np.asarray(gana, float); cuota = np.asarray(cuota, float)
    return np.where(np.isnan(gana), np.nan, np.where(gana == 1, cuota - 1, -1.0))


def zr(v):
    v = np.asarray(v, float); v = v[~np.isnan(v)]
    n = len(v)
    if n < 2:
        return dict(n=n, roi=np.nan, z=np.nan)
    sd = v.std(ddof=1)
    return dict(n=n, roi=100 * v.mean(), z=v.mean() / (sd / np.sqrt(n)) if sd > 0 else np.nan)


def fmt(r):
    return f"n={r['n']:5d} ROI={r['roi']:+6.1f}% z={r['z']:+5.2f}" if r['n'] >= 2 else f"n={r['n']:5d}"


class Comite:
    def __init__(self, titulo):
        self.titulo = titulo; self.R = []

    def var(self, fam, nom, pnl, et, min_n=80):
        """pnl: beneficio por apuesta (nan = sin apuesta o nulo); et: 0/1/2"""
        pnl = np.asarray(pnl, float); et = np.asarray(et)
        out = [zr(pnl[et == e]) for e in (0, 1, 2)]
        tr, el, ci = out
        pasa = tr['n'] >= 30 and el['n'] >= 20 and tr['roi'] > 0 and el['roi'] > 0 and tr['z'] > 1 and el['z'] > 1
        aprueba = pasa and ci['n'] >= min_n and ci['roi'] > 0 and ci['z'] > 1.65
        self.R.append(dict(fam=fam, var=nom, tr=tr, el=el, ci=ci, pasa=pasa, aprueba=aprueba))

    def informe(self):
        print(f'\n===== {self.titulo} =====')
        fam = None
        for r in self.R:
            if r['fam'] != fam:
                fam = r['fam']; print(f'\n-- {fam}')
            m = '✅ APRUEBA' if r['aprueba'] else ('· pasa E+E' if r['pasa'] else '')
            print(f"  {r['var'][:58]:58s} | ENT {fmt(r['tr'])} | ELE {fmt(r['el'])} | CIE {fmt(r['ci'])} {m}")
        N = len(self.R); ev = sum(1 for r in self.R if r['tr']['n'] >= 30 and r['el']['n'] >= 20)
        p = sum(r['pasa'] for r in self.R); a = sum(r['aprueba'] for r in self.R)
        print(f'\nRESUMEN {self.titulo}: {N} variantes ({ev} evaluables). Pasan ENTRENO+ELEGIR {p} (azar ~{N * PT:.2f}); '
              f'APRUEBAN {a} (azar ~{N * PA:.3f})')
        return N, p, a


def etapas(fechas):
    """0/1/2 por orden cronológico (50/25/25 de las filas)"""
    f = np.sort(np.asarray(fechas))
    n = len(f); c1, c2 = f[n // 2], f[3 * n // 4]
    x = np.asarray(fechas)
    return np.where(x < c1, 0, np.where(x < c2, 1, 2)), c1, c2
