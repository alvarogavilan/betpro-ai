"""¿Se pueden vigilar las ligas de ESPN que hoy quedan fuera por poca historia (124 de 183)?
Idea: la tasa de goles de la 1ª parte de la liga (se aprende con TODOS sus partidos, no solo los pocos de «2 goles»)
predice cada cuánto llega el 3.er gol. Examen a ciegas: aprender hasta 2025-06-30, examinar 2025-07-01 en adelante.
Situación = primer minuto 22-26 con exactamente 2 goles; acierto = 3+ goles en la 1ª parte.
Cuota mínima simulada = la del sistema: 1,04/p, y ×1,05 en ligas solo-ESPN (colchón). ROI a esa cuota = lo que
ganaría quien entra justo a la mínima. Uso: python3 -I ligas_sin_historia.py historial_directo.jsonl informe.json"""
import sys, json, math, collections
import numpy as np
H, INF = sys.argv[1:3]
inf = json.load(open(INF)); dentro = {k for k, v in inf.items() if 'fuera' not in v}
L = [json.loads(l) for l in open(H) if l.strip()]
# calidad: ESPN no trae los minutos de gol de muchas ligas menores (Zambia, Kenia, Nigeria… 0 goles al descanso de media).
# Liga fiable = media de goles de la 1ª parte ≥ 0,85 (las ligas reales están entre 0,9 y 1,6).
_c = collections.defaultdict(lambda: [0, 0])
for r in L: _c[r['liga']][0] += r['ht']; _c[r['liga']][1] += 1
MALAS = {l for l, (s, n) in _c.items() if s / n < 0.85}
print(f'ligas sin minutos de gol fiables en ESPN: {len(MALAS)} de {len(_c)}')
L = [r for r in L if r['liga'] not in MALAS]
CORTE = '2025-07-01'
def estado(r):
    for m in range(22, 27):
        g = [t for t in r['m1'] if t <= m]
        if len(g) == 2:
            e1 = r.get('e1') or ''; dif = abs(e1[:2].count('l') - e1[:2].count('v')) if len(e1) >= 2 else None
            return m, dif
    return None
lg = lambda p: math.log(p / (1 - p)); sg = lambda x: 1 / (1 + math.exp(-x))
tr = [r for r in L if r['fecha'] < CORTE]; te = [r for r in L if r['fecha'] >= CORTE]
# base global por minuto (entrenamiento)
S = collections.defaultdict(lambda: [0, 0]); G1 = collections.defaultdict(lambda: [0, 0])
for r in tr:
    G1[r['liga']][0] += r['ht']; G1[r['liga']][1] += 1
    e = estado(r)
    if e: S[e[0]][0] += r['ht'] >= 3; S[e[0]][1] += 1
base = {m: S[m][0] / S[m][1] for m in S}
g_all = sum(v[0] for v in G1.values()) / sum(v[1] for v in G1.values())
# estados por liga (entrenamiento) para el método actual (desplazamiento propio encogido k=200)
E = collections.defaultdict(lambda: [0, 0.0, 0])
for r in tr:
    e = estado(r)
    if e: E[r['liga']][0] += r['ht'] >= 3; E[r['liga']][1] += base[e[0]]; E[r['liga']][2] += 1
def off_propio(l):
    y, b, n = E[l]
    return 0 if n == 0 else (n / (n + 200)) * (lg(min(.98, max(.02, y / n))) - lg(b / n))
# ajuste de la pendiente: logit(acierto) − logit(base) frente a log(goles 1ªP de la liga / media), en entrenamiento
xs, ys, ws = [], [], []
for l, (y, b, n) in E.items():
    if n >= 30 and G1[l][1] >= 100:
        xs.append(math.log((G1[l][0] / G1[l][1]) / g_all)); ys.append(lg(min(.98, max(.02, y / n))) - lg(b / n)); ws.append(n)
beta = float(np.polyfit(xs, ys, 1, w=np.sqrt(ws))[0]); print(f'pendiente (entrenamiento, {len(xs)} ligas): {beta:.2f}')
def off_prior(l, k=20):   # goles de la 1ª parte encogidos hacia la media con k partidos
    s, n = G1[l]; rate = (s + k * g_all) / (n + k) if n else g_all
    return beta * math.log(rate / g_all)
def ex(nombre, fsel, foff, colchon):
    n = y = 0; pnl = 0.0; ll = 0.0; ps = []
    for r in te:
        if not fsel(r['liga']): continue
        e = estado(r)
        if not e: continue
        p = sg(lg(base[e[0]]) + foff(r['liga'])); q = 1.04 / p * colchon; yy = r['ht'] >= 3
        n += 1; y += yy; pnl += (q - 1) if yy else -1; ll += -math.log(p if yy else 1 - p); ps.append(p)
    if n: print(f'{nombre:58s} n={n:5d} acierto {100*y/n:5.1f}% previsto {100*np.mean(ps):5.1f}% · ROI a la mínima {100*pnl/n:+5.1f}% · logloss {ll/n:.4f}')
ntr = {l: G1[l][1] for l in G1}
grupos = {'DENTRO (las 59 vigiladas de ESPN)': lambda l: l in dentro,
          'FUERA con ≥ 30 partidos de entreno': lambda l: l not in dentro and ntr.get(l, 0) >= 30,
          'FUERA con < 30 partidos de entreno': lambda l: l not in dentro and ntr.get(l, 0) < 30}
for gname, f in grupos.items():
    print('==', gname)
    ex('  global (sin nada de la liga), colchón 5 %', f, lambda l: 0, 1.05)
    ex('  desplazamiento propio k=200 (método actual), colchón 5 %', f, off_propio, 1.05)
    ex('  goles 1ª parte de la liga (nuevo), colchón 5 %', f, off_prior, 1.05)
    ex('  goles 1ª parte + propio, colchón 5 %', f, lambda l: off_prior(l) + off_propio(l), 1.05)
    ex('  goles 1ª parte + propio, colchón 10 %', f, lambda l: off_prior(l) + off_propio(l), 1.10)
