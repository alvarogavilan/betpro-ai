"""Motor común: resultado por apuesta, ROI, z, reparto ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % y resumen con lo esperado por azar.
Criterio (el del repo): z > 1 en ENTRENO y en ELEGIR → CIEGO con ROI > 0, z > 1,65 y n ≥ 80. Ciego > 30 % = sospechoso."""
import math
import numpy as np, pandas as pd

W110 = 100 / 110
PT, PA = 0.159 ** 2, 0.159 ** 2 * 0.0495


def pago(am):
    """beneficio neto por unidad con cuota americana (NaN → −110)."""
    am = np.where(np.isnan(am) | (np.abs(am) < 100), -110.0, am)
    return np.where(am > 0, am / 100, 100 / np.abs(am))


def res_total(pts, linea, q_o=None, q_u=None):
    po = pago(np.full(len(pts), np.nan) if q_o is None else q_o); pu = pago(np.full(len(pts), np.nan) if q_u is None else q_u)
    over = np.where(pts > linea, po, np.where(pts < linea, -1.0, 0.0))
    under = np.where(pts < linea, pu, np.where(pts > linea, -1.0, 0.0))
    nan = np.isnan(linea)
    over[nan] = np.nan; under[nan] = np.nan
    return over, under


def res_hand(margen_local, sp_local):
    """ATS a −110: local cubre si margen + hándicap > 0."""
    x = margen_local + sp_local
    loc = np.where(x > 0, W110, np.where(x < 0, -1.0, 0.0)); vis = np.where(x < 0, W110, np.where(x > 0, -1.0, 0.0))
    nan = np.isnan(sp_local); loc[nan] = np.nan; vis[nan] = np.nan
    return loc, vis


def etapas(fecha, ok):
    f = np.sort(fecha[ok]); k = len(f)
    c1, c2 = f[k // 2], f[3 * k // 4]
    return np.where(fecha < c1, 0, np.where(fecha < c2, 1, 2)), c1, c2


def zr(x):
    x = x[~np.isnan(x)]; x = x[x != 0] if False else x
    k = len(x)
    if k < 30: return k, float('nan'), 0.0
    sd = x.std(ddof=1)
    return k, 100 * x.mean(), (x.mean() / sd * math.sqrt(k)) if sd > 0 else 0.0


class Comite:
    def __init__(self, nombre, ex_en_ciego=True, ex_nombre='2025-27'):
        self.nombre = nombre; self.R = []; self.exc = ex_en_ciego; self.exn = ex_nombre

    def var(self, fam, nom, y, mask, et, extra_mask=None):
        m = np.asarray(mask, dtype=bool) & ~np.isnan(y)
        out = [zr(y[m & (et == e)]) for e in (0, 1, 2)]
        r = dict(fam=fam, var=nom, tr=out[0], el=out[1], ci=out[2])
        if extra_mask is not None:
            r['ex'] = zr(y[m & ((et == 2) if self.exc else True) & extra_mask])
        self.R.append(r)
        return r

    def resumen(self, pr=print):
        f = lambda r: f'{r[1]:+6.1f}% n{r[0]:5d} z{r[2]:+5.2f}'
        fams = []
        for r in self.R:
            if r['fam'] not in fams: fams.append(r['fam'])
        for fa in fams:
            pr(f'\n[{fa}]')
            for r in self.R:
                if r['fam'] != fa: continue
                ex = f" | {self.exn} {f(r['ex'])}" if 'ex' in r else ''
                pr(f"   {r['var'][:62]:62s} {f(r['tr'])} | {f(r['el'])} | CIEGO {f(r['ci'])}{ex}")
        Nv = len(self.R)
        ev = [r for r in self.R if r['tr'][0] >= 30 and r['el'][0] >= 30 and r['ci'][0] >= 80]
        pasan = [r for r in self.R if r['tr'][2] > 1 and r['el'][2] > 1]
        apr = [r for r in pasan if r['ci'][1] > 0 and r['ci'][2] > 1.65 and r['ci'][0] >= 80]
        pr(f'\n=== RESUMEN {self.nombre}: {Nv} variantes en {len(fams)} familias · evaluables {len(ev)} ===')
        pr(f'Pasan ENTRENO+ELEGIR: {len(pasan)} (por azar ~{Nv * PT:.1f} sobre todas · ~{len(ev) * PT:.1f} sobre evaluables)')
        pr(f'Aprueban a ciegas: {len(apr)} (por azar ~{Nv * PA:.2f} · ~{len(ev) * PA:.2f} sobre evaluables)')
        for r in pasan:
            a = r in apr; sos = a and r['ci'][1] > 30
            ex = f" | {self.exn} {f(r['ex'])}" if 'ex' in r else ''
            pr(f"   {'APRUEBA' if a else 'falla  '}{' (SOSPECHOSA >30 %)' if sos else ''} [{r['fam']}] {r['var']}: "
               f"entreno {f(r['tr'])} | elegir {f(r['el'])} | CIEGO {f(r['ci'])}{ex}")
        pr('\nTop 8 por z a ciegas (todas, solo informativo):')
        for r in sorted(self.R, key=lambda r: -r['ci'][2])[:8]:
            pr(f"   [{r['fam']}] {r['var']}: entreno {f(r['tr'])} | elegir {f(r['el'])} | CIEGO {f(r['ci'])}")
        return dict(n=Nv, ev=len(ev), pasan=len(pasan), apr=apr)
