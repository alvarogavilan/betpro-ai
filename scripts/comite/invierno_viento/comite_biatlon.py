"""Biatlón · comité: ¿el viento en la hora de tiro de cada biatleta cuesta fallos y puestos? y ¿se puede anticipar con la
previsión por franja de salida?  Uso: python3 -I comite_biatlon.py <tabla.csv> > salida_biatlon.txt

1) Efecto físico (dentro de cada carrera): fallos_i − fallos esperados (tasa del biatleta en sus OTRAS carreras), centrado
   por carrera, frente a (viento en su hora de tiro − media de la carrera). Error con conglomerados por carrera.
   Igual con el puesto (percentil 0-1, 0 = ganador) frente al nivel del biatleta (percentil medio en otras carreras).
2) Regla de apuesta (solo información previa): previsión del día anterior (pr1, 2023-06+) o archivada (hf, 2022+) del viento
   en la hora de tiro de la 1.ª mitad de dorsales frente a la 2.ª. Si |Δ| ≥ umbral, «a favor de la mitad tranquila».
   Medida por carrera: percentil residual medio de la mitad ventosa − tranquila (positivo = la ventosa queda peor),
   y cara a cara de pares parejos (|nivel| < 0,05) de mitades distintas: % que gana el de la mitad tranquila.
   ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha de carrera; se elige la variante en ELEGIR.
"""
import sys, csv, math, random
from collections import defaultdict

R = list(csv.DictReader(open(sys.argv[1])))
f = lambda x: float(x) if x not in ('', None) else None
for r in R:
    r['fallos'] = int(r['fallos']); r['disparos'] = int(r['disparos']); r['N'] = int(r['N']); r['rank'] = int(r['rank'])
    r['pct'] = (r['rank'] - 1) / max(r['N'] - 1, 1)
    r['id'] = r['nombre'] + '|' + r['nat']
print(f'Filas biatleta-carrera: {len(R)} · carreras: {len({r["ruta"] for r in R})} · biatletas: {len({r["id"] for r in R})}')
print('Por nivel/disciplina:', dict(sorted(defaultdict(int, {(k): sum(1 for r in R if (r["nivel"], r["disc"]) == k) for k in {(r["nivel"], r["disc"]) for r in R}}).items())))

# nivel del biatleta (deja fuera la carrera propia)
A = defaultdict(lambda: [0, 0, 0.0, 0])
for r in R:
    a = A[r['id']]; a[0] += r['fallos']; a[1] += r['disparos']; a[2] += r['pct']; a[3] += 1
for r in R:
    a = A[r['id']]
    if a[3] >= 6:
        r['p_fallo'] = (a[0] - r['fallos']) / (a[1] - r['disparos'])
        r['nivel_pct'] = (a[2] - r['pct']) / (a[3] - 1)
    else:
        r['p_fallo'] = None
C = defaultdict(list)
for r in R:
    if r['p_fallo'] is not None:
        r['res_f'] = r['fallos'] - r['disparos'] * r['p_fallo']
        r['res_p'] = r['pct'] - r['nivel_pct']
        C[r['ruta']].append(r)


def efecto(campo, y, rutas=None, por10=True):
    """pendiente de y centrado sobre x centrado (por carrera), EE por conglomerados de carrera."""
    num = den = 0.0; grupos = []
    for ru, rs in C.items():
        if rutas is not None and ru not in rutas:
            continue
        rs = [r for r in rs if f(r.get(campo)) is not None]
        if len(rs) < 20:
            continue
        mx = sum(f(r[campo]) for r in rs) / len(rs); my = sum(r[y] for r in rs) / len(rs)
        xs = [f(r[campo]) - mx for r in rs]; ys = [r[y] - my for r in rs]
        if max(xs) - min(xs) < 1e-9:
            continue
        grupos.append((xs, ys)); num += sum(a * b for a, b in zip(xs, ys)); den += sum(a * a for a in xs)
    if not grupos or den == 0:
        return None
    b = num / den
    v = sum(sum(a * (yy - b * a) for a, yy in zip(xs, ys)) ** 2 for xs, ys in grupos) / den ** 2
    n = sum(len(xs) for xs, _ in grupos)
    return b, math.sqrt(v), n, len(grupos), math.sqrt(den / n)


print('\n== 1) Efecto físico (dentro de la carrera, ajustado por el nivel del biatleta) ==')
print('pendiente por m/s · EE (conglomerado carrera) · z · n biatleta-carrera · carreras · DE del viento dentro de carrera')
for disc in sorted({r['disc'] for r in R}):
    rutas = {ru for ru, rs in C.items() if rs[0]['disc'] == disc}
    for campo in ('era5_w', 'era5_g', 'hf_w', 'hf_g', 'pr1_w', 'pr1_g', 'med_w'):
        for y, nom in (('res_f', 'fallos'), ('res_p', 'percentil')):
            e = efecto(campo, y, rutas)
            if e:
                b, se, n, k, sd = e
                print(f'  {disc:6s} {campo:7s} {nom:10s} b={b:+.4f} EE={se:.4f} z={b / se:+.2f} n={n} carreras={k} DEviento={sd:.2f}')

# entre carreras: viento medio de la carrera → fallos medios (contexto: el campo entero)
print('\n  Entre carreras (contexto): fallos por cada 10 disparos frente al viento medio de la carrera (era5_g)')
xs, ys = [], []
for ru, rs in C.items():
    v = [f(r['era5_g']) for r in rs if f(r['era5_g']) is not None]
    if len(v) >= 20:
        xs.append(sum(v) / len(v)); ys.append(10 * sum(r['fallos'] for r in rs) / sum(r['disparos'] for r in rs))
if len(xs) > 10:
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    b = sum((a - mx) * (c - my) for a, c in zip(xs, ys)) / sum((a - mx) ** 2 for a in xs)
    res = [c - my - b * (a - mx) for a, c in zip(xs, ys)]
    se = math.sqrt(sum(e * e for e in res) / (len(xs) - 2) / sum((a - mx) ** 2 for a in xs))
    print(f'  b={b:+.3f} fallos/10 disparos por m/s de racha · z={b / se:+.2f} · carreras={len(xs)} · media {my:.2f} fallos/10')

# 2) regla con la previsión por mitad de dorsales
print('\n== 2) Regla de apuesta con la previsión (mitad de dorsales con más viento previsto) ==')
carr = []
for ru, rs in C.items():
    rs = sorted(rs, key=lambda r: int(r['bib']))
    if len(rs) < 30:
        continue
    med = int(rs[len(rs) // 2]['bib'])
    carr.append((rs[0]['dia'], ru, rs, med))
carr.sort()


def senal(rs, med, campo):
    a = [f(r[campo]) for r in rs if int(r['bib']) <= med and f(r[campo]) is not None]
    b = [f(r[campo]) for r in rs if int(r['bib']) > med and f(r[campo]) is not None]
    if len(a) < 10 or len(b) < 10:
        return None
    return sum(b) / len(b) - sum(a) / len(a)  # >0: la 2.ª mitad tiene más viento


def medir(lista, campo, thr):
    efs, pares_g, pares_n = [], 0, 0
    for dia, ru, rs, med in lista:
        d = senal(rs, med, campo)
        if d is None or abs(d) < thr:
            continue
        vent = [r for r in rs if (int(r['bib']) > med) == (d > 0)]
        calm = [r for r in rs if (int(r['bib']) > med) != (d > 0)]
        efs.append(sum(r['res_p'] for r in vent) / len(vent) - sum(r['res_p'] for r in calm) / len(calm))
        for x in calm:
            for y in vent:
                if abs(x['nivel_pct'] - y['nivel_pct']) < 0.05:
                    pares_n += 1; pares_g += x['rank'] < y['rank']
    if len(efs) < 3:
        return None
    m = sum(efs) / len(efs); sd = math.sqrt(sum((e - m) ** 2 for e in efs) / (len(efs) - 1)) or 1e-9
    return len(efs), m, m / (sd / math.sqrt(len(efs))), pares_n, (pares_g / pares_n if pares_n else float('nan'))


VARS = [(c, t) for c in ('pr1_w', 'pr1_g', 'hf_w', 'hf_g') for t in (0.15, 0.3, 0.6)]  # la diferencia entre mitades rara vez pasa de 0,5 m/s
for fuente in ('pr1', 'hf', 'era5', 'med'):
    lst = [c for c in carr if any(f(r.get(fuente + '_w')) is not None for r in c[2])]
    if len(lst) < 12:
        print(f'  {fuente}: pocas carreras con previsión ({len(lst)})'); continue
    n = len(lst); E, S, Cg = lst[:n // 2], lst[n // 2:3 * n // 4], lst[3 * n // 4:]
    print(f'\n  Fuente {fuente}: carreras {n} ({lst[0][0]} → {lst[-1][0]}); ENTRENO {len(E)} · ELEGIR {len(S)} · CIEGO {len(Cg)} (desde {Cg[0][0]})')
    print('  variante          | ENTRENO n, Δpct, z, pares, %calma gana | ELEGIR ... | CIEGO ...')
    mejor = None
    if fuente in ('era5', 'med'):
        print('  (referencia NO apostable: viento real/medido, solo para ver si la mitad ventosa pierde de verdad)')
    vs = [v for v in VARS if v[0].startswith(fuente)] or [(fuente + '_' + k, t) for k in (('w', 'g') if fuente == 'era5' else ('w',)) for t in (0.15, 0.3, 0.6)]
    for campo, thr in vs:
        fil = []
        for parte in (E, S, Cg):
            m = medir(parte, campo, thr)
            fil.append('   —   ' if not m else f'{m[0]:3d} {m[1]:+.3f} z{m[2]:+.2f} {m[3]:5d} {100 * m[4]:.1f}%')
        ms = medir(S, campo, thr)
        if ms and (mejor is None or ms[2] > mejor[0]):
            mejor = (ms[2], campo, thr)
        print(f'  {campo:6s} ≥{thr:4.2f} m/s | ' + ' | '.join(fil))
    if mejor:
        m = medir(Cg, mejor[1], mejor[2])
        print(f'  Elegida en ELEGIR: {mejor[1]} ≥{mejor[2]} → CIEGO: ' + ('sin datos' if not m else
              f'carreras {m[0]}, la mitad ventosa queda {100 * m[1]:+.1f} puntos de percentil peor, z {m[2]:+.2f}; pares parejos {m[3]}, gana el de la mitad tranquila {100 * m[4]:.1f}%'))
print(f'\nVariantes de regla probadas: {len(VARS)} apostables (por azar, con z>1,65 a ciegas, se esperaría ~{0.05 * len(VARS):.1f}).')
