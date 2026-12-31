"""Evaluacion comun: beneficio por unidad con cuota decimal, por fases y en 2026."""
import numpy as np, pandas as pd
REC = []
def gan(res, cuota):
    """res: 1 gana, 0 pierde, .5 nula"""
    res = np.asarray(res, float); return np.where(np.isnan(res), np.nan, np.where(res == .5, 0, np.where(res > .5, np.asarray(cuota, float) - 1, -1)))
def ou(pts, lin, mas=True):
    d = (np.asarray(pts, float) - np.asarray(lin, float)) * (1 if mas else -1); return np.where(np.isnan(d), np.nan, np.where(d > 0, 1., np.where(d < 0, 0., .5)))
def z(x):
    x = np.asarray(x, float); x = x[~np.isnan(x)]; n = len(x); return (n, x.mean() if n else np.nan, x.mean() / (x.std(ddof=1) / np.sqrt(n)) if n > 2 and x.std() > 0 else np.nan)
def fase(nom, g, t, cortes):
    """g beneficio, t fechas, cortes = [(ini,fin)*3]"""
    g = np.asarray(g, float); t = pd.to_datetime(pd.Series(np.asarray(t)), utc=True); ok = ~np.isnan(g); g = g[ok]; t = t[ok].reset_index(drop=True)
    out = []; 
    for a, b in cortes:
        m = ((t >= pd.Timestamp(a, tz='UTC')) & (t < pd.Timestamp(b, tz='UTC'))).values; out.append(z(g[m]))
    m = (t.dt.year == 2026).values; tot = z(g); pasa = all(o[2] > 1 for o in out[:2] if o[2] == o[2]) and all(o[2] == o[2] for o in out[:2])
    REC.append((nom, out, pasa))
    s = ' | '.join(f'n{o[0]:5d} {100*o[1]:+6.1f}% z{o[2]:+5.2f}' for o in out[:2])
    s += f' | CIEGO n{out[2][0]:5d} {100*out[2][1]:+6.1f}% z{out[2][2]:+5.2f}' if pasa else f' | ciego n{out[2][0]:4d} (cerrado)'
    print(f'{nom:46s} {s}  {"PASA" if pasa else ""}' + (f' | todo n{tot[0]} {100*tot[1]:+.1f}% z{tot[2]:+.2f} | 2026: n{m.sum()} {50*g[m].sum():+.0f} EUR' if pasa else ''))
    return pasa
