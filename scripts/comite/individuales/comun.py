"""Utilidades comunes: fases, z agrupado por evento y tabla de variantes. Una apuesta = (fecha, grupo, coste, cobro) con importe 1."""
import math, json, collections, os
VAR = []   # todas las variantes evaluadas en el script


def media(x): return sum(x) / len(x) if x else float('nan')


def z_grupo(ap):
    """ap: [(grupo, rendimiento)] → (n, ROI, z) con errores agrupados."""
    n = len(ap)
    if not n: return 0, float('nan'), 0.0
    m = sum(r for _, r in ap) / n; g = collections.defaultdict(float)
    for k, r in ap: g[k] += r - m
    G = len(g)
    if G < 2: return n, m, 0.0
    se = math.sqrt(sum(v * v for v in g.values()) * G / (G - 1)) / n
    return n, m, m / se if se > 0 else 0.0


def cortes(fechas, a=0.5, b=0.75):
    """cortes por fecha entera sobre la lista de unidades (una fecha por combate/partido)."""
    f = sorted(fechas); return f[int(len(f) * a)], f[int(len(f) * b)]


def fase(f, c): return 0 if f < c[0] else 1 if f < c[1] else 2


def p_una_cola(z): return 0.5 * math.erfc(z / math.sqrt(2))


class Estudio:
    def __init__(s, nombre, c, nmin=30, nciego=40): s.nombre, s.c, s.nmin, s.nciego, s.V = nombre, c, nmin, nciego, []

    def anadir(s, familia, variante, ap):
        """ap: lista de (fecha, grupo, coste, cobro)"""
        F = [[], [], []]
        for f, g, co, pa in ap:
            if co and co > 0: F[fase(f, s.c)].append((g, pa / co - 1))
        R = [z_grupo(x) for x in F]; ok = all(R[i][0] >= s.nmin and R[i][2] >= 1 for i in (0, 1))
        s.V.append(dict(est=s.nombre, fam=familia, var=variante, R=R, ok=ok, eval=all(R[i][0] >= s.nmin for i in (0, 1))))

    def cerrar(s, todo=False, ruta=None):
        """Muestra ENTRENO/ELEGIR de todo; el CIEGO solo de la mejor variante por familia que pasa las dos fases."""
        el = {}
        for v in s.V:
            if v['ok'] and (v['fam'] not in el or v['R'][1][2] > el[v['fam']]['R'][1][2]): el[v['fam']] = v
        ev = [v for v in s.V if v['eval']]
        print(f"\n### {s.nombre}: familias {len({v['fam'] for v in s.V})} · variantes {len(s.V)} · evaluables {len(ev)} · pasan ENTRENO+ELEGIR {sum(v['ok'] for v in s.V)} (azar ~{len(ev) * 0.0252:.1f})")
        f = lambda r: f"{100 * r[1]:+6.1f}% n{r[0]:5d} z{r[2]:+5.2f}" if r[0] else '   —'
        for v in s.V:
            v['elegida'] = el.get(v['fam']) is v
            if todo or v['ok']: print(f"  {v['fam'][:34]:34s} {v['var'][:46]:46s} | {f(v['R'][0])} | {f(v['R'][1])}" + (f" | CIEGO {f(v['R'][2])}" if v['elegida'] else ' | pasa' if v['ok'] else ''))
        if ruta: json.dump([dict(v, R=v['R'] if v['elegida'] else v['R'][:2]) for v in s.V], open(ruta, 'w'), ensure_ascii=False)
        ap = [v for v in s.V if v['elegida'] and v['R'][2][0] >= s.nciego and v['R'][2][1] > 0 and v['R'][2][2] > 1.65]
        print('  APRUEBAN antes de corregir:', [(v['fam'], v['var']) for v in ap] or 'ninguna'); return ap
