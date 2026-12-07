"""Comité NFL (7/12/2026): ¿alguna regla gana a la línea de cierre de la NFL a ciegas? Datos gratis de nflverse
(games.csv: resultado, hándicap y total de cierre con sus cuotas, descanso, división, viento, temperatura, techo).
Tres tramos: ENTRENO 2006-2015 (se eligen umbrales), ELEGIR 2016-2020 (se elige la mejor variante de cada familia) y
CIEGO 2021-2025 (examen). Aprueba: ROI > 0 y z > 1,65 a ciegas, tras z > 1 en entreno y en elegir.
Uso: python3 comite_nfl.py games.csv"""
import csv, sys, math
from collections import defaultdict
G = [r for r in csv.DictReader(open(sys.argv[1])) if r['result'] not in ('', 'NA') and r['spread_line'] not in ('', 'NA') and int(r['season']) >= 2006]
def fnum(x, d=None):
    try: return float(x)
    except: return d
def dec(am):  # cuota americana → decimal
    a = fnum(am)
    if a is None: return 1.909
    return 1 + (a / 100 if a > 0 else 100 / -a)
G.sort(key=lambda r: (r['gameday'], r['game_id']))
# Elo con margen (estilo 538), sin mirar el futuro: se guarda la previsión ANTES de actualizar
elo = defaultdict(lambda: 1500.0); temp_ant = None
for r in G:
    s = int(r['season'])
    if s != temp_ant:
        for k in list(elo): elo[k] = 1500 + 0.67 * (elo[k] - 1500)
        temp_ant = s
    h, a = r['home_team'], r['away_team']
    dif = elo[h] - elo[a] + (0 if r['location'] == 'Neutral' else 48)
    r['elo_margen'] = dif / 25.0           # puntos previstos para el local
    res = fnum(r['result'])                # local − visitante
    pe = 1 / (1 + 10 ** (-dif / 400)); y = 1 if res > 0 else 0.5 if res == 0 else 0
    mult = math.log(abs(res) + 1) * 2.2 / ((abs(dif) * 0.001 if y == 1 else -abs(dif) * 0.001) + 2.2) if res else 1
    elo[h] += 20 * mult * (y - pe); elo[a] -= 20 * mult * (y - pe)
def ap_spread(r, lado):  # lado 'H' o 'A'; spread_line = puntos que el local da (positivo = local favorito)
    res, sp = fnum(r['result']), fnum(r['spread_line'])
    m = res - sp if lado == 'H' else sp - res
    q = dec(r['home_spread_odds'] if lado == 'H' else r['away_spread_odds'])
    return None if m == 0 else (q - 1 if m > 0 else -1)
def ap_total(r, lado):
    t, tl = fnum(r['total']), fnum(r['total_line'])
    if t is None or tl is None or t == tl: return None
    q = dec(r['over_odds'] if lado == 'O' else r['under_odds'])
    return q - 1 if (t > tl) == (lado == 'O') else -1
FAM = {}
def fam(nombre, variantes):
    FAM[nombre] = variantes
# Elo contra el hándicap
fam('Elo vs hándicap', [(f'Elo−línea ≥{u}', (lambda u: lambda r: ('H' if r['elo_margen'] - fnum(r['spread_line']) >= u else 'A' if fnum(r['spread_line']) - r['elo_margen'] >= u else None, 's'))(u)) for u in (2, 3, 4, 5, 6, 8)])
fam('Descanso', [(f'descanso ≥{d} días más', (lambda d: lambda r: ('H' if fnum(r['home_rest'], 7) - fnum(r['away_rest'], 7) >= d else 'A' if fnum(r['away_rest'], 7) - fnum(r['home_rest'], 7) >= d else None, 's'))(d)) for d in (3, 4, 6)])
fam('Perro de división', [(f'no favorito de división ≥{u}', (lambda u: lambda r: (('A' if fnum(r['spread_line']) >= u else 'H' if -fnum(r['spread_line']) >= u else None) if r['div_game'] == '1' else None, 's'))(u)) for u in (3, 6, 7, 10)])
fam('Local no favorito', [(f'local recibe ≥{u}', (lambda u: lambda r: ('H' if -fnum(r['spread_line']) >= u else None, 's'))(u)) for u in (1, 3, 6, 7)])
fam('Viento → menos', [(f'viento ≥{w} → menos', (lambda w: lambda r: ('U' if r['roof'] in ('outdoors', 'open') and fnum(r['wind'], 0) >= w else None, 't'))(w)) for w in (10, 13, 15, 20)])
fam('Frío → menos', [(f'≤{t}°F → menos', (lambda t: lambda r: ('U' if r['roof'] in ('outdoors', 'open') and fnum(r['temp'], 99) <= t else None, 't'))(t)) for t in (20, 25, 32)])
fam('Total alto → menos', [(f'total ≥{t} → menos', (lambda t: lambda r: ('U' if fnum(r['total_line'], 0) >= t else None, 't'))(t)) for t in (48, 50, 52, 54)])
fam('Total bajo → más', [(f'total ≤{t} → más', (lambda t: lambda r: ('O' if 0 < fnum(r['total_line'], 0) <= t else None, 't'))(t)) for t in (37, 39, 41)])
# 7/12 (2.ª ronda del comité): combinaciones con el viento
fam('Viento → no favorito', [(f'viento ≥{w} → no favorito', (lambda w: lambda r: (('A' if fnum(r['spread_line']) > 0 else 'H') if r['roof'] in ('outdoors', 'open') and fnum(r['wind'], 0) >= w and fnum(r['spread_line']) != 0 else None, 's'))(w)) for w in (10, 13, 15)])
fam('Viento + total alto → menos', [(f'viento ≥{w} y total ≥{t} → menos', (lambda w, t: lambda r: ('U' if r['roof'] in ('outdoors', 'open') and fnum(r['wind'], 0) >= w and fnum(r['total_line'], 0) >= t else None, 't'))(w, t)) for w in (8, 10) for t in (42, 45)])
fam('Equipo de cúpula fuera con frío/viento', [(f'visitante de cúpula, viento ≥{w} → menos', (lambda w: lambda r: ('U' if r['roof'] in ('outdoors', 'open') and r['away_team'] in ('DET', 'MIN', 'NO', 'ATL', 'LV', 'ARI', 'HOU', 'IND', 'DAL', 'LA', 'LAC') and fnum(r['wind'], 0) >= w else None, 't'))(w)) for w in (8, 10)])
fam('Playoffs', [('playoffs no favorito', lambda r: (('A' if fnum(r['spread_line']) > 0 else 'H') if r['game_type'] != 'REG' else None, 's')), ('playoffs menos', lambda r: ('U' if r['game_type'] != 'REG' else None, 't'))])
def evaluar(regla, s0, s1):
    a = []
    for r in G:
        if not (s0 <= int(r['season']) <= s1): continue
        lado, m = regla(r)
        if not lado: continue
        x = ap_spread(r, lado) if m == 's' else ap_total(r, 'O' if lado == 'O' else 'U')
        if x is not None: a.append(x)
    if len(a) < 30: return (len(a), float('nan'), 0)
    mu = sum(a) / len(a); sd = (sum((x - mu) ** 2 for x in a) / (len(a) - 1)) ** .5
    return (len(a), 100 * mu, mu / sd * len(a) ** .5)
aprueban = []
print(f'partidos {len(G)} (2006-2025)\n')
for nombre, vs in FAM.items():
    filas = [(et, evaluar(f, 2006, 2015), evaluar(f, 2016, 2020), f) for et, f in vs]
    ok = [x for x in filas if x[1][2] > 1 and x[2][2] > 1]
    print(f'== {nombre}')
    for et, tr, el, _ in filas: print(f'   {et:30s} entreno {tr[1]:+5.1f}% (n {tr[0]}, z {tr[2]:+.2f}) · elegir {el[1]:+5.1f}% (n {el[0]}, z {el[2]:+.2f})')
    if not ok: print('   → ninguna variante pasa entreno y elegir\n'); continue
    et, tr, el, f = max(ok, key=lambda x: x[2][2]); ci = evaluar(f, 2021, 2025)
    print(f'   → elegida «{et}»: CIEGO 2021-25 {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f})\n')
    if ci[1] > 0 and ci[2] > 1.65: aprueban.append((nombre, et, ci))
print('APRUEBAN:', aprueban or 'ninguna')
print('\nRobustez del viento (todos los umbrales a ciegas 2021-25, y por temporada con ≥10 mph):')
for w in (8, 10, 12, 13, 15, 18):
    f = lambda r, w=w: ('U' if r['roof'] in ('outdoors', 'open') and fnum(r['wind'], 0) >= w else None, 't')
    print(f'   ≥{w:2d} mph: ciego {evaluar(f, 2021, 2025)[1]:+.1f}% (n {evaluar(f, 2021, 2025)[0]}) · todo 2006-25 {evaluar(f, 2006, 2025)[1]:+.1f}% (n {evaluar(f, 2006, 2025)[0]})')
f10 = lambda r: ('U' if r['roof'] in ('outdoors', 'open') and fnum(r['wind'], 0) >= 10 else None, 't')
print('   por temporada:', ' '.join(f"{s}:{evaluar(f10, s, s)[1]:+.0f}%" for s in range(2006, 2026)))
# ¿la línea ya descuenta el viento? total de cierre medio con y sin viento
import statistics as st
c = [fnum(r['total_line']) for r in G if r['roof'] in ('outdoors', 'open') and fnum(r['wind'], 0) >= 10 and fnum(r['total_line'])]
s = [fnum(r['total_line']) for r in G if r['roof'] in ('outdoors', 'open') and fnum(r['wind'], 0) < 10 and fnum(r['total_line'])]
print(f'   línea media con viento ≥10: {st.mean(c):.1f} · sin viento: {st.mean(s):.1f} (la casa ya baja algo la línea, pero no bastante)')
