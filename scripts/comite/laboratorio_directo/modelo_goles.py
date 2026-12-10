"""Modelo JUSTO de goles en directo (sin precios de Polymarket): P(mercado | minuto, marcador, expectativa previa).
Goles que le quedan a cada equipo hasta el descanso (min ≤ 44) y hasta el final (min ≤ 89) ~ Poisson(μ), con
log μ = regresión de Poisson por minuto M (un ajuste por minuto y horizonte) sobre:
  · casilla del marcador (goles propios 0-3+, goles del rival 0-3+: 16 casillas)
  · A «con previa»: log λ propio y log λ rival previos (de las cuotas de cierre 1X2 + Más/Menos 2,5 de football-data,
    o, en Polymarket, del precio previo de los mercados de totales/ganador)
  · B «sin previa»: log de la media de goles de la liga en los 365 días anteriores (para la tabla operativa por minuto y marcador);
    solo partidos desde 2017-18
Los mercados salen de los dos Poisson (independientes): Más de L 1ª parte / partido / 2ª parte, ambos marcan.
Ajuste cruzado en 2 mitades por id de ESPN (pliegue = id % 2): el precio justo de un partido nunca usa su propio resultado.
Calibración fuera de muestra en el tiempo: ajuste con partidos < 2025-07-01, prueba con los posteriores.
Uso: python3 -I modelo_goles.py <base_goles.jsonl.gz> <modelo_goles.json>"""
import sys, json, gzip, math, bisect
from collections import defaultdict
import numpy as np
from sklearn.linear_model import PoissonRegressor
CORTE = '2025-07-01'
DESDE_B = '2017-07-01'
HZ = {'ht': (1, 44, 46), 'ft': (1, 89, 91)}   # horizonte: minutos M válidos y minuto (exclusivo) de cierre


def lam_de_pov(p):
    """λ total con P(N ≥ 3) = p (Poisson)."""
    lo, hi = 0.2, 8.0
    for _ in range(50):
        m = (lo + hi) / 2
        if 1 - math.exp(-m) * (1 + m + m * m / 2) < p: lo = m
        else: hi = m
    return (lo + hi) / 2


def pois(k, m): return math.exp(-m) * m ** k / math.factorial(k)


def reparto(lam, pH, pA):
    """λ local y visitante (suman lam) con P(gana local)/(P(gana local)+P(gana visitante)) como en el 1X2."""
    obj = pH / (pH + pA); lo, hi = 0.02, 0.98
    for _ in range(40):
        s = (lo + hi) / 2; a, b = lam * s, lam * (1 - s)
        ph = sum(pois(i, a) * pois(j, b) for i in range(12) for j in range(i)); pa = sum(pois(i, a) * pois(j, b) for i in range(12) for j in range(i + 1, 12))
        if ph / (ph + pa) < obj: lo = s
        else: hi = s
    s = (lo + hi) / 2
    return lam * s, lam * (1 - s)


def previa(pre):
    if not pre or pre[3] is None: return None
    lam = lam_de_pov(pre[3]); return reparto(lam, pre[0], pre[2])


def estado(goles, M):
    return sum(1 for m, s in goles if m <= M and s == 'l'), sum(1 for m, s in goles if m <= M and s == 'v')


def quedan(goles, M, fin, lado):
    return sum(1 for m, s in goles if M < m < fin and s == lado)


def x_estado(gt, go):
    v = [0.0] * 16; v[min(gt, 3) * 4 + min(go, 3)] = 1.0; return v


def tasa_liga(P):
    """media de goles de la liga en los 365 días anteriores a cada partido (estrictamente antes); 2,65 si hay < 80 partidos."""
    por = defaultdict(list)
    for p in P: por[p['liga']].append(p)
    out = {}
    for liga, v in por.items():
        v.sort(key=lambda p: p['fecha']); f = [p['fecha'] for p in v]; cum = np.cumsum([0] + [p['gl'] + p['gv'] for p in v])
        for i, p in enumerate(v):
            from datetime import datetime, timedelta
            d0 = (datetime.fromisoformat(p['fecha'][:10]) - timedelta(days=365)).strftime('%Y-%m-%d')
            j = bisect.bisect_left(f, d0); n = i - j
            out[p['id']] = (cum[i] - cum[j]) / n if n >= 80 else 2.65
    return out


def filas(P, M, hz, con_previa, tl):
    fin = HZ[hz][2]; X, y = [], []
    for p in P:
        g = p['goles']; h, a = estado(g, M)
        if con_previa:
            lh, la = p['_lam']; extra_l, extra_v = [math.log(lh), math.log(la)], [math.log(la), math.log(lh)]
        else:
            t = math.log(tl[p['id']]); extra_l = extra_v = [t]
        X.append(x_estado(h, a) + extra_l + [1.0]); y.append(quedan(g, M, fin, 'l'))   # local: +1 de campo en la última columna
        X.append(x_estado(a, h) + extra_v + [0.0]); y.append(quedan(g, M, fin, 'v'))
    return np.array(X), np.array(y, dtype=float)


def ajustar(P, con_previa, tl, minutos=None):
    mod = {}
    for hz, (m0, m1, _) in HZ.items():
        for M in (minutos or range(m0, m1 + 1)):
            if not m0 <= M <= m1: continue
            X, y = filas(P, M, hz, con_previa, tl)
            r = PoissonRegressor(alpha=1e-4, fit_intercept=False, max_iter=300).fit(X, y)
            mod[f'{hz}|{M}'] = [round(float(c), 5) for c in r.coef_]
    return mod


def mu(mod, hz, M, gt, go, extra, local):
    c = mod.get(f'{hz}|{M}')
    if c is None: return None
    x = x_estado(gt, go) + list(extra) + [1.0 if local else 0.0]
    return math.exp(sum(a * b for a, b in zip(c, x)))


def cdf_mas(k_need, m):
    """P(Poisson(m) ≥ k_need)"""
    if k_need <= 0: return 1.0
    return 1 - sum(pois(i, m) for i in range(k_need))


def probs(mod, M, h, a, extra_l, extra_v, h2=None, a2=None):
    """Probabilidades de los mercados en el minuto M con marcador h-a (h2/a2: goles de la 2ª parte ya marcados, si M ≥ 46).
    extra_l/extra_v: rasgos previos de local y visitante ([log λ propio, log λ rival] o [log tasa liga])."""
    out = {}
    ml, mv = mu(mod, 'ft', M, h, a, extra_l, True), mu(mod, 'ft', M, a, h, extra_v, False)
    if ml is None: return out
    for L in (0.5, 1.5, 2.5, 3.5, 4.5, 5.5): out[f'ft{L}'] = cdf_mas(int(L + 0.5) - (h + a), ml + mv)
    out['btts'] = (1.0 if h > 0 else 1 - math.exp(-ml)) * (1.0 if a > 0 else 1 - math.exp(-mv))
    if M <= 44:
        hl, hv = mu(mod, 'ht', M, h, a, extra_l, True), mu(mod, 'ht', M, a, h, extra_v, False)
        for L in (0.5, 1.5, 2.5, 3.5): out[f'ht{L}'] = cdf_mas(int(L + 0.5) - (h + a), hl + hv)
    elif M >= 46 and h2 is not None:
        for L in (0.5, 1.5, 2.5): out[f'2h{L}'] = cdf_mas(int(L + 0.5) - (h2 + a2), ml + mv)
    return out


def resultado(p, mercado):
    g = p['goles']
    if mercado.startswith('ft'): return int(len(g) > float(mercado[2:]))
    if mercado.startswith('ht'): return int(sum(1 for m, _ in g if m < 46) > float(mercado[2:]))
    if mercado.startswith('2h'): return int(sum(1 for m, _ in g if m >= 46) > float(mercado[2:]))
    if mercado == 'btts': return int(p['gl'] > 0 and p['gv'] > 0)


def extras(p, con_previa, tl):
    if con_previa: lh, la = p['_lam']; return [math.log(lh), math.log(la)], [math.log(la), math.log(lh)]
    t = math.log(tl[p['id']]); return [t], [t]


if __name__ == '__main__':
    IN, OUT = sys.argv[1:3]
    P = [json.loads(l) for l in gzip.open(IN, 'rt')]
    for p in P:
        p['goles'] = [tuple(x) for x in p['goles']]; pv = previa(p.get('pre')); p['_lam'] = pv
    tl = tasa_liga(P)
    PA = [p for p in P if p['_lam']]
    P = [p for p in P if p['fecha'] >= DESDE_B]   # B: solo 2017-18 en adelante (antes se marcaba menos y el modelo se quedaba corto en 2025-26)
    print('partidos', len(P), '· con previa (1X2 + Más/Menos 2,5)', len(PA), flush=True)
    # ---- calibración fuera de muestra (tiempo)
    MIN_CAL = [10, 20, 24, 30, 38, 46, 55, 60, 65, 70, 75, 80]
    informe = []
    for nombre, con, base in (('A con previa', True, PA), ('B sin previa', False, P)):
        tr = [p for p in base if p['fecha'] < CORTE]; te = [p for p in base if p['fecha'] >= CORTE]
        mod = ajustar(tr, con, tl, MIN_CAL)
        cal = defaultdict(lambda: [0, 0.0, 0, 0.0])   # mercado -> n, Σp, Σy, Σ log-loss
        cal_b = defaultdict(lambda: [0, 0.0, 0])
        for p in te:
            el, ev = extras(p, con, tl)
            for M in MIN_CAL:
                h, a = estado(p['goles'], M); h2 = sum(1 for m, s in p['goles'] if 46 <= m <= M and s == 'l'); a2 = sum(1 for m, s in p['goles'] if 46 <= m <= M and s == 'v')
                for k, q in probs(mod, M, h, a, el, ev, h2, a2).items():
                    if q <= 0.02 or q >= 0.98: continue
                    y = resultado(p, k); c = cal[k]; c[0] += 1; c[1] += q; c[2] += y; c[3] += -(y * math.log(q) + (1 - y) * math.log(1 - q))
                    b = cal_b[(k, min(int(q * 10), 9))]; b[0] += 1; b[1] += q; b[2] += y
        print(f'\n=== CALIBRACIÓN fuera de muestra · {nombre} · ajuste < {CORTE} ({len(tr)} partidos) · prueba ≥ ({len(te)}) ===', flush=True)
        for k in sorted(cal):
            n, sp, sy, ll = cal[k]
            print(f'  {k:7s} n {n:6d} prob. media {sp/n:.3f} real {sy/n:.3f} dif {100*(sy-sp)/n:+.1f} pts · log-loss {ll/n:.4f}', flush=True)
            informe.append(dict(modelo=nombre, mercado=k, n=n, p=sp / n, real=sy / n))
        print('  por tramos (todas las líneas):', ' · '.join(f'{d/10:.1f}: n {sum(v[0] for (k, dd), v in cal_b.items() if dd == d)} '
              f'{sum(v[1] for (k, dd), v in cal_b.items() if dd == d)/max(1,sum(v[0] for (k, dd), v in cal_b.items() if dd == d)):.3f}→'
              f'{sum(v[2] for (k, dd), v in cal_b.items() if dd == d)/max(1,sum(v[0] for (k, dd), v in cal_b.items() if dd == d)):.3f}' for d in range(10)), flush=True)
    # ---- modelos finales con ajuste cruzado (pliegue = id % 2) y modelo completo para la tabla operativa
    salida = dict(corte=CORTE, A={}, B={})
    for nombre, con, base in (('A', True, PA), ('B', False, P)):
        for pl in (0, 1):
            otro = [p for p in base if int(p['id']) % 2 != pl]   # el modelo del pliegue pl se ajusta con el OTRO pliegue
            salida[nombre][str(pl)] = ajustar(otro, con, tl); print('ajustado', nombre, 'pliegue', pl, len(otro), flush=True)
        salida[nombre]['todo'] = ajustar(base, con, tl); print('ajustado', nombre, 'todo', flush=True)
    salida['tasa_liga_actual'] = {}
    por = defaultdict(list)
    for p in P:
        if p['fecha'] >= '2025-12-01': por[p['liga']].append(p['gl'] + p['gv'])
    salida['tasa_liga_actual'] = {k: round(sum(v) / len(v), 3) for k, v in por.items() if len(v) >= 80}
    salida['calibracion'] = informe
    json.dump(salida, open(OUT, 'w'), separators=(',', ':'))
    print('guardado', OUT, flush=True)
