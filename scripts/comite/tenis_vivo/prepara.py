"""Tenis en directo · une cada partido de Polymarket (est.pkl de tenis_fondo) con: marcador por sets, hora real del final del 1.er y 2.º set
(cierre de los mercados de set de Kalshi; si no, primera operación ≥ 0,98 del mercado del set), temperatura y memoria de cada jugador
(remontar, cerrar, set decisivo) calculada solo con partidos anteriores.
Uso: python3 -I prepara.py <est.pkl> <repo> <dir_kalshi> <tiempo.json.gz> <salida.pkl>"""
import sys, os, re, gzip, json, pickle, unicodedata, math
AQ = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(AQ, '..', 'tenis_fondo')]
import numpy as np, pandas as pd
from collections import defaultdict, Counter
from motor import nivel, T
EST, REPO, KAL, TIE, OUT = sys.argv[1:6]; BD = f'{REPO}/biblioteca_datos/tenis'; DIA = 86400.
def nn(s): return ' '.join(re.sub(r'[^a-z]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split())
chk = Counter()
# ---------- memoria de cada jugador con Sackmann (Elo propio, esperado tras el 1.er set)
def sets(sc):
    if not isinstance(sc, str) or 'W/O' in sc: return None
    x = [(int(a), int(b)) for a, b in re.findall(r'(\d+)-(\d+)', re.sub(r'\([^)]*\)|\[[^\]]*\]', ' ', sc))]
    return x if len(x) >= 2 and max(x[0]) >= 6 else None
RND = {'Q1': 0, 'Q2': 1, 'Q3': 1.5, 'R128': 2, 'R64': 3, 'R32': 3.5, 'R16': 4.5, 'QF': 5.5, 'SF': 6.3, 'F': 7, 'RR': 3, 'BR': 7}
S = []
SCO = {}
for f, sx in (('sackmann_atp_principal_1991_2026', 'M'), ('sackmann_atp_qual_challenger_2000_2026', 'M'), ('sackmann_wta_principal_1991_2026', 'F'), ('sackmann_wta_qual_itf_2010_2026', 'F')):
    d = pd.read_parquet(f'{BD}/{f}.parquet', columns=['tourney_date', 'round', 'winner_name', 'loser_name', 'score', 'best_of', 'tourney_level'])
    t = pd.to_datetime(d.tourney_date).values.astype('datetime64[s]').astype(float)
    for ts, r, w, l, sc, bo in zip(t, d['round'], d.winner_name, d.loser_name, d.score, d.best_of): S.append((ts + RND.get(str(r), 3) * DIA, sx, nn(w), nn(l), sc if isinstance(sc, str) else '', bo))
S.sort(key=lambda x: x[0]); print('Sackmann', len(S))
E = defaultdict(lambda: 1500.); N = Counter()
def ev_elo(k, w, l):
    a, b = E[(k, w)], E[(k, l)]; p = 1 / (1 + 10 ** ((b - a) / 400)); na, nb = N[(k, w)], N[(k, l)]
    E[(k, w)] = a + 250 / (na + 5) ** .4 * (1 - p); E[(k, l)] = b - 250 / (nb + 5) ** .4 * (1 - p); N[(k, w)] += 1; N[(k, l)] += 1
    return p, min(na, nb)
fil = []   # (t, sexo, ganador, perdedor, p_elo_ganador, nmin, sets)
for t, sx, w, l, sc, bo in S:
    if 'W/O' in sc: continue
    p, n = ev_elo(sx, w, l); s = sets(sc)
    if s and 'RET' not in sc and 'DEF' not in sc: fil.append((t, sx, w, l, p, n, s, bo))
lg = lambda p: math.log(min(max(p, .01), .99) / (1 - min(max(p, .01), .99)))
def ajusta(X, y, l2=1e-3, it=40):
    X = np.asarray(X, float); y = np.asarray(y, float); b = np.zeros(X.shape[1])
    for _ in range(it):
        p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30))); H = (X * (p * (1 - p) + 1e-9)[:, None]).T @ X + l2 * np.eye(len(b)); st = np.linalg.solve(H, X.T @ (y - p) - l2 * b); b += st
        if np.abs(st).max() < 1e-7: break
    return b
# esperado de «ganar» para quien ganó el 1.er set, por sexo, según Elo (ajustado con partidos anteriores a 2025)
COEF = {}
for sx in 'MF':
    X, y = [], []
    for t, s, w, l, p, n, ss, bo in fil:
        if s != sx or n < 15 or t > T('2025-01-01') or bo == 5: continue
        g1 = ss[0][0] > ss[0][1]; X.append([1, lg(p) if g1 else -lg(p)]); y.append(float(g1))
    X2, y2 = [], []
    for t, s, w, l, p, n, ss, bo in fil:
        if s != sx or n < 15 or t > T('2025-01-01') or bo == 5 or len(ss) != 3: continue
        X2.append([lg(p)]); y2.append(1.); X2.append([-lg(p)]); y2.append(0.)
    COEF[sx] = (ajusta(X, y), ajusta(X2, y2)); print(sx, 'tras 1.er set', COEF[sx][0], len(y), '· decisivo', COEF[sx][1], len(y2) // 2)
MEM = defaultdict(lambda: [0., 0, 0., 0, 0., 0])   # remontar(sum,n), cerrar(sum,n), decisivo(sum,n)
sg = lambda x: 1 / (1 + math.exp(-x))
def suma_mem(sx, w, l, lw, ss, bo5):
    """lw = logit previo (Elo o precio) del ganador"""
    if bo5: return
    a, b = COEF[sx][0]; g1 = ss[0][0] > ss[0][1]
    if g1: e = sg(a + b * lw); m = MEM[(sx, w)]; m[2] += 1 - e; m[3] += 1; m = MEM[(sx, l)]; m[0] += 0 - (1 - e); m[1] += 1
    else: e = sg(a - b * lw); m = MEM[(sx, w)]; m[0] += 1 - (1 - e); m[1] += 1; m = MEM[(sx, l)]; m[2] += 0 - e; m[3] += 1
    if len(ss) == 3: e = sg(COEF[sx][1][0] * lw); m = MEM[(sx, w)]; m[4] += 1 - e; m[5] += 1; m = MEM[(sx, l)]; m[4] -= 1 - e; m[5] += 1
def lee_mem(sx, j): m = MEM.get((sx, j)); return None if m is None else (m[0] / (m[1] + 20), m[1], m[2] / (m[3] + 20), m[3], m[4] / (m[5] + 20), m[5])
# ---------- marcadores del fichero ATP/WTA 2025-26 y Sackmann (para los partidos sin marcador en Polymarket)
cu = pd.read_parquet(f'{BD}/cuotas_atp_wta_2025_2026.parquet'); CU = defaultdict(list)
for r in cu.itertuples():
    t = pd.Timestamp(r.start_time_utc).timestamp(); lw, ll = [[w for w in nn(x).split() if len(w) > 1] for x in (r.winner_name, r.loser_name)]
    if lw and ll: CU[int(t // DIA)].append((t, lw, ll, r.score, r.tourney_name, r.winner_close_prob))
SD = defaultdict(list)
for t, sx, w, l, sc, bo in S:
    if t > T('2025-10-01'): SD[(sx, frozenset((w, l)))].append((t, w, sc))
# ---------- finales de set de Kalshi
KS = defaultdict(dict)
for l in gzip.open(f'{KAL}/kalshi_mercados.jsonl.gz', 'rt'):
    m = json.loads(l)
    if 'SETWINNER' not in m['serie'] or m.get('result') != 'yes': continue
    p = m['event_ticker'].split('-'); KS[(m['serie'], p[1])][int(p[-1])] = (pd.Timestamp(m['close_time']).timestamp(), nn(m.get('yes_sub_title')))
    KS[(m['serie'], p[1])]['ini'] = m.get('ini')
KD = defaultdict(list)
for (s, k), d in KS.items():
    if 1 in d: KD[int(d[1][0] // DIA)].append((s, k, d))
print('partidos Kalshi con sets', len(KS))
tie = json.load(gzip.open(TIE))['datos']
R = pickle.load(open(EST, 'rb')); O = []; js = 0; pend = []
def casa_ap(jug, a, b):
    A, B = set(jug[0].split()), set(jug[1].split())
    if set(a) <= A and set(b) <= B: return 0
    if set(a) <= B and set(b) <= A: return 1
    return None
for e in R:
    t = e['ini']; sx = e['sexo']
    while js < len(fil) and fil[js][0] < t - 1.5 * DIA: _, s, w, l, p, n, ss, bo = fil[js]; js += 1; (suma_mem(s, w, l, lg(p), ss, bo == 5) if n >= 5 else None)
    pend.sort(key=lambda x: x[0])
    while pend and pend[0][0] < t: _, a = pend.pop(0); suma_mem(*a)
    if e['junior']: continue
    ops = e['ml']['ops']
    o = dict(id=e['id'], ini=t, torneo=e['torneo'], niv=e['niv'], sexo=sx, dobles=e['dobles'], clasif=e['clasif'], sup=e['sup2'] or e['sup'], cub=e['cub'], jug=e['jug'], gana=e['gana'], nulo=e['nulo'], X=e['X'], ops=ops[ops[:, 0] >= -120], temp=None, sets=None, t1=None, t2=None, fte=None, pcierre=None)
    # marcador
    ss = [(int(a), int(b)) for a, b in re.findall(r'(\d+)-(\d+)', re.sub(r'\([^)]*\)', ' ', e.get('marcador') or ''))]
    if ss and max(ss[0]) >= 6: o['sets'] = ss
    for d in (0, -1, 1):
        for tt, lw, ll, sc, tn, pc in CU.get(int(t // DIA) + d, ()):
            q = casa_ap(e['jug'], lw, ll) if abs(tt - t) < 20 * 3600 else None
            if q is None or e['dobles']: continue
            x = [(int(a), int(b)) for a, b in re.findall(r'(\d+)-(\d+)', re.sub(r'\([^)]*\)', ' ', str(sc)))]
            if o['sets'] is None and x and max(x[0]) >= 6: o['sets'] = x if q == 0 else [(b, a) for a, b in x]; chk['marcador de cuotas'] += 1
            o['pcierre'] = pc if q == 0 else 1 - pc
            w = [tie.get(f"{tn}|{pd.Timestamp(t + h * 3600, unit='s').strftime('%Y-%m-%dT%H')}") for h in (0, 1, 2)]; w = [z[0] for z in w if z and z[0] is not None]
            if w: o['temp'] = max(w)
    if o['sets'] is None and not e['dobles']:
        for tt, w, sc in SD.get((sx, frozenset(e['jug'])), ()):
            x = sets(sc)
            if x and abs(tt - t) < 9 * DIA: o['sets'] = x if w == e['jug'][0] else [(b, a) for a, b in x]; chk['marcador de Sackmann'] += 1
    # final de set: Kalshi
    for d in (0, 1):
        for s, k, q in KD.get(int(t // DIA) + d, ()):
            if o['fte'] or not -3600 < q[1][0] - t < 12 * 3600: continue
            nom = {n for v in (1, 2, 3) if v in q for n in [q[v][1]]}
            g = lambda n: next((i for i in (0, 1) if n and (n == e['jug'][i] or (len(set(n.split()) & set(e['jug'][i].split())) >= 1 and set(n.split()[-1:]) & set(e['jug'][i].split())))), None)
            a = g(q[1][1])
            if a is None: continue
            cod = k[7:]; ap = [x.split()[-1][:3] if x.split() else '?' for x in e['jug']]
            if not all(any(w[:3].upper() in cod for w in x.split()) for x in e['jug']): continue
            o['t1'] = ((q[1][0] - t) / 60, a); o['fte'] = 'K'; o['cod'] = k
            if 2 in q and g(q[2][1]) is not None: o['t2'] = ((q[2][0] - t) / 60, g(q[2][1]))
    from base_nombres import casa
    for m in e['M'].values():
        if m['tipo'] not in ('tennis_first_set_winner', 'tennis_set_winner') or not len(m['ops']) or not m['lados'] or len(m['lados']) != 2: continue
        ns = 1 if m['tipo'] == 'tennis_first_set_winner' else int(m['linea'] or 0)
        if ns not in (1, 2) or o[f't{ns}'] is not None: continue
        od = casa(m['lados'], e['ml']['lados']) if not e['dobles'] else [0, 1]
        if od is None: continue
        q = m['ops'][m['ops'][:, 0] >= (8 if ns == 1 else 25)]; v = np.where(q[:, 1] == 0, q[:, 2], 1 - q[:, 2]); w = np.nonzero((v >= .98) | (v <= .02))[0]
        if len(w): o[f't{ns}'] = (float(q[w[0], 0]), od[0 if v[w[0]] >= .98 else 1]); o['fte'] = o['fte'] or 'P'
    if o['t2'] is None and o['t1'] is not None:
        for m in e['M'].values():
            if m['tipo'] == 'tennis_set_totals' and m['linea'] == 2.5 and len(m['ops']) and e['niv'] != 'gs_m':
                ov = 0 if 'over' in str(m['lados'][0]).lower() else 1; q = m['ops'][m['ops'][:, 0] >= o['t1'][0] + 5]; w = np.nonzero(np.where(q[:, 1] == ov, q[:, 2], 1 - q[:, 2]) >= .98)[0]
                if len(w): o['t2'] = (float(q[w[0], 0]), 1 - o['t1'][1])
    # totales con precio en directo (para C5): solo líneas con operaciones
    o['tot'] = [(m['tipo'], m['linea'], 0 if 'over' in str(m['lados'][0]).lower() else 1, m['final'], m['ops'][m['ops'][:, 0] >= -120]) for m in e['M'].values() if m['tipo'] in ('tennis_match_totals', 'tennis_set_totals') and len(m['ops']) >= 3 and m['linea'] and m['lados'] and len(m['lados']) == 2]
    o['mem'] = (lee_mem(sx, nn(e['jug'][0])), lee_mem(sx, nn(e['jug'][1]))) if not e['dobles'] else (None, None)
    pre = ops[(ops[:, 0] >= -60) & (ops[:, 0] <= -1)]
    o['p0'] = float(np.median(np.where(pre[:, 1] == 0, pre[:, 2], 1 - pre[:, 2])[-15:])) if len(pre) >= 2 else None
    if t > T('2026-05-25') and o['sets'] and e['gana'] is not None and o['p0'] and not e['dobles'] and len(o['sets']) >= 2:
        w = e['gana']; ss = o['sets'] if w == 0 else [(b, a) for a, b in o['sets']]; pw = o['p0'] if w == 0 else 1 - o['p0']
        pend.append((t + 5 * 3600, (sx, nn(e['jug'][w]), nn(e['jug'][1 - w]), lg(pw), ss, e['niv'] == 'gs_m')))
    if len(ops) < 10 and not o['tot'] and o['sets'] is None: chk['descartado: sin nada'] += 1; continue
    chk['fte ' + str(o['fte'])] += 1; chk['con sets'] += o['sets'] is not None; chk['con temp'] += o['temp'] is not None; chk['con t2'] += o['t2'] is not None; chk['p0'] += o['p0'] is not None
    if o['t1'] and o['sets']: chk['1.er set coincide con marcador' if (o['sets'][0][0] > o['sets'][0][1]) == (o['t1'][1] == 0) else '1.er set NO coincide'] += 1
    O.append(o)
print(len(O)); [print(k, v) for k, v in sorted(chk.items())]
pickle.dump(O, open(OUT, 'wb'), protocol=4)
