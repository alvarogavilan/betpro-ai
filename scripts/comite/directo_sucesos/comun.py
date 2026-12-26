"""Precio de compra real de Kalshi en un instante, fases y examen (reglas en PROTOCOLO.md)."""
import glob, gzip, json, math, os, sys
from collections import defaultdict
from datetime import datetime
import numpy as np
ts = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp() if s else None
RET, HORQ, PMIN, PMAX = 60, 6.0, 15.0, 85.0
com = lambda c: 7 * (c / 100) * (1 - c / 100)      # comisión de Kalshi en céntimos


def lee(pat):
    for f in sorted(glob.glob(pat)):
        for l in gzip.open(f, 'rt'): yield json.loads(l)


class Kalshi:
    """merc[partido][clase] = [(línea, nombre, ganó, t[], bid[], ask[])], clase = TOTAL | SPREAD | GAME"""
    def __init__(s, pat):
        s.m = defaultdict(lambda: defaultdict(list)); s.o = {}; vis = set()
        for x in lee(pat):
            if x['k'] in vis or x['r'] not in ('yes', 'no'): continue
            vis.add(x['k']); a, j = x['k'].split('-')[:2]; v = x['v']
            c = 'TOTAL' if a.endswith('TOTAL') else 'SPREAD' if a.endswith('SPREAD') else 'GAME'
            nan = float('nan')
            s.m[j][c].append((x['l'], x['k'].split('-')[-1] if c != 'TOTAL' else None, x['r'] == 'yes', np.array([r[0] for r in v], 'i4'), np.array([nan if r[1] is None else r[1] for r in v], 'f4'),
                              np.array([nan if r[2] is None else r[2] for r in v], 'f4')))
            s.o[j] = x['o']

    def foto(s, m, t):
        k = np.searchsorted(m[3], t, 'right') - 1
        if k < 0: return None
        b, a = float(m[4][k]), float(m[5][k])
        return (b, a) if b == b and a == a and b > 0 and a < 100 and a > b else None

    def principal(s, j, c, t, filtro=None):
        """línea con el medio más cercano a 50 en t+RET (minuto entero siguiente) → (mercado, bid, ask)"""
        T = math.ceil((t + RET) / 60) * 60; mejor = None
        for m in s.m.get(j, {}).get(c, ()):
            if filtro and not filtro(m): continue
            q = s.foto(m, T)
            if q and q[1] - q[0] <= HORQ + 1e-6:
                d = abs(sum(q) / 2 - 50)
                if mejor is None or d < mejor[0]: mejor = (d, m, *q)
        return mejor and mejor[1:]

    def compra(s, j, c, t, si, filtro=None):
        """si=True compra «Sí» (Más / el equipo); → (coste, ganó, medio del lado, línea) o None"""
        q = s.principal(j, c, t, filtro)
        if not q: return None
        m, b, a = q; p = a if si else 100 - b
        if not PMIN <= p <= PMAX: return None
        return (p + com(p)) / 100, m[2] == si, ((a + b) / 2 if si else 100 - (a + b) / 2) / 100, m[0]


def cortes(fechas):
    f = sorted(fechas); n = len(f); return f[n // 2], f[3 * n // 4]


def res(ap):
    if not ap: return 0, float('nan'), float('nan')
    r = np.array([(1 / c if g else 0) - 1 for c, g, *_ in ap]); return len(r), r.mean(), r.mean() / (r.std(ddof=1) / len(r) ** .5) if len(r) > 2 and r.std() > 0 else float('nan')


def examen(A, abrir=False, nmin=(40, 20)):
    """A: {variante: [(fase 0/1/2, coste, ganó, medio, línea, partido)]}. El CIEGO (2) solo se enseña de las que pasan y con abrir=True."""
    pas = []; ev = 0; A = {v: list({x[-1]: x for x in reversed(L)}.values()) for v, L in A.items()}      # una por partido: la primera
    for v in sorted(A):
        R = [res([x[1:] for x in A[v] if x[0] == f]) for f in range(3)]
        ev += R[0][0] >= nmin[0] and R[1][0] >= nmin[1]
        ok = R[0][0] >= nmin[0] and R[1][0] >= nmin[1] and all(R[f][1] > 0 and R[f][2] > 1 for f in (0, 1))
        s = ' '.join(f'{100 * r:+6.1f}% n{n:<5d}z{z:+5.2f} |' for n, r, z in R[:2]) + f' ciego n{R[2][0]}'
        if ok: pas.append(v); s += '  << PASA' + (f'  CIEGO {100 * R[2][1]:+.1f}% z{R[2][2]:+.2f}' if abrir else '')
        print(f'{v:62s} {s}')
    print(f'variantes {len(A)} · con muestra {ev} · pasan ENTRENO+ELEGIR {len(pas)}'); return pas


def diag(nombre, x, y, medio):
    """¿la señal explica resultado − precio medio? pendiente y z (solo ENTRENO+ELEGIR)"""
    x, e = np.asarray(x, float), np.asarray(y, float) - np.asarray(medio, float); k = np.isfinite(x) & np.isfinite(e); x, e = x[k], e[k]
    if len(x) < 50: return
    z = (x - x.mean()) / x.std(); b = (z * e).mean(); print(f'   diag {nombre:45s} n {len(x):5d}  sesgo del Más {100 * e.mean():+.1f} pts · efecto por 1 desv. {100 * b:+.2f} pts (z {b / (e.std() / len(x) ** .5):+.2f})')
