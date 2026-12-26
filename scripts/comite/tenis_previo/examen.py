"""Examen ENTRENO/ELEGIR de las familias del protocolo. El CIEGO no se imprime salvo con el argumento «ciego» (solo para lo que pasa).
Uso: python3 -W ignore examen.py <tab.pkl> <salida.txt> [ciego]"""
import sys, os, pickle, math
A = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [A, os.path.join(A, '..', 'tenis_fondo')]
from collections import defaultdict, Counter
from datetime import datetime, timezone
from motor import Libro
T = pickle.load(open(sys.argv[1], 'rb')); E, BT = T['E'], T['B']; CIEGO = len(sys.argv) > 3; LOG = open(sys.argv[2], 'w')
def P(*a): s = ' '.join(map(str, a)); print(s); LOG.write(s + '\n')
B = Libro(); GR = lambda n: 'principal' if n in ('atp', 'wta', 'gs_m', 'gs_f') else 'itf' if n in ('itf_m', 'itf_f', 'utr') else 'dobles' if n == 'dobles' else 'menor'
LONG = {}   # huso aproximado por país para la hora local
HUSO = dict(USA=-5, CAN=-5, MEX=-6, BRA=-3, ARG=-3, CHI=-3, COL=-5, PER=-5, ECU=-5, GBR=1, ESP=2, FRA=2, ITA=2, GER=2, SUI=2, AUT=2, NED=2, BEL=2, SWE=2, CZE=2, POL=2, CRO=2, SRB=2, HUN=2, ROU=3, GRE=3, TUR=3, EGY=3, TUN=1, MAR=1, KAZ=5, UZB=5, IND=5.5, CHN=8, JPN=9, KOR=9, HKG=8, TPE=8, THA=7, AUS=10, NZL=12, QAT=3, UAE=4, KSA=3, POR=1, SVK=2, SLO=2, BUL=3, RSA=2)
def pon(e, fam, var, tp, who, li=None, lo=.05, hi=.95, grupos=True, inv=False):
    """compra real de «who» (0/1 jugador, 'M' más, 'm' menos) en el mercado tp"""
    n = 0
    for t, w, l, p, c, y in BT.get(e['id'], ()):
        if t != tp or w != who or not lo <= p <= hi or (li is not None and l != li): continue
        for v in [var] + ([f'{var} [{GR(e["niv"])}]'] if grupos else []): B.pon(fam, v, e['ini'], e['id'], p, y, c)
        n += 1; break
    return n
def par(e, fam, var, j, extra=True):
    """causa a favor del jugador j: ganador, y el sentido contrario"""
    pon(e, fam, var + ' → a favor', 'moneyline', j); pon(e, fam, var + ' → en contra', 'moneyline', 1 - j)
    if extra:
        q = e['q']; pj = None if q is None else q if j == 0 else 1 - q
        if pj is not None: s = 'fav' if pj >= .5 else 'nofav'; pon(e, fam, f'{var} ({s}) → a favor', 'moneyline', j, grupos=False); pon(e, fam, f'{var} ({s}) → en contra', 'moneyline', 1 - j, grupos=False)
def ou(e, fam, var):
    for tp in ('match_totals', 'set_totals', 'first_set_totals'):
        for w in 'Mm': pon(e, fam, f'{var} → {"Más" if w == "M" else "Menos"} {tp}', tp, w, lo=.3, hi=.7)
def hs(e, fam, var, j):
    for li, nm in ((-1.5, 'gana 2-0'), (1.5, '+1,5 sets')): pon(e, fam, f'{var} → {nm}', 'set_handicap', j, li)
    pon(e, fam, f'{var} → 1.er set', 'first_set_winner', j)
for e in E.values():
    X, v, su, s = e['X'], e['v'], (e['su'] or '')[:5], e['est']; q = e['q']; g = GR(e['niv']); h = datetime.fromtimestamp(e['ini'], timezone.utc)
    vv = v if v is not None else None
    # V1/V2/V3 pista × estilo
    if vv is not None:
        z = 'lentísima' if vv < -.25 else 'lenta' if vv < -.1 else 'rapidísima' if vv > .25 else 'rápida' if vv > .1 else 'media'; F2 = 'V2 pista → juegos y sets'
        ou(e, F2, 'pista ' + z); 
        if z in ('lentísima', 'lenta'): ou(e, F2, 'pista ≤ −0,10')
        if z in ('rapidísima', 'rápida'): ou(e, F2, 'pista ≥ +0,10')
    if None not in s:
        a, b = s; d = a[0] - b[0]; j = 0 if d > 0 else 1; ad = abs(d); r0 = (a[2] + b[2]) - (a[3] + b[3]) * -1   # saque de ambos + malos restadores
        for th in (.25, .5, .8):
            if ad < th: continue
            par(e, 'V1 sacador × pista', f'más aces ≥{th} ({su})', j, th == .5)
            if vv is not None:
                for zn, cond in (('rápida ≥+0,10', vv >= .1), ('muy rápida ≥+0,20', vv >= .2), ('lenta ≤−0,10', vv <= -.1), ('muy lenta ≤−0,20', vv <= -.2)):
                    if cond: par(e, 'V1 sacador × pista', f'más aces ≥{th} en {zn}', j, th == .5)
                    if cond and th == .5: hs(e, 'V3 hándicap × pista', f'sacador en {zn}', j); hs(e, 'V3 hándicap × pista', f'restador en {zn}', 1 - j)
        z = a[2] + b[2] + a[3] + b[3]; nm = 'dos sacadores' if z > .07 else 'dos restadores' if z < -.07 else None
        if nm:
            ou(e, 'V2 pista → juegos y sets', nm)
            for l in (0, 1): hs(e, 'V3 hándicap × pista', f'{nm}, {"fav" if q is not None and (q >= .5) == (l == 0) else "nofav"}', l)
            if vv is not None and abs(vv) > .1: ou(e, 'V2 pista → juegos y sets', f'{nm} en pista {"rápida" if vv > 0 else "lenta"}')
    # V4 cambio de velocidad
    va = e['vant']
    if vv is not None and X:
        ca = [None if x is None else vv - x[0] + (0 if (x[1] or '')[:5] == su else (.35 if su != 'clay' else -.35) * ('clay' in ((x[1] or '')[:5], su))) for x in va]
        for l in (0, 1):
            deb = X[l]['jug_torneo'] == 0
            if ca[l] is None or not deb: continue
            for th in (.2, .4):
                if abs(ca[l]) >= th and (X[1 - l]['jug_torneo'] > 0 or (ca[1 - l] is not None and abs(ca[1 - l]) < .1)): par(e, 'V4 cambio de velocidad', f'pasa a pista {"más rápida" if ca[l] > 0 else "más lenta"} ≥{th} y el rival ya adaptado', l, th == .2)
    # V5 especialista
    if None not in e['esp']:
        d = e['esp'][0] - e['esp'][1]
        for th in (.05, .1, .15):
            if abs(d) >= th: par(e, 'V5 especialista de esa velocidad', f'dif ≥{th}', 0 if d > 0 else 1, th == .1)
    # M1/M2/M3 memorias
    for l in (0, 1):
        a, b = e['mj'][l], e['mj'][1 - l]
        for k0, th in ((10, .05), (10, .1), (20, .05)):
            for nmin in (5, 15):
                if a[1] >= nmin:
                    m = a[0] / (a[1] + k0)
                    if m >= th: par(e, 'M1 memoria del jugador', f'rinde más que su precio ≥{th} (k{k0}, n≥{nmin})', l, th == .05 and k0 == 10)
                    if m <= -th: par(e, 'M1 memoria del jugador', f'rinde menos que su precio ≤−{th} (k{k0}, n≥{nmin})', l, th == .05 and k0 == 10)
        if a[1] >= 5 and b[1] >= 5:
            m = a[0] / (a[1] + 10) - b[0] / (b[1] + 10)
            for th in (.08, .15):
                if m >= th: par(e, 'M1 memoria del jugador', f'diferencia de memorias ≥{th}', l)
    mo = e['mo']
    if mo[0][1] + mo[1][1] >= 4:
        m = mo[0][0] / (mo[0][1] + 5) + mo[1][0] / (mo[1][1] + 5)
        for th in (.05, .1, .2):
            if abs(m) >= th: ou(e, 'M2 memoria de juegos de los dos', f'suma {"≥+" if m > 0 else "≤−"}{th}')
    mc = e['mc']
    if mc[1] >= 8:
        m = mc[0] / (mc[1] + 10)
        for th in (.03, .06):
            if abs(m) >= th: ou(e, 'M3 memoria del torneo', f'{"≥+" if m > 0 else "≤−"}{th}')
    hh = e['h2h']
    for l in (0, 1):
        d = hh[l] - hh[1 - l]
        for th in (1, 2, 3):
            if d >= th: par(e, 'M4 enfrentamientos previos', f'gana los directos por ≥{th}', l, True)
        if hh[l] >= 2 and hh[1 - l] == 0: par(e, 'M4 enfrentamientos previos', '≥2-0 en directos', l)
    # D1 dobles
    if e['dobles'] if 'dobles' in e else e['niv'] == 'dobles':
        for l in (0, 1):
            for t_, w, li, p, c, y in BT.get(e['id'], ()):
                if w == l and t_ == 'moneyline':
                    b = next((f'{x:.2f}-{z:.2f}' for x, z in zip((.05, .2, .35, .5, .65, .8), (.2, .35, .5, .65, .8, .95)) if x <= p < z), None)
                    if b: B.pon('D1 dobles', f'{e["sx"]} {b}', e['ini'], e['id'], p, y, c); B.pon('D1 dobles', b, e['ini'], e['id'] + str(l), p, y, c); B.pon('D1 dobles', f'orden del cartel {l + 1}.º', e['ini'], e['id'], p, y, c)
    # H1 descanso real; H2 hora local
    fp = e['finp']
    ho = [None if x is None or e['ini'] - x[1] > 60 * 3600 or e['ini'] < x[1] else (e['ini'] - x[1]) / 3600 for x in fp]
    if X:
        for l in (0, 1):
            a, b = ho[l], ho[1 - l]; b = 99 if b is None else b
            if a is None: continue
            for th in (4, 14, 17, 20):
                if a <= th and b >= a + 5 and (th != 14 or a > 4): par(e, 'H1 horas reales de descanso', f'≤{th} h y el rival ≥5 h más', l, th in (4, 17))
        if e['pais'] in HUSO:
            loc = (h.hour + h.minute / 60 + HUSO[e['pais']]) % 24; fr = 'noche ≥19 h' if loc >= 19 else 'mañana <12 h' if 7 <= loc < 12 else 'tarde' if loc >= 12 else None
            if fr:
                ou(e, 'H2 hora local', fr)
                if q is not None: par(e, 'H2 hora local', f'{fr}, favorito', 0 if q >= .5 else 1, False)
                if None not in s and abs(s[0][0] - s[1][0]) >= .5: par(e, 'H2 hora local', f'{fr}, sacador', 0 if s[0][0] > s[1][0] else 1, False)
        # Z1 zurdos
        for l in (0, 1):
            if e['mano'][l] == 'L' and e['mano'][1 - l] == 'R': par(e, 'Z1 zurdo contra diestro', f'zurdo ({su})', l)
        # R1 retirada
        r = [(x['ret'] or 0) + (.05 if x['ret_ult'] else 0) for x in X]
        for th in (.05, .08):
            if max(r) >= th:
                pon(e, 'R1 riesgo de retirada', f'tasa ≥{th} → No se completa', 'completed_match', 'm', lo=.005); pon(e, 'R1 riesgo de retirada', f'tasa ≥{th} → Sí se completa', 'completed_match', 'M', hi=.995); ou(e, 'R1 riesgo de retirada', f'tasa ≥{th}')
                par(e, 'R1 riesgo de retirada', f'tasa ≥{th} y rival <0,03', 0 if r[0] >= r[1] else 1) if min(r) < .03 else None
        if max(r) < .02: pon(e, 'R1 riesgo de retirada', 'nadie se retira → Sí se completa', 'completed_match', 'M', hi=.995); pon(e, 'R1 riesgo de retirada', 'nadie se retira → No se completa', 'completed_match', 'm', lo=.005)
    # W1 tiempo
    m = e['met']
    if m and not e['niv'] == 'dobles':
        for nm, c in (('viento ≥15 km/h', m[2] >= 15), ('viento ≥20', m[2] >= 20), ('viento ≥25', m[2] >= 25), ('racha ≥40', m[3] >= 40), ('viento <8', m[2] < 8), ('calor ≥30', m[0] >= 30), ('frío <14', m[0] < 14), ('humedad ≥75', m[1] >= 75), ('humedad <35', m[1] < 35)):
            if not c: continue
            ou(e, 'W1 tiempo', nm); 
            if q is not None: fv = 0 if q >= .5 else 1; par(e, 'W1 tiempo', nm + ', favorito', fv, False); hs(e, 'W1 tiempo', nm + ', favorito', fv); hs(e, 'W1 tiempo', nm + ', no favorito', 1 - fv)
            if None not in s and abs(s[0][0] - s[1][0]) >= .4: par(e, 'W1 tiempo', nm + ', sacador', 0 if s[0][0] > s[1][0] else 1, False)
r = B.examen(P, ver_ciego=CIEGO, zmin=.8); pickle.dump(r, open(sys.argv[2] + '.pkl', 'wb'))
