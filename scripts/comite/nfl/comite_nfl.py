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
# 8/12 (3.ª ronda: «muchos especialistas»): rasgos calculados solo con partidos ANTERIORES (sin mirar el futuro)
ult_marg, ult_ats, racha_cub, qb_starts, qb_prev, ref_rec, pts = {}, {}, defaultdict(int), defaultdict(int), {}, defaultdict(lambda: [0, 0]), {}
EMA = 0.25
for r in G:
    h, a = r['home_team'], r['away_team']
    for t, lado in ((h, 'h'), (a, 'a')):
        r[f'{lado}_ult'] = ult_marg.get(t); r[f'{lado}_racha'] = racha_cub[t]
        q = r[f'{"home" if lado == "h" else "away"}_qb_id']
        r[f'{lado}_qbnuevo'] = (qb_starts[q] if q not in ('', 'NA') else 99) if qb_prev.get(t) not in (None, q) else 99
    rr = ref_rec[r['referee']]; r['ref_n'] = rr[1]; r['ref_over'] = rr[0] / rr[1] if rr[1] else None
    ph, pa = pts.get(h), pts.get(a)
    r['modelo_total'] = (ph[0] + pa[1]) / 2 + (pa[0] + ph[1]) / 2 if ph and pa else None
    # actualizar con el resultado
    res, sp = fnum(r['result']), fnum(r['spread_line']); hs, as_ = fnum(r['home_score']), fnum(r['away_score'])
    ult_marg[h], ult_marg[a] = res, -res
    cub_h = res - sp
    racha_cub[h] = racha_cub[h] + 1 if cub_h > 0 else 0; racha_cub[a] = racha_cub[a] + 1 if cub_h < 0 else 0
    for t, q in ((h, r['home_qb_id']), (a, r['away_qb_id'])):
        if q not in ('', 'NA'): qb_starts[q] += 1; qb_prev[t] = q
    t_, tl_ = fnum(r['total']), fnum(r['total_line'])
    if t_ is not None and tl_ and t_ != tl_: rr[0] += 1 if t_ > tl_ else 0; rr[1] += 1
    for t, f_, c_ in ((h, hs, as_), (a, as_, hs)):
        o = pts.get(t); pts[t] = [f_, c_] if o is None else [o[0] + EMA * (f_ - o[0]), o[1] + EMA * (c_ - o[1])]
def ap_ml(r, lado):
    res = fnum(r['result']); q = dec(r['home_moneyline'] if lado == 'H' else r['away_moneyline'])
    if res == 0 or fnum(r['home_moneyline']) is None: return None
    return q - 1 if (res > 0) == (lado == 'H') else -1
OESTE = {'SF', 'SEA', 'LA', 'LAC', 'LV', 'OAK', 'SD', 'STL'}
fam('Jueves → menos', [('jueves → menos', lambda r: ('U' if r['weekday'] == 'Thursday' and r['game_type'] == 'REG' else None, 't'))])
fam('Horario estelar → menos', [(f'empieza ≥{h}h (EE. UU.) → menos', (lambda h: lambda r: ('U' if r['gametime'] >= h else None, 't'))(h)) for h in ('19:00', '20:00')])
fam('Costa oeste a la 1 de la tarde', [('visitante del Pacífico a las 13h → local', lambda r: ('H' if r['away_team'] in OESTE and r['gametime'] <= '13:05' else None, 's'))])
fam('Favorito tras semana libre', [(f'descansa ≥{d} días y es favorito', (lambda d: lambda r: ('H' if fnum(r['home_rest'], 7) >= d and fnum(r['spread_line']) > 0 else 'A' if fnum(r['away_rest'], 7) >= d and fnum(r['spread_line']) < 0 else None, 's'))(d)) for d in (12, 13)])
fam('Gran favorito → no favorito', [(f'hándicap ≥{u} → no favorito', (lambda u: lambda r: ('A' if fnum(r['spread_line']) >= u else 'H' if -fnum(r['spread_line']) >= u else None, 's'))(u)) for u in (7, 10, 13)])
fam('Paliza la semana pasada → rebote', [(f'perdió por ≥{m} → a favor', (lambda m: lambda r: ('H' if (r['h_ult'] or 0) <= -m and int(r['week']) > 1 else 'A' if (r['a_ult'] or 0) <= -m and int(r['week']) > 1 else None, 's'))(m)) for m in (14, 20, 28)])
fam('Gran victoria → en contra', [(f'ganó por ≥{m} → en contra', (lambda m: lambda r: ('A' if (r['h_ult'] or 0) >= m and int(r['week']) > 1 else 'H' if (r['a_ult'] or 0) >= m and int(r['week']) > 1 else None, 's'))(m)) for m in (14, 20, 28)])
fam('Racha de coberturas → en contra', [(f'cubrió {k}+ seguidas → en contra', (lambda k: lambda r: ('A' if r['h_racha'] >= k else 'H' if r['a_racha'] >= k else None, 's'))(k)) for k in (3, 4, 5)])
fam('Quarterback nuevo', [(f'QB nuevo con ≤{n} partidos → en contra', (lambda n: lambda r: ('A' if r['h_qbnuevo'] <= n else 'H' if r['a_qbnuevo'] <= n else None, 's'))(n)) for n in (0, 1, 3)])
fam('Árbitro de más / de menos', [(f'árbitro con ≥{int(p*100)} % de «más» → más', (lambda p: lambda r: (('O' if r['ref_over'] >= p else 'U' if r['ref_over'] <= 1 - p else None) if r['ref_n'] >= 30 and r['ref_over'] is not None else None, 't'))(p)) for p in (0.54, 0.57, 0.60)])
fam('Modelo de puntos vs total', [(f'modelo − línea ≥{d}', (lambda d: lambda r: (('O' if r['modelo_total'] - fnum(r['total_line']) >= d else 'U' if fnum(r['total_line']) - r['modelo_total'] >= d else None) if r['modelo_total'] and fnum(r['total_line']) and int(r['week']) > 3 else None, 't'))(d)) for d in (3, 5, 7)])
fam('Cúpula → más', [(f'cúpula y total ≤{t} → más', (lambda t: lambda r: ('O' if r['roof'] in ('dome', 'closed') and 0 < fnum(r['total_line'], 0) <= t else None, 't'))(t)) for t in (44, 47, 60)])
fam('Calor → más', [(f'≥{t}°F → más', (lambda t: lambda r: ('O' if r['roof'] in ('outdoors', 'open') and fnum(r['temp'], 0) >= t else None, 't'))(t)) for t in (80, 85)])
fam('División a final de temporada → menos', [(f'división desde la semana {w} → menos', (lambda w: lambda r: ('U' if r['div_game'] == '1' and r['game_type'] == 'REG' and int(r['week']) >= w else None, 't'))(w)) for w in (12, 15)])
fam('Semana 1 → menos', [('semana 1 → menos', lambda r: ('U' if r['game_type'] == 'REG' and r['week'] == '1' else None, 't'))])
fam('Favorito claro a ganador', [(f'favorito con cuota ≤{q:.2f} → gana', (lambda q: lambda r: (('H' if dec(r['home_moneyline']) <= q else 'A' if dec(r['away_moneyline']) <= q else None) if fnum(r['home_moneyline']) is not None else None, 'm'))(q)) for q in (1.20, 1.25, 1.33)])
def elo_ml(e):
    def f(r):
        if fnum(r['home_moneyline']) is None: return (None, 'm')
        pe = 1 / (1 + 10 ** (-r['elo_margen'] * 25 / 400)); ph, pa = 1 / dec(r['home_moneyline']), 1 / dec(r['away_moneyline'])
        return ('H' if pe - ph >= e / 100 else 'A' if (1 - pe) - pa >= e / 100 else None, 'm')
    return f
fam('Elo a ganador (valor)', [(f'Elo da ≥{e} pts de prob. más que la cuota', elo_ml(e)) for e in (5, 8, 12)])
fam('Denver en casa', [('Denver local', lambda r: ('H' if r['home_team'] == 'DEN' else None, 's'))])
def evaluar(regla, s0, s1):
    a = []
    for r in G:
        if not (s0 <= int(r['season']) <= s1): continue
        lado, m = regla(r)
        if not lado: continue
        x = ap_spread(r, lado) if m == 's' else ap_ml(r, lado) if m == 'm' else ap_total(r, 'O' if lado == 'O' else 'U')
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
