#!/usr/bin/env python3
"""Comité del registro de mercados de Smarkets (rama «mercados-registro»).

Para cada evento toma la ÚLTIMA foto antes del inicio (precio de cierre) y, con el resultado de cada selección,
examina familias deporte × tipo de mercado × lado × tramo de cuota × favorito/no favorito apostando a favor (back)
a la cuota real de Smarkets menos su comisión (2 % de la ganancia).

Prueba estricta, en orden de tiempo (por hora de inicio):
  ENTRENO 50 %  → z > 1 (y ROI > 0)
  ELEGIR  25 %  → z > 1 (y ROI > 0)          (las dos, o la familia no pasa)
  CIEGAS  25 %  → ROI > 0, z > 1,65 y n ≥ 80 (solo se mira si pasó las dos anteriores)
Mientras una familia no tenga datos para que CIEGAS llegue a 80 apuestas (320 en total), dice cuántas faltan.

Uso: python3 comite_registro.py <dir_registro> [--top 40]
"""
import gzip
import json
import math
import os
import re
import sys
from datetime import datetime
from collections import defaultdict

COMISION = 0.02
N_CIEGAS = 80
N_TOTAL = N_CIEGAS * 4          # CIEGAS es el 25 % final
TRAMOS = [(1.0, 1.5), (1.5, 2.0), (2.0, 3.0), (3.0, 5.0), (5.0, 10.0), (10.0, 1e9)]
GANA = re.compile(r'^(winner|won|win)$', re.I)
PIERDE = re.compile(r'^(loser|lost|lose)$', re.I)


def leer_gz(f):
    if not os.path.exists(f):
        return []
    with gzip.open(f, 'rt', encoding='utf-8') as h:
        return [json.loads(l) for l in h if l.strip()]


def ts(s):
    try:
        return datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp()
    except ValueError:
        return float('inf')


def tramo(q):
    for a, b in TRAMOS:
        if a <= q < b:
            return f'{a:g}-{b:g}' if b < 1e8 else f'{a:g}+'
    return '?'


def deporte(f):
    if f.get('dep'):
        return f['dep']
    m = re.match(r'/sport/([^/]+)/', str(f.get('comp') or ''))
    return f'{m.group(1)}_match' if m else 'football_match'   # las primeras fotos (solo fútbol) no llevaban «dep»


def equipos(nombre):
    """(local, visitante): «Local vs Visitante» o, en deportes de EE. UU., «Visitante at Local»."""
    n = str(nombre or '')
    p = re.split(r'\s+at\s+', n, maxsplit=1, flags=re.I)
    if len(p) == 2 and not re.search(r'\s+vs\.?\s+', n, re.I):
        return p[1].strip(), p[0].strip()
    p = re.split(r'\s+(?:vs\.?|v)\s+', n, maxsplit=1, flags=re.I)
    return (p[0].strip(), p[1].strip()) if len(p) == 2 else (None, None)


def norm(s, a, b):
    s = str(s or '').lower()
    for eq, rot in ((a, 'LOCAL'), (b, 'VISITANTE')):
        if eq and len(eq) >= 3:
            s = s.replace(eq.lower(), rot)
    s = re.sub(r'\d+(?:[.,]\d+)?', 'N', s)
    return re.sub(r'\s+', ' ', s).strip()


def lado(c, a, b):
    n = str(c.get('n') or '').strip().lower()
    sl = str(c.get('s') or '')
    if sl in ('home', 'away', 'draw'):
        return {'home': 'local', 'away': 'visitante', 'draw': 'empate'}[sl]
    if a and n == a.lower():
        return 'local'
    if b and n == b.lower():
        return 'visitante'
    if n in ('draw', 'tie', 'empate', 'x'):
        return 'empate'
    s = str(c.get('s') or n)
    return norm(s, a, b) or '?'


def muestras(d):
    """Una muestra por contrato con cuota de cierre y resultado: (inicio, familia, beneficio por 1 apostado)."""
    cierre = {}
    dir_f = os.path.join(d, 'fotos')
    for f in sorted(os.listdir(dir_f)) if os.path.isdir(dir_f) else []:
        for x in leer_gz(os.path.join(dir_f, f)):
            if not (ts(x.get('t')) < ts(x.get('inicio'))):
                continue                                   # foto con el evento ya empezado: no es precio de cierre
            prev = cierre.get(x['ev'])
            if prev is None or x['t'] > prev['t']:
                cierre[x['ev']] = x
    res = {}
    for r in leer_gz(os.path.join(d, 'resultados.jsonl.gz')):
        res.setdefault(r['ev'], {}).update(r.get('res') or {})
    out, sin_res = [], 0
    for ev, f in cierre.items():
        if ev not in res:
            sin_res += 1
            continue
        a, b = equipos(f.get('nombre'))
        dep = deporte(f)
        for m in f.get('merc') or []:
            if (m.get('h') or 0) >= ts(f.get('inicio')):
                continue                                   # leído con el evento ya empezado (las fotos grandes tardan)
            cs = [c for c in m.get('c') or [] if (c.get('back') or 0) > 1]
            if not cs:
                continue
            fav = min(cs, key=lambda c: c['back'])['id'] if len(m.get('c') or []) >= 2 else None
            merc = norm(m.get('n'), a, b)
            # Smarkets no devuelve las selecciones que mueren antes del final (marcador exacto, descanso/final…): si el mercado ya tiene
            # ganadora, la que falta es perdedora; si falta alguna y no hay ganadora, no se sabe quién ganó y el mercado entero queda fuera.
            r = {c['id']: res[ev].get(str(c['id']), res[ev].get(c['id'])) for c in m.get('c') or []}
            hay_ganadora = any(GANA.match(str(o or '')) for o in r.values())
            if any(o is None for o in r.values()) and not hay_ganadora:
                continue
            for c in cs:
                o = 'loser' if r[c['id']] is None else str(r[c['id']])
                if GANA.match(o):
                    g = (c['back'] - 1) * (1 - COMISION)
                elif PIERDE.match(o):
                    g = -1.0
                else:
                    continue                               # anulado, sin liquidar o medio ganado: fuera
                fam = (dep, merc, lado(c, a, b), tramo(c['back']), 'fav' if c['id'] == fav else 'no_fav')
                out.append((f.get('inicio', ''), fam, g))
    return out, len(cierre), sin_res


def stats(gs):
    n = len(gs)
    if n == 0:
        return 0, 0.0, 0.0
    m = sum(gs) / n
    if n < 2:
        return n, m, 0.0
    sd = math.sqrt(sum((x - m) ** 2 for x in gs) / (n - 1))
    return n, m, (m / (sd / math.sqrt(n)) if sd > 0 else 0.0)


def prueba(gs):
    n = len(gs)
    a, b = n // 2, n // 2 + n // 4
    e, s, c = stats(gs[:a]), stats(gs[a:b]), stats(gs[b:])
    paso = e[2] > 1 and e[1] > 0 and s[2] > 1 and s[1] > 0
    aprobada = paso and c[0] >= N_CIEGAS and c[1] > 0 and c[2] > 1.65
    return e, s, c, paso, aprobada


def fmt(st):
    n, roi, z = st
    return f'n={n:<4} ROI {roi * 100:+6.1f}% z {z:+5.2f}'


def main():
    d = sys.argv[1] if len(sys.argv) > 1 else 'reg'
    top = int(sys.argv[sys.argv.index('--top') + 1]) if '--top' in sys.argv else 40
    ms, n_ev, sin_res = muestras(d)
    print(f'Comité del registro de mercados (Smarkets, cuota back de cierre − {COMISION:.0%} de comisión)')
    print(f'eventos con foto de cierre: {n_ev} · sin resultado todavía: {sin_res} · apuestas evaluables: {len(ms)}')
    if not ms:
        print(f'Sin datos suficientes: cada familia necesita {N_TOTAL} apuestas con resultado (faltan {N_TOTAL} en todas).')
        return
    fams = defaultdict(list)
    for ini, fam, g in sorted(ms, key=lambda x: x[0]):
        fams[fam].append(g)
    por_dep = defaultdict(int)
    for fam, gs in fams.items():
        por_dep[fam[0]] += len(gs)
    print('apuestas por deporte: ' + ' · '.join(f'{k} {v}' for k, v in sorted(por_dep.items(), key=lambda x: -x[1])))
    listas = {f: gs for f, gs in fams.items() if len(gs) >= N_TOTAL}
    print(f'familias: {len(fams)} · con datos suficientes ({N_TOTAL}+): {len(listas)}')
    aprob, en_ciegas = [], []
    for fam, gs in listas.items():
        e, s, c, paso, ok = prueba(gs)
        if ok:
            aprob.append((fam, e, s, c))
        elif paso:
            en_ciegas.append((fam, e, s, c))
    print('\n== APROBADAS (ENTRENO z>1 · ELEGIR z>1 · CIEGAS ROI>0, z>1,65, n≥80)')
    for fam, e, s, c in sorted(aprob, key=lambda x: -x[3][2]):
        print(' ', ' | '.join(fam), '\n    ENTRENO', fmt(e), '· ELEGIR', fmt(s), '· CIEGAS', fmt(c))
    if not aprob:
        print('  ninguna')
    print('\n== Pasaron ENTRENO y ELEGIR pero NO las ciegas')
    for fam, e, s, c in sorted(en_ciegas, key=lambda x: -x[3][2])[:top]:
        print(' ', ' | '.join(fam), '· CIEGAS', fmt(c))
    if not en_ciegas:
        print('  ninguna')
    print(f'\n== Faltan datos (familias con menos de {N_TOTAL} apuestas; las {top} más cerca)')
    esperan = sorted(((N_TOTAL - len(gs), fam) for fam, gs in fams.items() if len(gs) < N_TOTAL))
    for falta, fam in esperan[:top]:
        print(f'  faltan {falta:>4}  ({len(fams[fam]):>4} de {N_TOTAL})  ' + ' | '.join(fam))
    print('\nlo que falta como mínimo por deporte (familia más avanzada de cada uno):')
    mejor = {}
    for falta, fam in esperan:
        mejor.setdefault(fam[0], falta)
    for dep in sorted(set(f[0] for f in fams)):
        print(f'  {dep}: ' + (f'faltan {mejor[dep]} en su familia más avanzada' if dep in mejor and not any(f[0] == dep for f in listas) else 'alguna familia ya tiene datos suficientes'))


if __name__ == '__main__':
    main()
