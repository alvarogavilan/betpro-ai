"""Saltos · comité: ¿la compensación de viento de la FIS se queda corta (Aldrin 2015)? y ¿sirve para apostar?
Uso: python3 -I comite_saltos.py <saltos.csv> > salida_saltos.txt

1) Efecto físico: puntos de la ronda centrados por prueba-ronda y menos el nivel del saltador (media en sus OTRAS rondas),
   divididos por el factor de viento de cara de esa prueba (puntos por m/s) → unidades «m/s de compensación».
   Pendiente sobre el viento [m/s] centrado: 0 = compensación justa; +0,48 = falta un 48 % (lo que estimó Aldrin para cara).
   Por tramos: viento de cara (>0) y de cola (<0). EE por conglomerados de prueba. ENTRENO/ELEGIR/CIEGO por fecha.
2) ¿Se repite el viento? correlación del viento (centrado) de un saltador en la 1.ª y la 2.ª ronda.
3) Regla en directo tras la 1.ª ronda (cara a cara a resultado final): «suerte de viento» de la 1.ª ronda = b · factor ·
   viento centrado (b del ENTRENO). En los pares de finalistas en los que restar esa suerte da la vuelta al orden de la
   1.ª ronda, ¿cuántas veces gana al final el que iba detrás pero con peor viento?
"""
import sys, csv, math
from collections import defaultdict

R = list(csv.DictReader(open(sys.argv[1])))
F = lambda x: float(x) if x not in ('', None) else None
R = [r for r in R if F(r['f_cara']) and r['dia']]
for r in R:
    for k in ('total', 'viento', 'f_cara', 'f_cola', 'p_viento', 'p_dist', 'p_jueces', 'p_puerta'):
        r[k] = F(r[k])
    r['rr'] = r['raceid'] + '|' + r['ronda']; r['id'] = r['nombre'] + '|' + r['nsa']
G = defaultdict(list)
for r in R:
    G[r['rr']].append(r)
for rr, rs in G.items():
    my = sum(r['total'] for r in rs) / len(rs); mw = sum(r['viento'] for r in rs) / len(rs)
    for r in rs:
        r['yc'] = (r['total'] - my) / r['f_cara']; r['wc'] = r['viento'] - mw
A = defaultdict(list)
for r in R:
    A[r['id']].append(r['yc'])
for r in R:
    a = A[r['id']]
    r['lvl'] = (sum(a) - r['yc']) / (len(a) - 1) if len(a) >= 6 else None
for rr, rs in G.items():
    v = [r['lvl'] for r in rs if r['lvl'] is not None]
    ml = sum(v) / len(v) if v else 0
    for r in rs:
        r['res'] = r['yc'] - (r['lvl'] - ml) if r['lvl'] is not None else None
pruebas = sorted({(r['dia'], r['raceid']) for r in R})
n = len(pruebas); corte = [pruebas[n // 2][0], pruebas[3 * n // 4][0]] if n > 8 else ['9', '9']
parte = lambda d: 'ENTRENO' if d < corte[0] else ('ELEGIR' if d < corte[1] else 'CIEGO')
print(f'Saltos: {len(R)} · pruebas: {n} ({pruebas[0][0]} → {pruebas[-1][0]}) · saltadores: {len(A)} · cortes ELEGIR {corte[0]}, CIEGO {corte[1]}')


def reg(rows, xs_f):
    """OLS sin constante sobre variables centradas por prueba-ronda; EE por conglomerado de prueba (k = 1 o 2 regresores)."""
    rows = [r for r in rows if r['res'] is not None]
    by = defaultdict(list)
    for r in rows:
        by[r['rr']].append(r)
    X, Y, C = [], [], []
    for rr, rs in by.items():
        xs = [xs_f(r) for r in rs]; k = len(xs[0])
        m = [sum(x[j] for x in xs) / len(xs) for j in range(k)]; my = sum(r['res'] for r in rs) / len(rs)
        for r, x in zip(rs, xs):
            X.append([x[j] - m[j] for j in range(k)]); Y.append(r['res'] - my); C.append(r['raceid'])
    k = len(X[0])
    XtX = [[sum(x[i] * x[j] for x in X) for j in range(k)] for i in range(k)]
    Xty = [sum(x[i] * y for x, y in zip(X, Y)) for i in range(k)]
    if k == 1:
        inv = [[1 / XtX[0][0]]]
    else:
        d = XtX[0][0] * XtX[1][1] - XtX[0][1] ** 2
        inv = [[XtX[1][1] / d, -XtX[0][1] / d], [-XtX[1][0] / d, XtX[0][0] / d]]
    b = [sum(inv[i][j] * Xty[j] for j in range(k)) for i in range(k)]
    sc = defaultdict(lambda: [0.0] * k)
    for x, y, c in zip(X, Y, C):
        e = y - sum(bj * xj for bj, xj in zip(b, x))
        for j in range(k):
            sc[c][j] += x[j] * e
    M = [[sum(s[i] * s[j] for s in sc.values()) for j in range(k)] for i in range(k)]
    V = [[sum(inv[i][a] * M[a][c] * inv[c][j] for a in range(k) for c in range(k)) for j in range(k)] for i in range(k)]
    return b, [math.sqrt(V[i][i]) for i in range(k)], len(X), len(sc)


print('\n== 1) ¿Compensación de viento corta? (pendiente en fracción del factor de viento de cara; 0 = justa) ==')
for nom, rows in [('TODO', R)] + [(p, [r for r in R if parte(r['dia']) == p]) for p in ('ENTRENO', 'ELEGIR', 'CIEGO')] + \
        [('hombres', [r for r in R if r['gen'] == 'M']), ('mujeres', [r for r in R if r['gen'] == 'W'])]:
    if len(rows) < 200:
        continue
    b, se, nn, k = reg(rows, lambda r: [r['wc']])
    b2, se2, _, _ = reg(rows, lambda r: [max(r['viento'], 0), min(r['viento'], 0)])
    print(f'  {nom:8s} lineal b={b[0]:+.3f} (z {b[0] / se[0]:+.2f}) · cara b={b2[0]:+.3f} (z {b2[0] / se2[0]:+.2f}) · '
          f'cola b={b2[1]:+.3f} (z {b2[1] / se2[1]:+.2f}) · saltos {nn} · pruebas {k}')
fc = [r['f_cara'] for r in R]; mfc = sum(fc) / len(fc)
b_e = reg([r for r in R if parte(r['dia']) == 'ENTRENO'], lambda r: [r['wc']])[0][0]
print(f'  Lectura: con b={b_e:+.3f} (ENTRENO) un saltador con 0,5 m/s más de cara que la media gana {b_e * 0.5 * mfc:+.1f} puntos netos '
      f'(factor medio {mfc:.1f} pts por m/s).')
sd = math.sqrt(sum(r['wc'] ** 2 for r in R) / len(R)); print(f'  DE del viento dentro de una ronda: {sd:.2f} m/s → «suerte» típica ±{abs(b_e) * sd * mfc:.1f} puntos por salto')

print('\n== 2) ¿El viento se repite para el mismo saltador entre rondas? ==')
P = defaultdict(dict)
for r in R:
    P[(r['raceid'], r['id'])][r['ronda']] = r
pp = [(v['1']['wc'], v['2']['wc']) for v in P.values() if '1' in v and '2' in v]
if len(pp) > 10:
    mx = sum(a for a, _ in pp) / len(pp); my = sum(b for _, b in pp) / len(pp)
    c = sum((a - mx) * (b - my) for a, b in pp) / math.sqrt(sum((a - mx) ** 2 for a, _ in pp) * sum((b - my) ** 2 for _, b in pp))
    print(f'  pares R1-R2: {len(pp)} · correlación {c:+.3f} (z ≈ {c * math.sqrt(len(pp)):+.1f})')

print('\n== 3) Regla en directo tras la 1.ª ronda: «el que va detrás con peor viento» gana el cara a cara final ==')
fin = defaultdict(list)
for (rid, idd), v in P.items():
    if '1' in v and '2' in v:
        fin[rid].append((v['1']['total'], v['1']['total'] + v['2']['total'], v['1']['wc'] * v['1']['f_cara'], v['1']['dia']))


def regla(dias, umbral, b):
    g = t = 0
    for rid, js in fin.items():
        if not js or parte(js[0][3]) not in dias:
            continue
        for i in range(len(js)):
            for j in range(i + 1, len(js)):
                a, c = js[i], js[j]
                if a[0] < c[0]:
                    a, c = c, a  # a va delante tras R1
                bruto = a[0] - c[0]; suerte = b * (a[2] - c[2])  # puntos regalados de más a «a» respecto a «c»
                if bruto > 0 and suerte - bruto >= umbral:
                    t += 1; g += c[1] > a[1]
    return g, t


for umbral in (0, 2, 4, 6):
    fila = []
    for p in ('ENTRENO', 'ELEGIR', 'CIEGO'):
        g, t = regla({p}, umbral, b_e)
        fila.append(f'{p} {g}/{t} = {100 * g / t:.1f} %' if t else f'{p} —')
    print(f'  suerte − ventaja ≥ {umbral} pts: ' + ' · '.join(fila))
print('  (50 % = la suerte de viento de la R1 se corrige del todo en la R2; >50 % = gana el que iba detrás. El precio real del cara a'
      ' cara en directo no está disponible gratis: solo papel.)')
print('\nVariantes probadas en la regla: 4 umbrales (por azar ~0,2 con z>1,65 a ciegas).')
