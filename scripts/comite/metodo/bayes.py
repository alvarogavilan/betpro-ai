"""Estimación del edge de cada estrategia con encogimiento (Bayes empírico) y fracción de Kelly.

Modelo (por estrategia s):
  edge real mu_s ~ (1-pi_s)·delta_0 + pi_s·N(0, tau^2)        (spike-and-slab: o no hay ventaja, o es pequeña)
  evidencia 1: ROI realizado  x_r ~ N(mu_s, se_r^2)
  evidencia 2: EV por precio de cierre / CLV  x_ev ~ N(mu_s, se_ev^2 + d^2)   (d = error sistemático del proxy)
  Se combinan las dos (precisión) en x ~ N(mu_s, v) y:
    P(slab | x) = pi·N(x;0,v+tau^2) / [pi·N(x;0,v+tau^2) + (1-pi)·N(x;0,v)]
    E[mu | x]   = P(slab|x) · x · tau^2/(tau^2+v)
  pi_s baja con el nº de configuraciones probadas H en esa línea de investigación (búsqueda múltiple):
    pi(H) = 0.5 / (1 + log10(max(H,10)/10))   -> H=10: 0.50 · H=100: 0.25 · H=1000: 0.17 · H=10000: 0.125
  tau se estima por momentos con TODOS los candidatos probados a ciegas (no solo los ganadores):
    tau^2 = max(tau_min^2, media(x_i^2 - se_i^2)), acotado en [1 %, 5 %].
"""
from __future__ import annotations
import math
import numpy as np
import pandas as pd
from scipy.stats import norm

# error sistemático del proxy de EV (no se reduce con n)
DELTA_EV = {"valor_vs_cierre_sharp": 0.010,   # Bet365 vs cierre Betfair/Pinnacle sin margen (referencia muy eficiente)
            "clv_linea_a_prob": 0.015,        # CLV en puntos NBA -> prob. con sigma estimada
            "clv_implicito": 0.020,           # NHL: CLV implícito con modelo propio
            "cuota_x_prob_cierre": 0.030,     # tenis: cuota Bet365 SINTÉTICA (apertura x0.95) vs cierre justo
            "cuota_x_prob_cierre_sintetica": 0.040}  # esports: precios Polymarket + margen 7 % supuesto
TAU_DEF = 0.03


def evidencia(b: pd.DataFrame) -> dict:
    """Resumen de un conjunto de apuestas a stake 1: ROI realizado y EV-proxy con sus errores estándar."""
    n = len(b)
    if n == 0:
        return dict(n=0, roi=0.0, se_roi=np.inf, ev=0.0, se_ev=np.inf, delta=0.03)
    pnl = b.pnl.to_numpy(float)
    se_r = float(pnl.std(ddof=1) / math.sqrt(n)) if n > 1 else np.inf
    ev = b.ev.to_numpy(float)
    ev = ev[np.isfinite(ev)]
    se_ev = float(ev.std(ddof=1) / math.sqrt(len(ev))) if len(ev) > 1 else np.inf
    tipo = b.ev_tipo.iloc[0] if "ev_tipo" in b else "cuota_x_prob_cierre"
    return dict(n=n, roi=float(pnl.mean()), se_roi=se_r, ev=float(ev.mean()) if len(ev) else 0.0,
                se_ev=se_ev, delta=DELTA_EV.get(tipo, 0.03))


def combinar(x_r: float, se_r: float, x_ev: float | None, se_ev: float | None, delta: float = 0.02) -> tuple[float, float]:
    """Media ponderada por precisión del ROI realizado y del EV-proxy (con su error sistemático delta)."""
    w_r = 0.0 if not np.isfinite(se_r) or se_r <= 0 else 1 / se_r ** 2
    if x_ev is None or se_ev is None or not np.isfinite(se_ev):
        w_e = 0.0
    else:
        w_e = 1 / (se_ev ** 2 + delta ** 2)
    if w_r + w_e == 0:
        return 0.0, np.inf
    x = (w_r * x_r + w_e * (x_ev or 0.0)) / (w_r + w_e)
    return float(x), float(math.sqrt(1 / (w_r + w_e)))


def pi_slab(H: int) -> float:
    """Probabilidad a priori de que la estrategia tenga ventaja real, dado el nº de configuraciones probadas."""
    return 0.5 / (1 + math.log10(max(H, 10) / 10))


def posterior(x: float, se: float, tau: float = TAU_DEF, pi1: float = 0.5) -> dict:
    """Spike-and-slab normal. Devuelve media y sd a posteriori del edge y P(edge != 0)."""
    if not np.isfinite(se):
        return dict(media=0.0, sd=tau * math.sqrt(pi1), p_real=pi1, factor=0.0)
    v = se ** 2
    l1 = norm.logpdf(x, 0, math.sqrt(v + tau ** 2)) + math.log(pi1)
    l0 = norm.logpdf(x, 0, math.sqrt(v)) + math.log(1 - pi1)
    m = max(l1, l0)
    p = math.exp(l1 - m) / (math.exp(l1 - m) + math.exp(l0 - m))
    k = tau ** 2 / (tau ** 2 + v)
    m_slab, v_slab = k * x, k * v
    media = p * m_slab
    var = p * (v_slab + m_slab ** 2) - media ** 2
    return dict(media=float(media), sd=float(math.sqrt(max(var, 0.0))), p_real=float(p), factor=float(media / x) if x else 0.0)


def tau_momentos(xs, ses, tmin: float = 0.01, tmax: float = 0.05) -> float:
    """Dispersión real de edges entre candidatos (método de momentos, DerSimonian-Laird simplificado)."""
    xs, ses = np.asarray(xs, float), np.asarray(ses, float)
    t2 = float(np.mean(xs ** 2 - ses ** 2))
    return float(np.clip(math.sqrt(max(t2, 0.0)), tmin, tmax))


def edge_estrategia(b: pd.DataFrame, H: int, tau: float = TAU_DEF, usar_ev: bool = True) -> dict:
    e = evidencia(b)
    x, se = combinar(e["roi"], e["se_roi"], e["ev"] if usar_ev else None, e["se_ev"] if usar_ev else None, e["delta"])
    post = posterior(x, se, tau, pi_slab(H))
    return dict(**{k: (round(v, 5) if isinstance(v, float) else v) for k, v in e.items()},
                x_comb=round(x, 5), se_comb=round(se, 5), pi_prior=round(pi_slab(H), 3), tau=round(tau, 4),
                edge=round(post["media"], 5), edge_sd=round(post["sd"], 5), p_real=round(post["p_real"], 3))


def kelly_fraccion(edge: float, cuota: float, lam: float = 0.25) -> float:
    """Fracción de Kelly (lam·Kelly) para apuesta simple con EV 'edge' a cuota decimal 'cuota': f* = edge/(cuota-1)."""
    if edge <= 0 or cuota <= 1:
        return 0.0
    return lam * edge / (cuota - 1)
