"""Tenis a fondo · ANTES DEL PARTIDO con operaciones reales de Polymarket (ganador, total de juegos, sets y 1.er set).
Compra = primera operación real del lado elegido (≥5 $) entre −30 y −1 min del inicio programado (decisión con el precio de −30); coste p + 0,01 + 0,05·p(1−p); nulo = 0,50.
P1 nivel × precio; P2 cansancio y rodaje; P3 casa, invitados, edad; P4 superficie/altitud/pista cubierta; P5 retiradas; P6 calendario;
P7 Elo de todos los niveles + precio (ajuste mes a mes solo con el pasado); P8 juegos/sets/1.er set.
Uso: python3 -I previo.py <est.pkl> <salida.txt> [ciego]"""
import sys, os, pickle
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from collections import Counter
from motor import *
R = pickle.load(open(sys.argv[1], 'rb')); CIEGO = len(sys.argv) > 3 and sys.argv[3]; LOG = open(sys.argv[2], 'w')
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
B = Libro(); chk = Counter(); lg = lambda p: math.log(p / (1 - p))
BP = [.02, .2, .35, .5, .65, .8, .98]; bd = lambda x, cs: next((f'{a:.2f}-{b:.2f}' for a, b in zip(cs, cs[1:]) if a <= x < b), None)
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'continentes.py')).read())
SLAM_LUNES = [T(x) for x in ('2026-01-19', '2026-05-24', '2026-06-29', '2026-08-31')]
GR = lambda n: 'principal' if n in ('atp', 'wta', 'gs_m', 'gs_f') else 'menor' if n in ('challenger', 'wta125') or 'clasif' in n else 'itf' if n.startswith('itf') or n == 'utr' else None
ELO = []; DEC = -30.   # decisión 30 min antes: el precio de referencia es ANTERIOR a la compra (la 1.ª versión usaba el de −2 min y fabricaba +30 %)
for e in R:
    if not e.get('X'): chk['fuera'] += 1; continue
    if e['gana'] is None and not e['nulo']: continue
    ops = e['ml']['ops']; k = e['id']; ini = e['ini']; g = GR(e['niv']); X = e['X']; sx = 'mujeres' if e['sexo'] == 'F' else 'hombres'
    paga = lambda l: .5 if e['nulo'] else float(e['gana'] == l)
    q = ultimo(ops, DEC, 1440, 0); c = [compra(ops, l, DEC + .2, -1) for l in (0, 1)]
    if q is None: chk['sin precio en la última hora'] += 1; continue
    chk[g] += 1; pm = [q, 1 - q]; fav = 0 if q >= .5 else 1
    def pon(f, v, l, grupos=True):
        if c[l] is None: return
        B.pon(f, v, ini, k, c[l][1], paga(l))
        if grupos: B.pon(f, f'{v} [{g}]', ini, k, c[l][1], paga(l))
    # P1
    for l in (0, 1):
        if c[l]: B.pon('P1 nivel × precio', f'{e["niv"]} {bd(c[l][1], BP)}', ini, k, c[l][1], paga(l)); B.pon('P1 nivel × precio', f'{g} {sx} {bd(c[l][1], BP)}', ini, k + str(l), c[l][1], paga(l))
    # P2 cansancio y rodaje (a = jugador con el rasgo; se prueba a favor y en contra)
    for l in (0, 1):
        a, b = X[l], X[1 - l]; fa = 'fav' if l == fav else 'nofav'
        def par(f, v, cond):
            if cond: pon(f, v + ' → en contra', 1 - l); pon(f, v + ' → a favor', l); pon(f, v + f' ({fa}) → en contra', 1 - l, False); pon(f, v + f' ({fa}) → a favor', l, False)
        F = 'P2 cansancio y rodaje'
        par(F, '3 sets ayer y el rival no', a['largo_ayer'] and not b['largo_ayer'])
        par(F, '3 sets ayer y rival descansado (≥2 días)', a['largo_ayer'] and b['dias'] >= 1.9)
        par(F, '2.º partido del día y el rival no', a['n24'] >= 1 and b['n24'] == 0)
        par(F, '≥4 partidos en 4 días y rival ≤2', a['n4d'] >= 4 and b['n4d'] <= 2)
        par(F, '≥3 semanas seguidas y rival fresco', a['semanas'] >= 3 and b['semanas'] <= 1)
        par(F, '≥5 semanas seguidas', a['semanas'] >= 5 and b['semanas'] < 5)
        par(F, 'viene de otra superficie (≤10 días) y el rival no', a['sup_ant'] and e['sup2'] and a['sup_ant'] != e['sup2'] and a['dias_ant'] <= 10 and a['jug_torneo'] == 0 and b['sup_ant'] == e['sup2'])
        ca, cb, ct = CONT.get(a['pais_ant'] or ''), CONT.get(b['pais_ant'] or ''), CONT.get(e['pais'] or '')
        par(F, 'cambio de continente (≤9 días) y el rival no', ca and ct and ca != ct and a['dias_ant'] <= 9 and a['jug_torneo'] == 0 and cb == ct)
        par(F, 'de la clasificación contra debutante', a['gan_clasif'] >= 1 and not e['clasif'] and b['jug_torneo'] == 0)
        par(F, 'lucky loser (perdió la clasificación)', a['perdio_clasif'] and not e['clasif'])
        par(F, 'con partidos en el torneo contra debutante', a['jug_torneo'] >= 1 and b['jug_torneo'] == 0)
        par(F, 'parado ≥30 días y rival en activo', 30 <= a['dias'] < 999 and b['dias'] < 16)
        par(F, 'parado ≥90 días y rival en activo', 90 <= a['dias'] < 999 and b['dias'] < 16)
        par(F, 'campeón la semana pasada', a['camp'] and not b['camp'])
        par(F, 'racha ≥5 victorias contra racha perdedora', a['racha'] >= 5 and b['racha'] <= 0)
        par(F, 'racha ≥4 derrotas', a['racha'] <= -4)
        F = 'P3 casa, edad y nivel de origen'
        par(F, 'juega en su país y el rival no', a['local'] and not b['local'])
        if a['edad'] and b['edad']:
            par(F, '≤20 años contra ≥27', a['edad'] < 21 and b['edad'] >= 27); par(F, '≥33 años contra ≤25', a['edad'] >= 33 and b['edad'] < 26)
        par(F, 'viene de un nivel inferior contra uno del nivel', a['niv_ant'] in ('itf_m', 'itf_f', '15', '25', '35') and e['niv'] in ('challenger', 'wta125', 'wta', 'atp', 'wta_clasif') and b['niv_ant'] not in ('itf_m', 'itf_f', '15', '25', '35', None))
        par(F, 'baja de nivel (viene del circuito principal a Challenger/125)', a['niv_ant'] in ('atp', 'wta', 'gs_m', 'gs_f', 'A', 'M', 'G', 'P', 'PM', 'I') and e['niv'] in ('challenger', 'wta125') and b['niv_ant'] not in ('atp', 'wta', 'gs_m', 'gs_f', 'A', 'M', 'G', 'P', 'PM', 'I'))
        par(F, 'zurdo contra diestro', a['mano'] == 'L' and b['mano'] == 'R')
        F = 'P4 condiciones'
        if a['ace'] is not None and b['ace'] is not None:
            par(F, 'altitud ≥900 m: más aces que el rival (≥3 pp)', e['alt'] >= 900 and a['ace'] - b['ace'] >= .03)
            par(F, 'pista cubierta: más aces (≥3 pp)', bool(CUBIERTA.search(e['torneo'])) and a['ace'] - b['ace'] >= .03)
            par(F, 'tierra: más aces (≥3 pp)', e['sup2'] == 'clay' and a['ace'] - b['ace'] >= .03); par(F, 'hierba: más aces (≥3 pp)', e['sup2'] == 'grass' and a['ace'] - b['ace'] >= .03)
        par(F, 'altitud ≥1.500 m: sudamericano/mexicano contra otro', e['alt'] >= 1500 and (CONT.get(a['ioc'] or '') == 'SA' or a['ioc'] == 'MEX') and not (CONT.get(b['ioc'] or '') == 'SA' or b['ioc'] == 'MEX'))
        par(F, 'mejor en esta superficie que en general (Elo sup − Elo ≥60) y rival al revés', a['es'] - a['elo'] >= 60 and b['es'] - b['elo'] <= -60 and a['ns'] >= 15 and b['ns'] >= 5)
        F = 'P5 retiradas'
        par(F, 'se retiró en su último partido (≤35 días)', a['ret_ult'] and not b['ret_ult']); par(F, 'tasa de retirada ≥8 % en 2 años', a['ret'] is not None and a['ret'] >= .08 and (b['ret'] or 0) < .04)
        F = 'P6 calendario'
        pre = any(0 < s - ini < 7 * 86400 for s in SLAM_LUNES)
        par(F, 'semana previa a un Grand Slam: favorito', pre and l == fav and not e['niv'].startswith('gs')); par(F, 'semana previa a un Grand Slam, top-30', pre and (a['rank'] or 999) <= 30 and (b['rank'] or 999) > 30 and not e['niv'].startswith('gs'))
        par(F, 'noviembre: favorito', time.gmtime(ini).tm_mon in (11, 12) and l == fav)
    if min(X[0]['n'], X[1]['n']) >= 5 and .04 < q < .96: ELO.append((ini, k, e, c, q, 0. if e['gana'] == 1 else 1. if e['gana'] == 0 else None, paga, g))
    # P8 juegos, sets y 1.er set
    best = {}
    for m in e['M'].values():
        if m['tipo'] not in ('tennis_match_totals', 'tennis_set_totals', 'tennis_first_set_totals', 'tennis_first_set_winner') or not len(m['ops']): continue
        try: f = [float(x) for x in m['final']]
        except Exception: continue
        if len(f) != 2 or not (max(f) > .98 or abs(f[0] - .5) < .02): continue
        for l in (0, 1):
            z = compra(m['ops'], l, -60, -1, .1, .9)
            if not z: continue
            nom = str(m['lados'][l]).split()[0]
            if 'totals' in m['tipo']:
                v = f'{m["tipo"][7:]} {nom}'; F = 'P8 juegos, sets y 1.er set'; pc = z[1]
                if not .3 <= pc <= .7: continue
                B.pon(F, v, ini, k, pc, f[l]); B.pon(F, f'{v} {e["sup2"]}', ini, k, pc, f[l]); B.pon(F, f'{v} {g}', ini, k, pc, f[l]); B.pon(F, f'{v} {sx}', ini, k, pc, f[l]); B.pon(F, f'{v} {"igualado" if .4 < q < .6 else "desigual" if max(pm) > .75 else "medio"}', ini, k, pc, f[l])
                if e['alt'] >= 900: B.pon(F, f'{v} altitud ≥900', ini, k, pc, f[l])
                if CUBIERTA.search(e['torneo']): B.pon(F, f'{v} cubierta', ini, k, pc, f[l])
                sv = [x['saque'] for x in X]
                if None not in sv:
                    s_ = sum(sv) / 2; ref = .78 if e['sexo'] == 'M' else .63
                    B.pon(F, f'{v} {"sacan bien los dos" if s_ > ref + .04 else "sacan mal" if s_ < ref - .04 else "saque medio"}', ini, k, pc, f[l])
                if any(x['largo_ayer'] for x in X): B.pon(F, f'{v} alguno jugó 3 sets ayer', ini, k, pc, f[l])
            else:
                from base_nombres import casa
                o = casa(m['lados'], e['ml']['lados'])
                if not o: continue
                # señal: una compra real del 1.er set a t por debajo de lo que implica el ganador del partido (último cruce ANTERIOR a t);
                # apuesta: la SIGUIENTE compra real de ese lado (≥0,2 min después), no la que dio la señal
                for op in m['ops']:
                    if op[0] > -1 or op[1] != l: continue
                    pj = ultimo(ops, float(op[0]) - .01, 240, o[l])
                    if pj is None or not .1 < pj < .9: continue
                    lo, hi = 0., 1.
                    for _ in range(30):
                        s_ = (lo + hi) / 2; lo, hi = (s_, hi) if s_ * s_ * (3 - 2 * s_) < pj else (lo, s_)
                    for d in (.03, .05, .08):
                        if s_ - op[2] >= d:
                            z2 = compra(m['ops'], l, float(op[0]) + .2, 0, .1, .9)
                            if z2: B.pon('P8b 1.er set barato frente al ganador', f'≥{d:.2f} por debajo del teórico', ini, k, z2[1], f[l]); B.pon('P8b 1.er set barato frente al ganador', f'≥{d:.2f} por debajo del teórico {g}', ini, k, z2[1], f[l])
                B.pon('P8b 1.er set barato frente al ganador', f'1.er set {"favorito" if o[l] == fav else "no favorito"}', ini, k, z[1], f[l])
# P7 Elo + precio, ajuste mensual solo con el pasado
def feat(e, q):
    a, b = e['X']; E = (a['elo'] - b['elo']) / 173.7; ES = (a['es'] - b['es']) / 173.7; FO = (a['forma'] - b['forma']) / 173.7; L = lg(q)
    f_ = lambda x: [x['largo_ayer'], x['n24'] >= 1, x['n4d'] / 4, x['semanas'] / 5, min(x['dias'], 60) / 30, x['local'], x['jug_torneo'] > 0, x['ret_ult'], (x['edad'] or 25) / 10, max(-5, min(5, x['racha'])) / 5]
    return [L, .5 * E + .5 * ES - L, FO - E] + [float(u) - float(v) for u, v in zip(f_(a), f_(b))]
def ajusta(X_, y, l2=8.):
    X_ = np.array(X_, float); y = np.array(y, float); w = np.zeros(X_.shape[1]); w[0] = 1.; w0 = w.copy()
    for _ in range(25):
        p = 1 / (1 + np.exp(-X_ @ w)); g_ = X_.T @ (p - y) + l2 * (w - w0); H = (X_ * (p * (1 - p))[:, None]).T @ X_ + l2 * np.eye(len(w)); w = w - np.linalg.solve(H, g_)
    return w
ELO.sort(key=lambda r: r[0]); meses = sorted({time.strftime('%Y-%m', time.gmtime(r[0])) for r in ELO}); W = {}
FX = [feat(r[2], r[4]) for r in ELO]; mes = [time.strftime('%Y-%m', time.gmtime(r[0])) for r in ELO]
for mm in meses:
    t0 = T(mm + '-01') - 86400; ix = [i for i, r in enumerate(ELO) if r[0] < t0 and r[5] is not None]
    if len(ix) < 1500: continue
    y = [ELO[i][5] for i in ix]; W[mm] = (ajusta([FX[i][:2] for i in ix], y), ajusta([FX[i] for i in ix], y))
if W: P('pesos Elo (logit precio, Elo − logit precio) último mes:', np.round(W[max(W)][0], 3), '· combinado:', np.round(W[max(W)][1], 3))
ll = [0, 0, 0, 0]
for i, (ini, k, e, c, q, y, paga, g) in enumerate(ELO):
    if mes[i] not in W: continue
    for j, (nom, n_) in enumerate((('Elo + precio', 2), ('modelo combinado', 13))):
        p = 1 / (1 + math.exp(-float(np.dot(FX[i][:n_], W[mes[i]][j]))))
        if y is not None: ll[j] += -math.log(p if y else 1 - p)
        for l in (0, 1):
            if not c[l]: continue
            v = (p if l == 0 else 1 - p) - coste(c[l][1])
            for u in (0., .02, .04, .06):
                if v >= u: B.pon('P7 Elo de todos los niveles', f'{nom} valor ≥{u:.2f}', ini, k, c[l][1], paga(l)); B.pon('P7 Elo de todos los niveles', f'{nom} valor ≥{u:.2f} [{g}]', ini, k, c[l][1], paga(l))
    pe = 1 / (1 + math.exp(-(FX[i][0] + FX[i][1])))
    if y is not None: ll[2] += -math.log(q if y else 1 - q); ll[3] += 1
    for l in (0, 1):
        if c[l]:
            d = (pe if l == 0 else 1 - pe) - c[l][1]
            for u in (.05, .10, .15, .20):
                if d >= u: B.pon('P7b Elo puro contra el precio', f'Elo − precio ≥{u:.2f}', ini, k, c[l][1], paga(l)); B.pon('P7b Elo puro contra el precio', f'Elo − precio ≥{u:.2f} [{g} {"mujeres" if e["sexo"] == "F" else "hombres"}]', ini, k, c[l][1], paga(l))
if ll[3]: P(f'log-pérdida: precio {ll[2] / ll[3]:.4f} · Elo+precio {ll[0] / ll[3]:.4f} · combinado {ll[1] / ll[3]:.4f} (n {ll[3]})')
P(dict(chk)); r = B.examen(P, ver_ciego=CIEGO or False)
pickle.dump(r, open(sys.argv[2] + '.pkl', 'wb'))
