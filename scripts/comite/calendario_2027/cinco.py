"""Cuentas de los diez métodos con dinero (1/01/2027; con viento y frío sumados; con frío raro, viento en contra universitario sin repetir los del frío raro; sin el viento a favor de la MLB desde el 2/01; y gran favorito universitario). Uso: cinco.py → salida_cinco.json
n = apuestas por mes vistas en las dos o tres últimas temporadas. Prudente: ventaja del auditor (viento, árbitros, pista) o un tercio de la vista (descanso, calor, frío raro), en la línea segura.
Pasado: la ventaja que dio la historia en la línea normal; no es una previsión. sd: duda sobre la ventaja prudente (compartida todo el año)."""
import json, numpy as np
M = {  # importe, cuota segura, ventaja prudente, duda, cuota normal, ventaja del pasado, {mes: n}
 'viento':   (100, 1.50, .030, .035, 1.87, .128, {9: 5, 10: 7, 11: 14, 12: 10, 1: 4}),
 'arbitros': (50, 1.70, .035, .025, 1.88, .087, {11: 71, 12: 39, 1: 61, 2: 51, 3: 27}),   # 5 de cada 6 (en 1 el trío se conoce tarde); desde el 2/01 sin los partidos con 18 o más de hándicap y con 2 puntos de margen
 'pista':    (50, 1.62, .030, .025, 1.91, .126, {11: 24, 12: 4, 3: 23}),
 'descanso': (50, 1.55, .050, .050, 1.88, .183, {11: 26, 12: 12, 1: 25, 2: 49, 3: 19}),
 'calor':    (50, 1.50, .035, .040, 1.92, .143, {4: 30, 5: 21, 6: 23, 7: 11, 8: 14, 9: 15}),
 'raro':     (50, 1.50, .050, .050, 1.88, .202, {2: 18, 3: 7, 4: 17, 5: 20, 6: 2}),
 'contra':   (50, 1.50, .065, .050, 1.88, .291, {2: 10, 3: 40, 4: 39, 5: 18}),   # 115 campos desde el 1/01
 'suma':     (50, 1.50, .045, .050, 1.88, .178, {2: 19, 3: 31, 4: 24, 5: 22}),   # viento y frío a medias, 1/01; con las normales del motor
 'primavera': (50, 1.52, .045, .050, 1.91, .207, {2: 9, 3: 38}),   # pretemporada de la MLB, 1/01: línea, temperatura y viento en una cuenta; un tercio de lo visto, menos
 'cero':     (50, 1.50, .050, .050, 1.90, .178, {8: 4, 9: 31, 10: 4, 11: 6})}   # calor: 2/01, baja de .050 a .035 (un tercio de lo visto al añadir 2022-23 y Bet365)
r = np.random.default_rng(5); N = 20000
def sim(modo, noche=1.0):
    T = np.zeros((N, 13)); met = {}
    for k, (imp, qs, v, sd, qn, vp, ns) in M.items():
        q, e = (qs, v + sd * r.standard_normal(N)) if modo == 'prudente' else (qn, np.full(N, vp)); p = np.clip((1 + e) / q, 0, .98); met[k] = 0
        for m, n in ns.items():
            n = round(n * noche) if k in ('arbitros', 'descanso') else n; g = r.binomial(n, p); x = imp * (g * q - n); T[:, m] += x; met[k] += x.mean()
    A = T.sum(1); f = lambda x: dict(media=round(x.mean()), malo=round(np.quantile(x, .1)), bueno=round(np.quantile(x, .9)), verde=round(100 * (x > 0).mean()))
    return dict(meses={m: f(T[:, m]) for m in range(1, 13)}, anual=f(A), al_mes=round(A.mean() / 12), metodos={k: round(x) for k, x in met.items()})
O = {'apuestas': {k: sum(x[6].values()) for k, x in M.items()}, 'jugado': {k: x[0] * sum(x[6].values()) for k, x in M.items()}, 'prudente': sim('prudente'), 'prudente_sin_madrugada': sim('prudente', .4), 'pasado': sim('pasado')}
json.dump(O, open(__file__.replace('cinco.py', 'salida_cinco.json'), 'w'), indent=1)
for k in ('prudente', 'prudente_sin_madrugada', 'pasado'): print(k, 'al mes', O[k]['al_mes'], 'año', O[k]['anual'], O[k]['metodos']); print('  ', {m: (x['media'], x['malo'], x['bueno'], x['verde']) for m, x in O[k]['meses'].items()})
print(O['apuestas'], sum(O['jugado'].values()))
