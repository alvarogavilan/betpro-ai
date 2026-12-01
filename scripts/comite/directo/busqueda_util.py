import numpy as np
from datetime import date
def rasgos(D, P, U, pm, k, m):
    lg = D["lg1"] - 0.70
    t1 = D["s1"] - D["lg1"]; t2 = D["r10"] - D["lg1"]
    extra = np.log(P["lamB"] / P["lamA"]) if U == "A" else np.log(P["lamB"] / D["lgG1"])
    lp = np.log(pm / (1 - pm))
    return np.column_stack([lp, k == 1, k == 2, k >= 3, np.full(len(pm), m / 45), lg, t1, t2, extra, lp * (m / 45)])
def _d(x): return date(x // 10000, (x // 100) % 100, x % 100)
def cobertura(fechas, ret, ini=20250701, fin=20261130):
    """Días con apuesta, % de días, mayor hueco (días), meses en verde."""
    if len(fechas) == 0: return dict(dias=0)
    ds = sorted(set(int(x) for x in fechas)); dd = [_d(x) for x in ds]
    total = (_d(fin) - _d(ini)).days + 1
    gaps = [(dd[0] - _d(ini)).days] + [(b - a).days - 1 for a, b in zip(dd, dd[1:])] + [(_d(fin) - dd[-1]).days]
    mes = {}
    for f, r in zip(fechas, ret): mes[int(f) // 100] = mes.get(int(f) // 100, 0) + r
    return dict(dias=len(ds), pctDias=round(100 * len(ds) / total, 1), huecoMax=max(gaps), mesesVerde=sum(v > 0 for v in mes.values()), meses=len(mes))
