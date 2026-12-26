"""Tabla única para tenis antes del partido: rasgos causales por partido y todas las apuestas con compra real de Polymarket entre −120 y −1 min.
Uso: python3 -W ignore tabla.py <est.pkl> <vel.pkl> <tiempo.json.gz> <salida.pkl>"""
import sys, os, re, json, gzip, pickle, math, bisect
A = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [A, os.path.join(A, '..', 'tenis_fondo')]
import numpy as np
from collections import Counter, defaultdict, deque
from datetime import datetime, timezone
from motor import compra, ultimo, coste, nivel
from base_nombres import casa
from sitios import sitio, nn
from memorias import Cinta, exp10, marcador
V = pickle.load(open(sys.argv[2], 'rb')); TI = json.load(gzip.open(sys.argv[3]))['datos']; R = pickle.load(open(sys.argv[1], 'rb')); D = 86400.
# Kalshi (opcional, 5.º argumento): casa por jugadores y fecha; lo que no está en Polymarket se añade con el torneo de Sackmann
KB = {}
if len(sys.argv) > 5:
    KE = pickle.load(open(sys.argv[5], 'rb')); IX = defaultdict(list); SX = defaultdict(list); nk = Counter(); F_ = V['F']
    for e in R:
        if not e['dobles'] and not e['junior']: IX[(e['sexo'], frozenset(map(nn, e['jug'])))].append(e)
    for sx_, w_, l_, f_, c_, su_, nv_, pr_ in zip(F_.sx, F_.w, F_.l, F_.f.values.astype('datetime64[s]').astype(float), F_.c, F_.su, F_.niv, F_.prin): SX[(sx_, frozenset((w_, l_)))].append((f_, c_, su_, str(nv_), pr_))
    TORN = {}
    for (k, sx_, dob), v in KE.items():
        v['id'] = 'K' + k + sx_ + str(dob); a = [e for e in IX.get((sx_, frozenset(v['J'])), []) if abs(e['ini'] - v['ini']) < 2 * D] if not dob else []
        s_ = v['serie']; niv = 'dobles' if dob else 'challenger' if s_ == 'KXATPCHALLENGERMATCH' else 'wta125' if 'CHALLENGER' in s_ else 'wta' if 'WTA' in s_ else 'atp'
        if a:
            e = min(a, key=lambda e: abs(e['ini'] - v['ini'])); inv = nn(e['jug'][0]) != v['J'][0]; nk['en Polymarket'] += 1
            KB[e['id']] = [(t, (1 - w if inv else w) if w in (0, 1) else w, l, p, c, y) for t, w, l, p, c, y in v['bets']]; e['kq'] = None if v['q'] is None else 1 - v['q'] if inv else v['q']; continue
        z = [x for x in SX.get((sx_, frozenset(v['J'])), []) if -3 * D < v['ini'] - x[0] < 18 * D] if not dob else []
        z = z[0] if z else None; nk['Sackmann' if z else 'dobles' if dob else 'sin torneo'] += 1
        if z and z[3] == 'G': niv = 'gs_f' if sx_ == 'F' else 'gs_m'
        KB[v['id']] = v['bets']; R.append(dict(id=v['id'], ini=v['ini'], junior=False, dobles=dob, sexo=sx_, jug=v['J'], torneo='=' + (z[1] if z else '?'), sup2=z[2] if z else None, sup=None, pais=None, alt=0, clasif=False, dep='kalshi', niv=niv, X=None, gana=v.get('gana'), nulo=False, ml=dict(ops=np.zeros((0, 4), np.float32), lados=v['J']), M={}, kq=v['q']))
    print('Kalshi', nk)
R.sort(key=lambda e: e['ini'])
F = V['F']; FT = F.f.values.astype('datetime64[s]').astype(float); JH = defaultdict(list)
for t, sx, w, l, a, b in zip(FT, F.sx, F.w, F.l, F[['wsa', 'wra', 'wsw', 'wrw', 'wn', 'nw']].values.tolist(), F[['lsa', 'lra', 'lsw', 'lrw', 'ln', 'nl']].values.tolist()): JH[(sx, w)].append((t, a)); JH[(sx, l)].append((t, b))
HH = defaultdict(list)
for t, sx, w, l in zip(FT, F.sx, F.w, F.l): HH[(sx, w, l)].append(t)
def ult(L, t):
    i = bisect.bisect_right(L, t, key=lambda x: x[0]) - 1; return L[i] if i >= 0 else None
def estilo(sx, p, t):
    x = ult(JH.get((sx, p), []), t - 16 * D); return x[1] if x and x[1][4] >= 400 else None
HV = V['HIST']; [v.sort(key=lambda x: x[0]) for v in HV.values()]
def vel(sx, c, su, t):
    if not su: return None
    for s in (sx, 'M' if sx == 'F' else 'F'):
        for cc in (c, 'montreal' if c == 'canada' else c, 'toronto' if c == 'canada' else c):
            x = ult(HV.get((s, cc, su[:5]), []), t - 16 * D)
            if x and x[3] >= 40: return math.log(x[1]), x[3], s == sx
    return None
PHV = V['PH']; TAH = {}
def especial(sx, p, v, su, t):
    """media encogida de (resultado − Elo) en torneos de velocidad parecida menos la de los distintos"""
    a = [0., 0]; b = [0., 0]
    for f, k, r in PHV.get((sx, p), [])[-400:]:
        if f > t - 16 * D or f < t - 5 * 365 * D or k[2] != su[:5]: continue
        x = ult(HV.get(k, []), f)
        if not x or x[3] < 40: continue
        z = a if abs(math.log(x[1]) - v) <= .1 else b if (math.log(x[1]) - v) * (1 if v >= 0 else -1) < -.15 else None
        if z is not None: z[0] += r; z[1] += 1
    return (a[0] / (a[1] + 10) - b[0] / (b[1] + 10)) if a[1] >= 8 else None
def tiempo(s, t):
    for z in (s or '').split('|'):
        h = [TI.get(f'{z}|{datetime.fromtimestamp(t + 3600 * k, timezone.utc):%Y-%m-%dT%H}') for k in (0, 1)]; h = [x for x in h if x]
        if h: return [float(np.mean([x[i] for x in h])) for i in range(4)]
    return None
PARES = defaultdict(list)
for e in R:
    if not e['dobles'] and not e['junior'] and e['gana'] is not None and len(marcador(e.get('marcador') or '')) >= 2: PARES[(e['sexo'], frozenset(map(nn, e['jug'])))].append(e['ini'])
CIN = Cinta(F, PARES); MANO = V['MANO']
BETS = defaultdict(list); E = {}; ch = Counter()
MJ = defaultdict(lambda: [0., 0]); MO = defaultdict(lambda: [0., 0]); MC = defaultdict(lambda: [0., 0]); ULTV = {}; FINP = {}; pend = []
def fin_real(e):
    o = e['ml']['ops']; n = len(o)
    if not n: return None
    i = np.argmax((o[:, 0] > 30) & ((o[:, 2] >= .97) | (o[:, 2] <= .03))); return float(o[i, 0]) if o[i, 0] > 30 and (o[i, 2] >= .97 or o[i, 2] <= .03) else None
for e in R:
    if e['junior']: continue
    t = e['ini']
    while pend and pend[0][0] <= t - 2 * 3600:          # memoria: solo partidos empezados ≥2 h antes… y con final conocido (+4 h)
        _, upd = pend.pop(0)
        for d_, k, x in upd: d_[k][0] += x; d_[k][1] += 1
    sx = e['sexo']; J = [nn(x) for x in e['jug']]; n = 'dobles' if e['dobles'] else (e.get('niv') or nivel(e)); c, sede = (e['torneo'][1:], None) if e['torneo'][:1] == '=' else sitio(e['torneo']); su = e.get('sup2') or e.get('sup')
    f = dict(id=e['id'], ini=t, tor=e['torneo'], sx=sx, J=J, niv=n, c=c, su=su, pais=e.get('pais'), alt=e.get('alt') or 0, clasif=e['clasif'], dep=e['dep'], X=e.get('X'), gana=e['gana'], nulo=e['nulo'])
    v = vel(sx, c, su, t); f['v'] = v[0] if v else None; f['vn'] = v[1] if v else 0; f['est'] = [estilo(sx, p, t) for p in J] if not e['dobles'] else [None, None]
    f['h2h'] = [sum(x < t - 16 * D for x in HH.get((sx, J[i], J[1 - i]), [])) for i in (0, 1)]; f['esp'] = [especial(sx, p, v[0], su, t) if v and not e['dobles'] else None for p in J]
    f['vant'] = [None if (sx, p) not in ULTV or t - ULTV[(sx, p)][0] > 21 * D else ULTV[(sx, p)][1:] for p in J]; f['finp'] = [FINP.get((sx, p)) for p in J]; f['met'] = tiempo(sede, t) if sede else None
    k_ = lambda p: (sx, e['dobles'], p); f['mj'] = [tuple(MJ[k_(p)]) for p in J]; f['mo'] = [tuple(MO[k_(p)]) for p in J]; f['mc'] = tuple(MC[(sx, c)]); f['mano'] = [str(V['MANO'].get((sx, p))) for p in J]
    CIN.hasta(t); f['mem'] = [CIN.M.rasgos(sx, J[i], J[1 - i], t, c, str(MANO.get((sx, J[1 - i])))) for i in (0, 1)] if not e['dobles'] else [None, None]
    sc = marcador(e.get('marcador') or ''); X = e.get('X')
    if not e['dobles'] and X and e['gana'] is not None and len(sc) >= 2:
        w = e['gana']; bo5 = n == 'gs_m'; CIN.pon((t + 4 * 3600, sx, J[w], J[1 - w], X[w]['elo'] - X[1 - w]['elo'], ' '.join(f'{a}-{b}' if w == 0 else f'{b}-{a}' for a, b in sc), bo5, (su or '')[:5], c, str(MANO.get((sx, J[w]))), str(MANO.get((sx, J[1 - w]))), X[w]['rank'], X[1 - w]['rank']))
    q = ultimo(e['ml']['ops'], -120.01, 2880, 0); q = q if q is not None else None; q = e.get('kq') if q is None else q; f['q'] = q; E[e['id']] = f; ch[n] += 1; upd = []
    for m in e['M'].values():
        tp = m['tipo'].replace('tennis_', ''); o = m['ops']
        if not len(o) or not m['lados'] or len(m['lados']) != 2: continue
        try: fi = [float(x) for x in m['final']]
        except Exception: continue
        if len(fi) != 2 or not (max(fi) > .98 or abs(fi[0] - .5) < .02): continue
        if 'total' in tp or tp == 'completed_match': lad = ['M' if re.match('over|yes', str(x), re.I) else 'm' for x in m['lados']]
        else:
            z = [0, 1] if tp == 'moneyline' else casa(m['lados'], e['ml']['lados'])
            if not z: continue
            lad = z
        sg = re.findall(r'\(([-+][\d.]+)\)', m['preg'] or '')
        for l in (0, 1):
            x = compra(o, l, -120, -1)
            if x: li = float(sg[l]) if len(sg) == 2 else m['linea']; BETS[e['id']].append((tp, lad[l], li, x[1], coste(x[1]), fi[l]))
        p0 = ultimo(o, -1, 1440, 0)
        if p0 is not None and .2 < p0 < .8 and max(fi) > .98:
            if tp == 'moneyline':
                for l in (0, 1): upd.append((MJ, k_(J[l]), fi[l] - (p0 if l == 0 else 1 - p0)))
            if tp == 'match_totals':
                so = fi[0] - p0 if lad[0] == 'M' else p0 - fi[0]; upd += [(MO, k_(J[0]), so), (MO, k_(J[1]), so), (MC, (sx, c), so)]
    if upd: bisect.insort(pend, (t + 4 * 3600, upd), key=lambda x: x[0])
    fr = fin_real(e)
    for p in J:
        ps = [p] if not e['dobles'] else p.split()   # dobles: apellidos
        if v and not e['dobles']: ULTV[(sx, p)] = (t, v[0], su, e['torneo'])
        if fr: FINP[(sx, p)] = (t, t + fr * 60, e['torneo'])
pickle.dump(dict(E=E, B=dict(BETS), K=KB), open(sys.argv[4], 'wb'), protocol=4)
print(ch); print('con velocidad', sum(f['v'] is not None for f in E.values()), 'con estilo ambos', sum(None not in f['est'] for f in E.values()), 'tiempo', sum(f['met'] is not None for f in E.values()), 'apuestas', Counter(x[0] for v in BETS.values() for x in v))
