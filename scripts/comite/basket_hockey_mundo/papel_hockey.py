#!/usr/bin/env python3
"""Papel (sin dinero ni Telegram): hockey fuera de la NHL, visitante que jugó ayer contra local descansado → gana el local (con prórroga y penaltis).

Regla CONGELADA el 23/12/2026, igual que en RESULTADO.md: el visitante empezó otro partido hace menos de 1,35 días y el local no.
Cambio decidido antes de tener partidos nuevos: entran todas las ligas del registro salvo la NHL, no solo las de RESULTADO.md.
Precio: «back» de Smarkets en la última foto antes del inicio, con un 2 % de comisión. Una apuesta por partido.
Examen ÚNICO en mayo de 2027 con los partidos desde DESDE: aprueba solo con n ≥ 80, ROI > 0 y z > 1,65.
Hasta entonces enseña solo el número de casos, no la ganancia (--examen la abre).
Uso: python3 -I papel_hockey.py <copia de la rama mercados-registro> [--examen]
"""
import collections, datetime as dt, gzip, json, math, os, re, sys

DESDE = '2026-12-23T08:00:00Z'
DIAS, COMISION, N_MIN = 1.35, 0.02, 80
MERCADO = 'Winner (including overtime & shootout)'
ts = lambda s: dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
liga = lambda x: (re.search(r'/ice-hockey/([^/]+)/', x.get('comp') or '') or [None, ''])[1]
norm = lambda s: re.sub(r'\W+', ' ', s.lower()).strip()


def leer(p):
    with gzip.open(p, 'rt') as f:
        for l in f:
            try: yield json.loads(l)
            except ValueError: pass


def equipos(nombre):
    m = re.split(r'\s+(at|vs?\.?)\s+', nombre or '')
    if len(m) != 3: return None
    return (m[0], m[2]) if m[1] == 'at' else (m[2], m[0])          # (visitante, local)


def main():
    d, examen = sys.argv[1], '--examen' in sys.argv
    ult = {}
    for f in sorted(os.listdir(os.path.join(d, 'fotos'))):
        for x in leer(os.path.join(d, 'fotos', f)):
            if x.get('dep') == 'ice_hockey_match' and x['t'] < x['inicio'] and (x['ev'] not in ult or x['t'] > ult[x['ev']]['t']): ult[x['ev']] = x
    res = {}
    for r in leer(os.path.join(d, 'resultados.jsonl.gz')): res.setdefault(r['ev'], {}).update(r.get('res') or {})
    juega, sin_nombre = collections.defaultdict(set), 0
    for x in ult.values():
        e = equipos(x['nombre'])
        if not e: sin_nombre += 1; continue
        for q in e: juega[(liga(x), norm(q))].add(ts(x['inicio']))
    casos = []
    for ev, x in ult.items():
        e, lg, t0 = equipos(x['nombre']), liga(x), ts(x['inicio'])
        if not e or lg in ('', 'nhl'): continue
        cansado = lambda q: any(0 < t0 - t < DIAS * 86400 for t in juega[(lg, norm(q))])
        if not cansado(e[0]) or cansado(e[1]): continue
        m = next((m for m in x.get('merc') or [] if m.get('n') == MERCADO), None)
        c = next((c for c in (m or {}).get('c') or [] if c.get('s') == 'home'), None)
        if not c or (c.get('back') or 0) <= 1: continue
        o = str((res.get(ev) or {}).get(str(c['id']), '')).lower()
        g = (c['back'] - 1) * (1 - COMISION) if o in ('winner', 'won', 'win') else -1.0 if o in ('loser', 'lost', 'lose') else None
        casos.append((x['inicio'], lg, x['nombre'], c['back'], g))
    casos.sort()
    nuevos = [c for c in casos if c[0] >= DESDE]
    print(f'partidos de hockey con cuota: {len(ult)} · nombre sin reconocer: {sin_nombre}')
    print(f'casos de la regla: {len(casos)} · desde {DESDE}: {len(nuevos)} ({sum(c[4] is not None for c in nuevos)} con resultado) · mínimo para el examen: {N_MIN}')
    print('por liga:', dict(collections.Counter(c[1] for c in casos).most_common(12)))
    if examen:
        g = [c[4] for c in nuevos if c[4] is not None]; n = len(g)
        if n < N_MIN: print('EXAMEN: falta muestra, no se abre'); return
        m = sum(g) / n; z = m / (math.sqrt(sum((v - m) ** 2 for v in g) / (n - 1)) / math.sqrt(n))
        print(f'EXAMEN n={n} ROI {m * 100:+.1f}% z {z:+.2f} →', 'APRUEBA' if m > 0 and z > 1.65 else 'no aprueba')


if __name__ == '__main__': main()
