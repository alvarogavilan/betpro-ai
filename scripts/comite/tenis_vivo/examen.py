"""Tenis en directo · examen de las reglas del PROTOCOLO con operaciones reales de Polymarket.
Uso: python3 -I examen.py <dir.pkl> <repo> <salida.txt> [ciego]   (sin «ciego» no se imprime nada de esa fase)"""
import sys, os, re, pickle, math
AQ = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(AQ, '..', 'tenis_fondo')]
import numpy as np, pandas as pd
from collections import defaultdict, Counter
import motor
from motor import Libro, compra, fase, T, C1
O = pickle.load(open(sys.argv[1], 'rb')); REPO = sys.argv[2]; LOG = open(sys.argv[3], 'w'); CIEGO = len(sys.argv) > 4 and sys.argv[4] == 'ciego'
ESP = tuple(float(x) for x in os.environ.get('VENTANA', '1,6').split(',')); PEOR = float(os.environ.get('PEOR', '0'))
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
DIA = 86400.; lg = lambda p: math.log(min(max(p, .01), .99) / (1 - min(max(p, .01), .99))); sg = lambda x: 1 / (1 + math.exp(-x))
GR = lambda n: 'principal' if n in ('atp', 'wta', 'gs_m', 'gs_f') else 'menor' if n in ('challenger', 'wta125') or 'clasif' in n else 'itf' if n.startswith('itf') or n == 'utr' else 'otro'
B = Libro(); chk = Counter(); DET = defaultdict(list)
def pon(fam, var, o, lado, t, ops=None, paga=None):
    c = compra(o['ops'] if ops is None else ops, lado, t + ESP[0], t + ESP[1])
    if c is None: chk['sin compra'] += 1; return
    y = (.5 if o['nulo'] else float(o['gana'] == lado)) if paga is None else paga
    p = min(c[1] * (1 + PEOR), .99); n0 = len(B.P[(fam, var)]); B.pon(fam, var, o['ini'], o['id'], p, y)
    if len(B.P[(fam, var)]) > n0: DET[(fam, var)].append((o['ini'], o['torneo'], p, y, o['id'], lado))
# ---------- D: modelos entrenados con 2025 (cuota de cierre de ~21 casas)
def ajusta(X, y, l2=1.):
    X = np.asarray(X, float); y = np.asarray(y, float); b = np.zeros(X.shape[1])
    for _ in range(40):
        p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30))); st = np.linalg.solve((X.T * (p * (1 - p))) @ X + l2 * np.eye(len(b)), X.T @ (y - p) - l2 * b); b += st
        if np.abs(st).max() < 1e-7: break
    se = np.sqrt(np.diag(np.linalg.inv((X.T * (p * (1 - p))) @ X + l2 * np.eye(len(b))))); return b, se
cu = pd.read_parquet(f'{REPO}/biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet'); cu['t'] = pd.to_datetime(cu.start_time_utc, utc=True).map(lambda x: x.timestamp()); cu = cu.sort_values('t')
f1 = lambda F, pl, mar, tb, tie, hie, ed, fat: [1, F, pl, pl * F, mar, tb, tie, hie, ed / 10, fat]
f2 = lambda F, pl, dj, ed, fat: [1, F, pl, pl * F, dj, ed / 10, fat]
X1, y1, X2, y2, G, TS = [], [], [], [], [], []; UL = {}
for r in cu.itertuples():
    s = [(int(a), int(b)) for a, b in re.findall(r'(\d+)-(\d+)', re.sub(r'\([^)]*\)', ' ', str(r.score)))]; largo = lambda j: float(j in UL and r.t - UL[j][0] < 34 * 3600 and UL[j][1] >= 3)
    fw, fl = largo(r.winner_id), largo(r.loser_id); UL[r.winner_id] = UL[r.loser_id] = (r.t, len(s))
    if r.t >= T('2026-01-01') or r.best_of != 3 or len(s) not in (2, 3) or max(s[0]) < 6 or 'RET' in str(r.score).upper() or not 0 < (r.winner_close_prob or 0) < 1: continue
    F = float('wta' in r.fichero); pl = lg(r.winner_close_prob); ed = (r.winner_age or 0) - (r.loser_age or 0); ed = ed if ed == ed and r.winner_age and r.loser_age else 0.
    k = 1 if s[0][0] > s[0][1] else -1; tb = float(set(s[0]) == {6, 7}); su = str(r.surface).lower()
    X1.append(f1(F, k * pl, abs(s[0][0] - s[0][1]), tb, float('clay' in su), float('grass' in su), k * ed, k * (fw - fl))); y1.append(float(k == 1))
    G.append((F, abs(pl), sum(a + b for a, b in s))); TS.append(float(len(s) == 3))
    if len(s) == 3:
        k = 1 if s[1][0] > s[1][1] else -1; dj = sum(a - b for a, b in s[:2]); X2.append(f2(F, k * pl, k * dj, k * ed, k * (fw - fl))); y2.append(float(k == 1))
b1, e1 = ajusta(X1, y1); b2, e2 = ajusta(X2, y2)
P('Modelo tras 1.er set, n', len(y1), '| coef (z):', ' '.join(f'{n} {b:+.2f} ({b / e:+.1f})' for n, b, e in zip(('cte', 'mujer', 'previo', 'previo×mujer', 'margen', 'desempate', 'tierra', 'hierba', 'edad/10', 'ayer 3 sets'), b1, e1)))
P('Modelo al 1-1, n', len(y2), '| coef (z):', ' '.join(f'{n} {b:+.2f} ({b / e:+.1f})' for n, b, e in zip(('cte', 'mujer', 'previo', 'previo×mujer', 'juegos de más', 'edad/10', 'ayer 3 sets'), b2, e2)))
G = np.array(G); A = np.c_[np.ones(len(G)), G[:, 0], G[:, 1]]; bg = np.linalg.lstsq(A, G[:, 2], rcond=None)[0]; bs = np.linalg.lstsq(A, np.array(TS), rcond=None)[0]
# ---------- primera vuelta: memoria del torneo y umbrales de ENTRENO
O.sort(key=lambda o: o['ini']); TM = defaultdict(list); clave = lambda o: (re.sub(r'\s*Qualification\s*', '', o['torneo']), o['sexo'])
def memt(o, i, k):
    v = [x[i] for x in TM[clave(o)] if o['ini'] - 16 * DIA < x[0] and x[0] + 5 * 3600 < o['ini'] and x[i] is not None]
    return sum(v) / (len(v) + k), len(v)
for o in O:
    if o['dobles']: o['mt'] = None; continue
    o['mt'] = (memt(o, 1, 10), memt(o, 2, 10), memt(o, 3, 10)); a = b = c = None
    if o['p0'] and o['gana'] is not None:
        pf = max(o['p0'], 1 - o['p0']); fv = 0 if o['p0'] >= .5 else 1
        if pf >= .55: a = float(o['gana'] == fv) - pf
        if o['sets'] and len(o['sets']) in (2, 3) and o['niv'] != 'gs_m': w = [1, float(o['sexo'] == 'F'), abs(lg(pf))]; b = sum(x + y for x, y in o['sets']) - float(np.dot(w, bg)); c = float(len(o['sets']) == 3) - float(np.dot(w, bs))
    TM[clave(o)].append((o['ini'], a, b, c))
def corte(xs, qs): return [float(np.quantile(xs, q)) for q in qs] if len(xs) > 50 else [9e9 if q > .5 else -9e9 for q in qs]
V = [o for o in O if not o['dobles'] and o['gana'] is not None or o['nulo']]
Tr = [o for o in V if o['ini'] < C1 and o['t1'] and not o['dobles'] and o['niv'] != 'gs_m']
per = [o['mem'][1 - o['t1'][1]][0] for o in Tr if o['mem'][1 - o['t1'][1]] and o['mem'][1 - o['t1'][1]][1] >= 10]; Q_rem = corte(per, (.2, .8))
gan = [o['mem'][o['t1'][1]][2] for o in Tr if o['mem'][o['t1'][1]] and o['mem'][o['t1'][1]][3] >= 10]; Q_cer = corte(gan, (.2, .8))
dec = [abs(o['mem'][0][4] - o['mem'][1][4]) for o in Tr if o['mem'][0] and o['mem'][1] and min(o['mem'][0][5], o['mem'][1][5]) >= 10]; Q_dec = corte(dec, (.6,))[0]
Q_jue = corte([o['mt'][1][0] for o in Tr if o['mt'][1][1] >= 5], (1 / 3, 2 / 3)); Q_3s = corte([o['mt'][2][0] for o in Tr if o['mt'][2][1] >= 5], (1 / 3, 2 / 3))
P('Umbrales de ENTRENO: remontar', Q_rem, 'cerrar', Q_cer, 'decisivo', Q_dec, 'juegos', Q_jue, '3 sets', Q_3s)
SX = {'M': 'hombres', 'F': 'mujeres'}
for o in V:
    X = o['X']; g = GR(o['niv']); sx = SX[o['sexo']]; m = o['mem']
    if o['dobles']:
        if o['p0'] and max(o['p0'], 1 - o['p0']) >= .55:
            f = 0 if o['p0'] >= .5 else 1
            for mi in (60, 80): pon('E dobles', f'min {mi} → favorito', o, f, mi); pon('E dobles', f'min {mi} → no favorito', o, 1 - f, mi)
        continue
    p0 = o['p0']; f = None if p0 is None or max(p0, 1 - p0) < .55 else 0 if p0 >= .5 else 1
    if f is not None and o['mt'][0][1] >= 5:
        v = o['mt'][0][0]
        if v >= .03: pon('C4 torneo', 'min 30, favoritos por encima → favorito', o, f, 30)
        if v <= -.03: pon('C4 torneo', 'min 30, favoritos por debajo → no favorito', o, 1 - f, 30)
    if not o['t1']: continue
    t1, w1 = o['t1']; l1 = 1 - w1; s = o['sets']
    if s and (s[0][0] > s[0][1]) != (w1 == 0): s = None      # en directo el marcador real manda; aquí se descarta el dudoso
    s1 = (max(s[0]), min(s[0])) if s else None; tb = s1 == (7, 6); ed = (X[0]['edad'], X[1]['edad']) if X[0]['edad'] and X[1]['edad'] else None
    jov = None if not ed else 0 if ed[0] < ed[1] else 1; de = abs(ed[0] - ed[1]) if ed else 0
    aire = o['cub'] is not True; cal = o['temp'] is not None and o['temp'] >= 30 and aire; su = o['sup'] or ''
    chk[f'1.er set {fase(o["ini"])}'] += 1
    if f is not None:
        if w1 != f:
            for l, nom in ((f, 'favorito'), (1 - f, 'no favorito')):
                pon('A7 favorito pierde el 1.er set', f'{su or "?"} → {nom}', o, l, t1); jt = X[f]['jug_torneo']
                if jt == 0: pon('A7 favorito pierde el 1.er set', f'debut en el torneo → {nom}', o, l, t1)
                if jt >= 2: pon('A7 favorito pierde el 1.er set', f'3.er partido o más → {nom}', o, l, t1)
            if tb:
                V1 = ['todos', sx] + ([g] if g in ('principal', 'menor') else []) + (['hombres en rápida o cubierta'] if o['sexo'] == 'M' and (su == 'grass' or o['cub'] is True) else []) + (['favorito que gana ≥80 % de sus saques'] if (X[f]['saque'] or 0) >= .8 else [])
                for v in V1: pon('A1 favorito pierde el desempate', f'{v} → favorito', o, f, t1)
            if s1 and s1[0] == 6 and s1[1] <= 2:
                for v in ('todos', sx):
                    for l, nom in ((f, 'favorito'), (1 - f, 'no favorito')): pon('A2 favorito pierde 0-6 a 2-6', f'{v} → {nom}', o, l, t1)
        elif tb:
            for l, nom in ((f, 'favorito'), (1 - f, 'no favorito')): pon('A3 favorito gana el desempate', f'→ {nom}', o, l, t1)
        if o['mt'][0][1] >= 5:
            v = o['mt'][0][0]
            if v >= .03: pon('C4 torneo', 'tras 1.er set, favoritos por encima → favorito', o, f, t1)
            if v <= -.03: pon('C4 torneo', 'tras 1.er set, favoritos por debajo → no favorito', o, 1 - f, t1)
    if s1 and s1[0] == 6 and s1[1] <= 1:
        for l, nom in ((w1, 'ganador'), (l1, 'perdedor')): pon('A4 set de 6-0 o 6-1', f'{sx} → {nom}', o, l, t1)
    fa = [bool(X[i]['largo_ayer']) for i in (0, 1)]
    if fa[l1] and not fa[w1]: pon('A5 cuerpo', 'perdedor del set jugó ayer 3 sets → ganador', o, w1, t1)
    if fa[w1] and not fa[l1]: pon('A5 cuerpo', 'ganador del set jugó ayer 3 sets → perdedor', o, l1, t1)
    if de >= 7:
        pon('A5 cuerpo', f'≥7 años más joven y {"ganó" if jov == w1 else "perdió"} el set → joven', o, jov, t1)
        if t1 >= 55: pon('A5 cuerpo', '1.er set ≥55 min y ≥7 años → joven', o, jov, t1)
    if cal:
        pon('A6 calor ≥30', '→ ganador del set', o, w1, t1); pon('A6 calor ≥30', '→ perdedor del set', o, l1, t1)
        if de >= 5: pon('A6 calor ≥30', '≥5 años → joven', o, jov, t1)
    if o['niv'] != 'gs_m':
        if m[l1] and m[l1][1] >= 10:
            if m[l1][0] >= Q_rem[1]: pon('C1 memoria de remontar', 'quinto mejor → él', o, l1, t1)
            if m[l1][0] <= Q_rem[0]: pon('C1 memoria de remontar', 'quinto peor → el rival', o, w1, t1)
        if m[w1] and m[w1][3] >= 10:
            if m[w1][2] >= Q_cer[1]: pon('C3 memoria de cerrar', 'quinto mejor → él', o, w1, t1)
            if m[w1][2] <= Q_cer[0]: pon('C3 memoria de cerrar', 'quinto peor → el rival', o, l1, t1)
        for tipo, lin, ov, fin, op in o['tot']:
            try: ff = [float(x) for x in fin]
            except Exception: continue
            if len(ff) != 2 or max(ff) < .4: continue
            k, q, nom = (1, Q_jue, 'juegos') if tipo == 'tennis_match_totals' else (2, Q_3s, 'sets')
            if (tipo == 'tennis_set_totals' and lin != 2.5) or o['mt'][k][1] < 5: continue
            for cond, ld, n2 in ((o['mt'][k][0] >= q[1], ov, 'alto → más'), (o['mt'][k][0] <= q[0], 1 - ov, 'bajo → menos')):
                if cond: pon('C5 torneo, totales tras 1.er set', f'{nom} {n2}', o, ld, t1, op, ff[ld])
        if s and p0:
            x = f1(float(o['sexo'] == 'F'), lg(p0 if w1 == 0 else 1 - p0), abs(s[0][0] - s[0][1]), float(tb), float(su == 'clay'), float(su == 'grass'), (ed[w1] - ed[l1]) if ed else 0., float(fa[w1]) - float(fa[l1])); pw = sg(float(np.dot(x, b1)))
            for l, q in ((w1, pw), (l1, 1 - pw)):
                c = compra(o['ops'], l, t1 + ESP[0], t1 + ESP[1])
                if c:
                    for u in (0, .02, .04):
                        if q - motor.coste(c[1]) >= u:
                            for v in ['todos'] + ([g] if g in ('principal', 'menor') else []): pon('D modelo tras 1.er set', f'{v} ventaja ≥{u:.2f}', o, l, t1)
    # ---------- 1-1
    if o['niv'] == 'gs_m' or not o['t2'] or o['t2'][1] == w1: continue
    t2, w2 = o['t2']; l2 = 1 - w2; chk[f'1-1 {fase(o["ini"])}'] += 1
    if t2 <= t1: continue
    if s and len(s) >= 2:
        d = sum(a - b for a, b in s[:2]); dom = 0 if d > 0 else 1
        for u in (3, 5):
            if abs(d) >= u: pon('B1 domina en juegos', f'≥{u} → el que domina', o, dom, t2); pon('B1 domina en juegos', f'≥{u} → el otro', o, 1 - dom, t2)
        if abs(d) >= 3 and dom == w1: pon('B1 domina en juegos', '≥3 y acaba de perder el 2.º → el que domina', o, dom, t2)
        if (t2 - t1) / max(1, sum(s[1])) >= 7:
            pon('B6 parón en el 2.º set', '→ ganador del 2.º', o, w2, t2); pon('B6 parón en el 2.º set', '→ perdedor del 2.º', o, l2, t2)
        if p0:
            x = f2(float(o['sexo'] == 'F'), lg(p0 if w2 == 0 else 1 - p0), d if w2 == 0 else -d, (ed[w2] - ed[l2]) if ed else 0., float(fa[w2]) - float(fa[l2])); pw = sg(float(np.dot(x, b2)))
            for l, q in ((w2, pw), (l2, 1 - pw)):
                c = compra(o['ops'], l, t2 + ESP[0], t2 + ESP[1])
                if c:
                    for u in (0, .02, .04):
                        if q - motor.coste(c[1]) >= u:
                            for v in ['todos'] + ([g] if g in ('principal', 'menor') else []): pon('D modelo al 1-1', f'{v} ventaja ≥{u:.2f}', o, l, t2)
    pon('B2 1-1', f'{sx} → ganador del 2.º', o, w2, t2); pon('B2 1-1', f'{sx} → perdedor del 2.º', o, l2, t2)
    if fa[0] != fa[1]: pon('B3 cuerpo al 1-1', 'solo uno jugó ayer 3 sets → el fresco', o, 1 if fa[0] else 0, t2)
    dn = X[0]['n4d'] - X[1]['n4d']
    if abs(dn) >= 2: pon('B3 cuerpo al 1-1', '≥2 partidos más en 4 días → el fresco', o, 1 if dn > 0 else 0, t2)
    for u in (5, 8):
        if de >= u: pon('B3 cuerpo al 1-1', f'≥{u} años → joven', o, jov, t2)
    if de >= 5 and t2 >= 100: pon('B3 cuerpo al 1-1', '≥100 min y ≥5 años → joven', o, jov, t2)
    if cal:
        if de >= 3: pon('B4 calor ≥30 al 1-1', '≥3 años → joven', o, jov, t2)
        if f is not None: pon('B4 calor ≥30 al 1-1', '→ favorito', o, f, t2)
    if f is not None and g in ('principal', 'menor'): pon('B5 favorito al 1-1', f'{g} → favorito', o, f, t2); pon('B5 favorito al 1-1', f'{g} → no favorito', o, 1 - f, t2)
    if m[0] and m[1] and min(m[0][5], m[1][5]) >= 10 and abs(m[0][4] - m[1][4]) >= Q_dec: pon('C2 memoria del set decisivo', 'diferencia grande → el mejor', o, 0 if m[0][4] > m[1][4] else 1, t2)
if not CIEGO: P({k: v for k, v in chk.items() if not k.endswith(' C')})
else: P(dict(chk))
fl = B.examen(P, nmin=(60, 40, 100), ver_ciego=CIEGO)
pickle.dump((fl, dict(DET)), open(sys.argv[3] + '.pkl', 'wb'))
