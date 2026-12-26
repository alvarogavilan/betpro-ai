"""Memoria por categoría y evaluación ENTRENO/ELEGIR/CIEGO (PROTOCOLO.md). Una apuesta = (día, grupo, coste, cobro, categoría)."""
import collections, math, pickle, random
import numpy as np
K = 20


def zg(r, g):
    n = len(r)
    if n < 2: return n, float('nan'), 0.0
    r = np.asarray(r, float); m = r.mean(); d = collections.defaultdict(float)
    for a, b in zip(g, r): d[a] += b - m
    G = len(d)
    if G < 2: return n, m, 0.0
    s = math.sqrt(sum(v * v for v in d.values()) * G / (G - 1)) / n
    return n, m, m / s if s > 0 else 0.0


def memoria(F, cat, res, k=K, nmin=10, dia=lambda x: x['d'], usar=None):
    """F ordenado por día. Devuelve lista con la memoria (solo días anteriores) de cat(x); None si no hay bastante. usar(x)=False no aporta a la memoria."""
    S = collections.defaultdict(lambda: [0, 0.0]); out = [None] * len(F); i = 0
    while i < len(F):
        j = i
        while j < len(F) and dia(F[j]) == dia(F[i]): j += 1
        for q in range(i, j):
            c = cat(F[q])
            if c is not None and S[c][0] >= nmin: out[q] = S[c][1] / (S[c][0] + k)
        for q in range(i, j):
            c = cat(F[q]); r = res(F[q])
            if c is not None and r is not None: S[c][0] += 1; S[c][1] += r
        i = j
    return out


class Estudio:
    def __init__(s, nombre, cortes, n1=60, n2=30): s.nom, s.c, s.n1, s.n2, s.V = nombre, cortes, n1, n2, []

    def fase(s, d): return 0 if d < s.c[0] else 1 if d < s.c[1] else 2

    def add(s, fam, var, ap):
        """ap: [(día, grupo, coste, cobro, cat)]"""
        ap = [a for a in ap if a[2] and 0 < a[2]]; F = [[a for a in ap if s.fase(a[0]) == i] for i in (0, 1, 2)]
        R = [zg([a[3] / a[2] - 1 for a in x], [a[1] for a in x]) for x in F[:2]]
        ev = R[0][0] >= s.n1 and R[1][0] >= s.n2; s.V.append(dict(fam=fam, var=var, ap=ap, R=R, ev=ev, ok=ev and all(r[1] > 0 and r[2] > 1 for r in R)))

    def cerrar(s, top=0):
        ev = [v for v in s.V if v['ev']]; pas = [v for v in ev if v['ok']]; f = lambda r: f'{100 * r[1]:+6.1f}% n{r[0]:5d} z{r[2]:+5.2f}' if r[0] else '—'
        print(f'\n### {s.nom} · cortes {s.c} · variantes {len(s.V)} · evaluables {len(ev)} · pasan ENTRENO+ELEGIR {len(pas)} (azar ≈ {len(ev) * .0252:.1f})')
        el = {}
        for v in pas:
            if v['fam'] not in el or min(v['R'][0][2], v['R'][1][2]) > min(el[v['fam']]['R'][0][2], el[v['fam']]['R'][1][2]): el[v['fam']] = v
        for v in s.V if top == 0 else sorted(ev, key=lambda v: -min(v['R'][0][2], v['R'][1][2]))[:top]:
            print(f"  {v['fam'][:34]:34s} {v['var'][:62]:62s} | {f(v['R'][0])} | {f(v['R'][1])}" + ('  PASA' if v['ok'] else ''))
        for v in el.values():
            x = [a for a in v['ap'] if s.fase(a[0]) == 2]; r = zg([a[3] / a[2] - 1 for a in x], [a[1] for a in x])
            print(f"  CIEGO {v['fam']} · {v['var']}: {f(v['R'][0])} | {f(v['R'][1])} | {f(r)}", 'APRUEBA (falta robustez)' if r[1] > 0 and r[2] >= 2.4 and r[0] >= 100 else 'NO'); v['C'] = r
        return pas


def cortes(dias):
    f = sorted(dias); return f[len(f) // 2], f[len(f) * 3 // 4]
