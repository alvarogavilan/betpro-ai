"""Comprueba el módulo del papel con un partido inventado y con las medias del modelo. Uso: python3 prueba.py"""
import descanso as D, time
box = lambda **k: {'fieldGoalsMade-fieldGoalsAttempted': '13-30', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted': '4-12', 'freeThrowsMade-freeThrowsAttempted': '5-7', 'offensiveRebounds': '5', 'totalTurnovers': '6', 'fouls': '7', **k}
r = dict(neutral=False, box={'home': box(), 'away': box()}, eq={'home': {'pts': 35.0}, 'away': {'pts': 35.0}}, ofic=[{'n': 'X'}], pc=[])
g = []; S = dict(n=0)
ev = lambda nombre, per, reloj: dict(id='1', name='A at B', status=dict(period=per, displayClock=reloj, type=dict(state='in', name=nombre)))
L = lambda i, pc: dict(pre=dict(total=145.5, sp=-4.5), vivo=dict(total=143.5, q_under=-110, q_over=-120))
mk = lambda r: [dict(f='kalshi', linea=143.5, yes_ask=.5, no_ask=.53)]
run = lambda e: D.vuelta([e], lambda i: r, L, mk, lambda n, f: g.extend(f), lambda n: g)
assert run(ev('STATUS_IN_PROGRESS', 1, '5:00')) == 1 and not g
assert run(ev('STATUS_IN_PROGRESS', 2, '5:00')) == 0 and not g
assert run(ev('STATUS_HALFTIME', 1, '0:00')) == 1 and len(g) == 1 and g[0]['p'] is not None
run(ev('STATUS_HALFTIME', 1, '0:00')); assert len(g) == 1          # no repite enseguida
g[0]['t'] -= 400; run(ev('STATUS_HALFTIME', 1, '0:00')); assert len(g) == 2 and g[1]['foto'] == 2
x = dict(zip(D.M['F'], D.M['mu'])); assert abs(D.prevision(x)[0] - D.M['m']) < .01
x['rit'] += 12; assert D.prevision(x)[1] == 'mas' or D.prevision(x)[0] > D.M['m'] + 1   # más ritmo → más puntos
print('bien', g[0]['p'], g[0]['lado'], D.rasgos(r['box'], 35, 35, 145.5, -4.5, 73.5))
