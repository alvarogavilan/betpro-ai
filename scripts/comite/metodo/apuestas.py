"""Motor de stakes y backtest walk-forward con capital compuesto.

Cada mes, los edges de cada estrategia se re-estiman SOLO con apuestas de fechas anteriores (bayes.edge_estrategia).
Dentro del mes, cada apuesta recibe una fracción del capital del inicio del día según el esquema:
  plano   : f = base (1 %) en todas las apuestas de la cartera (ignora el edge)
  edge    : f = base · edge_s / media(edges > 0); 0 si edge_s <= 0
  kelly   : f = lam · edge_s / (cuota-1)  (lam=0.25 => 1/4 Kelly); 0 si edge_s <= 0
  verde   : kelly + "patas de baja varianza" (estrategias en PATAS_VERDES) a stake fijo f_verde aunque su edge sea <= 0
  kelly_norm : kelly re-escalado cada día para que la exposición total sea objetivo_dia (normalización diaria del stake)
Topes: f <= cap_apuesta por apuesta; si la suma del día supera cap_dia se escalan todas proporcionalmente.
Si un mismo evento+mercado (clave) aparece en varias estrategias se apuesta una sola vez (el mayor stake).
Stake mínimo operativo: min_eur (Bet365 admite 0,10 €; por debajo se omite) y se redondea a 0,10 €.
"""
from __future__ import annotations
import numpy as np
import pandas as pd
from . import bayes
from .datos import HIPOTESIS

PATAS_VERDES = ("F_FAV",)


def edges_hasta(L: pd.DataFrame, estrategias, hasta: pd.Timestamp | None, tau: float, usar_pre: bool,
                pi_fijo: float | None = None) -> dict:
    """Edge encogido de cada estrategia usando solo apuestas con fecha < hasta (None = todas)."""
    out = {}
    for s in estrategias:
        b = L[L.estrategia == s]
        if not usar_pre:
            b = b[b.fase == "ciego"]
        if hasta is not None:
            b = b[b.fecha < hasta]
        dep = L.loc[L.estrategia == s, "deporte"].iloc[0] if (L.estrategia == s).any() else "Esports"
        H = 10 if pi_fijo is not None else HIPOTESIS.get(dep, 1000)  # pi(10) = 0.5
        out[s] = bayes.edge_estrategia(b, H, tau)
    return out


def fracciones(dia: pd.DataFrame, edges: dict, esquema: str, base=0.01, lam=0.25, cap_apuesta=0.02,
               cap_dia=0.10, f_verde=0.02, objetivo_dia=0.02) -> np.ndarray:
    e = dia.estrategia.map(lambda s: edges[s]["edge"]).to_numpy(float)
    o = dia.cuota.to_numpy(float)
    if esquema == "plano":
        f = np.full(len(dia), base)
    elif esquema == "edge":
        pos = [v["edge"] for v in edges.values() if v["edge"] > 0]
        m = np.mean(pos) if pos else 1.0
        f = np.where(e > 0, base * e / m, 0.0)
    elif esquema in ("kelly", "verde", "kelly_norm"):
        f = np.where(e > 0, lam * e / np.maximum(o - 1, 1e-9), 0.0)
        if esquema == "verde":
            f = np.where(dia.estrategia.isin(PATAS_VERDES).to_numpy(), f_verde, f)
        if esquema == "kelly_norm" and f.sum() > 0:
            # normalización diaria: misma exposición total cada día (factor acotado a [0.25, 3])
            f = f * float(np.clip(objetivo_dia / f.sum(), 0.25, 3.0))
    else:
        raise ValueError(esquema)
    f = np.minimum(f, cap_apuesta)
    tot = f.sum()
    if tot > cap_dia:
        f = f * cap_dia / tot
    return f


def simular(L: pd.DataFrame, estrategias, esquema: str = "kelly", capital0: float = 400.0,
            ini="2025-08-01", fin="2026-11-30", tau: float = bayes.TAU_DEF, usar_pre: bool = True,
            edges_fijos: dict | None = None, min_eur: float = 0.10, pnl_col: str = "pnl", **kw) -> tuple[pd.DataFrame, dict]:
    """Backtest walk-forward. Devuelve (apuestas con stake_eur y pnl_eur, historial de edges por mes)."""
    ini, fin = pd.Timestamp(ini), pd.Timestamp(fin)
    B = L[L.estrategia.isin(estrategias) & (L.fase == "ciego") & (L.fecha >= ini) & (L.fecha <= fin)].copy()
    B = B.sort_values(["fecha", "estrategia"])
    capital = capital0
    filas, hist = [], {}
    edges = edges_fijos
    for mes, Bm in B.groupby(B.fecha.dt.to_period("M")):
        if edges_fijos is None:
            edges = edges_hasta(L, estrategias, mes.start_time, tau, usar_pre)
        hist[str(mes)] = {s: edges[s]["edge"] for s in estrategias}
        for fecha, dia in Bm.groupby("fecha"):
            f = fracciones(dia, edges, esquema, **kw)
            dia = dia.assign(f=f)
            # una sola apuesta por evento+mercado
            dia = dia.sort_values("f", ascending=False).drop_duplicates("clave")
            stake = np.round(dia.f.to_numpy() * capital, 1)
            stake = np.where(stake >= min_eur, stake, 0.0)
            pnl = stake * dia[pnl_col].to_numpy(float)
            dia = dia.assign(stake_eur=stake, pnl_eur=pnl, capital_ini_dia=capital, f_real=stake / capital)
            capital += float(pnl.sum())
            filas.append(dia[dia.stake_eur > 0])
    A = pd.concat(filas) if filas else B.iloc[:0].assign(stake_eur=[], pnl_eur=[], capital_ini_dia=[])
    return A, hist
