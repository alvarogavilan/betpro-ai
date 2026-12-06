"""Valor sin Pinnacle (6/12/2026): football-data ya no trae Pinnacle en fixtures.csv. ¿Sirve otra referencia gratis del
mismo fichero (media del mercado «Avg», Betfair Exchange «BFE», o las dos) para la regla «Bet365 paga X % más que el precio
justo»? Umbral elegido con 2021-2024 y examinado a ciegas en 2024-2027. Uso: python3 prueba.py <carpeta csv> > salida.txt"""
import csv, glob, sys, os, math, random
D = sys.argv[1]
def f(x):
    try: v = float(x); return v if v > 1 else None
    except: return None
filas = []
for p in sorted(glob.glob(os.path.join(D, '*.csv'))):
    temp = os.path.basename(p)[:4]
    with open(p, encoding='latin-1') as fh:
        for r in csv.DictReader(fh):
            if r.get('FTR') not in ('H', 'D', 'A'): continue
            filas.append((temp, r))
def justo(r, pre):
    q = [f(r.get(pre + s)) for s in 'HDA']
    if None in q: return None
    s = sum(1 / x for x in q); return [1 / x / s for x in q]
REFS = {'pinnacle': lambda r: justo(r, 'PS'), 'media': lambda r: justo(r, 'Avg'), 'betfair_ex': lambda r: justo(r, 'BFE'),
        'media+betfair': lambda r: (lambda a, b: [(x + y) / 2 for x, y in zip(a, b)] if a and b else None)(justo(r, 'Avg'), justo(r, 'BFE'))}
def apuestas(ref, u, cmax=7, temps=None, lados='HA'):
    out = []
    for t, r in filas:
        if temps and t not in temps: continue
        j = REFS[ref](r)
        if not j: continue
        for i, lado in enumerate('HDA'):
            if lado not in lados: continue
            q = f(r.get('B365' + lado))
            if not q or q > cmax: continue
            if q * j[i] - 1 >= u: out.append((t, q, 1 if r['FTR'] == lado else 0))
    return out
def roi(a): return (sum(q * y - 1 for _, q, y in a) / len(a) * 100) if a else float('nan')
def ic(a, B=2000):
    if len(a) < 20: return (float('nan'),) * 2
    rs = sorted(sum(q * y - 1 for _, q, y in random.choices(a, k=len(a))) / len(a) * 100 for _ in range(B)); return rs[int(.05 * B)], rs[int(.95 * B)]
random.seed(1)
AJ, EX = {'2122', '2223', '2324'}, {'2425', '2526', '2627'}
print('filas', len(filas))
for lados in ('HA', 'HDA'):
    for ref in REFS:
        mejor = None
        for u in (0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.10, 0.12):
            a = apuestas(ref, u, temps=AJ, lados=lados)
            if len(a) >= 100 and (mejor is None or roi(a) > mejor[1]): mejor = (u, roi(a), len(a))
        if not mejor: print(lados, ref, 'sin apuestas suficientes'); continue
        b = apuestas(ref, mejor[0], temps=EX, lados=lados); lo, hi = ic(b)
        por = {t: roi([x for x in b if x[0] == t]) for t in sorted(EX)}
        print(f"{lados} {ref:14s} umbral {mejor[0]:.2f} | ajuste {mejor[1]:+.1f}% ({mejor[2]}) | A CIEGAS {roi(b):+.1f}% ({len(b)}) IC90 [{lo:+.1f},{hi:+.1f}] | " + ' '.join(f"{t}:{v:+.1f}" for t, v in por.items()))
print('\nTodos los umbrales (sin elegir), a ciegas 2024-2027, Bet365 frente a la media del mercado:')
for lados in ('HA', 'HDA', 'D'):
    for u in (0.0, 0.02, 0.03, 0.04, 0.05, 0.07):
        a, b = apuestas('media', u, temps=AJ, lados=lados), apuestas('media', u, temps=EX, lados=lados)
        print(f"  {lados:3s} ≥{u:.2f}: ajuste {roi(a):+.1f}% ({len(a)}) · a ciegas {roi(b):+.1f}% ({len(b)}) IC90 {tuple(round(x,1) for x in ic(b))}")
