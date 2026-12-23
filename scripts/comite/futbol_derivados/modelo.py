"""Modelo de goles que reproduce EXACTAMENTE el precio de los mercados principales (1X2 + más/menos L) y da la probabilidad
justa de los derivados. Tres incógnitas (λ local, λ visitante, ρ de Dixon-Coles) para tres datos (pH, pA, pO). Vectorizado."""
import numpy as np
from math import lgamma
K = 11
_lf = np.array([lgamma(k + 1) for k in range(K)])
_k = np.arange(K)


def pois(l):
    l = np.clip(np.asarray(l, float), 1e-4, 12)[:, None]
    return np.exp(-l + _k * np.log(l) - _lf)


def matriz(lh, la, rho):
    m = pois(lh)[:, :, None] * pois(la)[:, None, :]
    m[:, 0, 0] *= np.clip(1 - lh * la * rho, .01, None); m[:, 0, 1] *= np.clip(1 + lh * rho, .01, None)
    m[:, 1, 0] *= np.clip(1 + la * rho, .01, None); m[:, 1, 1] *= np.clip(1 - rho, .01, None)
    return m / m.sum((1, 2), keepdims=True)


I, J = np.indices((K, K)); D = I - J; T = I + J


def basicas(m, L):
    H = (m * (D > 0)).sum((1, 2)); A = (m * (D < 0)).sum((1, 2))
    O = np.where(T[None] > L[:, None, None], m, 0).sum((1, 2))
    return np.stack([H, A, O], 1)


def ajustar(pH, pA, pO, L, it=25):
    """pH, pA, pO sin margen; L línea de goles (x,5). Devuelve lh, la, rho, error máximo."""
    Y = np.stack([pH, pA, pO], 1); L = np.asarray(L, float)
    t = L + .3 + 2.2 * (pO - .5); s = 1.6 * (pH - pA)
    x = np.stack([np.log(np.clip((t + s) / 2, .15, 6)), np.log(np.clip((t - s) / 2, .15, 6)), np.full(len(t), -.03)], 1)
    f = lambda x: basicas(matriz(np.exp(x[:, 0]), np.exp(x[:, 1]), x[:, 2]), L)
    for _ in range(it):
        r = f(x) - Y; Jc = np.empty((len(x), 3, 3))
        for j in range(3):
            y = x.copy(); y[:, j] += 1e-4; Jc[:, :, j] = (f(y) - (r + Y)) / 1e-4
        Jc += np.eye(3)[None] * 1e-7
        dx = np.linalg.solve(Jc, -r[:, :, None])[:, :, 0]
        x = x + np.clip(dx, -.4, .4); x[:, 2] = np.clip(x[:, 2], -.35, .35); x[:, :2] = np.clip(x[:, :2], -3, 2)
    return np.exp(x[:, 0]), np.exp(x[:, 1]), x[:, 2], np.abs(f(x) - Y).max(1)


def sin_margen(cuotas):
    """Quita el margen por potencia (corrige el sesgo hacia no favoritos). cuotas: n×k."""
    p = 1 / np.asarray(cuotas, float); lo = np.full(len(p), .5); hi = np.full(len(p), 3.)
    for _ in range(50):
        c = (lo + hi) / 2; s = (p ** c[:, None]).sum(1); lo = np.where(s > 1, c, lo); hi = np.where(s > 1, hi, c)
    q = p ** ((lo + hi) / 2)[:, None]; return q / q.sum(1, keepdims=True)
