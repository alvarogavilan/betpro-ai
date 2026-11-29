"""Utilidades de re-selección a ciegas por temporadas (walk-forward)."""
import numpy as np, pandas as pd

TEST = [2021, 2122, 2223, 2324, 2425, 2526, 2627]
MIN_TRAIN = 300

def z(p):
    n = len(p)
    if n < MIN_TRAIN: return -np.inf
    s = p.std() or 1
    return p.sum() / (s * np.sqrt(n))

def una_apuesta_por_partido(d):
    """si una regla elige varias selecciones del mismo partido y mercado, se queda con la de mayor ventaja"""
    return d.sort_values("score", ascending=False).drop_duplicates(["mid", "mercado"]) if len(d) else d

def walk_forward(C, grid, nombre, score_col="edge", test=TEST, verbose=False):
    """C: DataFrame de candidatos (con temp, fecha, profit). grid: dict etiqueta -> función(df)->máscara booleana.
    Para cada temporada de prueba elige la etiqueta con mayor z en TODAS las temporadas anteriores y la aplica."""
    C = C.copy(); C["score"] = C[score_col]
    sel_rows, info = [], []
    for T in test:
        tr = C[C.temp < T]; te = C[C.temp == T]
        if len(te) == 0: continue
        best, bz = None, -np.inf
        for lab, fn in grid.items():
            s = una_apuesta_por_partido(tr[fn(tr)])
            zz = z(s.profit.values) if len(s) else -np.inf
            if zz > bz: best, bz = lab, zz
        if best is None or bz <= 0:
            info.append(dict(temp=T, regla=None, n=0, beneficio=0.0, roi=None)); continue
        s = una_apuesta_por_partido(te[grid[best](te)])
        sel_rows.append(s.assign(regla=best))
        info.append(dict(temp=T, regla=best, zTrain=round(bz, 2), n=len(s), beneficio=round(100 * s.profit.sum()),
                         roi=round(100 * s.profit.mean(), 2) if len(s) else None))
    S = pd.concat(sel_rows) if sel_rows else C.iloc[:0]
    return resumen(S, nombre, info)

def resumen(S, nombre, info):
    n = len(S)
    mm = S.groupby(S.fecha.dt.to_period("M")).profit.sum() if n else pd.Series(dtype=float)
    temps = pd.DataFrame(info) if info else pd.DataFrame(dict(beneficio=[]))
    pos = (temps.beneficio > 0).sum(); neg = (temps.beneficio < 0).sum()
    out = dict(nombre=nombre, apuestas=n, beneficio=round(100 * S.profit.sum()) if n else 0,
               roi=round(100 * S.profit.mean(), 2) if n else None, cuotaMedia=round(S.cuota.mean(), 2) if n else None,
               temporadasPos=int(pos), temporadasNeg=int(neg), mesesVerdes=int((mm > 0).sum()), mesesRojos=int((mm < 0).sum()),
               porTemporada=info)
    # error típico aproximado del ROI
    out["seROI"] = round(100 * S.profit.std() / np.sqrt(n), 2) if n > 1 else None
    return out, S

def imprime(r):
    print(f"## {r['nombre']}: {r['apuestas']} ap, {r['beneficio']:+} € (100 €/ap), ROI {r['roi']} ± {r['seROI']} %, cuota {r['cuotaMedia']}, "
          f"temporadas +{r['temporadasPos']}/-{r['temporadasNeg']}, meses +{r['mesesVerdes']}/-{r['mesesRojos']}")
    for t in r["porTemporada"]:
        print("    ", t)
