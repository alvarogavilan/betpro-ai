"""Matemática de "maximizar días verdes" frente a crecimiento.

Resultados clave (apuesta simple, cuota o, EV e, p = (1+e)/o):
  1) P(día verde con 1 apuesta) = p = (1+e)/o  -> depende sobre todo de la CUOTA, casi nada del edge.
     Con e = 0, cuota 1.25 da 80 % de días verdes y cuota 3.5 da 29 %: el % de días verdes "se compra" bajando la cuota,
     no ganando más.
  2) Varianza por unidad: sigma^2 = p(1-p)o^2 ≈ (o-1) cuando e es pequeño.
     Kelly: f* = e/(o-1) ≈ e/sigma^2  -> crecimiento óptimo por apuesta g* ≈ e^2 / (2(o-1)).
  3) Con N apuestas independientes en un periodo y stakes w_i, P(periodo verde) ≈ Phi(SR), SR = sum w_i e_i / sqrt(sum w_i^2 sigma_i^2).
     SR se maximiza con w_i ∝ e_i / sigma_i^2  = la DIRECCIÓN de Kelly. La ESCALA (1/4 Kelly, 1/2 Kelly...) no cambia
     P(periodo verde) (SR es invariante a escala) pero sí el crecimiento y el drawdown.
     => maximizar meses/semanas verdes y maximizar crecimiento piden lo MISMO en dirección; solo difieren en tamaño.
  4) P(semana/mes verde) sube como Phi(sqrt(N)·e/sigma): la palanca honesta es MÁS apuestas independientes con edge (diversificar
     deportes no correlacionados), no cuotas más bajas.
  5) Añadir patas de baja cuota y edge <= 0 sube el % de DÍAS verdes (discreto, pocas apuestas/día) pero baja el crecimiento
     (paga margen) y casi no cambia (o empeora) P(mes verde).
"""
from __future__ import annotations
import itertools
import math
import numpy as np
from scipy.stats import binom, norm


def p_ganar(cuota: float, edge: float) -> float:
    return min(1.0, max(0.0, (1 + edge) / cuota))


def p_verde_dia(n: int, cuota: float, edge: float) -> float:
    """n apuestas iguales e independientes a stake 1: verde si k·cuota - n > 0  <=>  k > n/cuota."""
    p = p_ganar(cuota, edge)
    kmin = math.floor(n / cuota) + 1
    if kmin > n:
        return 0.0
    return float(binom.sf(kmin - 1, n, p))


def sigma_unidad(cuota: float, edge: float) -> float:
    p = p_ganar(cuota, edge)
    return math.sqrt(p * (1 - p)) * cuota


def crecimiento_log(f: float, cuota: float, edge: float) -> float:
    """E[log(1 + f·X)] para una apuesta a fracción f."""
    p = p_ganar(cuota, edge)
    if f <= 0:
        return 0.0
    if f >= 1:
        return -math.inf
    return p * math.log1p(f * (cuota - 1)) + (1 - p) * math.log1p(-f)


def kelly(cuota: float, edge: float) -> float:
    return max(0.0, edge / (cuota - 1))


def p_verde_periodo(n_apuestas: float, cuota: float, edge: float) -> float:
    """Aproximación normal de P(beneficio > 0) con n apuestas iguales (stake fijo)."""
    if n_apuestas <= 0:
        return float("nan")
    return float(norm.cdf(math.sqrt(n_apuestas) * edge / sigma_unidad(cuota, edge)))


def cartera_exacta(patas) -> dict:
    """patas: lista de (cuota, p, fraccion). Enumeración exacta (2^n) de P(día verde) y E[log crecimiento]."""
    if len(patas) > 18:
        raise ValueError("demasiadas patas para enumeración exacta")
    pv = 0.0; g = 0.0; ev = 0.0
    for res in itertools.product((0, 1), repeat=len(patas)):
        pr = 1.0; r = 0.0
        for (o, p, f), w in zip(patas, res):
            pr *= p if w else (1 - p)
            r += f * (o - 1) if w else -f
        pv += pr * (r > 1e-12)
        g += pr * math.log1p(r)
        ev += pr * r
    return dict(p_verde=pv, crec_log=g, ev=ev)


def sr_cartera(w, e, s) -> float:
    w, e, s = map(np.asarray, (w, e, s))
    return float((w * e).sum() / math.sqrt((w ** 2 * s ** 2).sum()))


def tabla_tradeoff(cuotas=(1.25, 1.5, 1.91, 2.5, 3.5), edges=(-0.03, 0.0, 0.02, 0.04), n_dia=(1, 2, 3, 8)) -> list[dict]:
    filas = []
    for o in cuotas:
        for e in edges:
            fila = dict(cuota=o, edge_pct=100 * e, p_gana_pct=round(100 * p_ganar(o, e), 1),
                        sigma=round(sigma_unidad(o, e), 2))
            for n in n_dia:
                fila[f"verde_dia_{n}ap_pct"] = round(100 * p_verde_dia(n, o, e), 1)
            fk = kelly(o, e) / 4
            fila["kelly_1_4_pct"] = round(100 * fk, 2)
            fila["crec_por_apuesta_bp_1_4K"] = round(1e4 * crecimiento_log(fk, o, e), 3)
            # mes de 60 apuestas a stake fijo
            fila["verde_mes_60ap_pct"] = round(100 * p_verde_periodo(60, o, e), 1)
            filas.append(fila)
    return filas


def demo_patas_verdes() -> list[dict]:
    """Día típico: 2 empates (cuota 3.5, e=+2 %) y 2 totales NBA (1.91, e=+2.5 %) a 1/4 Kelly,
    + k favoritos de fútbol a cuota 1.33 con e = -1 % (casi justos) a stake 2 %."""
    base = [(3.5, p_ganar(3.5, .02), kelly(3.5, .02) / 4)] * 2 + [(1.91, p_ganar(1.91, .025), kelly(1.91, .025) / 4)] * 2
    out = []
    for k in range(0, 4):
        legs = base + [(1.33, p_ganar(1.33, -0.01), 0.02)] * k
        r = cartera_exacta(legs)
        out.append(dict(patas_favorito=k, p_dia_verde_pct=round(100 * r["p_verde"], 1),
                        crec_log_dia_bp=round(1e4 * r["crec_log"], 3), ev_dia_bp=round(1e4 * r["ev"], 3)))
    return out


def demo_direccion_kelly() -> dict:
    """Dos estrategias (empate 3.5, e=2 %; NBA 1.91, e=3 %): P(mes verde) vs mezcla; el máximo está en w ∝ e/sigma^2."""
    e = np.array([0.02, 0.03]); o = np.array([3.5, 1.91]); s = np.array([sigma_unidad(a, b) for a, b in zip(o, e)])
    n = np.array([30, 40])  # apuestas al mes de cada una
    res = []
    for a in np.linspace(0, 1, 11):
        w = np.array([a, 1 - a])
        sr = (w * e * n).sum() / math.sqrt((w ** 2 * s ** 2 * n).sum()) if w.any() else 0
        res.append(dict(peso_empate=round(a, 1), p_mes_verde_pct=round(100 * norm.cdf(sr), 1)))
    wk = e / s ** 2; wk = wk / wk.sum()
    sr_k = (wk * e * n).sum() / math.sqrt((wk ** 2 * s ** 2 * n).sum())
    return dict(barrido=res, peso_empate_kelly=round(float(wk[0]), 3), p_mes_verde_kelly_pct=round(100 * float(norm.cdf(sr_k)), 1))


def apuestas_para_p_periodo(p_objetivo: float, cuota: float, edge: float) -> float:
    """Nº de apuestas iguales e independientes necesarias para que P(periodo verde) = p_objetivo (aprox. normal)."""
    if edge <= 0:
        return float("inf")
    return float((norm.ppf(p_objetivo) * sigma_unidad(cuota, edge) / edge) ** 2)


def tabla_volumen_necesario() -> list[dict]:
    filas = []
    for o, e in ((1.91, 0.015), (1.91, 0.03), (3.5, 0.007), (3.5, 0.015), (2.0, 0.01)):
        filas.append(dict(cuota=o, edge_pct=100 * e, **{f"apuestas_mes_para_{int(100*p)}pct_meses_verdes":
                                                         round(apuestas_para_p_periodo(p, o, e)) for p in (0.6, 0.7, 0.8)}))
    return filas
