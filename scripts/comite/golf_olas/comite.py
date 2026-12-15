"""Golf · olas de salida y viento: comité (efecto físico + traducción a mercados + protocolo ENTRENO/ELEGIR/CIEGO).
Uso: python3 -I comite.py <dir_tablas> > salida_comite.txt     (tablas de tabla.py: rondas.csv, jugadores.csv)

Medida básica, por torneo y ronda (1 y 2):  Δadj = residuo ajustado medio de la ola de mañana − el de la de tarde.
Δw = viento medio sufrido por la ola de mañana − el de la de tarde (mph). «Coste de la ola con más viento» =
signo(Δw)·Δadj: golpes que pierde cada jugador de la ola ventosa frente a la tranquila (ajustado por nivel).
"""
import os, sys, csv, math, json
from collections import defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base_golf import media, var, norm_sf  # noqa

D = sys.argv[1] if len(sys.argv) > 1 else 'tab'


def f(x):
    try:
        return float(x)
    except Exception:
        return None


R = list(csv.DictReader(open(os.path.join(D, 'rondas.csv'))))
J = list(csv.DictReader(open(os.path.join(D, 'jugadores.csv'))))
for r in R:
    r['d'] = f(r['adjM']) - f(r['adjT'])
    vm, vt = f(r['varM']) or 8, f(r['varT']) or 8
    r['se'] = math.sqrt(vm / int(r['nM']) + vt / int(r['nT']))
R.sort(key=lambda r: (r['fecha'], r['ev'], r['ronda']))


def dw(r, k):
    a, b = f(r.get(f'{k}_M')), f(r.get(f'{k}_T'))
    return None if a is None or b is None else a - b


def ols(xs, ys, ws=None):
    ws = ws or [1] * len(xs)
    sw = sum(ws); mx = sum(w * x for w, x in zip(ws, xs)) / sw; my = sum(w * y for w, y in zip(ws, ys)) / sw
    sxx = sum(w * (x - mx) ** 2 for w, x in zip(ws, xs)); sxy = sum(w * (x - mx) * (y - my) for w, x, y in zip(ws, xs, ys))
    b = sxy / sxx; a = my - b * mx
    res = [y - a - b * x for x, y in zip(xs, ys)]
    s2 = sum(w * e * e for w, e in zip(ws, res)) / (sw - 2) * len(xs) / sw
    se_b = math.sqrt(s2 / (sxx / (sw / len(xs))) / 1) if sxx else float('nan')
    # error de b con pesos normalizados
    se_b = math.sqrt(sum(w * e * e for w, e in zip(ws, res)) / (len(xs) - 2) / sxx)
    return a, b, se_b


def coste(rows, k, thr):
    """Coste medio de salir en la ola con más viento (golpes por jugador y ronda), con z."""
    xs = [(math.copysign(1, dw(r, k)) * r['d'], r['se']) for r in rows if dw(r, k) is not None and abs(dw(r, k)) >= thr]
    if len(xs) < 3:
        return len(xs), None, None, None
    m = media([x[0] for x in xs])
    se = math.sqrt(var([x[0] for x in xs]) / len(xs))
    return len(xs), m, se, m / se


def linea(nombre, n, m, se, z):
    return f'{nombre:<46} n={n:>5}  coste={m:+.3f} golpes  ee={se:.3f}  z={z:+.2f}' if m is not None else f'{nombre:<46} n={n}'


print('=' * 100)
print('GOLF · OLAS DE SALIDA Y VIENTO — comité')
print('=' * 100)
eventos = sorted(set(r['ev'] for r in R))
print(f'Rondas (torneo×ronda 1-2) con dos olas: {len(R)} · torneos {len(eventos)} · '
      f'PGA {sum(r["gira"]=="pga" for r in R)} / DP World {sum(r["gira"]=="eur" for r in R)} · '
      f'{R[0]["fecha"]} → {R[-1]["fecha"]}')
print(f'Jugador-ronda en olas: {sum(int(r["n"]) for r in R)}')
mT = [r['d'] for r in R]
print(f'\nSesgo general mañana − tarde (sin mirar el viento): {media(mT):+.3f} golpes (ee {math.sqrt(var(mT)/len(mT)):.3f}, '
      f'z {media(mT)/math.sqrt(var(mT)/len(mT)):+.2f}); negativo = la mañana puntúa mejor.')

# ---------------- 1. EFECTO FÍSICO (ERA5: lo que de verdad sopló) ----------------
print('\n' + '-' * 100 + '\n1. EFECTO FÍSICO con el viento real (ERA5, todas las rondas)\n' + '-' * 100)
for k, nom in (('era5_v', 'viento medio'), ('era5_r', 'rachas')):
    rows = [r for r in R if dw(r, k) is not None]
    if len(rows) < 10:
        print(nom, 'sin datos'); continue
    a, b, se = ols([dw(r, k) for r in rows], [r['d'] for r in rows], [1 / r['se'] ** 2 for r in rows])
    print(f'{nom}: n={len(rows)} rondas · pendiente {b:+.4f} golpes por mph de diferencia (ee {se:.4f}, z {b/se:+.2f}) · '
          f'constante (sesgo mañana) {a:+.3f}')
    for thr in (0, 2, 3, 4, 5, 6, 8):
        print('  ' + linea(f'|Δ{nom}| ≥ {thr} mph', *coste(rows, k, thr)))
# ola de 36 hoyos (grupo mañana-tarde vs tarde-mañana)
print('\nTramos de diferencia de viento (ERA5, media) y coste por ronda:')
rows = [r for r in R if dw(r, 'era5_v') is not None]
for lo, hi in ((0, 1), (1, 2), (2, 3), (3, 4), (4, 6), (6, 99)):
    s = [r for r in rows if lo <= abs(dw(r, 'era5_v')) < hi]
    print('  ' + linea(f'{lo}–{hi} mph', *coste(s, 'era5_v', 0)))

# ---------------- 2. PROTOCOLO con PREVISIÓN (lo que se sabe al apostar) ----------------
print('\n' + '-' * 100 + '\n2. PROTOCOLO con la PREVISIÓN (ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %, por fecha de torneo)\n' + '-' * 100)
fuentes = [('pr_v2', 'previsión 2 días antes, viento'), ('pr_r2', 'previsión 2 días antes, rachas'),
           ('pr_v1', 'previsión 1 día antes, viento'), ('pr_r1', 'previsión 1 día antes, rachas')]
# (la «previsión archivada» de Open-Meteo junta las últimas ejecuciones, casi a tiempo real: no se sabe al apostar → fuera)
UMBR = (2, 3, 4, 5)
variantes = []
for k, nom in fuentes:
    rows = [r for r in R if dw(r, k) is not None]
    if len(rows) < 40:
        print(f'{nom}: solo {len(rows)} rondas, no entra'); continue
    evs = sorted(set(r['ev'] for r in rows), key=lambda e: min(r['fecha'] for r in rows if r['ev'] == e))
    n = len(evs); c1, c2 = evs[int(n * .5)], evs[int(n * .75)]
    orden = {e: i for i, e in enumerate(evs)}
    tr = [r for r in rows if orden[r['ev']] < orden[c1]]
    el = [r for r in rows if orden[c1] <= orden[r['ev']] < orden[c2]]
    ci = [r for r in rows if orden[r['ev']] >= orden[c2]]
    print(f'{nom}: {len(rows)} rondas ({rows[0]["fecha"]}→{rows[-1]["fecha"]}) · entreno {len(tr)} · elegir {len(el)} · ciego {len(ci)}')
    for thr in UMBR:
        a = coste(tr, k, thr); b = coste(el, k, thr); c = coste(ci, k, thr)
        variantes.append({'k': k, 'nom': nom, 'thr': thr, 'tr': a, 'el': b, 'ci': c})
        fm = lambda x: f'n={x[0]:>3} {x[1]:+.2f} (z {x[3]:+.1f})' if x[1] is not None else f'n={x[0]:>3}   —'
        print(f'   umbral {thr} mph   ENTRENO {fm(a)}   ELEGIR {fm(b)}')
nvar = len(variantes)
aprob = [v for v in variantes if v['tr'][3] and v['tr'][3] >= 2 and v['el'][3] and v['el'][3] >= 2 and v['el'][0] >= 8]
print(f'\nVariantes probadas: {nvar} (fuente × umbral). Aprobadas (z ≥ 2 en ENTRENO y en ELEGIR, n ≥ 8 en ELEGIR): {len(aprob)} · '
      f'esperadas por azar ≈ {nvar * 0.023 * 0.023:.2f} (si no hubiera efecto)')
if aprob:
    mejor = max(aprob, key=lambda v: (v['el'][3], v['el'][0]))
    c = mejor['ci']
    print(f'ELEGIDA (máximo z en ELEGIR): {mejor["nom"]}, umbral {mejor["thr"]} mph')
    if c[1] is not None:
        print(f'CIEGO: n={c[0]} rondas · coste {c[1]:+.3f} golpes por jugador (ee {c[2]:.3f}) · z {c[3]:+.2f} · '
              f'p≈{norm_sf(c[3]):.4f}')
    print('(Solo informativo, no se usa para elegir) CIEGO de las demás aprobadas: ' + ' · '.join(
        f"{v['nom']} ≥{v['thr']}: n {v['ci'][0]} {v['ci'][1]:+.2f} z {v['ci'][3]:+.1f}" for v in aprob if v is not mejor and v['ci'][1] is not None))
    json.dump({'k': mejor['k'], 'thr': mejor['thr'], 'nom': mejor['nom']}, open(os.path.join(D, 'elegida.json'), 'w'))
else:
    mejor = None

# ---------------- 3. TRADUCCIÓN A MERCADOS (empírico, sin cuotas) ----------------
print('\n' + '-' * 100 + '\n3. ¿Cuánto mueve las probabilidades? (empírico; ola tranquila = la de menos viento PREVISTO)\n' + '-' * 100)
kk = mejor['k'] if mejor else 'pr_v1'; thr = mejor['thr'] if mejor else 3
por_ev = defaultdict(list)
for j in J:
    por_ev[j['ev']].append(j)
rr = {(r['ev'], int(r['ronda'])): r for r in R}


def topn(js, campo, n):
    """Fracción de 'top n' (con empates repartidos) por ola."""
    xs = sorted(f(j[campo]) for j in js if f(j[campo]) is not None)
    if len(xs) < n:
        return None
    lim = xs[n - 1]
    menos = sum(1 for x in xs if x < lim); igual = sum(1 for x in xs if x == lim)
    return lambda x: 1.0 if x < lim else ((n - menos) / igual if x == lim else 0.0)


for etiqueta, ronda in (('R1', 1),):
    for N in (1, 5, 10, 20):
        obs = esp = vv = 0; nr = 0
        for (ev, rd), r in rr.items():
            if rd != ronda or dw(r, kk) is None or abs(dw(r, kk)) < thr:
                continue
            calma = 'T' if dw(r, kk) > 0 else 'M'
            js = [j for j in por_ev[ev] if j['ola1'] in 'MT' and j['g1']]
            fn = topn(js, 'g1', N)
            if not fn:
                continue
            nr += 1
            share = sum(1 for j in js if j['ola1'] == calma) / len(js)
            o = sum(fn(f(j['g1'])) for j in js if j['ola1'] == calma)
            obs += o; esp += N * share; vv += N * share * (1 - share)
        if nr:
            print(f'{etiqueta} top-{N:<2}: {nr} rondas · ola tranquila esperado por su peso {esp:.1f}, real {obs:.1f} '
                  f'→ ×{obs/esp:.2f} (z {(obs-esp)/math.sqrt(vv):+.2f})')
# 36 hoyos: grupo con menos viento previsto en R1+R2
obs_c = obs_v = n_c = n_v = 0; t20 = {'c': [0, 0], 'v': [0, 0]}; nev = 0
for ev, js in por_ev.items():
    r1, r2 = rr.get((ev, 1)), rr.get((ev, 2))
    if not r1 or not r2 or dw(r1, kk) is None or dw(r2, kk) is None:
        continue
    w36 = dw(r1, kk) - dw(r2, kk)   # viento extra del grupo mañana-tarde (M en R1, T en R2)
    if abs(w36) < thr:
        continue
    nev += 1
    calma = 'T' if w36 > 0 else 'M'   # ola de R1 del grupo tranquilo
    fin = sorted(int(j['orden']) for j in js if j['orden'] not in ('', None))
    for j in js:
        if j['ola1'] not in 'MT' or j['rondas_jugadas'] in ('', None):
            continue
        g = 'c' if j['ola1'] == calma else 'v'
        t20[g][0] += 1; t20[g][1] += int(int(j['rondas_jugadas']) >= 3)
if nev:
    pc = t20['c'][1] / t20['c'][0]; pv = t20['v'][1] / t20['v'][0]
    se = math.sqrt(pc * (1 - pc) / t20['c'][0] + pv * (1 - pv) / t20['v'][0])
    print(f'Pasar el corte (36 hoyos, |Δw36| ≥ {thr}): {nev} torneos · grupo tranquilo {pc:.1%} (n {t20["c"][0]}) vs '
          f'ventoso {pv:.1%} (n {t20["v"][0]}) · diferencia {pc-pv:+.1%} (z {(pc-pv)/se:+.2f})')
