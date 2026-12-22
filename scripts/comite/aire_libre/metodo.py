"""Protocolo común: ENTRENO/ELEGIR/CIEGO por fecha, ROI y z de apuestas de cuota fija o de precio de mercado."""
import math


def roi(apuestas):
    """apuestas: lista de (coste por unidad pagada p, gana 0/1). ROI por unidad apostada = gana/p − 1."""
    if not apuestas:
        return 0, 0.0, 0.0
    g = [(w / p - 1) for p, w in apuestas]
    n = len(g); m = sum(g) / n
    if n < 2:
        return n, m, 0.0
    sd = math.sqrt(sum((x - m) ** 2 for x in g) / (n - 1))
    return n, m, (m / (sd / math.sqrt(n)) if sd > 1e-9 else 0.0)


def coste_poly(p):
    """Precio de compra real + 1 céntimo de deslizamiento + comisión de tomador de Polymarket deportes (0,05·p·(1−p))."""
    return min(0.999, p + 0.01 + 0.05 * p * (1 - p))


def fases(fechas):
    """Cortes 50 % / 75 % por fecha."""
    s = sorted(fechas)
    return s[len(s) // 2], s[(3 * len(s)) // 4]


def fmt(t):
    n, m, z = t
    return f'n {n:4d} ROI {m * 100:+6.1f} % z {z:+5.2f}'
