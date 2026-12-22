"""Tenis a fondo · estado de cada jugador ANTES de cada partido (sin mirar al futuro), uniendo Sackmann (CC BY-NC-SA 4.0, vía espejo HF)
hasta junio de 2026 y los partidos ya acabados de Polymarket. Añade a cada partido e['X'] = (rasgos jugador 0, rasgos jugador 1).
Uso: python3 -I estado.py <base.pkl> <repo> <salida.pkl>"""
import sys, os, re, pickle, unicodedata, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
from collections import defaultdict, Counter, deque
from motor import *
R = pickle.load(open(sys.argv[1], 'rb')); BD = os.path.join(sys.argv[2], 'biblioteca_datos/tenis'); DIA = 86400.
def nn(s): return ' '.join(re.sub(r'[^a-z]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split())
RND = {'Q1': 0, 'Q2': 1, 'Q3': 1.5, 'R128': 2, 'R64': 3, 'R32': 3.5, 'R16': 4.5, 'QF': 5.5, 'SF': 6.3, 'F': 7, 'RR': 3, 'BR': 7}
S = []
for f, sx in (('sackmann_atp_principal_1991_2026', 'M'), ('sackmann_atp_qual_challenger_2000_2026', 'M'), ('sackmann_wta_principal_1991_2026', 'F'), ('sackmann_wta_qual_itf_2010_2026', 'F')):
    d = pd.read_parquet(f'{BD}/{f}.parquet'); d['f'] = pd.to_datetime(d.tourney_date, errors='coerce'); d = d[(d.f >= '2015-01-01')]; d = d.astype(object).where(d.notna(), None)
    for r in d.itertuples():
        g = str(r.tourney_level) == 'G'; t = r.f.timestamp() + (RND.get(str(r.round), 3) * (2 if g and not str(r.round).startswith('Q') else 1) - (6 if g and str(r.round).startswith('Q') else 0)) * DIA
        sc = str(r.score); ns = len(re.findall(r'\d+-\d+', sc))
        S.append((t, sx, nn(r.winner_name), nn(r.loser_name), str(r.surface).lower(), str(r.tourney_level), sc, ns, r.minutes, r.tourney_name, r.winner_entry, r.loser_entry, r.winner_ioc, r.loser_ioc, r.winner_age, r.loser_age,
                  r.w_ace, r.l_ace, r.w_svpt, r.l_svpt, r.winner_rank, r.loser_rank, r.winner_ht, r.loser_ht, r.w_SvGms, r.w_bpFaced, r.w_bpSaved, r.l_SvGms, r.l_bpFaced, r.l_bpSaved, str(r.round)))
print('Sackmann', len(S))
# --- superficie y país por ciudad (Sackmann, últimos años; país = nacionalidad más frecuente de los invitados)
SUPC, PAISC = defaultdict(Counter), defaultdict(Counter)
def ciudad(t): return ' '.join(w for w in nn(re.sub(r'\b(CH|W\d+|M\d+|125|Masters|Indoor|Outdoor|\+H)\b', ' ', str(t))).split() if len(w) > 2)
for s in S:
    if s[0] > T('2021-01-01'):
        c = ciudad(s[9]); SUPC[(s[1], c)][s[4]] += 1; SUPC[('*', c)][s[4]] += 1
        for en, ic in ((s[10], s[12]), (s[11], s[13])):
            if en == 'WC': PAISC[c][ic] += 1
PAISP = {'australian open': 'AUS', 'wimbledon': 'GBR', 'us open': 'USA', 'roland garros': 'FRA', "bnl d'italia": 'ITA', 'miami': 'USA', 'madrid': 'ESP', 'cincinnati': 'USA', 'bnp paribas open': 'USA', 'nordic': 'SWE', 'national bank': 'CAN', 'canadian': 'CAN', 'china open': 'CHN', 'rolex paris': 'FRA', 'shanghai': 'CHN',
         'brisbane': 'AUS', 'hong kong': 'HKG', 'basel': 'SUI', 'hamburg': 'GER', 'erste bank': 'AUT', 'guangzhou': 'CHN', "japan": 'JPN', 'wuhan': 'CHN', 'eastbourne': 'GBR', 'hsbc': 'GBR', 'mubadala citi': 'USA', 'abu dhabi': 'UAE', 'adelaide': 'AUS', 'dubai': 'UAE', 'qatar': 'QAT', 'pan pacific': 'JPN', 'european open': 'BEL', 'monte carlo': 'MON',
         'libema': 'NED', 'ningbo': 'CHN', 'asb': 'NZL', 'almaty': 'KAZ', 'winston': 'USA', 'barcelona': 'ESP', 'rio open': 'BRA', 'mexican': 'MEX', 'bmw': 'GER', 'rotterdam': 'NED', 'dallas': 'USA', 'halle': 'GER', 'chile': 'CHI', 'argentina': 'ARG', 'delray': 'USA', 'estoril': 'POR', 'los cabos': 'MEX', 'chengdu': 'CHN', 'clay court': 'USA',
         'hassan': 'MAR', 'geneva': 'SUI', 'mallorca': 'ESP', 'swedish': 'SWE', 'generali': 'AUT', 'croatia': 'CRO', 'hangzhou': 'CHN', 'lyon': 'FRA', 'swiss': 'SUI', 'stuttgart': 'GER', 'sud de france': 'FRA', 'bucharest': 'ROU', 'moselle': 'FRA', 'metz': 'FRA', 'charleston': 'USA', 'nottingham': 'GBR', 'rouen': 'FRA', 'iasi': 'ROU', 'prague': 'CZE',
         'hobart': 'AUS', 'atx': 'USA', 'colsanitas': 'COL', 'athens': 'GRE', 'sao paulo': 'BRA', 'merida': 'MEX', 'transylvania': 'ROU', 'lalla meryem': 'MAR', 'jiangxi': 'CHN', 'memphis': 'USA', 'ostrava': 'CZE', 'korea': 'KOR', 'singapore': 'SGP', 'linz': 'AUT', 'porsche': 'GER', 'strasbourg': 'FRA', 'monterrey': 'MEX', 'guadalajara': 'MEX', 'bad homburg': 'GER', 'chennai': 'IND', 'hellenic': 'GRE'}
PAISH = dict(ankara='TUR', copenhagen='DEN', sion='SUI', kingston='JAM', plovdiv='BUL', catania='ITA', taranto='ITA', guanzate='ITA', cattolica='ITA', brownsburg='USA', philadelphia='USA', adana='TUR', morelos='MEX', bisbal='ESP', francavilla='ITA', foggia='ITA', quebec='CAN')
PAISH.update({'la paz': 'BOL', 'san salvador': 'ESA', 'bnl': 'ITA'}); SUPH = {'la paz': 'clay', 'san salvador': 'clay', 'guanzate': 'hard'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'continentes.py')).read())
def lugar(e):
    t = e['torneo']; tl = t.lower(); c = ciudad(re.sub(r'\bQualification\b', '', t))
    pais = next((v for k, v in PAISP.items() if k in tl), None) if PRINC.search(t) else (PAISC[c].most_common(1)[0][0] if PAISC.get(c) else None)
    pais = pais or next((v for k, v in PAISH.items() if k in tl), None)
    if e['dep'] == 'daviscup': pais = None
    su = e['sup']
    if PRINC.search(t): su = 'clay' if TIERRA.search(t) else 'grass' if HIERBA.search(t) else 'hard'
    elif not su:
        x = SUPC.get((e['sexo'], c)) or SUPC.get(('*', c)); su = x.most_common(1)[0][0] if x else next((v for k, v in SUPH.items() if k in tl), None)
    return pais, su
JG = pd.read_parquet(f'{BD}/sackmann_jugadores.parquet'); INFO = {}
for r in JG.itertuples():
    k = ('M' if r.tour == 'ATP' else 'F', nn(f'{r.name_first} {r.name_last}')); INFO[k] = (r.ioc, r.dob, r.hand, r.height)   # el último id (más joven) manda si se repite
for s in S: INFO.setdefault((s[1], s[2]), (s[12], None, None, s[22]))
# --- eventos en orden: partidos de Polymarket ya acabados (dedupe contra Sackmann)
EVP = defaultdict(list)
for e in R:
    if e['dobles'] or e['gana'] is None: continue
    EVP[(e['sexo'], frozenset(map(nn, e['jug'])))].append(e['ini'])
S2 = [s for s in S if not any(abs(s[0] - t) < 12 * DIA for t in EVP.get((s[1], frozenset((s[2], s[3]))), []))]
print('Sackmann sin los que ya están en Polymarket', len(S2))
S2.sort(key=lambda s: s[0])
class J:
    __slots__ = ('elo', 'es', 'n', 'ns', 'h', 'ret', 'sv', 'ace', 'rank', 'forma')
    def __init__(s): s.elo = 1500.; s.es = defaultdict(lambda: 1500.); s.n = 0; s.ns = Counter(); s.h = deque(maxlen=40); s.ret = deque(maxlen=60); s.sv = deque(maxlen=30); s.ace = deque(maxlen=30); s.rank = None; s.forma = 1500.
Q = defaultdict(J)
PESO = {'15': .7, '25': .7, 'W': .7}
def suma(sx, w, l, sup, t, sets, tor, niv, ret=False, k0=1.):
    a, b = Q[(sx, w)], Q[(sx, l)]
    if a.n == 0: a.elo = a.forma = 1400. if niv in ('15', '35', '25', 'itf_f', 'itf_m', 'I') else 1500.
    if b.n == 0: b.elo = b.forma = 1400. if niv in ('15', '35', '25', 'itf_f', 'itf_m', 'I') else 1500.
    for at in ('elo', 'forma'):
        x, y = getattr(a, at), getattr(b, at); p = 1 / (1 + 10 ** ((y - x) / 400))
        ka, kb = ((250 / (a.n + 5) ** .4, 250 / (b.n + 5) ** .4) if at == 'elo' else (60, 60)); setattr(a, at, x + k0 * ka * (1 - p)); setattr(b, at, y - k0 * kb * (1 - p))
    if sup and sup != 'nan':
        x, y = a.es[sup], b.es[sup]; p = 1 / (1 + 10 ** ((y - x) / 400)); a.es[sup] = x + 250 / (a.ns[sup] + 5) ** .4 * (1 - p); b.es[sup] = y - 250 / (b.ns[sup] + 5) ** .4 * (1 - p); a.ns[sup] += 1; b.ns[sup] += 1
    a.n += 1; b.n += 1
    a.h.append((t, 1, sets, sup, tor, niv)); b.h.append((t, 0, sets, sup, tor, niv)); a.ret.append((t, 0)); b.ret.append((t, int(ret)))
def suma_s(s):
    if 'W/O' in s[6]: return
    suma(s[1], s[2], s[3], s[4], s[0], s[7], ('S', ciudad(s[9])), s[5], 'RET' in s[6])
    for i, (nm, ac, sp, sg, bf, bs) in enumerate(((s[2], s[16], s[18], s[24], s[25], s[26]), (s[3], s[17], s[19], s[27], s[28], s[29]))):
        try:
            if sp and sp > 20: Q[(s[1], nm)].ace.append(ac / sp)
            if sg and sg > 3: Q[(s[1], nm)].sv.append(1 - (bf - bs) / sg)
        except Exception: pass
        rk = s[20 + i]
        if rk is not None: Q[(s[1], nm)].rank = rk
def base_t(t): return ciudad(re.sub(r'\bQualification\b', '', t))
def sets_de(e):
    mk = [m for m in e['M'].values() if m['tipo'] == 'tennis_set_totals' and m['linea'] == 2.5 and m['final']]
    for m in mk:
        try:
            f = [float(x) for x in m['final']]; ov = 0 if 'over' in str(m['lados'][0]).lower() else 1
            if max(f) > .98: return 3 if f[ov] > .98 else 2
        except Exception: pass
    sc = str(e.get('marcador') or ''); x = re.findall(r'\d+-\d+', sc)
    return len(x) if len(x) >= 2 else 0
def rasgos(e, i, sup, pais):
    sx = e['sexo']; k = (sx, nn(e['jug'][i])); q = Q.get(k); t = e['ini']; inf = INFO.get(k, (None, None, None, None)); X = dict(conocido=q is not None, ioc=inf[0], mano=inf[2])
    X['local'] = bool(pais and inf[0] == pais)
    try: X['edad'] = (t - pd.Timestamp(str(int(float(inf[1])))).timestamp()) / (365.25 * DIA)
    except Exception: X['edad'] = None
    if q is None: X.update(elo=1450., es=1450., forma=1450., n=0, ns=0); q = J()
    else: X.update(elo=q.elo, es=q.es[sup] if sup in q.es else q.elo - 60, forma=q.forma, n=q.n, ns=q.ns[sup])
    h = [x for x in q.h if x[0] < t - 1.5 * 3600]; bt = base_t(e['torneo'])
    X['dias'] = (t - h[-1][0]) / DIA if h else 999
    X['n24'] = sum(t - x[0] < 14 * 3600 for x in h); X['n48'] = sum(t - x[0] < 44 * 3600 for x in h); X['n4d'] = sum(t - x[0] < 4.2 * DIA for x in h); X['n14'] = sum(t - x[0] < 14 * DIA for x in h)
    X['largo_ayer'] = bool(h and t - h[-1][0] < 34 * 3600 and h[-1][2] >= 3); X['gano_ult'] = bool(h and h[-1][1])
    cur = [x for x in h if x[4][1] == bt and t - x[0] < 16 * DIA]; X['jug_torneo'] = len(cur); X['gan_clasif'] = sum(1 for x in cur if x[4][0] == 'PQ' and x[1]); X['perdio_clasif'] = bool(cur and cur[-1][4][0] == 'PQ' and not cur[-1][1])
    ant = [x for x in h if x[4][1] != bt and t - x[0] < 60 * DIA]; X['sup_ant'] = ant[-1][3] if ant else None; X['dias_ant'] = (t - ant[-1][0]) / DIA if ant else 999; X['tor_ant'] = ant[-1][4][1] if ant else None; X['niv_ant'] = ant[-1][5] if ant else None
    X['pais_ant'] = PAISULT.get(k); sem = sorted({int((t - x[0]) // (7 * DIA)) for x in h if t - x[0] < 49 * DIA}); c = 0
    for w in range(1, 8):
        if w in sem: c += 1
        else: break
    X['semanas'] = c
    r = [x for x in q.ret if t - x[0] < 730 * DIA]; X['ret'] = sum(x[1] for x in r) / len(r) if len(r) >= 15 else None; X['ret_ult'] = bool(q.ret and q.ret[-1][1] and t - q.ret[-1][0] < 35 * DIA)
    X['ace'] = float(np.mean(q.ace)) if len(q.ace) >= 6 else None; X['saque'] = float(np.mean(q.sv)) if len(q.sv) >= 6 else None; X['rank'] = q.rank
    X['racha'] = next((j for j, x in enumerate(reversed(h)) if x[1] != h[-1][1]), len(h)) * (1 if h and h[-1][1] else -1) if h else 0
    X['camp'] = bool(h and h[-1][1] and h[-1][4][1] != bt and t - h[-1][0] < 9 * DIA)
    return X
PAISULT = {}
i = 0; chk = Counter(); pend = []
for e in R:
    pais, sup = lugar(e); e['pais'], e['sup2'] = pais, sup; e['niv'] = nivel(e); e['alt'] = altitud(e['torneo'])
    t = e['ini']
    while i < len(S2) and S2[i][0] < t - 1.5 * DIA: suma_s(S2[i]); i += 1        # la fecha de Sackmann es aproximada: margen de día y medio
    pend.sort(key=lambda x: x[0])
    while pend and pend[0][0] < t: _, p = pend.pop(0); w = p['gana']; suma(p['sexo'], nn(p['jug'][w]), nn(p['jug'][1 - w]), p['sup2'], p['ini'], sets_de(p), ('PQ' if p['clasif'] else 'P', base_t(p['torneo'])), p['niv'])
    if e['dobles'] or e['junior']: e['X'] = None; continue
    e['X'] = (rasgos(e, 0, sup, pais), rasgos(e, 1, sup, pais)); chk[(e['niv'], e['X'][0]['conocido'] + e['X'][1]['conocido'])] += 1
    for q in (0, 1): PAISULT[(e['sexo'], nn(e['jug'][q]))] = pais
    if e['gana'] is not None: pend.append((t + 5 * 3600, e))      # el resultado solo cuenta 5 h después del inicio
for k in sorted(chk): print(k, chk[k])
print('sin superficie', Counter(e['torneo'] for e in R if not e['sup2']).most_common(12)); print('sin país', Counter(e['torneo'] for e in R if not e['pais']).most_common(40)); print('superficies', Counter(e['sup2'] for e in R))
pickle.dump(R, open(sys.argv[3], 'wb'), protocol=4)
