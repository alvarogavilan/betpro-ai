"""Utilidades comunes del estudio de sesgos en carreras (ENTRENO 50 % -> ELEGIR 25 % -> CIEGO 25 % por fecha)."""
import numpy as np, pandas as pd
COM = 0.05  # comisión de Betfair sobre la ganancia neta

def fechas_anz(s):
    d = s.astype(str)
    iso = pd.to_datetime(d.where(d.str.match(r'\d{4}-')), errors='coerce')
    dm = pd.to_datetime(d.where(d.str.match(r'\d{1,2}/')), format='%d/%m/%Y', errors='coerce')
    return iso.fillna(dm)

def periodos(fecha):
    """Cortes por cuantiles de fecha: 50 % / 25 % / 25 %."""
    u = np.sort(fecha.unique())
    c1, c2 = u[int(len(u) * .5)], u[int(len(u) * .75)]
    return np.select([fecha < c1, fecha < c2], ['ENTRENO', 'ELEGIR'], 'CIEGO'), (c1, c2)

def ret_back(gana, precio, com=COM):
    return np.where(gana, (precio - 1) * (1 - com), -1.0)

def ret_lay(gana, precio, com=COM):
    """Lay normalizado a riesgo 1 (responsabilidad = 1): si pierde el caballo se cobra (1-com)/(precio-1)."""
    return np.where(gana, -1.0, (1 - com) / (precio - 1))

def resumen(r):
    r = np.asarray(r, float); n = len(r)
    if n < 2: return dict(n=n, roi=np.nan, z=np.nan)
    m = r.mean(); se = r.std(ddof=1) / np.sqrt(n)
    return dict(n=n, roi=m * 100, z=m / se if se > 0 else np.nan)

def evaluar(df, col_ret, col_per='per'):
    out = {}
    for p in ['ENTRENO', 'ELEGIR', 'CIEGO']:
        out[p] = resumen(df.loc[df[col_per] == p, col_ret])
    return out

def veredicto(e, seleccion_en_entreno=False):
    t, c, b = e['ENTRENO'], e['ELEGIR'], e['CIEGO']
    pasa_t = seleccion_en_entreno or (t['n'] >= 30 and t['roi'] > 0 and t['z'] > 1)
    pasa_c = pasa_t and c['n'] >= 30 and c['roi'] > 0 and c['z'] > 1
    aprueba = pasa_c and b['n'] >= 30 and b['roi'] > 0 and b['z'] > 1.65
    return pasa_t, pasa_c, aprueba

def linea(nombre, e, v):
    f = lambda d: f"n {d['n']:>7} ROI {d['roi']:+6.1f}% z {d['z']:+5.2f}" if d['n'] >= 2 else f"n {d['n']:>7}"
    est = 'APRUEBA' if v[2] else ('pasa ELEGIR' if v[1] else ('pasa ENTRENO' if v[0] else '-'))
    return f"{nombre:<58} | ENT {f(e['ENTRENO'])} | ELE {f(e['ELEGIR'])} | CIE {f(e['CIEGO'])} | {est}"
