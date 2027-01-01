"""Regla afinada «trío que pita poco → Menos puntos» (NCAAB) para el directo. Coeficientes congelados el 25/12/2026 (coef.json,
ajustados solo con partidos anteriores al 16/12/2018). El estado se actualiza día a día: nada del mismo día entra en la puntuación."""
import gzip, json, os
AQUI = os.path.dirname(os.path.abspath(__file__))
COEF = json.load(open(os.path.join(AQUI, 'coef.json')))
K, LAM, KE, NMIN = 20.0, 0.98, 6.0, 15
METR = ('fta', 'fou')


def nuevo():
    return dict(ref={}, eq={}, liga={}, ultimo=None)


def limpio(r):
    """«Tony  Crisp» y «Tony Crisp» son la misma persona (ESPN escribe a veces dos espacios)."""
    return ' '.join(r.split())


def leer(p):
    E = json.load(gzip.open(p, 'rt')) if os.path.exists(p) else None
    for r in [x for x in E['ref'] if x != limpio(x)] if E else []:   # une lo ya guardado: carrera sumada y tendencia reciente de la ficha con más partidos
        a, b = E['ref'].pop(r), E['ref'].get(limpio(r), [0.0] * 8)
        E['ref'][limpio(r)] = [v for i in (0, 4) for v in (a[i] + b[i], a[i + 1] + b[i + 1], *max(a[i + 2:i + 4], b[i + 2:i + 4], key=lambda z: z[1]))]
    return E


def guardar(E, p):
    with gzip.open(p, 'wt') as f:
        json.dump(E, f, separators=(',', ':'))


def dia(E, partidos, temp, fecha):
    """partidos terminados de UN día: [{refs, fta, fou, eq: [local, visitante]}]"""
    t = str(temp)
    if t not in E['liga']:
        E['liga'][t] = {m: [0.0, 0] for m in METR}; E['eq'] = {t: {}}
    lg, eq = E['liga'][t], E['eq'].setdefault(t, {})
    for p in partidos:
        for i, m in enumerate(METR):
            v = p[m]
            if v is None or v != v or v <= 0 or not lg[m][1]:
                continue
            x = v - lg[m][0] / lg[m][1]
            for r in p['refs']:
                a = E['ref'].setdefault(limpio(r), [0.0] * 8); b = a[4 * i:4 * i + 4]
                a[4 * i:4 * i + 4] = [b[0] + x, b[1] + 1, b[2] * LAM + x, b[3] * LAM + 1]
            for e in p['eq']:
                c = eq.setdefault(str(e), [0.0] * 4); c[2 * i] += x; c[2 * i + 1] += 1
    for p in partidos:
        for m in METR:
            if p[m] is not None and p[m] == p[m] and p[m] > 0:
                lg[m][0] += p[m]; lg[m][1] += 1
    E['ultimo'] = str(fecha)


def prediccion(E, refs, equipos, total, handicap, temp):
    """puntos − línea que espera el modelo (None si falta historial). Se apuesta Menos si ≤ COEF['umbral']."""
    if len(refs) < 2 or total is None or handicap is None:
        return None
    R = [E['ref'].get(limpio(r), [0.0] * 8) for r in refs]
    if min(a[1] for a in R) < NMIN:
        return None
    car = [sum(a[4 * i] / (a[4 * i + 1] + K) for a in R) for i in (0, 1)]
    rec = [sum(a[4 * i + 2] / (a[4 * i + 3] + K) for a in R) for i in (0, 1)]
    Q = [E['eq'].get(str(temp), {}).get(str(e), [0.0] * 4) for e in equipos]
    eq = [sum(c[2 * i] / (c[2 * i + 1] + KE) for c in Q) for i in (0, 1)]
    x = [*rec, *car, *eq, total, abs(handicap), rec[0] * eq[0], rec[1] * eq[1]]
    return COEF['media'] + sum((v - m) / s * b for v, m, s, b in zip(x, COEF['mu'], COEF['sd'], COEF['b']))
