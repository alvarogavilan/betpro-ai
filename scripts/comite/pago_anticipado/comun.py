"""Utilidades comunes del comité «pago anticipado» (promos de Bet365: 2 goles en fútbol, 20 puntos NBA, 5 carreras MLB,
3 goles NHL).

Cada apuesta es una fila con: fecha, cuota (decimal), gana (el equipo ganó la apuesta 1X2/moneyline), dispara (el equipo
llegó a ir con la ventaja de la promo en algún momento) y columnas de segmento. Con la promo la apuesta cobra si
gana o dispara; sin promo, solo si gana.

Método (igual que el resto del comité):
  orden cronológico → TRAIN 50 % | CHOOSE 25 % | BLIND 25 %.
  Un segmento se elige si en TRAIN y en CHOOSE tiene ROI > 0 y z > 1. Pasa la prueba ciega si en BLIND tiene ROI > 0,
  z > 1,65 y n ≥ 80. ROI ciego > 30 % → sospechoso.
"""
import math
import numpy as np
import pandas as pd

BANDAS = [(1.0, 1.2, '<1.20'), (1.2, 1.5, '1.20-1.50'), (1.5, 2.0, '1.50-2.00'), (2.0, 3.0, '2.00-3.00'),
          (3.0, 6.0, '3.00-6.00'), (6.0, 1e9, '6.00+')]
P_PASA_ELECCION = (1 - 0.8413) ** 2       # P(z>1)² con EV nulo: lo que se espera que pase TRAIN y CHOOSE por azar
P_PASA_CIEGA = 0.05                        # P(z>1,65)


def banda(c):
    for lo, hi, n in BANDAS:
        if lo <= c < hi: return n
    return None


def americana(ml):
    ml = np.asarray(ml, dtype=float)
    return np.where(ml > 0, 1 + ml / 100, 1 + 100 / np.abs(ml))


def resumen(cuota, cobra):
    """n, ROI medio, z de la media del beneficio por unidad."""
    b = np.where(cobra, cuota - 1, -1.0)
    n = len(b)
    if n < 2: return n, (b.mean() if n else np.nan), np.nan
    sd = b.std(ddof=1)
    return n, b.mean(), (b.mean() / (sd / math.sqrt(n)) if sd > 0 else np.nan)


def partir(df, col='fecha'):
    df = df.sort_values(col).reset_index(drop=True)
    n = len(df); a, b = int(n * 0.5), int(n * 0.75)
    return df.iloc[:a], df.iloc[a:b], df.iloc[b:]


def tabla_teoria(df, segs, cuota='cuota'):
    """EV teórico por segmento en toda la muestra: sin promo, con promo y lo que aporta la promo."""
    filas = []
    for k, g in df.groupby(segs, observed=True):
        k = k if isinstance(k, tuple) else (k,)
        if len(g) < 30: continue
        c = g[cuota].values
        n, roi_base, _ = resumen(c, g.gana.values)
        _, roi_promo, z = resumen(c, (g.gana | g.dispara).values)
        filas.append(dict(zip(segs, k), n=n, cuota_media=c.mean(), p_gana=g.gana.mean(),
                          p_dispara_no_gana=(g.dispara & ~g.gana).mean(), roi_sin_promo=roi_base, roi_con_promo=roi_promo,
                          aporte_promo=roi_promo - roi_base, z=z))
    return pd.DataFrame(filas)


def prueba_ciega(df, segs, cuota='cuota', n_min_tramo=30):
    """Selección en TRAIN+CHOOSE y prueba en BLIND (todo con la promo)."""
    tr, ch, bl = partir(df)
    filas = []
    cand = 0
    for k, g in df.groupby(segs, observed=True):
        k = k if isinstance(k, tuple) else (k,)
        sel = lambda x: x.loc[np.logical_and.reduce([x[s] == v for s, v in zip(segs, k)])] if len(x) else x
        a, b, c = sel(tr), sel(ch), sel(bl)
        if len(a) < n_min_tramo or len(b) < n_min_tramo: continue
        cand += 1
        na, ra, za = resumen(a[cuota].values, (a.gana | a.dispara).values)
        nb, rb, zb = resumen(b[cuota].values, (b.gana | b.dispara).values)
        nc, rc, zc = resumen(c[cuota].values, (c.gana | c.dispara).values) if len(c) else (0, np.nan, np.nan)
        elegido = ra > 0 and rb > 0 and za > 1 and zb > 1
        pasa = bool(elegido and nc >= 80 and rc > 0 and zc > 1.65)
        filas.append(dict(zip(segs, k), n_train=na, roi_train=ra, z_train=za, n_choose=nb, roi_choose=rb, z_choose=zb,
                          n_blind=nc, roi_blind=rc, z_blind=zc, elegido=elegido, pasa_ciega=pasa,
                          sospechoso=bool(pasa and rc > 0.30)))
    t = pd.DataFrame(filas)
    info = dict(candidatos=cand, esperados_eleccion_azar=cand * P_PASA_ELECCION,
                esperados_ciega_azar=cand * P_PASA_ELECCION * P_PASA_CIEGA,
                elegidos=int(t.elegido.sum()) if len(t) else 0, pasan=int(t.pasa_ciega.sum()) if len(t) else 0,
                corte_train=str(tr.fecha.max())[:10], corte_choose=str(ch.fecha.max())[:10], fin=str(bl.fecha.max())[:10])
    return t, info


def fmt(df, cols_pct=('roi_sin_promo', 'roi_con_promo', 'aporte_promo', 'p_gana', 'p_dispara_no_gana', 'roi_train',
                      'roi_choose', 'roi_blind', 'ev_base_vs_pinnacle', 'ev_total_teorico', 'ev_por_unidad',
                      'perdida_cualificante', 'ganancia_si_dispara', 'p_dispara_y_no_gana')):
    d = df.copy()
    for c in d.columns:
        if c in cols_pct: d[c] = (100 * d[c]).round(1)
        elif d[c].dtype.kind == 'f': d[c] = d[c].round(2)
    return d
