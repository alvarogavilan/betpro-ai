"""Comité UFC (8/12/2026): ¿algún especialista gana a la cuota de cierre de la UFC a ciegas?
Datos gratis y públicos: github.com/nlbair/ufc-data (6.700 combates 2013-2026 con cuota de apertura y horquilla de
cierre de BestFightOdds, edad, envergadura, guardia, ranking, división…). Los rasgos de historia (debut, racha,
inactividad, KO en el último combate, Elo) se calculan solo con combates ANTERIORES.
Tramos: ENTRENO 2013-2019 · ELEGIR 2020-2022 · CIEGO 2023-2026. Aprueba: z > 1 en entreno y en elegir, y a ciegas
ROI > 0 con z > 1,65 a la cuota media de cierre Y ROI > 0 a la peor cuota de cierre.
Uso: python3 -I comite_ufc.py ufc_all_fights_wide.csv"""
import csv, sys, math
from collections import defaultdict
def fnum(x, d=None):
    try: v = float(x); return v if v == v else d
    except: return d
def dec(am):
    a = fnum(am)
    if a is None or a == 0: return None
    return 1 + (a / 100 if a > 0 else 100 / -a)
F = []
for r in csv.DictReader(open(sys.argv[1])):
    if r['has_odds'] != 'True' or r['result_f1'] not in ('W', 'L'): continue
    q = {k: dec(r[k]) for k in ('f1_open', 'f1_close_low', 'f1_close_high', 'f2_open', 'f2_close_low', 'f2_close_high')}
    if None in q.values(): continue
    r.update(q); r['anio'] = int(r['event_year']); F.append(r)
F.sort(key=lambda r: (r['event_date'], r['fight_id']))
# historia previa de cada luchador (sin mirar el futuro) y Elo
ult, nc, racha, ko_ult, elo = {}, defaultdict(int), defaultdict(int), {}, defaultdict(lambda: 1500.0)
from datetime import date
dd = lambda s: date.fromisoformat(s[:10])
for r in F:
    a, b = r['f1_id'], r['f2_id']
    for k, i in (('1', a), ('2', b)):
        r[f'p{k}'] = nc[i]; r[f'racha{k}'] = racha[i]; r[f'ko{k}'] = ko_ult.get(i, False)
        r[f'paro{k}'] = (dd(r['event_date']) - ult[i]).days if i in ult else None
        r[f'elo{k}'] = elo[i]
    g1 = r['result_f1'] == 'W'
    pe = 1 / (1 + 10 ** ((elo[b] - elo[a]) / 400)); kf = 40 if min(nc[a], nc[b]) < 5 else 24
    elo[a] += kf * ((1 if g1 else 0) - pe); elo[b] -= kf * ((1 if g1 else 0) - pe)
    ko = r['is_finish'] in ('True', '1') and 'KO' in (r['method'] or '').upper()
    for i, gana in ((a, g1), (b, not g1)):
        nc[i] += 1; ult[i] = dd(r['event_date']); racha[i] = racha[i] + 1 if gana else 0; ko_ult[i] = ko and not gana
def cuota(r, k, modo):
    lo, hi = r[f'f{k}_close_low'], r[f'f{k}_close_high']
    return min(lo, hi) if modo == 'peor' else (lo + hi) / 2
def gana(r, k): return (r['result_f1'] == 'W') == (k == '1')
FAM = {}
def fam(n, vs): FAM[n] = vs
def lado(cond):   # cond(r, mio, rival) -> True si se apuesta por «mio»
    def f(r):
        if cond(r, '1', '2'): return '1'
        if cond(r, '2', '1'): return '2'
        return None
    return f
cm = lambda r, k: cuota(r, k, 'media')
pr = lambda r, k: 1 / cm(r, k)
fam('Favorito claro', [(f'favorito a ≤{q}', (lambda q: lado(lambda r, a, b: cm(r, a) <= q))(q)) for q in (1.2, 1.3, 1.4, 1.55)])
fam('No favorito grande', [(f'no favorito a ≥{q}', (lambda q: lado(lambda r, a, b: cm(r, a) >= q))(q)) for q in (2.5, 3.0, 4.0)])
fam('Movimiento de la línea (a favor)', [(f'su prob. sube ≥{x} pts de apertura a cierre', (lambda x: lado(lambda r, a, b: pr(r, a) - 1 / r[f'f{a}_open'] >= x / 100))(x)) for x in (4, 7, 10)])
fam('Movimiento de la línea (en contra)', [(f'su prob. baja ≥{x} pts → apostar por él', (lambda x: lado(lambda r, a, b: 1 / r[f'f{a}_open'] - pr(r, a) >= x / 100))(x)) for x in (4, 7, 10)])
fam('Más joven', [(f'≥{y} años más joven', (lambda y: lado(lambda r, a, b: fnum(r[f'f{a}_age']) is not None and fnum(r[f'f{b}_age']) is not None and fnum(r[f'f{b}_age']) - fnum(r[f'f{a}_age']) >= y))(y)) for y in (4, 6, 8)])
fam('Veterano ≥35 en contra', [(f'rival con ≥{y} años', (lambda y: lado(lambda r, a, b: fnum(r[f'f{b}_age'], 0) >= y and fnum(r[f'f{a}_age'], 99) < y))(y)) for y in (35, 37)])
fam('Envergadura', [(f'≥{c} cm más de envergadura', (lambda c: lado(lambda r, a, b: fnum(r[f'f{a}_reach_cm']) and fnum(r[f'f{b}_reach_cm']) and fnum(r[f'f{a}_reach_cm']) - fnum(r[f'f{b}_reach_cm']) >= c))(c)) for c in (8, 12, 15)])
fam('Zurdo contra diestro', [('zurdo vs diestro → zurdo', lado(lambda r, a, b: r[f'f{a}_stance'] == 'Southpaw' and r[f'f{b}_stance'] == 'Orthodox'))])
fam('Debutante en contra', [('rival debuta y él tiene ≥3 combates', lado(lambda r, a, b: r[f'p{b}'] == 0 and r[f'p{a}'] >= 3))])
fam('Inactividad en contra', [(f'rival lleva ≥{d} días sin pelear', (lambda d: lado(lambda r, a, b: (r[f'paro{b}'] or 0) >= d and (r[f'paro{a}'] or 9999) < 250))(d)) for d in (365, 500, 730)])
fam('KO en el último combate', [('rival viene de perder por KO', lado(lambda r, a, b: r[f'ko{b}'] and not r[f'ko{a}']))])
fam('Racha de victorias', [(f'racha ≥{k} y rival sin racha', (lambda k: lado(lambda r, a, b: r[f'racha{a}'] >= k and r[f'racha{b}'] == 0))(k)) for k in (3, 4, 5)])
fam('Elo contra la cuota', [(f'Elo da ≥{e} pts más que la cuota', (lambda e: lado(lambda r, a, b: r[f'p{a}'] >= 3 and r[f'p{b}'] >= 3 and 1 / (1 + 10 ** ((r[f'elo{b}'] - r[f'elo{a}']) / 400)) - pr(r, a) / (pr(r, a) + pr(r, b)) >= e / 100))(e)) for e in (5, 10, 15)])
fam('Mujeres: favorito', [(f'división femenina, favorito ≤{q}', (lambda q: lado(lambda r, a, b: r['bout_division'].startswith('womens') and cm(r, a) <= q))(q)) for q in (1.5, 1.8)])
fam('Pesos pesados: no favorito', [(f'pesado, no favorito ≥{q}', (lambda q: lado(lambda r, a, b: r['bout_division'] == 'heavyweight' and cm(r, a) >= q))(q)) for q in (2.0, 2.5)])
fam('Título: no favorito', [('combate por el título → no favorito', lado(lambda r, a, b: r['is_title_bout'] in ('True', '1') and cm(r, a) > cm(r, b)))])
fam('Con ranking contra sin ranking', [('con ranking vs sin ranking', lado(lambda r, a, b: r[f'f{a}_is_ranked'] in ('True', '1') and r[f'f{b}_is_ranked'] not in ('True', '1')))])
fam('Combate a 5 asaltos: favorito', [('5 asaltos → favorito', lado(lambda r, a, b: r['scheduled_rounds'] == '5' and cm(r, a) < cm(r, b)))])
def evaluar(regla, s0, s1, modo='media'):
    x = []
    for r in F:
        if not (s0 <= r['anio'] <= s1): continue
        k = regla(r)
        if not k: continue
        x.append(cuota(r, k, modo) - 1 if gana(r, k) else -1)
    if len(x) < 30: return (len(x), float('nan'), 0.0)
    mu = sum(x) / len(x); sd = (sum((v - mu) ** 2 for v in x) / (len(x) - 1)) ** .5
    return (len(x), 100 * mu, mu / sd * len(x) ** .5)
print(f'combates con cuota {len(F)} ({F[0]["event_date"][:4]}-{F[-1]["event_date"][:4]}) · {len(FAM)} familias, {sum(len(v) for v in FAM.values())} variantes\n')
aprueban = []
for n, vs in FAM.items():
    filas = [(et, evaluar(f, 2013, 2019), evaluar(f, 2020, 2022), f) for et, f in vs]
    print(f'== {n}')
    for et, tr, el, _ in filas: print(f'   {et:42s} entreno {tr[1]:+5.1f}% (n {tr[0]}, z {tr[2]:+.2f}) · elegir {el[1]:+5.1f}% (n {el[0]}, z {el[2]:+.2f})')
    ok = [x for x in filas if x[1][2] > 1 and x[2][2] > 1]
    if not ok: print('   → ninguna variante pasa entreno y elegir\n'); continue
    et, tr, el, f = max(ok, key=lambda x: x[2][2]); ci, cp = evaluar(f, 2023, 2026), evaluar(f, 2023, 2026, 'peor')
    print(f'   → elegida «{et}»: CIEGO 2023-26 {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f}) · a la peor cuota {cp[1]:+.1f}%\n')
    if ci[1] > 0 and ci[2] > 1.65 and cp[1] > 0: aprueban.append((n, et, round(ci[1], 1), ci[0]))
print('APRUEBAN:', aprueban or 'ninguna')
