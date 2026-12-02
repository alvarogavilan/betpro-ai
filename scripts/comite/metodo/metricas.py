"""Métricas de una serie de resultados diarios (en € o en unidades): días/semanas/meses verdes, drawdown, rachas, ruina."""
from __future__ import annotations
import numpy as np
import pandas as pd


def pnl_diario(apuestas: pd.DataFrame, col: str = "pnl_eur") -> pd.Series:
    """Suma por día (solo días con apuesta)."""
    return apuestas.groupby("fecha")[col].sum().sort_index()


def max_drawdown(equity: np.ndarray) -> tuple[float, float]:
    """Máxima caída absoluta y relativa (fracción del pico) de una curva de capital (incluye el capital inicial)."""
    eq = np.asarray(equity, dtype=float)
    if eq.size == 0:
        return 0.0, 0.0
    pico = np.maximum.accumulate(eq)
    abs_dd = float((pico - eq).max())
    rel_dd = float(((pico - eq) / np.where(pico > 0, pico, np.nan)).max()) if (pico > 0).any() else 0.0
    return abs_dd, (0.0 if np.isnan(rel_dd) else rel_dd)


def racha_roja_max(valores) -> int:
    """Mayor nº de valores consecutivos < 0 (días con apuesta en rojo seguidos)."""
    r = m = 0
    for x in valores:
        r = r + 1 if x < 0 else 0
        m = max(m, r)
    return m


def pct_verde(serie: pd.Series) -> float:
    """% de periodos con resultado > 0 entre los periodos con resultado != 0 o con actividad (se pasa ya filtrada)."""
    s = pd.Series(serie)
    return float(100 * (s > 0).mean()) if len(s) else float("nan")


def resumen(diario: pd.Series, capital0: float, ini=None, fin=None) -> dict:
    """diario: P&L por día con apuesta (índice fecha). Devuelve el cuadro de mando completo."""
    diario = diario.sort_index()
    ini = pd.Timestamp(ini) if ini is not None else diario.index.min()
    fin = pd.Timestamp(fin) if fin is not None else diario.index.max()
    diario = diario[(diario.index >= ini) & (diario.index <= fin)]
    equity = capital0 + np.r_[0.0, np.cumsum(diario.values)]
    dd_abs, dd_rel = max_drawdown(equity)
    sem = diario.groupby(diario.index.to_period("W-SUN")).sum()
    mes = diario.groupby(diario.index.to_period("M")).sum()
    meses_n = max(1e-9, (fin - ini).days / 30.44)
    final = float(equity[-1])
    return dict(
        dias_con_apuesta=int(len(diario)), dias_calendario=int((fin - ini).days + 1),
        pct_dias_verdes=round(pct_verde(diario), 1),
        pct_dias_verdes_sobre_calendario=round(100 * float((diario > 0).sum()) / ((fin - ini).days + 1), 1),
        pct_semanas_verdes=round(pct_verde(sem), 1), semanas=int(len(sem)),
        pct_meses_verdes=round(pct_verde(mes), 1), meses=int(len(mes)),
        beneficio=round(final - capital0, 2), capital_final=round(final, 2),
        crecimiento_log_mensual_pct=round(100 * np.log(max(final, 1e-9) / capital0) / meses_n, 2) if capital0 > 0 else None,
        max_drawdown=round(dd_abs, 2), max_drawdown_pct=round(100 * dd_rel, 1) if capital0 > 0 else None,
        racha_roja_max_dias=racha_roja_max(diario.values),
        peor_dia=round(float(diario.min()), 2) if len(diario) else 0.0,
        peor_mes=round(float(mes.min()), 2) if len(mes) else 0.0,
        mensual={str(k): round(float(v), 2) for k, v in mes.items()},
    )


def prob_ruina_kelly_fraccional(x: float, c: float) -> float:
    """P(el capital toca alguna vez la fracción x del inicial) apostando c·Kelly con edge real
    (aprox. de difusión, Thorp 2006 / MacLean-Ziemba): P = x^(2/c - 1). c>=2 => ruina segura (P=1)."""
    if c <= 0:
        return 0.0
    exp = 2.0 / c - 1.0
    return 1.0 if exp <= 0 else float(x ** exp)
