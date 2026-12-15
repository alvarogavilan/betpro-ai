"""Tendencia de cada árbitro calculada SOLO con partidos anteriores (por fecha): para cada métrica x de un partido
(p. ej. puntos − total de cierre, tiros libres − media de la liga, margen local + hándicap), el árbitro acumula
S y n; su tendencia es S/(n+k) (encogida hacia 0). Versión «carrera» (todo el pasado) y «reciente» (decae λ por partido).
El trío = suma de las tendencias de sus oficiales. Se procesa día a día: nada del mismo día entra en la puntuación."""
import numpy as np, pandas as pd


def tendencias(D, metricas, k=30.0, lam=0.985):
    """D ordenado por fecha, con columnas 'fecha', 'ofic_s' ('a|b|c') y las métricas. Devuelve DataFrame con
    <m>_car, <m>_rec y <m>_nmin (partidos previos del árbitro con menos historial) por partido."""
    S = {m: {} for m in metricas}; N = {m: {} for m in metricas}; SR = {m: {} for m in metricas}; NR = {m: {} for m in metricas}
    out = {f'{m}_{s}': np.full(len(D), np.nan) for m in metricas for s in ('car', 'rec', 'nmin')}
    refs = [s.split('|') if isinstance(s, str) and s else [] for s in D.ofic_s.values]
    vals = {m: D[m].values.astype(float) for m in metricas}
    fechas = D.fecha.values
    i = 0; n = len(D)
    while i < n:
        j = i
        while j < n and fechas[j] == fechas[i]: j += 1
        for g in range(i, j):
            rr = refs[g]
            if len(rr) < 2: continue
            for m in metricas:
                car = sum(S[m].get(r, 0.0) / (N[m].get(r, 0.0) + k) for r in rr)
                rec = sum(SR[m].get(r, 0.0) / (NR[m].get(r, 0.0) + k) for r in rr)
                out[f'{m}_car'][g] = car; out[f'{m}_rec'][g] = rec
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


def percentil_previo(sc, fechas, w=2000):
    """percentil de cada puntuación entre las de los w partidos anteriores (días previos) — evita la deriva de escala."""
    sc = np.asarray(sc, float); out = np.full(len(sc), np.nan)
    primero = {}
    for i, f in enumerate(fechas):
        if f not in primero: primero[f] = i
    for i in range(len(sc)):
        if np.isnan(sc[i]): continue
        j = primero[fechas[i]]
        v = sc[max(0, j - w):j]; v = v[~np.isnan(v)]
        if len(v) < 300: continue
        out[i] = (v < sc[i]).mean()
    return out
