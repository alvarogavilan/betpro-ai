"""Utilidades del comité de mercados nicho: cuotas, distancias y el método ENTRENO/ELEGIR/CIEGO común (fisico_otros/metodo.py)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'fisico_otros'))
from metodo import cortes, resumen, evaluar, informe, P_AZAR  # noqa: F401


def dec(am):
    """Cuota americana → decimal (None si no es válida)."""
    try: a = float(str(am).replace('+', ''))
    except Exception: return None
    if a == 0 or abs(a) < 100: return None
    return 1 + (a / 100 if a > 0 else 100 / -a)


def km(a, b):
    (la1, lo1), (la2, lo2) = a, b
    p1, p2 = math.radians(la1), math.radians(la2)
    dl, dp = math.radians(lo2 - lo1), p2 - p1
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))
