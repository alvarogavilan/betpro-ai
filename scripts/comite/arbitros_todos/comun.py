"""Utilidades comunes del estudio de árbitros (NFL, NHL, fútbol).
- tendencias(): tendencia de cada árbitro con SOLO partidos de días anteriores, encogida S/(n+k); «carrera» y «reciente»
  (decae λ por partido). Si el partido tiene varios oficiales, se suman (como el trío de la NCAAB). min_ofic=1 permite
  un solo árbitro (NFL: el referee jefe de equipo; fútbol: el principal).
- percentil_previo(): percentil de la puntuación frente a las de los w partidos de días anteriores.
- El motor (ROI, z, reparto 50/25/25, resumen con lo esperado por azar) es el de ../nba_estructural/motor.py."""
import os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'nba_estructural'))
from motor import Comite, res_total, res_hand, etapas, zr, pago  # noqa


def tendencias(D, metricas, k=20.0, lam=0.98, min_ofic=1, col='ofic_s'):
    S = {m: {} for m in metricas}; N = {m: {} for m in metricas}; SR = {m: {} for m in metricas}; NR = {m: {} for m in metricas}
    out = {f'{m}_{s}': np.full(len(D), np.nan) for m in metricas for s in ('car', 'rec', 'nmin')}
    refs = [s.split('|') if isinstance(s, str) and s else [] for s in D[col].values]
    vals = {m: D[m].values.astype(float) for m in metricas}
    fechas = D.fecha.values
    i = 0; n = len(D)
    while i < n:
        j = i
        while j < n and fechas[j] == fechas[i]: j += 1
        for g in range(i, j):
            rr = refs[g]
            if len(rr) < min_ofic: continue
            for m in metricas:
                out[f'{m}_car'][g] = sum(S[m].get(r, 0.0) / (N[m].get(r, 0.0) + k) for r in rr)
                out[f'{m}_rec'][g] = sum(SR[m].get(r, 0.0) / (NR[m].get(r, 0.0) + k) for r in rr)
                out[f'{m}_nmin'][g] = min(N[m].get(r, 0.0) for r in rr)
        for g in range(i, j):
            for m in metricas:
                x = vals[m][g]
                if np.isnan(x): continue
                for r in refs[g]:
                    S[m][r] = S[m].get(r, 0.0) + x; N[m][r] = N[m].get(r, 0.0) + 1
                    SR[m][r] = SR[m].get(r, 0.0) * lam + x; NR[m][r] = NR[m].get(r, 0.0) * lam + 1
        i = j
    return pd.DataFrame(out, index=D.index)


def percentil_previo(sc, fechas, w=2000, minimo=300):
    sc = np.asarray(sc, float); out = np.full(len(sc), np.nan)
    primero = {}
    for i, f in enumerate(fechas):
        if f not in primero: primero[f] = i
    for i in range(len(sc)):
        if np.isnan(sc[i]): continue
        j = primero[fechas[i]]
        v = sc[max(0, j - w):j]; v = v[~np.isnan(v)]
        if len(v) < minimo: continue
        out[i] = (v < sc[i]).mean()
    return out


def media_movil_previa(x, fechas, w=256):
    """media de x en los w partidos de días anteriores (referencia de la liga sin mirar el día)."""
    x = np.asarray(x, float); out = np.full(len(x), np.nan)
    primero = {}
    for i, f in enumerate(fechas):
        if f not in primero: primero[f] = i
    cs = np.concatenate([[0], np.cumsum(np.nan_to_num(x))]); cn = np.concatenate([[0], np.cumsum(~np.isnan(x))])
    for i in range(len(x)):
        j = primero[fechas[i]]; a = max(0, j - w)
        if cn[j] - cn[a] >= w // 2: out[i] = (cs[j] - cs[a]) / (cn[j] - cn[a])
    return out


def corr_etapas(D, xcol, ycol, et, base, etapas_=(0, 1, 2)):
    cs = []
    for e in etapas_:
        mm = base & (et == e) & D[xcol].notna().values & D[ycol].notna().values
        cs.append(f'{np.corrcoef(D[xcol][mm], D[ycol][mm])[0, 1]:+.3f} (n{mm.sum()})' if mm.sum() > 100 else '   —   ')
    return ' | '.join(cs)


def quintiles(D, pc, ycol, et, pr=print, nombre='', etapas_=((None, 'todo'), (2, 'ciego'))):
    pr(f'\n{nombre}: quintil → {ycol} (media) · % >0 sin empates · n   [' + ' | '.join(n for _, n in etapas_) + ']')
    for qi in range(5):
        lo, hi = qi / 5, (qi + 1) / 5
        cel = []
        for e, _ in etapas_:
            mk = np.ones(len(D), bool) if e is None else (et == e)
            mm = mk & ~np.isnan(pc) & (pc >= lo) & (pc < hi) & D[ycol].notna().values
            r = D[ycol].values[mm]; w = (r[r != 0] > 0).mean() * 100 if (r != 0).sum() else np.nan
            cel.append(f'{r.mean():+6.2f} · {w:4.1f}% · n{mm.sum():5d}' if mm.sum() else '—')
        pr(f'   Q{qi + 1}: ' + ' | '.join(cel))
