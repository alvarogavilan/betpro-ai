"""Monte Carlo de la cartera recomendada.

parametrico: reutiliza el CALENDARIO real de apuestas del periodo ciego (fechas, cuotas, fracciones de stake) y sortea
  cada resultado con p = (1+edge_encogido)/cuota -> no hereda la suerte del test, solo su volumen y su estacionalidad.
  edge_constante=0 (p = 1/cuota) o -0.02 muestran qué pasa si no hay ventaja real (o si solo se paga el margen).
bootstrap: re-muestrea semanas reales del backtest (rendimientos diarios en % del capital), recentrando cada apuesta para
  que su media sea el edge encogido (quita la suerte del test pero conserva correlaciones y colas reales).
"""
from __future__ import annotations
import numpy as np
import pandas as pd


def _metricas_caminos(R: np.ndarray, fechas: pd.DatetimeIndex, capital0: float) -> dict:
    """R: (sims, dias) rendimientos diarios (fracción del capital). fechas: día de cada columna."""
    sims = R.shape[0]
    eq = capital0 * np.cumprod(1 + R, axis=1)
    eq0 = np.c_[np.full(sims, capital0), eq]
    pnl = np.diff(eq0, axis=1)
    pico = np.maximum.accumulate(eq0, axis=1)
    dd = ((pico - eq0) / pico).max(axis=1)
    per_m = fechas.to_period("M")
    per_w = fechas.to_period("W-SUN")
    def agg(per):
        u = per.unique()
        return np.stack([pnl[:, per == k].sum(axis=1) for k in u], axis=1)
    M = agg(per_m); W = agg(per_w)
    activo = np.abs(pnl) > 1e-9
    verdes = (pnl > 1e-9).sum(axis=1) / np.maximum(activo.sum(axis=1), 1)
    pc = lambda x, q: [round(float(v), 2) for v in np.percentile(x, q)]
    Q = [5, 25, 50, 75, 95]
    final = eq[:, -1]
    return dict(
        sims=int(sims), meses=int(M.shape[1]),
        beneficio_mensual_eur_p5_25_50_75_95=pc(M.ravel(), Q),
        beneficio_mensual_medio_eur=round(float(M.mean()), 2),
        p_mes_verde_pct=round(100 * float((M > 0).mean()), 1),
        p_semana_verde_pct=round(100 * float((W[:, :] > 0).sum() / max((np.abs(W) > 1e-9).sum(), 1)), 1),
        pct_dias_verdes_medio=round(100 * float(verdes.mean()), 1),
        capital_final_eur_p5_25_50_75_95=pc(final, Q),
        p_acabar_en_perdidas_pct=round(100 * float((final < capital0).mean()), 1),
        max_drawdown_pct_p50_90_95_99=pc(100 * dd, [50, 90, 95, 99]),
        p_caer_25pct=round(100 * float((dd >= 0.25).mean()), 2),
        p_caer_50pct=round(100 * float((dd >= 0.50).mean()), 2),
        meses_verdes_de_12_p10_50_90=pc((M > 0).sum(axis=1), [10, 50, 90]),
    )


def parametrico(A: pd.DataFrame, edges: dict, capital0: float = 400.0, sims: int = 4000, seed: int = 1,
                edge_constante: float | None = None) -> dict:
    """A: apuestas del backtest con columnas fecha, estrategia, cuota, f (fracción del capital)."""
    rng = np.random.default_rng(seed)
    A = A.sort_values("fecha")
    fechas = pd.DatetimeIndex(sorted(A.fecha.unique()))
    cal = pd.date_range(fechas.min(), fechas.max())
    if edge_constante is not None:
        e = np.full(len(A), float(edge_constante))
    else:
        e = A.estrategia.map(lambda s: edges.get(s, 0.0)).to_numpy(float)
    o = A.cuota.to_numpy(float)
    p = np.clip((1 + e) / o, 0, 1)
    f = (A.f_real if "f_real" in A else A.f).to_numpy(float)
    dia_idx = cal.get_indexer(A.fecha)
    R = np.zeros((sims, len(cal)))
    for i0 in range(0, sims, 500):
        n = min(500, sims - i0)
        gana = rng.random((n, len(A))) < p
        r = np.where(gana, f * (o - 1), -f)
        np.add.at(R[i0:i0 + n].T, dia_idx, r.T)
    return _metricas_caminos(R, cal, capital0)


def bootstrap_semanas(A: pd.DataFrame, edges: dict, capital0: float = 400.0, sims: int = 4000, semanas: int = 52,
                      seed: int = 2) -> dict:
    """Bloques de 7 días del backtest (rendimientos diarios), recentrando la ganancia de cada estrategia al edge encogido."""
    rng = np.random.default_rng(seed)
    A = A.copy()
    A["r"] = A.pnl_eur / A.capital_ini_dia
    for s, g in A.groupby("estrategia"):
        roi_real = (g.pnl_eur.sum() / g.stake_eur.sum()) if g.stake_eur.sum() > 0 else 0.0
        ajuste = roi_real - max(edges.get(s, 0.0), 0.0)
        A.loc[g.index, "r"] = g.r - ajuste * g.f_real
    cal = pd.date_range(A.fecha.min(), A.fecha.max())
    d = A.groupby("fecha").r.sum().reindex(cal, fill_value=0.0).to_numpy()
    nb = len(d) // 7
    bloques = d[: nb * 7].reshape(nb, 7)
    idx = rng.integers(0, nb, size=(sims, semanas))
    R = bloques[idx].reshape(sims, semanas * 7)
    fechas = pd.date_range("2027-01-04", periods=semanas * 7)  # calendario ficticio de 52 semanas (lunes inicial)
    return _metricas_caminos(R, fechas, capital0)
